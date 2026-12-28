"""Communication checks with real classroom, browser, OAuth and group state transitions."""

import hashlib
import secrets
import time
import uuid
from datetime import datetime, timezone

from title_documents import browser


def await_record(collection, selector):
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        record = collection.find_one(selector)
        if record:
            return record
        time.sleep(.05)
    raise AssertionError("Expected classroom or group transition did not arrive")


def verify_kid_mode(site):
    db = site.db
    teacher, child = "chessmentor", "classpupil"
    owner = browser(site, teacher, ["ROLE_TEACHER"])
    other = site.user("oldcontact")

    def kid_token(name):
        token = "lip_" + secrets.token_hex(24)
        alias = name + "-kids"
        site.tokens[alias] = token
        db.oauth2_access_token.insert_one({
            "_id": hashlib.sha256(token.encode()).hexdigest(), "userId": name,
            "scopes": ["kid:enable", "mobile:inbox", "mobile:notifications", "mobile:forum", "team:write", "msg:write"],
        })
        return alias

    _, created = site.call("/class/new", form={
        "name": "Classroom group", "teachers": teacher, "desc": "Private lesson", "hasTeam": "true",
    }, extra_headers=owner, status=303)
    path = created["Location"]
    cid = path.split("/")[-1]
    site.call(path + "/student/new", form={"create-username": child, "create-realName": "Learner"},
              extra_headers=owner, status=303)
    site.call(path + "/login", form={}, extra_headers=owner, status=303)
    code, = db.clas_login.find_one({"_id": cid})["codes"]
    _, login = site.call("/login/class", form={"code": code["code"]},
                         extra_headers={"Origin": owner["Origin"], "Accept": "text/html"}, status=303)
    assert login["Location"] == path and db.user4.find_one({"_id": child})["kid"]
    cookie, = [v.split(";", 1)[0] for v in login.get_all("Set-Cookie", []) if v.startswith(("lila2=", "__Host-lila2="))]
    student = {"Origin": owner["Origin"], "Cookie": cookie}
    await_record(db.team_member, {"_id": child + "@" + cid})
    assert b'name="canMsg"' not in site.call(path + "/edit", extra_headers=owner)[0]

    member = "clubfounder"
    member_web = browser(site, member)
    db.oauth2_access_token.update_one({"userId": member}, {"$addToSet": {"scopes": "mobile:notifications"}})
    scoped = kid_token(member)
    game = "kidgame1"
    db.chat.insert_one({"_id": game + "/w", "l": ["spectator Practice note"]})
    for endpoint in ("/inbox/public/global", f"/api/game/{game}/chat"):
        content, headers = site.call(endpoint)
        if endpoint.endswith("/chat"):
            assert b"Practice note" in content
        conditional = {"If-None-Match": headers.get("ETag", "*")}
        site.call(endpoint, scoped, extra_headers=conditional, status=403)
        site.call(endpoint, extra_headers={**student, **conditional}, status=403)
        site.call(endpoint, other)
    for endpoint, form in (
        ("/forum/game-analysis/form", None), ("/forum/game-analysis/new", {}),
        ("/forum/participants/Abcd1234", None), ("/diagnostic", {}),
        ("/forum/game-analysis/notes/new", {}), ("/forum/post/Abcd1234", {}),
        ("/forum/delete/Abcd1234", {}), ("/forum/game-analysis/react/Abcd1234/like/true", {}),
        ("/team/practice/join", {}),
    ):
        site.call(endpoint, form=form, extra_headers=student, status=404)
        site.call(endpoint, scoped, form, status=404)
    for endpoint in ("/team/new", "/team/practice/request/new"):
        for form in (None, {"message": "Team application"}):
            site.call(endpoint, form=form, extra_headers=student, status=404)
    assert db.team_member.count_documents({"user": child}) == 1
    assert db.team_request.count_documents({"user": child}) == 0

    def send(sender, recipient, text, status=200, headers=None):
        return site.call("/inbox/" + recipient, sender, {"text": text, "nonce": uuid.uuid4().hex},
                         status=status, extra_headers=headers)

    def add_preview(recipient, sender, text):
        notice = uuid.uuid4().hex[:8]
        db.notify.insert_one({
            "_id": notice, "notifies": recipient, "createdAt": datetime.now(timezone.utc), "read": False,
            "content": {"type": "privateMessage", "user": sender, "text": text},
        })
        return notice

    def preview(grant, notice):
        page = site.json("/api/mobile/notifications", grant)["pager"]["currentPageResults"]
        return next(row["content"]["text"] for row in page if row["id"] == notice)

    previous = add_preview(member, other, "Earlier note")

    # Both clients can request Kid Mode before the account is switched.
    def check_request_mode(endpoint, grant, headers):
        def view(extra):
            result = site.json(endpoint, grant, extra_headers={**headers, **extra})
            rows = result["pager"]["currentPageResults"]
            row = next(item for item in rows if item["id"] == previous)
            return row["content"]["text"], row["read"], result["unread"]

        text, read, unread = view({})
        assert text == "Earlier note" and not read
        assert view({"X-Lichess-KidMode": "true"}) == ("", read, unread)
        assert view({}) == (text, read, unread)

    check_request_mode("/api/mobile/notifications", member, {})
    check_request_mode("/notify", None, {**member_web, "X-Requested-With": "XMLHttpRequest"})
    assert preview(scoped, previous) == ""
    assert db.notify.find_one({"_id": previous})["content"]["text"] == "Earlier note"
    pupil_grant = kid_token(child)
    send(teacher, child, "First lesson")
    send(None, teacher, "Lesson reply", headers=student)
    send(pupil_grant, teacher, "Second reply")
    lesson = add_preview(child, teacher, "Classroom note")
    peer_note = add_preview(child, other, "Earlier note")
    assert preview(pupil_grant, lesson) == "Classroom note"
    assert preview(pupil_grant, peer_note) == ""
    history = site.json("/notify", extra_headers={**student, "X-Requested-With": "XMLHttpRequest"})
    texts = {row["id"]: row["content"].get("text") for row in history["pager"]["currentPageResults"]}
    assert texts[lesson] == "Classroom note" and texts[peer_note] == ""
    send(other, child, "Other sender", 400)
    send(None, other, "Other recipient", 400, student)
    create = "/inbox/groups/create"
    site.call(create, teacher, {"name": "Class", "members": child}, status=422)
    site.call(create, form={"name": "New room", "members": teacher}, extra_headers=student, status=422)
    site.call(create, scoped, {"name": "New room", "members": teacher}, status=403)
    group = site.json(create, member, {"name": "Practice", "members": f"{teacher},{other}"}, status=201)["id"]
    room = "/inbox/group/" + group
    site.call(room + "/manage", teacher, {"action": "add", "members": child}, status=422)
    note = site.json(room, other, {"text": "Practice tonight", "nonce": uuid.uuid4().hex})["msg"]
    send(member, other, "First question")
    send(other, member, "First response")
    send(scoped, other, "Scoped response", 403)
    before = db.msg_group.find_one({"_id": group})
    assert site.json("/api/account/kid/enable", scoped, {})["kid"]
    assert preview(member, previous) == ""
    assert db.notify.find_one({"_id": previous})["content"]["text"] == "Earlier note"
    send(member, other, "Another question", 400)
    send(other, member, "Another response", 400)
    site.call(room, member, status=404)
    site.call(room, member, {"text": "Test", "nonce": uuid.uuid4().hex}, status=404)
    after = await_record(db.msg_group, {"_id": group, "users": {"$ne": member}})
    assert after["admins"] == [teacher] and after["users"] == [teacher, other]
    assert after["suspended"][member]["soleAdmin"] and after["previews"] == before["previews"]
    assert not any(c["user"].get("group") for c in site.json("/inbox", member)["contacts"])
    assert site.json(room, teacher)["convo"]["msgs"][0]["id"] == note["id"]
    assert db.msg_msg.find_one({"_id": note["id"]})["audience"] == [other, member, teacher]
    site.call(room + "/manage", teacher, {"action": "add", "members": member}, status=422)

    applicant = site.user("applicant")
    site.call(room + "/manage", teacher, {"action": "linkOn"})
    site.call(room + "/manage", teacher, {"action": "approval", "value": "true"})
    invite = "/inbox/invite/" + group + "/" + site.json(room, teacher)["convo"]["inviteToken"]
    assert not site.json(invite, applicant, {})["joined"]
    assert site.json("/api/account/kid/enable", kid_token(applicant), {})["kid"]
    site.call(room + "/manage", teacher, {"action": "approve", "value": applicant}, status=422)
    site.call(invite, applicant, {}, status=404)
    pending = await_record(db.msg_group, {"_id": group, "requests": {"$ne": applicant}})
    assert pending["suspended"][applicant]["request"] == 0 and applicant not in pending["users"]

    _, location = site.call("/study", form={}, extra_headers=owner, status=303)
    chapter = location["Location"]
    assert b'"voiceChat":true' in site.call(chapter, extra_headers=owner)[0]
    db.user4.update_one({"_id": teacher}, {"$set": {"marks": ["troll"]}})
    assert b'"voiceChat":true' not in site.call(chapter, extra_headers=owner)[0]
    db.user4.update_one({"_id": teacher}, {"$set": {"marks": []}})
    assert b'"voiceChat":true' not in site.call(chapter, extra_headers={**owner, "X-Lichess-KidMode": "true"})[0]
    site.call(path + "/student/" + child + "/archive?v=true", form={}, extra_headers=owner, status=303)
    assert preview(pupil_grant, lesson) == ""
    send(teacher, child, "Later lesson", 400)
    send(None, teacher, "Later reply", 400, student)
    site.call(path + "/student/" + child + "/archive?v=false", form={}, extra_headers=owner, status=303)
    assert preview(pupil_grant, lesson) == "Classroom note"
    send(teacher, child, "Resumed lesson")
    send(pupil_grant, teacher, "Resumed reply")
