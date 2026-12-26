"""Exercise the real token form redirect, one-time display and authorization-code exchange."""

import base64
from datetime import datetime, timedelta, timezone
import hashlib
import json
import re
import secrets

from title_documents import browser


def verify_tokens(site):
    owner, password = site.login("tokenowner", kid=True)
    other = browser(site, "tokenobserver")
    index = "/account/oauth/token"
    create = index + "/create"
    form = {"description": "test personal", "scopes[0]": "team:read"}
    site.call(index, extra_headers=owner)
    for value in ("", "incorrect"):
        site.call("/account/kid?v=false", form={"passwd": value}, extra_headers=owner, status=400)
        site.call("/account/delete", form={"passwd": value, "username": "tokenowner", "understand": "true"},
                  extra_headers=owner, status=400)
    assert site.db.user4.find_one({"_id": "tokenowner"})["kid"]
    for path, data in [(create, None), (create, form), ("/account/passwd", {})]:
        _, response = site.call(path, form=data, extra_headers=owner, status=303)
        assert "/account/reauthenticate" in response["Location"]

    # Explicitly approving one action cannot approve a different form.
    site.call("/account/reauthenticate?returnTo=/account/passwd", form={"password": password},
              extra_headers=owner, status=303)
    _, response = site.call(create, form=form, extra_headers=owner, status=303)
    assert "/account/reauthenticate" in response["Location"]
    site.call("/account/reauthenticate?returnTo=" + create, form={"password": password},
              extra_headers=owner, status=303)
    site.call(create, extra_headers=owner)
    _, redirect = site.call(create, form=form, extra_headers=owner, status=303)
    assert redirect["Location"].endswith(index)
    cookies = [cookie.split(";", 1)[0] for cookie in redirect.get_all("Set-Cookie", [])]
    flash, = [cookie for cookie in cookies if cookie.startswith("PLAY_FLASH=")]
    _, retry = site.call(create, form=form, extra_headers=owner, status=303)
    assert "/account/reauthenticate" in retry["Location"]
    headers = {**owner, "Cookie": owner["Cookie"] + "; " + flash}
    foreign, _ = site.call(index, extra_headers={**other, "Cookie": other["Cookie"] + "; " + flash})
    assert b"test personal" not in foreign
    page, response = site.call(index, extra_headers=headers)
    assert "no-store" in response["Cache-Control"]
    plain, = re.findall(rb"<code>(lip_[^<]+)</code>", page)
    assert plain.decode() not in str(cookies)
    again, _ = site.call(index, extra_headers=headers)
    assert plain not in again and b"test personal" in again
    doc = site.db.oauth2_access_token.find_one({"_id": hashlib.sha256(plain).hexdigest()})
    assert doc["userId"] == "tokenowner" and "plain" not in doc and "expires" not in doc
    assert site.json("/api/token/test", data=plain, extra_headers={"Content-Type": "text/plain"})[
        plain.decode()]["userId"] == "tokenowner"

    code, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
    callback = "https://example.test/callback"
    site.db.oauth2_authorization.insert_one({
        "_id": hashlib.sha256(code.encode()).hexdigest(), "userId": "tokenowner", "clientId": "example",
        "scopes": ["team:read"], "redirectUri": callback, "expires": datetime.now(timezone.utc) + timedelta(minutes=2),
        "codeChallenge": base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("="),
    })
    payload = {"code": code, "code_verifier": verifier, "client_id": "example",
               "redirect_uri": callback, "grant_type": "authorization_code"}
    body, response = site.call("/api/token", form=payload)
    token = json.loads(body)
    assert "no-store" in response["Cache-Control"]
    assert token["token_type"] == "Bearer" and token["expires_in"] > 0
    digest = hashlib.sha256(token["access_token"].encode()).hexdigest()
    grant = site.db.oauth2_access_token.find_one({"_id": digest})
    assert grant["userId"] == "tokenowner" and "plain" not in grant and grant["expires"]
    site.call("/api/token", form=payload, status=400)
    print("Personal token display and PKCE exchange passed.")
