"""Verify form return destinations and the actions that precede them."""

from datetime import datetime, timezone

from title_documents import browser


def verify_return_paths(site):
    db = site.db
    now = datetime.now(timezone.utc)
    moderator = "pathmoderator"
    headers = browser(site, moderator, ["ROLE_MANAGE_TEAM", "ROLE_SEE_REPORT"])
    guest = {"Origin": headers["Origin"], "Accept": "text/html"}
    member = site.user("pathreader")
    team = "pathclub"
    request = f"{member}@{team}"
    db.team.insert_one({
        "_id": team, "name": "Practice Club", "description": "Practice", "nbMembers": 1,
        "enabled": True, "open": False, "createdAt": now, "createdBy": moderator, "chat": 0, "forum": 0,
    })
    db.team_request.insert_one({
        "_id": request, "team": team, "user": member, "message": "Join", "date": now, "declined": False,
    })

    def report(ident):
        db.report2.insert_one({
            "_id": ident, "user": member, "room": "other", "score": 10.0, "open": True,
            "atoms": [{"by": moderator, "reason": "other", "text": "Review", "score": 10.0, "at": now}],
        })
        return "/report/" + ident

    valid = "/local/path?x=1&filter=a%2Bb#review"
    targets = ("https://elsewhere.invalid", "//elsewhere.invalid", "/\\elsewhere.invalid",
               "/\t/elsewhere.invalid", "javascript:void(0)", valid)
    for index, target in enumerate(targets):
        _, blind = site.call("/run/toggle-blind-mode", form={"enable": "1", "redirect": target},
                             extra_headers=guest, status=303)
        assert blind["Location"] == (valid if target == valid else "/")
        assert any(value.startswith("mBzamRgfXgRBSnXB=1;") for value in blind.get_all("Set-Cookie", []))

        db.team_request.update_one({"_id": request}, {"$set": {"declined": False}})
        _, decision = site.call(f"/team/-/request/process/{request}", form={"process": "decline", "url": target},
                                extra_headers=headers, status=303)
        assert decision["Location"] == (valid if target == valid else f"/team/{team}")
        assert db.team_request.find_one({"_id": request})["declined"]

        ident = f"path{index:04d}"
        _, processed = site.call(report(ident) + "/process", form={"then": target},
                                 extra_headers=headers, status=303)
        assert processed["Location"] == (valid if target == valid else "/report/list")
        assert db.report2.find_one({"_id": ident, "open": False, "done.by": moderator})

    _, profile = site.call(report("pathuser") + "/xfiles", form={"then": "profile"},
                           extra_headers=headers, status=303)
    assert profile["Location"] == f"/@/{member}?mod"
