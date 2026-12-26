"""Exercise account closure and the scheduled cleanup using the loopback publication fixture."""

import argparse
from datetime import datetime, timedelta, timezone
import time

from publication_http import staged_site
from title_documents import browser


def verify(site):
    db = site.db
    db.traffic_state.insert_one({"_id": "schema", "version": 1})
    now = datetime.now(timezone.utc)
    moderator = browser(site, "deletionadmin", ["ROLE_GDPR_ERASE"])
    peer = site.user("erasetestpeer")
    targets = ("eraseplain", "eraseclock", "erasemark", "eraseexplicit")
    for user in targets:
        header, password = site.login(user)
        email = user + "@example.invalid"
        db.user4.update_one({"_id": user}, {"$set": {
            "email": email, "marks": ["engine"] if user in targets[2:] else [],
        }})
        if user == "eraseclock":
            db.playban.insert_one({"_id": user, "b": [{"date": now, "mins": 10}]})
        if user == "eraseexplicit":
            site.call(f"/mod/{user}/gdpr-erase", form={}, extra_headers=moderator, status=303)
        else:
            site.call("/account/delete", form={"username": user, "passwd": password, "understand": "true"},
                      extra_headers=header, status=303)
        row = db.user4.find_one({"_id": user})
        assert not row["enabled"] and row["delete"]["gdpr"] == (user == "eraseexplicit")
        assert not db.oauth2_access_token.count_documents({"userId": user})
        assert not db.security.count_documents({"user": user, "up": True})
        assert db.security.count_documents({"user": user})
        # A temporary play restriction still keeps the address during the seven-day wait.
        assert (row.get("email") == email) == (user != "eraseplain")
        db.note.insert_one({"from": peer, "to": user, "mod": True, "text": "fixture"})
        db.note.insert_one({"from": user, "to": peer, "mod": False, "text": "personal"})
        db.title_request.insert_one({"userId": user, "data": {"realName": "example"},
                                     "idDocument": {"at": now, "bytes": b"private"}})
        db.clas_invite.insert_one({"userId": user, "realName": "example"})
        db.clas_login.insert_one({"_id": user, "codes": [{"user": user}, {"user": peer}]})
        db.msg_organization.insert_one({"owner": user})
        db.msg_group.insert_one({"_id": user, "users": [user, peer], "admins": [user],
                                 "previews": {peer: {"user": user, "text": "copy"}}})
        tid = "/".join(sorted([user, peer]))
        db.msg_thread.insert_one({"_id": tid, "users": [user, peer],
                                  "lastMsg": {"user": user, "date": now, "text": "copy"}})
        db.msg_msg.insert_one({"_id": user, "tid": tid, "user": user, "text": "private",
                               "attachments": [user], "date": now})
        db.msg_msg.insert_one({"_id": "peer-" + user, "tid": tid, "user": peer, "text": "keep", "date": now})
        db.ugc_attachment.insert_many([
            {"_id": user, "owner": user, "state": "ready", "bytes": b"media"},
            {"_id": user + "-held", "owner": user, "hold": True, "bytes": b"hold"},
            {"_id": user + "-restricted", "owner": user, "state": "restricted", "bytes": b"restricted"},
        ])
    print("Verified three self-service closures and an explicit erasure, including immediate token revocation",
          flush=True)
    db.user4.update_many({"_id": {"$in": list(targets)}},
                         {"$set": {"delete.requested": now - timedelta(days=8)}})
    # Wait for the real scheduler's completion marker. No test-only execution path.
    deadline = time.monotonic() + 190
    while db.user4.count_documents({"_id": {"$in": list(targets)}, "deletedAt": {"$exists": True}}) < 4:
        if time.monotonic() >= deadline:
            raise TimeoutError("Account deletion did not finish")
        time.sleep(.4)
    for user in targets:
        retained = user == "erasemark"
        record = db.user4.find_one({"_id": user})
        assert ("email" in record) == retained and "prevEmail" not in record
        assert "delete" not in record
        assert bool(db.note.count_documents({"to": user, "mod": True})) == retained
        assert not db.note.count_documents({"from": user, "mod": False})
        assert bool(db.security.count_documents({"user": user})) == retained
        assert not db.title_request.count_documents({"userId": user})
        assert not db.clas_invite.count_documents({"userId": user})
        assert db.clas_login.find_one({"_id": user})["codes"] == [{"user": peer}]
        assert not db.msg_organization.count_documents({"owner": user})
        group = db.msg_group.find_one({"_id": user})
        assert group["admins"] == group["users"] == [peer] and group["previews"][peer]["text"] == ""
        thread = db.msg_thread.find_one({"users": user})
        assert thread["lastMsg"]["text"] == "" and thread["del"] == [user]
        message = db.msg_msg.find_one({"_id": user})
        assert message["deletedAt"] and not message["text"] and not message.get("attachments")
        assert db.msg_msg.find_one({"_id": "peer-" + user})["text"] == "keep"
        assert not db.ugc_attachment.count_documents({"_id": user})
        assert db.ugc_attachment.find_one({"_id": user + "-held"})["bytes"] == b"hold"
        assert db.ugc_attachment.find_one({"_id": user + "-restricted"})["bytes"] == b"restricted"
    assert db.user4.find_one({"_id": peer})["enabled"]
    assert db.oauth2_access_token.count_documents({"userId": peer}) == 1
    assert db.traffic_erasure.count_documents({}) == len(targets)
    print("Verified all four completed deletions, surviving peer data and protected records")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--java", default="java")
    parser.add_argument("--mongo-port", type=int, required=True)
    parser.add_argument("--redis-port", type=int, required=True)
    args = parser.parse_args()
    with staged_site(args.java, args.mongo_port, args.redis_port) as site:
        verify(site)
