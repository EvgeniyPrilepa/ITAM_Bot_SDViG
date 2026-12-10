"""End-to-end tests, using an ephemeral loopback port and isolated SQLite database."""
from functools import partial
import base64
import hashlib
import hmac
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.error import HTTPError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen

from app import API, App, Handler, auth_telegram, Error


def checks(base):
    def req(path, method="GET", data=None, token="", status=200, raw=None):
        headers = {}
        if data is not None:
            raw = json.dumps(data).encode()
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = "Bearer " + token
        request = Request(base + API + path, data=raw, headers=headers, method=method)
        try:
            with urlopen(request, timeout=5) as response:
                assert response.status == status
                return json.load(response) if "json" in response.headers["Content-Type"] else response.read()
        except HTTPError as exc:
            assert exc.code == status, (method, path, status, exc.code, exc.read())
            return json.load(exc)

    with urlopen(base + "/local", timeout=5) as home:
        assert b"/app.js" in home.read()
    req("/members", status=401)
    student = req("/demo/session", "POST", {"role": "student"})["token"]
    admin = req("/demo/session", "POST", {"role": "admin"})["token"]
    req("/admin", token=student, status=403)
    assert len(req("/admin", token=admin)) == 17
    req("/community/posts", status=401)
    seed_posts = req("/community/posts", token=student)
    assert [p["id"] for p in seed_posts] == [
        "misis-vibe-mosprom", "misis-digital-leaders-2026", "itam-student-photo",
    ]
    assert [p["likes"] for p in seed_posts] == [8, 5, 10]
    relevant_posts = req("/community/posts?sort=relevance", token=student)
    assert [p["id"] for p in relevant_posts] == [
        "itam-student-photo", "misis-vibe-mosprom", "misis-digital-leaders-2026",
    ]
    post_path = "/community/posts/misis-digital-leaders-2026"
    assert len(req(post_path, token=student)["photos"]) == 4
    for _ in range(2):
        likes = req(post_path + "/like", "PUT", {"liked": True}, student)
        assert likes["likes"] == 6 and likes["liked"]
    assert not req(post_path, token=admin)["liked"]
    assert req(post_path + "/like", "PUT", {"liked": False}, student)["likes"] == 5
    req(post_path + "/comments", "POST", {"body": "   "}, student, 400)
    comments = req(post_path + "/comments", "POST", {"body": "Поздравляю!"}, student)
    assert comments["comment_count"] == 1
    assert req(post_path, token=admin)["comments"][0]["body"] == "Поздравляю!"
    boundary = "community-smoke-test"
    body = b""
    for field, value in {"competition":"Test Cup", "team":"Test Team", "result":"1-е место", "description":"Проверка публикации"}.items():
        body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"\r\n\r\n{value}\r\n").encode()
    file_part = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"photo.png\"\r\n"
                 "Content-Type: image/png\r\n\r\n").encode()
    png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWHQAAAAASUVORK5CYII=")
    ending = f"\r\n--{boundary}--\r\n".encode()
    headers = {"Authorization": "Bearer " + student, "Content-Type": f"multipart/form-data; boundary={boundary}"}
    for contents, status in [(b"<svg/>", 400), (png, 200)]:
        photos = file_part + contents + b"\r\n" + file_part + contents
        call = Request(base + API + "/community/posts", data=body + photos + ending, headers=headers, method="POST")
        try:
            with urlopen(call, timeout=5) as response:
                assert response.status == status
                post = json.load(response)
        except HTTPError as exc:
            assert exc.code == status == 400
    assert req("/community/posts", token=admin)[0]["id"] == post["id"]
    assert len(req(f"/community/posts/{post['id']}", token=admin)["photos"]) == 2
    with urlopen(base + post["photo_url"], timeout=5) as photo:
        assert photo.headers.get_content_type() == "image/png"
        assert photo.read() == png
    req("/members/recommendations", status=401)
    no_interests = req("/members/recommendations", token=admin)
    assert no_interests["state"] == "no_interests"
    original_profile = req("/me/profile", token=student)
    data = req("/members/recommendations", token=student)
    assert data["state"] == "ok"
    assert [p["id"] for p in data["items"]] == [106, 107, 103]
    assert data["items"][0]["common_interests"] == ["Python", "Дататоны"]
    assert abs(data["items"][0]["score"] - 2/3) < 1e-10
    assert {101,105}.isdisjoint(p["id"] for p in data["items"])
    req("/me/profile", "PATCH", {"communication_topics": [" ДИЗАЙН ", "дизайн"]}, student)
    data = req("/members/recommendations", token=student)
    assert [p["id"] for p in data["items"]] == [104]
    assert data["items"][0]["shared_count"] == 1
    req("/me/profile", "PATCH", {"communication_topics": ["Квантовый керлинг"]}, student)
    assert req("/members/recommendations", token=student)["state"] == "no_matches"
    req("/me/profile", "PATCH", {"communication_topics": original_profile["communication_topics"]}, student)
    assert req("/members?query=ml", token=student)[0]["display_name"] == "Алина"
    assert len(req("/members?looking_for=" + quote("Проекты") + "&can_help_with=" + quote("Аналитика"), token=student)) == 1
    assert req("/members/facets", token=student)["looking_for"]
    req("/members/105", token=student, status=404)
    req("/members/101", token=admin)
    req("/me/profile/visibility", "POST", {"public_profile": False}, student)
    req("/members/101", token=admin, status=404)
    req("/me/profile/visibility", "POST", {"public_profile": True}, student)
    people = req("/members", token=student)
    assert any(p["id"] == 101 for p in people)
    ev = req("/events", token=student)[0]
    eid = ev["id"]
    req(f"/occurrences/{eid}/plan", "PUT", None, student)
    assert any(e["id"] == eid and e["planned"] for e in req("/events", token=student))
    assert "BEGIN:VCALENDAR" in req(f"/events/{eid}/occurrences/{eid}/calendar", "POST", {}, student)["ics"]
    app = req(f"/events/{eid}/applications", "POST", {"note": "Приду"}, student)
    req(f"/events/{eid}/applications", "POST", {}, student, 409)
    req(f"/admin/applications/{app['id']}", "PATCH", {"status": "approved"}, admin)
    assert req("/me/applications", token=student)[0]["status"] == "approved"
    checkin = req("/admin/checkin", "POST", {"event": eid}, admin)
    req("/attendance/check-in", "POST", {"token": checkin["token"]}, student)
    req("/attendance/check-in", "POST", {"token": checkin["token"]}, student)
    assert len(req("/me/activity", token=student)["attended"]) == 1
    req(f"/admin/checkin/{eid}", "DELETE", None, admin)
    req("/attendance/check-in", "POST", {"token": checkin["token"]}, student, 400)
    mentor = req("/mentors", token=student)[0]
    req("/mentorship/requests", "POST", {"mentor_id": mentor["id"], "goal": "План проекта"}, student)
    assert len(req("/admin/mentors/requests", token=admin)) == 1
    item = req("/credit/achievements", "POST", {"id": "test-item", "version": 0, "data": {"title": "Диплом"}}, student)
    fid = req(f"/credit/records/{item['id']}/files?filename=diploma.pdf", "POST",
              token=student, raw=b"%PDF-1.7\nsynthetic")["id"]
    assert req(f"/credit/files/{fid}", token=student).startswith(b"%PDF-")
    req("/credit/achievements", "POST", {"id": "test-item", "version": 0, "data": {"title": "Устаревшая версия"}}, student, 409)
    req("/credit/achievements", "POST", {"id": "test-item", "version": 1, "submit": True,
         "data": {"title":"Диплом", "accepted_rules_version":"demo-1"}}, student)
    req(f"/admin/credit/{item['id']}", "PATCH", {"status": "approved"}, admin)
    course_id = req("/credit/catalog/course", token=student)[0]["id"]
    assert req("/credit/subjects", "POST", {"parent_id": item["id"], "course_id":course_id}, student)["subject_id"] == course_id
    req("/admin/awards", "POST", {"title":"Участник", "user_id": 101}, admin)
    assert len(req("/me/achievements", token=student)) == 1
    req("/me/privacy-requests", "POST", {"request_type":"Вопрос", "request_message":"Тестовый запрос"}, student)
    req("/me/feedback", "POST", {"feedback_type":"Обратная связь", "message":"Тест"}, student)
    assert len(req("/admin/privacy", token=admin)) == 2
    broadcast = req("/admin/broadcasts", "POST", {"title":"Демо", "message":"Проверка"}, admin)
    assert broadcast["recipient_count"] > 0
    req(f"/admin/broadcasts/{broadcast['id']}", "PATCH", {"status":"cancelled"}, admin)
    assert b"metric,value" in req("/admin/analytics/csv", token=admin)
    return student


def signed_login():
    token = "test-dummy-token"
    clock = 1760000000
    fields = {"auth_date": str(clock - 1), "query_id": "test", "user": '{"id":1942,"first_name":"Demo"}'}
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    signature = hmac.new(secret, "\n".join(f"{k}={v}" for k,v in sorted(fields.items())).encode(), hashlib.sha256).hexdigest()
    raw = urlencode({**fields,"hash":signature})
    assert auth_telegram(raw, token, clock)[0]["id"] == 1942
    for bad in (raw.replace("Demo","Other"), raw+"&query_id=duplicate"):
        try:
            auth_telegram(bad, token, clock)
        except Error as exc:
            assert exc.status == 401
        else:
            raise AssertionError("Invalid signing input was accepted")


def main():
    signed_login()
    with TemporaryDirectory() as temp:
        path = Path(temp) / "smoke.sqlite"
        app = App(path, True)
        with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, app=app)) as server:
            stream = Thread(target=server.serve_forever)
            stream.start()
            try:
                token = checks(f"http://127.0.0.1:{server.server_port}")
                with App(path, True).db() as db:
                    assert app.identity(db,"Bearer "+token)["id"] == 101
            finally:
                server.shutdown()
                stream.join()
    print("PASS: Telegram signature and HTTP scenarios including permissions, persistence and core workflows")


if __name__ == "__main__":
    main()
