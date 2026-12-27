"""Check canonical article links and forum creation using local browser sessions."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import re
from urllib.parse import urlsplit

from title_documents import browser


def verify_blog_discussion(site):
    db = site.db
    owner = browser(site, "blogowner")
    reader = browser(site, "blogreader")
    moderator = browser(site, "blogmod", ["ROLE_MODERATE_BLOG"])
    kid, _ = site.login("blogkid", kid=True)
    guest = {"Origin": owner["Origin"]}
    post_id = "Blog001x"
    recorded = {"at": datetime.now(timezone.utc), "by": "blogowner"}
    db.ublog_post.insert_one({
        "_id": post_id, "blog": "user:blogowner", "created": recorded, "prismicId": "oldblog",
        "title": "preview", "intro": "First edition", "markdown": "Article text", "language": "en",
        "topics": [], "translations": [], "live": False, "discuss": True, "likes": 0, "views": 0,
    })
    redirect = f"/ublog/{post_id}/redirect"
    discuss = f"/ublog/{post_id}/discuss"
    article = f"/@/blogowner/blog/preview/{post_id}"
    wrong = f"/@/blogreader/blog/wrong/{post_id}"
    forum = f"/forum/community-blog-discussions/ublog-{post_id}"
    topic = {"ublogId": post_id}

    def location(path, headers, method="GET"):
        _, response = site.call(path, method=method, extra_headers=headers, status=303)
        return urlsplit(response["Location"]).path

    def update(**fields):
        db.ublog_post.update_one({"_id": post_id}, {"$set": fields})

    for viewer in (guest, reader):
        for path in (redirect, article, wrong, wrong + "/en", "/blog/oldblog/wrong"):
            _, headers = site.call(path, extra_headers=viewer, status=404)
            assert "Location" not in headers
    for viewer in (owner, moderator):
        assert location(redirect, viewer) == article
    for viewer in (guest, reader, owner, moderator):
        site.call(discuss, extra_headers=viewer, status=404)
        site.call(discuss, method="POST", extra_headers=viewer, status=401 if viewer is guest else 404)
    assert not db.f_topic.find_one(topic)

    update(live=True, lived=recorded, discuss=False)
    site.call(discuss, method="POST", extra_headers=reader, status=404)
    update(discuss=True)
    assert location(redirect, guest) == article
    for viewer in (guest, reader):
        assert location(discuss, viewer) == article
    site.call(discuss, method="POST", extra_headers=guest, status=401)
    site.call(discuss, method="POST", extra_headers={**reader, "Origin": "https://example.org"}, status=403)
    for method in ("GET", "POST"):
        site.call(discuss, method=method, extra_headers=kid, status=404)
    for field, value in (("title", "BOT"), ("marks", ["engine"])):
        db.user4.update_one({"_id": "blogreader"}, {"$set": {field: value}})
        site.call(discuss, method="POST", extra_headers=reader, status=403)
        db.user4.update_one({"_id": "blogreader"}, {"$unset": {field: ""}})
    assert not db.f_topic.find_one(topic)

    page, _ = site.call(article, extra_headers=reader)
    action = f'action="{discuss}"'.encode()
    form, = [tag for tag in re.findall(rb"<form\b[^>]*>", page) if action in tag]
    assert b'method="post"' in form

    with ThreadPoolExecutor(max_workers=2) as pool:
        requests = [pool.submit(location, discuss, viewer, "POST") for viewer in (reader, owner)]
        assert all(request.result() == forum for request in requests)
    assert location(discuss, guest) == forum
    assert location(discuss, reader, "POST") == forum
    thread, = list(db.f_topic.find(topic))
    comment, = list(db.f_post.find({"topicId": thread["_id"]}))
    assert thread["name"] == "preview" and article in comment["text"]
    page, _ = site.call(article, extra_headers=reader)
    assert f'href="{discuss}"'.encode() in page and action not in page

    # A previously published article can become a draft while its public thread still exists.
    update(live=False)
    for method in ("GET", "POST"):
        site.call(discuss, method=method, extra_headers=owner, status=404)
    site.call(redirect, extra_headers=reader, status=404)
    assert db.f_topic.count_documents(topic) == 1
