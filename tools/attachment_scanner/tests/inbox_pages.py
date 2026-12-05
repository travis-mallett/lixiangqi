"""Authenticated pagination and video reads against the staged application and fixture database."""
import hashlib
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode


def verify_inbox_pages(site):
    owner, peer, outsider = [site.user(u) for u in ("pageowner", "pagereader", "pageguest")]
    group = "~" + "1" * 32
    global_room = "~" + "0" * 32
    direct = "/".join(sorted([owner, peer]))
    stamp = datetime(2035, 1, 1, tzinfo=timezone.utc)
    db = site.db
    preview = {"text": "group", "user": peer, "date": stamp, "read": False}
    db.msg_group.insert_one({"_id": group, "name": "Pagination", "admins": [owner], "users": [owner, peer],
                             "updatedAt": stamp, "previews": {owner: preview, peer: preview}})

    for kind, tid, path in (("direct", direct, peer), ("private", group, "group/" + group),
                            ("public", global_room, "group/" + global_room)):
        ids = [f"page-{kind}-{i:03}" for i in range(102)]
        rows = [{"_id": id_, "tid": tid, "text": id_, "user": peer, "date": stamp} for id_ in ids]
        if kind == "private":
            for row in rows:
                row["audience"] = [owner, peer]
        db.msg_msg.insert_many(rows)
        url = "/inbox/" + path + "?view=conversation"
        first = site.json(url, owner)
        assert set(first) == {"convo"}
        convo = first["convo"]
        assert [m["id"] for m in convo["msgs"]] == list(reversed(ids[2:]))
        next_page = urlencode({"before": convo["next"]["before"], "cursor": convo["next"]["id"]})
        older = site.json(url + "&" + next_page, owner)["convo"]
        assert [m["id"] for m in older["msgs"][:2]] == ids[1::-1]
        chat = peer if kind == "direct" else tid
        query = "/inbox/history/" + chat + "?around=" + ids[0]
        assert [m["id"] for m in site.json(query, owner)["msgs"]] == ids[:1]
        if kind == "direct":
            assert site.json(query, outsider)["msgs"] == []
        if kind == "private":
            site.call(query, outsider, status=404)

    # All ordinary contacts tie. A masked and a personal preview have newer
    # underlying activity, and the pinned public row has its own unrelated date.
    expected = {group}
    for i in range(56):
        name = site.user(f"pagecontact{i:02}")
        expected.add(name)
        preview = {"text": name, "user": name, "date": stamp, "read": False}
        tid = "/".join(sorted([owner, name]))
        thread = {"_id": tid, "users": sorted([owner, name]), "lastMsg": preview}
        if i in (0, 1):
            thread["lastMsg"] = {**preview, "date": stamp + timedelta(days=1)}
            if i == 0:
                thread.update(maskFor=owner, maskWith=preview)
            else:
                thread["preview"] = {owner: preview}
        db.msg_thread.insert_one(thread)
    db.msg_organization.insert_many([{"_id": f"{owner}/{chat}", "owner": owner, "chat": chat, "archive": 1}
                                     for chat in expected])
    folder = "pagefixture123456"
    db.msg_organization.insert_one({"_id": f"{owner}/folder/{folder}", "owner": owner, "folder": folder,
                                    "name": "Tied contacts", "chats": sorted(expected)})
    pages = [("/inbox", "contactsNext")] + [
        ("/inbox/settings/chats?" + urlencode({"scope": scope}), "next")
        for scope in ("unread", "archive", "folder/" + folder)]
    for path, field in pages:
        page = site.json(path, owner)
        ids = []
        for _ in range(3):
            for contact in page["contacts"]:
                user = contact["user"]
                id_ = user.get("id", user["name"].lower())
                if id_ != global_room:
                    ids.append(id_)
            cursor = page[field]
            if not cursor:
                break
            params = urlencode({"before": cursor["before"], "cursor": cursor["id"]})
            page = site.json(path + ("&" if "?" in path else "?") + params, owner)
        assert cursor is None and len(ids) == len(set(ids)) and set(ids) == expected, ids

    # Mongo's profiler counts actual byte-field fetches. The test database is disposable.
    handle = "fb" * 16
    parent = "page-direct-000"
    content = bytes(range(64))
    db.msg_msg.update_one({"_id": parent}, {"$set": {"attachments": [handle]}})
    db.ugc_attachment.insert_one({"_id": handle, "name": "clip.mp4", "state": "ready", "mime": "video/mp4",
                                  "policy": "ugc-1", "owner": peer, "audience": "msg/" + owner,
                                  "parent": parent, "size": len(content), "bytes": content,
                                  "digest": hashlib.sha256(content).hexdigest()})
    profile_filter = {"ns": db.name + ".ugc_attachment", "command.projection.bytes": True}
    db.command("profile", 2, filter=profile_filter)
    try:
        video = "/attachment/msg/item/" + handle
        for lo, hi in [(0, 7), (16, 31), (40, 49)]:
            data, headers = site.call(video, owner, status=206, extra_headers={"Range": f"bytes={lo}-{hi}"})
            assert data == content[lo:hi + 1] and headers["Content-Range"] == f"bytes {lo}-{hi}/{len(content)}"
        assert db["system.profile"].count_documents(profile_filter) == 1
        db.msg_msg.update_one({"_id": parent}, {"$addToSet": {"del": owner}})
        site.call(video, owner, status=404, extra_headers={"Range": "bytes=0-1"})
    finally:
        db.command("profile", 0, filter="unset")
