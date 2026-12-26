"""Authenticated access to applicant documents using disposable local sessions."""

from datetime import datetime, timezone
from io import BytesIO
import secrets
import uuid

from PIL import Image


def browser(site, name, roles=()):
    user = site.user(name)
    if roles:
        site.db.user4.update_one({"_id": user}, {"$set": {"roles": list(roles), "totp": secrets.token_bytes(20)}})
    sid = secrets.token_hex(20)
    site.db.security.insert_one({"_id": sid, "user": user, "up": True, "date": datetime.now(timezone.utc)})
    return {"sessionId": sid, "Origin": f"http://127.0.0.1:{site.port}", "Accept": "text/html"}


def verify_title_documents(site):
    owner = browser(site, "titleowner")
    admin = browser(site, "titleadmin", ["ROLE_ADMIN"])
    reviewer = browser(site, "titlereviewer", ["ROLE_TITLE_REQUEST"])
    form = {"realName": "Title Tester", "title": "GM", "federationUrl": "https://example.org/player"}
    _, headers = site.call("/verify-title/form", form=form, extra_headers=owner, status=303)
    path = headers["Location"]
    ident = path.rsplit("/", 1)[-1]
    assert len(ident) >= 16
    image = path + "/image/idDocument"
    upload = "/upload/image/verify-title/" + ident + "?tag="
    boundary = uuid.uuid4().hex
    content_type = {"Content-Type": "multipart/form-data; boundary=" + boundary}

    def part(data):
        return ((f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="photo.jpg"\r\n'
                 'Content-Type: image/jpeg\r\n\r\n').encode() + data + f"\r\n--{boundary}--\r\n".encode())

    site.call(image, extra_headers=owner, status=404)
    site.call(upload + "idDocument", extra_headers={**owner, **content_type}, data=part(b"invalid"), status=400)
    for who in (admin, reviewer):
        site.call(upload + "idDocument", extra_headers={**who, **content_type}, data=part(b"invalid"), status=404)
        site.call(path, form=form, extra_headers=who, status=404)
        site.call(path + "/cancel", method="POST", extra_headers=who, status=404)
    source = BytesIO()
    exif = Image.Exif()
    exif[270] = "test-private-metadata"
    Image.new("RGB", (45, 23), "white").save(source, "JPEG", exif=exif)
    site.call(upload + "idDocument", extra_headers={**owner, **content_type}, data=part(source.getvalue()))
    webp = BytesIO()
    Image.new("RGB", (23, 45), "white").save(webp, "WEBP")
    site.call(upload + "selfie", extra_headers={**owner, **content_type}, data=part(webp.getvalue()))
    assert not site.db.picfit_image.find_one({"user": "titleowner"})
    page, _ = site.call(path, extra_headers=owner)
    assert image.encode() in page
    site.call(path, form=form, extra_headers=owner, status=303)
    review, _ = site.call(path, extra_headers=reviewer)
    assert image.encode() in review
    site.call(path, extra_headers=admin, status=404)
    site.call(image, extra_headers=admin, status=404)
    site.call(image, status=(401, 302, 303))
    for who in (owner, reviewer):
        data, headers = site.call(image, extra_headers=who)
        assert data.startswith(b"\xff\xd8") and b"test-private-metadata" not in data
        assert headers["Cache-Control"] == "private, no-store"
        assert headers["Content-Security-Policy"] == "sandbox"
        assert headers["X-Content-Type-Options"] == "nosniff"
        assert headers["Content-Type"] == "image/jpeg"
    site.call(path + "/cancel", method="POST", extra_headers=owner, status=303)
    site.call(image, extra_headers=reviewer, status=404)
    assert not site.db.title_request.find_one({"_id": ident})
    for i, refs in enumerate((None, [], ["title:old"], ["team:example", "title-request.selfie:old"],
                              ["draft:titleowner"], ["team:example"])):
        key = f"image{i:07}.jpg"
        if refs is not None:
            site.db.picfit_image.insert_one({"_id": key, "user": "titleowner", "refs": refs, "name": "photo.jpg",
                                             "size": 100, "createdAt": datetime.now(timezone.utc), "urls": []})
        location = f"/image-url/{key}?width=480"
        site.call(location, extra_headers=owner, status=404 if i < 4 else 200)
        if i == 4:
            site.call(location, extra_headers=admin, status=404)
    print("Title application, private image and editor lookups passed.")
