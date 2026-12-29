"""Exercise the staged bookmark API with browser, first-party and Kids credentials."""

from datetime import datetime, timezone


def verify_bookmarks(site):
    path = "/api/bookmarks"
    alice, bob, kid = [site.user(name) for name in ("shelfalice", "shelfbob", "shelfkid")]
    site.db.oauth2_access_token.update_many(
        {"userId": {"$in": [alice, bob]}}, {"$set": {"scopes": ["mobile:account"]}}
    )
    # A restricted token for the same owner must never receive private adult fields.
    site.db.oauth2_access_token.update_one(
        {"userId": kid}, {"$set": {"userId": alice, "scopes": ["kid:enable", "mobile:play"]}}
    )

    def request(action, user=alice, **fields):
        return site.json(path, user, json_body={"action": action, **fields})

    fen = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR b - - 8 14"
    target = {"kind": "position", "ref": "", "source": "explorer", "fen": fen, "variant": "xiangqi", "ply": 27}
    row = request("save", target=target)
    assert row["created"] and not request("save", target=target)["created"]
    item = row["item"]
    assert item["fen"] == fen and "explorer=1" in item["url"]
    folder = request("folder", name="Plans", description="Opening plans")["folder"]
    assert request("edit", id=item["id"], name="Key line", notes="Private text",
                   folders=[folder["id"]], ifEditedAt=item["editedAt"])["ok"]
    assert request("list", q="private", folder=folder["id"])["total"] == 1
    assert request("list", user=bob)["total"] == 0
    assert request("list", user=kid)["total"] == 0
    site.call(path, kid, json_body={"action": "remove", "ids": [item["id"]]}, status=404)
    site.call(path, kid, json_body={"action": "folder", "name": "Private"}, status=403)
    site.call(path, bob, json_body={"action": "edit", "id": item["id"], "name": "Changed",
                                    "notes": "", "folders": []}, status=409)
    assert request("deleteFolder", id=folder["id"])["ok"]
    assert request("list", folder="unfiled")["items"][0]["notes"] == "Private text"
    site.call(path, alice, json_body={"action": "remove", "ids": [item["id"]],
                                    "ifEditedAt": item["editedAt"]}, status=409)
    assert request("remove", ids=[item["id"]])["ok"]

    # Preserve a pre-existing owner and aggregate when another owner saves twice.
    game = {"kind": "game", "ref": "aBmT9012"}
    game_id = game["ref"]
    site.db.game5.insert_one({"_id": game_id, "s": 30, "bm": 1,
                              "xg": {"states": [{"variant": "xiangqi", "fen": fen}]}})
    site.db.bookmark.insert_one({"_id": game_id + bob, "g": game_id, "u": bob, "d": datetime.now(timezone.utc)})
    assert not request("save", user=bob, target=game)["created"]
    saved = request("save", target=game)["item"]
    assert not request("save", target=game)["created"]
    assert site.db.game5.find_one({"_id": game_id})["bm"] == 2
    assert request("edit", id=saved["id"], name="My game", notes="Private text", folders=[])["ok"]
    restricted = request("list", user=kid)
    assert restricted["total"] == 1 and restricted["folders"] == []
    assert not restricted["items"][0]["notes"] and not restricted["items"][0]["name"]
    assert request("list", user=kid, q="Private text")["total"] == 0
    assert request("lookup", user=kid, targets=[game])["items"] == restricted["items"]
    assert request("remove", user=bob, ids=[saved["id"]])["ok"]
    assert site.db.game5.find_one({"_id": game_id})["bm"] == 2
    assert request("remove", ids=[saved["id"]])["ok"]
    assert request("remove", ids=[saved["id"]])["ok"]
    assert site.db.game5.find_one({"_id": game_id})["bm"] == 1
    assert request("list")["total"] == 0 and request("list", user=bob)["total"] == 1

    headers, _ = site.login("shelfweb")
    body, response = site.call("/bookmarks", extra_headers=headers)
    assert b'id="bookmarks"' in body and "no-store" in response["Cache-Control"]
    site.call(f"/@/{bob}/bookmark", extra_headers=headers, status=404)
    xhr = {**headers, "X-Requested-With": "XMLHttpRequest", "Accept": "application/json"}
    assert site.json(path, extra_headers=xhr, json_body={"action": "list"})["total"] == 0
