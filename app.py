"""Independent ITAM-inspired Mini App. Runs with the Python standard library."""
import argparse
import csv
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from functools import partial
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
from urllib.parse import parse_qs, parse_qsl, urlsplit

from recommendations import recommend
from import_capture import import_index
from public_catalog import (
    OPPORTUNITIES, import_club_covers, import_lms_banners, import_public_catalog,
    seed_demo_course_starts, sync_course_catalog,
)
from community import (
    MAX_PHOTOS, PHOTO_LIMIT, SEED as COMMUNITY_SEED, create_post, init_community,
    post_detail, post_summary, public_post, parse_submission, save_photos,
)

ROOT = Path(__file__).resolve().parent
API = "/community/api/v1"
LIMIT = 20 * 1024 * 1024
ADMIN = {
    "events": ("События", "title date venue category description status"),
    "archive": ("Архив", ""),
    "courses": ("Курсы", "title date venue description status"),
    "checkin": ("Чекин", ""),
    "applications": ("Заявки", ""),
    "onboarding": ("Онбординг", "title description status"),
    "analytics": ("Аналитика", ""),
    "attribution": ("Партнёры и оргструктура", "title category description"),
    "clubs": ("Клубы", "title description url"),
    "articles": ("Материалы", "title category description status"),
    "awards": ("Достижения", ""),
    "mentors": ("Менторство", "title category description status"),
    "coworking": ("Коворкинг", "title status venue description"),
    "broadcasts": ("Рассылки", ""),
    "privacy": ("Приватность и обратная связь", ""),
    "roles": ("Роли", ""),
    "credit": ("Перезачёт", ""),
}
PROFILE_KEYS = ("public_name", "username", "educational_group", "bio", "communication_topics",
                "looking_for", "can_help_with", "clubs", "is_alumni", "notifications_enabled")
LIST_KEYS = ("communication_topics", "looking_for", "can_help_with", "clubs")
STATUS = {
    "applications": {"pending", "approved", "rejected", "withdrawn"},
    "mentor_requests": {"pending", "approved", "rejected", "withdrawn"},
    "credit": {"draft", "review", "revision", "approved", "rejected", "finalized"},
    "privacy": {"pending", "resolved", "rejected"},
    "feedback": {"pending", "resolved", "rejected"},
    "broadcasts": {"queued", "cancelled"},
}
CREDIT_EDGES = {
    "review": {"revision", "approved", "rejected"}, "approved": {"finalized", "revision"},
    "rejected": {"revision"}, "finalized": {"revision"},
}


class Error(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def dump(data):
    return json.dumps(data, ensure_ascii=False)


def now():
    return datetime.now(timezone.utc).isoformat()


def short(value, limit=2000):
    return str(value or "").strip()[:limit]


def flag(body, key):
    value = body.get(key)
    if not isinstance(value, bool):
        raise Error(400, "Ожидается логическое поле " + key)
    return value


def positive(value):
    try:
        v = int(value)
        if v < 1:
            raise ValueError()
        return v
    except (ValueError, TypeError):
        raise Error(400, "Некорректный идентификатор")


def list_value(value):
    if isinstance(value, str):
        value = value.split(",")
    if not isinstance(value, list):
        return []
    return list(dict.fromkeys(short(x, 64) for x in value if isinstance(x, str) and x.strip()))[:20]


def valid_url(value):
    value = short(value, 500)
    parts = urlsplit(value)
    return value if parts.scheme in {"https", "http"} and parts.netloc and not parts.username else ""


def get_rec(db, kind, ident):
    row = db.execute("SELECT id,owner,data FROM records WHERE kind=? AND id=?", (kind, ident)).fetchone()
    if not row:
        raise Error(404, "Запись не найдена")
    return record(row)


def record(row):
    return {**json.loads(row["data"]), "id": row["id"], "owner": row["owner"]}


def records(db, kind, owner=None):
    if owner is None:
        rows = db.execute("SELECT id,owner,data FROM records WHERE kind=? ORDER BY id DESC", (kind,))
    else:
        rows = db.execute("SELECT id,owner,data FROM records WHERE kind=? AND owner=? ORDER BY id DESC", (kind, owner))
    return [record(row) for row in rows]


def add(db, kind, owner, data):
    ident = db.execute("INSERT INTO records(kind,owner,data) VALUES(?,?,?)",
                       (kind, owner, dump({"created_at": now(), **data}))).lastrowid
    return get_rec(db, kind, ident)


def update(db, kind, ident, fields):
    item = get_rec(db, kind, ident)
    item.update(fields)
    item.pop("id")
    item.pop("owner")
    db.execute("UPDATE records SET data=? WHERE id=? AND kind=?", (dump(item), ident, kind))
    return get_rec(db, kind, ident)


def row_user(db, ident):
    row = db.execute("SELECT * FROM users WHERE id=?", (ident,)).fetchone()
    if row is None:
        raise Error(404, "Пользователь не найден")
    return {"id": row["id"], "role": row["role"], "consent": bool(row["consent"]),
            "profile": json.loads(row["profile"]), "name": row["name"]}


def insert_user(db, ident, name, username="", role="student", visible=False, **fields):
    profile = {"public_name": name, "username": username, "educational_group": "", "bio": "",
               **{k: [] for k in LIST_KEYS}, "is_alumni": False, "public_profile": visible,
               "public_profile_decided": visible, "notifications_enabled": visible, **fields}
    db.execute("INSERT OR IGNORE INTO users VALUES(?,?,?,?,?)",
               (ident, name, role, int(visible), dump(profile)))


def seed_ai_agents_demo_event(db):
    seed = db.execute("INSERT OR IGNORE INTO settings VALUES('demo_ai_agents_2026_v1', '1')")
    if seed.rowcount == 0:
        return
    event = add(db, "events", 102, {
        "title": "Мастер-класс по ИИ-агентам",
        "venue": "Б-734",
        "category": "Мастер-класс",
        "date": "2026-12-14T18:00:00+03:00",
        "description": "Никита Беловашин и Максим Хандусь разберут, как устроены ИИ-агенты. На практической части участники настроят агента и проверят его на тестовом проекте.",
        "status": "published",
        "participation_policy": "registration",
        "registration_open": True,
        "source_url": "https://t.me/itatmisis/1890",
    })
    set_link(db, "plan", 101, event["id"], True)


def seed_demo_schedule(db):
    seed = db.execute("INSERT OR IGNORE INTO settings VALUES('demo_courses_dec15_v1', '1')")
    if not seed.rowcount:
        return
    for event in records(db, "events", 102):
        if event["title"] == "Мастер-класс по ИИ-агентам" and not event.get("cover_image_url"):
            update(db, "events", event["id"], {"cover_image_url": "/ai-agents.webp"})
        elif event["title"] == "Как устроен дататон" and event["venue"] == "Коворкинг, аудитория 204":
            set_link(db, "plan", 101, event["id"], False)
    hackathon = add(db, "events", 102, {
        "title": "Хакатон ITAM.Courses",
        "date": "2026-12-15T16:15:00+03:00",
        "venue": "Б-1",
        "category": "Хакатон",
        "description": "Для участия в хакатоне нужна регистрация.",
        "status": "published",
        "participation_policy": "registration",
        "registration_open": True,
    })
    set_link(db, "plan", 101, hackathon["id"], True)


def seed_demo_afisha(db):
    if not db.execute("INSERT OR IGNORE INTO settings VALUES('demo_afisha_dec15_v1','1')").rowcount:
        return
    for event in records(db, "events", 102):
        if event.get("title") == "Хакатон ITAM.Courses" and event.get("date", "").startswith("2026-12-15"):
            update(db, "events", event["id"], {
                "category": "Соревнование", "poster_order": 1,
                "poster_days": "9·15", "poster_place": "Очно-Онлайн",
                "description": "Соревнование проходит 9 и 15 декабря очно и онлайн. Для участия нужна регистрация.",
            })
            break


def seed_afisha_examples(db):
    if not db.execute("INSERT OR IGNORE INTO settings VALUES('afisha_examples_v2','1')").rowcount:
        return
    examples = [
        ("Хакатон Евгения", 9, "19:00", "Б-1135", "Хакатон клуб"),
        ("Дизайн митап 1", 10, "04:43", "Онлайн", "Дизайн клуб"),
        ("Фестиваль ИКН", 7, "19:00", "Актовый зал Б", "ITAM"),
        ("Дизайн митап 2", 11, "05:53", "Онлайн", "Дизайн клуб"),
        ("Авиахак", 9, "19:00", "Б-1135", None),
        ("Лекция в Сбере", 10, "04:43", "Онлайн", None),
        ("Хакатон Мостех", 7, "19:00", "Актовый зал Б", None),
        ("Дизайн митап 2", 11, "05:53", "Онлайн", None),
    ]
    existing = records(db, "events", 102)
    for order, (title, day, time, venue, club) in enumerate(examples, -8):
        origin = "internal" if club else "external"
        date = f"2026-12-{day:02d}T{time}:00+03:00"
        data = dict(title=title, date=date, venue=venue, club_name=club, activity_origin=origin,
                    category=club or "Внешнее мероприятие", poster_order=order, status="published",
                    afisha_example=True, description=f"{club or 'Внешнее мероприятие'} · {day} декабря, {time} · {venue}")
        match = next((e for e in existing if e.get("title")==title and e.get("date")==date
                      and e.get("activity_origin")==origin), None)
        if match:
            update(db, "events", match["id"], data)
        else:
            add(db, "events", 102, data)


def retire_demo_lecture(db):
    if not db.execute("INSERT OR IGNORE INTO settings VALUES('demo_retire_lecture_v1','1')").rowcount:
        return
    for event in records(db, "events", 102):
        if (event.get("poster_order") == 2 and event.get("title") == "Общаемся с Батюшкой"
                and event.get("date") == "2026-12-15T19:00:00+03:00"):
            update(db, "events", event["id"], {"status": "archived"})


def init_db(db, demo):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,role TEXT,consent INTEGER,profile TEXT);
        CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),expires INTEGER);
        CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,owner INTEGER,data TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS records_kind_owner ON records(kind,owner);
        CREATE TABLE IF NOT EXISTS links(kind TEXT,owner INTEGER, target TEXT,stamp TEXT,
            PRIMARY KEY(kind,owner,target));
        CREATE TABLE IF NOT EXISTS checkins(token_hash TEXT PRIMARY KEY,event INTEGER,expires INTEGER,active INTEGER);
        CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,record_id INTEGER,filename TEXT,mime TEXT,body BLOB);
        CREATE TABLE IF NOT EXISTS broadcast_deliveries(
            broadcast INTEGER NOT NULL,user_id INTEGER NOT NULL,state TEXT NOT NULL,updated INTEGER NOT NULL,
            PRIMARY KEY(broadcast,user_id));
    """)
    init_community(db)
    mode = db.execute("SELECT value FROM settings WHERE key='mode'").fetchone()
    expect = "demo" if demo else "live"
    if mode and mode["value"] != expect:
        raise ValueError("Для демо и реального режима нужны раздельные базы")
    if mode:
        if demo:
            seed_ai_agents_demo_event(db)
        return
    db.execute("INSERT INTO settings VALUES('mode',?)", (expect,))
    if not demo:
        return
    insert_user(db, 101, "Евгений", visible=True, educational_group="БИВТ-26-1",
                communication_topics=["Python", "Дататоны"], looking_for=["Учёба", "Проекты"],
                can_help_with=["Python"], clubs=["AI Knowledge Club"])
    insert_user(db, 102, "Организатор", role="admin", visible=True)
    insert_user(db, 103, "Алина", visible=True, educational_group="БПИ-26-2",
                bio="Собираю небольшие ML-проекты и люблю обсуждать датавиз.",
                communication_topics=["ML", "Python"], looking_for=["Проекты"],
                can_help_with=["Аналитика"], clubs=["AI Knowledge Club"])
    insert_user(db, 104, "Михаил", visible=True, educational_group="БПМ-25-3",
                bio="Могу разобрать прототип и помочь с макетом.",
                communication_topics=["UX", "Дизайн"], looking_for=["Общение"],
                can_help_with=["Дизайн"], clubs=["Design Club"])
    insert_user(db, 105, "Закрытая анкета", bio="Скрытая запись для проверки приватности",
                communication_topics=["Python", "Дататоны"])
    insert_user(db, 106, "Артём", visible=True, educational_group="БИВТ-25-3",
                bio="Люблю собирать проекты на дататонах.",
                communication_topics=["Python 3", "Datathon", "Аналитика"])
    insert_user(db, 107, "Лера", visible=True, educational_group="БПМ-26-2",
                bio="Ищу команду для соревнований по данным.",
                communication_topics=["Дататон"])
    for title, venue, category, days, desc in [
        ("Как устроен дататон", "Коворкинг, аудитория 204", "Встреча", 2, "Разберём кейс от постановки задачи до защиты."),
        ("Введение в дизайн интерфейсов", "Онлайн", "Практикум", 5, "Принеси один экран проекта для совместного разбора."),
        ("ITAM Build Night", "Коворкинг ITAM", "Хакатон", 9, "Вечер открытых проектов. Можно прийти со своей идеей."),
    ]:
        event = add(db, "events", 102, {"title": title, "venue": venue, "category": category,
                                       "date": (datetime.now(timezone.utc) + timedelta(days=days)).isoformat(),
                                       "description": desc, "status": "published"})
        if days == 2:
            set_link(db, "plan", 101, event["id"], True)
    for club, desc in [("AI Knowledge Club", "ML, данные и разбор статей."),
                       ("Design Club", "Интерфейсы, дизайн и студенческие проекты.")]:
        add(db, "clubs", 102, {"title": club, "description": desc})
    add(db, "courses", 102, {"title": "Python для проектов", "description": "Практический курс по Python.",
                            "date": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
                            "venue": "Онлайн", "status": "published"})
    add(db, "articles", 102, {"title": "Как присоединиться к ITAM", "category": "Гид",
                             "description": "Выбери клуб по интересам, заполни профиль и приходи на открытую встречу.",
                             "status": "published"})
    add(db, "mentors", 102, {"title": "Мария", "category": "Data Science",
                            "description": "Помогаю с первыми ML-проектами и портфолио.", "status": "published"})
    add(db, "coworking", 102, {"title": "Коворкинг ITAM", "venue": "Аудитория 204", "status": "Открыт",
                              "description": "Место для совместной работы участников клуба."})
    add(db, "onboarding", 102, {"title": "Открой профиль", "description": "Добавь группу и темы для общения.",
                               "status": "published"})
    add(db, "onboarding", 102, {"title": "Добавь встречу в планы", "description": "Подбери событие в афише.",
                               "status": "published"})
    seed_ai_agents_demo_event(db)


def telegram_identity(raw, token):
    try:
        if not isinstance(raw, str) or not raw or len(raw) > 16000:
            raise ValueError()
        pairs = parse_qsl(raw, keep_blank_values=True, max_num_fields=50)
        data = dict(pairs)
        if len(pairs) != len(data):
            raise ValueError()
        proof = data.pop("hash")
        check = "\n".join(f"{key}={value}" for key, value in sorted(data.items()))
        secret = hmac.digest(b"WebAppData", token.encode(), "sha256")
        expected = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
        if not re.fullmatch(r"[a-f0-9]{64}", proof) or not hmac.compare_digest(proof, expected):
            raise ValueError()
        stamp = int(data["auth_date"])
        if not -30 <= time.time() - stamp <= 600:
            raise ValueError()
        user = json.loads(data["user"])
        ident = user["id"]
        if type(ident) is not int or not 0 < ident < 2**52:
            raise ValueError()
    except (ValueError, KeyError, TypeError):
        raise Error(401, "Откройте миниапку заново из Telegram") from None
    return user, proof, stamp


def telegram_photo(value):
    if not isinstance(value, str) or len(value) > 2048:
        return ""
    try:
        url = urlsplit(value)
        host = url.hostname or ""
        if url.scheme == "https" and not url.username and (
            host == "t.me" or host == "telegram.org" or host.endswith(".telegram.org")
            or host.endswith(".telegram-cdn.org")
        ):
            return value
    except ValueError:
        pass
    return ""


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def session(db, ident):
    token = secrets.token_urlsafe(32)
    current = int(time.time())
    db.execute("DELETE FROM sessions WHERE expires<=?", (current,))
    db.execute("INSERT INTO sessions VALUES(?,?,?)", (token_hash(token), ident, current + 43200))
    return token


def published(db, kind):
    return [x for x in records(db, kind) if x.get("status", "published") == "published"]


def visible_members(db):
    result = []
    for row in db.execute("SELECT id,consent,profile FROM users ORDER BY id"):
        p = json.loads(row["profile"])
        if not row["consent"] or not p.get("public_profile"):
            continue
        result.append({**{k: p.get(k) for k in PROFILE_KEYS if k not in {"is_alumni", "notifications_enabled"}},
                       "id": row["id"], "user_id": row["id"], "display_name": p["public_name"]})
    return result


def profile_facets(items):
    return {field: [{"key": tag, "label": tag, "count": n}
                    for tag, n in sorted(Counter(v for p in items for v in p[field]).items())]
            for field in ("looking_for", "can_help_with")}


def member_search(items, query):
    needle = query.get("query", "").strip().casefold()
    looking = query.get("looking_for", "")
    helping = query.get("can_help_with", "")
    out = []
    for p in items:
        searchable = [p["display_name"], p["educational_group"], *p["clubs"], *p["communication_topics"]]
        if needle and not any(needle in x.casefold() for x in searchable):
            continue
        if looking and looking not in p["looking_for"]:
            continue
        if helping and helping not in p["can_help_with"]:
            continue
        out.append(p)
    return out


def require_owned(item, user):
    if item["owner"] != user["id"] and user["role"] != "admin":
        raise Error(404, "Запись не найдена")


def check_event(db, value):
    item = get_rec(db, "events", positive(value))
    if item["status"] != "published":
        raise Error(404, "Событие недоступно")
    return item


def set_link(db, kind, owner, target, enabled):
    if enabled:
        db.execute("INSERT OR IGNORE INTO links VALUES(?,?,?,?)", (kind, owner, str(target), now()))
    else:
        db.execute("DELETE FROM links WHERE kind=? AND owner=? AND target=?", (kind, owner, str(target)))
    return {"active": enabled}


def links(db, kind, owner):
    return [row["target"] for row in db.execute("SELECT target FROM links WHERE kind=? AND owner=?", (kind, owner))]


def event_feed(db, owner):
    active = set(links(db, "plan", owner))
    return [{**e, "planned": str(e["id"]) in active} for e in published(db, "events")]


def start_application(db, user, event_id, body, team=False):
    ev = check_event(db, event_id)
    matches = [r for r in records(db, "applications", user["id"])
               if r["event_id"] == ev["id"] and r["status"] != "withdrawn"]
    if matches:
        raise Error(409, "Активная заявка уже существует")
    title = short(body.get("name"), 100) if team else ""
    if team and not title:
        raise Error(400, "Укажите название команды")
    return add(db, "applications", user["id"], {"event_id": ev["id"], "title": ev["title"],
               "team": title, "note": short(body.get("note")), "status": "pending"})


def iso_event_date(text):
    text = short(text, 80)
    if text:
        try:
            datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            raise Error(400, "Укажите корректные дату и время")
    return text


def admin_fields(kind, body, current=None):
    fields = ADMIN[kind][1].split()
    data = {field: short(body[field]) for field in fields if field in body}
    if "url" in data:
        data["url"] = valid_url(data["url"])
    if "date" in data:
        data["date"] = iso_event_date(data["date"])
    if "title" in fields and not data.get("title", (current or {}).get("title")):
        raise Error(400, "Укажите название")
    if kind in {"events", "courses", "onboarding", "articles", "mentors"}:
        data.setdefault("status", (current or {}).get("status", "draft"))
        if data["status"] not in {"draft", "published", "archived"}:
            raise Error(400, "Неизвестный статус публикации")
    return data


TOPICS = ["Хакатоны", "Проекты", "ML", "Веб", "Гайды", "Python", "Дизайн"]


def seed_articles(db):
    examples = [
        (103, "Почему модель ошибалась на новых участниках", "ML,Python", 12,
         "На первой проверке мы случайно разделили строки, хотя у каждого участника было несколько записей. Модель узнавала знакомых людей.\n\nМы сгруппировали строки по ID участника и повторили проверку с GroupKFold. Теперь все записи одного человека попадали в одну часть выборки.\n\nДля самопроверки сравните множества ID в обучении и валидации. Их пересечение должно быть пустым.",
         "https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.GroupKFold.html"),
        (106, "Первый хакатон. Как мы собрали демо за выходные", "Хакатоны,Проекты", 23,
         "В пятницу мы нарисовали три экрана и выбрали один сценарий для жюри. Пользователь загружает таблицу, выбирает столбец и получает график.\n\nУтром в субботу фронтенд уже работал на тестовом JSON. К вечеру подключили расчёты и прогнали сценарий на чужом файле. Так мы обнаружили, что разделителем бывает точка с запятой.\n\nНа защиту взяли два примера и короткую запись демо.", ""),
        (104, "Как проверить форму на маленьком экране", "Гайды,Веб,Дизайн", 7,
         "Откройте форму при ширине 360 пикселей и введите в название проекта длинную ссылку. Проверьте переносы и доступность кнопки отправки.\n\nЗатем откройте клавиатуру на телефоне. Если поле скрыто, проверьте высоту контейнера и прокрутку внутри диалога.", ""),
    ]
    for hours, (author, title, topics, likes, text, url) in enumerate(examples, 1):
        stamp = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
        add(db, "lab_articles", author, dict(team=title, description=text, topics=topics.split(","),
            demo_likes=likes, source_url=url, status="published", photos=[], created_at=stamp))


def article_request(db, user, method, parts, query, body, content_type, raw):
    uid = user["id"]
    admin = user["role"] == "admin"
    kind = "lab_articles"
    people = {person["id"]: person for person in visible_members(db)}

    def present(item, detail=False):
        result = post_detail(db, item, uid, row_user) if detail else public_post(db, item, uid)
        person = people.get(item["owner"])
        result["author"] = person["display_name"] if person else "Участник ITAM"
        result["profile"] = {key: person.get(key) for key in
            ("educational_group", "bio", "communication_topics", "can_help_with", "clubs")} if person else None
        if item["status"] == "published":
            result.pop("note", None)
        return result

    if not parts and method == "GET":
        tab = query.get("tab", "new")
        items = records(db, kind)
        if tab == "mine":
            items = [item for item in items if item["owner"] == uid]
        elif tab == "review":
            if not admin:
                raise Error(403, "Требуется роль организатора")
            items = [item for item in items if item["status"] == "review"]
        else:
            items = [item for item in items if item["status"] == "published"]
            if tab == "best":
                cutoff = datetime.now(timezone.utc) - timedelta(days=7)
                items = [item for item in items if datetime.fromisoformat(item["created_at"]) >= cutoff]
        topic = query.get("topic")
        posts = [present(item) for item in items if not topic or topic in item["topics"]]
        posts.sort(key=lambda post: post["created_at"], reverse=True)
        if tab == "best":
            posts.sort(key=lambda post: post["likes"], reverse=True)
        return {"posts": posts, "topics": TOPICS}

    item = None
    if parts:
        if not re.fullmatch(r"[1-9][0-9]{0,17}", parts[0]):
            raise Error(404, "Статья не найдена")
        item = get_rec(db, kind, int(parts[0]))
        if item["status"] != "published" and item["owner"] != uid and not (admin and item["status"] == "review"):
            raise Error(404, "Статья не найдена")
        if len(parts) == 1 and method == "GET":
            return present(item, True)

    if len(parts) <= 1 and method == "POST":
        if item and (item["owner"] != uid or item["status"] not in ("draft", "revision")):
            raise Error(409, "Статья уже отправлена")
        fields, images = parse_submission(content_type, raw, Error, article=True)
        status = fields.pop("action", "")
        topics = list_value(fields.get("topics"))
        if status not in ("draft", "review") or not topics or not set(topics) <= set(TOPICS):
            raise Error(400, "Выберите тему и действие")
        url = fields.get("source_url", "")
        if url and (not valid_url(url) or not url.startswith("https://")):
            raise Error(400, "Укажите ссылку с https://")
        photos = save_photos(db, images) if images else (item or {}).get("photos", [])
        fields.update(status=status, topics=topics, photos=photos)
        if item:
            return present(update(db, kind, item["id"], fields))
        return present(add(db, kind, uid, fields))

    if parts[1:] == ["moderate"] and method == "POST":
        if not admin:
            raise Error(403, "Требуется роль организатора")
        if item["status"] != "review":
            raise Error(409, "Статья уже рассмотрена")
        status = body.get("status")
        note = short(body.get("note"), 1000)
        if status not in ("published", "revision") or (status == "revision" and not note):
            raise Error(400, "Укажите, что нужно исправить")
        fields = {"status": status, "note": note if status == "revision" else ""}
        if status == "published":
            fields["created_at"] = now()
        return present(update(db, kind, item["id"], fields))

    if item and item["status"] == "published":
        if parts[1:] == ["like"] and method == "PUT" and isinstance(body.get("liked"), bool):
            if body["liked"]:
                db.execute("INSERT OR IGNORE INTO community_likes VALUES(?,?)", (parts[0], uid))
            else:
                db.execute("DELETE FROM community_likes WHERE post_id=? AND user_id=?", (parts[0], uid))
            return post_summary(db, item, uid)
        def check_comment(cid):
            if (type(cid) is not int or not 0 < cid < 2**63 or not db.execute(
                    "SELECT 1 FROM community_comments WHERE id=? AND post_id=?", (cid, parts[0])).fetchone()):
                raise Error(404, "Комментарий не найден")

        if (len(parts) == 4 and parts[1] == "comments" and parts[3] == "like"
                and method == "PUT" and re.fullmatch(r"[1-9][0-9]{0,17}", parts[2])):
            cid = int(parts[2])
            check_comment(cid)
            liked = body.get("liked")
            if not isinstance(liked, bool):
                raise Error(400, "Укажите состояние лайка")
            if liked:
                db.execute("INSERT OR IGNORE INTO community_comment_likes VALUES(?,?)", (cid, uid))
            else:
                db.execute("DELETE FROM community_comment_likes WHERE comment_id=? AND user_id=?", (cid, uid))
            count = db.execute("SELECT COUNT(*) FROM community_comment_likes WHERE comment_id=?", (cid,)).fetchone()[0]
            return {"liked": liked, "likes": count}
        if parts[1:] == ["comments"] and method == "POST":
            text = body.get("body")
            if not isinstance(text, str) or not 1 <= len(text.strip()) <= 1000:
                raise Error(400, "Введите от 1 до 1000 символов")
            parent = body.get("parent_id")
            if parent is not None:
                check_comment(parent)
            db.execute("INSERT INTO community_comments(post_id,user_id,body,created_at,parent_id) VALUES(?,?,?,?,?)",
                       (parts[0], uid, text.strip(), now(), parent))
            return present(item, True)
    raise Error(404, "Действие недоступно")



def import_bundled_knowledge(db):
    directory = ROOT / "bundled_catalog"
    indices = {section: directory / section / "index.json" for section in ("mentors", "knowledge")}
    if not all(index.is_file() for index in indices.values()):
        return {}
    applied = db.execute("INSERT OR IGNORE INTO settings VALUES ('bundled_knowledge_20261213', '1')")
    if not applied.rowcount:
        return {}
    counts = {section: import_index(db, index, section, add, records, update)
              for section, index in indices.items()}
    seed_articles = {f"itam-project-{slug}": (title, description)
                     for slug, title, description, _ in OPPORTUNITIES}
    for item in published(db, "articles"):
        if (item.get("title"), item.get("description")) == seed_articles.get(item.get("slug")):
            update(db, "articles", item["id"], {"status": "archived"})
    return counts


class App:
    def __init__(self, path, demo, telegram_token=''):
        self.path = path
        self.demo = demo
        self.telegram_token = telegram_token
        with self.db() as db:
            init_db(db, demo)
            if demo:
                seed_demo_schedule(db)
                seed_demo_afisha(db)
                retire_demo_lecture(db)
                seed_afisha_examples(db)
            if demo and not records(db, "lab_articles"):
                seed_articles(db)
            if telegram_token:
                db.execute("CREATE TABLE IF NOT EXISTS telegram_proofs(proof TEXT PRIMARY KEY, expires INTEGER NOT NULL)")
            import_public_catalog(db, add, records, update, demo)
            sync_course_catalog(db, add, records, update, demo)
            if demo:
                import_bundled_knowledge(db)
                seed_demo_course_starts(db, published(db, "courses"), update)
            import_club_covers(db, published(db, "clubs"), update)
            import_lms_banners(db)

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    def identity(self, db, header):
        token = header.removeprefix("Bearer ") if header.startswith("Bearer ") else ""
        row = db.execute("SELECT user_id FROM sessions WHERE token_hash=? AND expires>?",
                         (token_hash(token), int(time.time()))).fetchone() if token else None
        if not row:
            raise Error(401, "Сначала войдите")
        return row_user(db, row["user_id"])

    def dispatch(self, db, method, path, query, body, auth, raw=None, content_type=""):
        bits = [x for x in path.split("/") if x]
        key = "/".join(bits)
        if key == "config" and method == "GET":
            return {"demo": self.demo, "telegram": True} if self.telegram_token else {"demo": self.demo}
        if key == "demo/session" and method == "POST" and self.demo:
            ident = 102 if body.get("role") == "admin" else 101
            return {"token": session(db, ident), "user": row_user(db, ident)}
        if key == "auth/telegram" and method == "POST" and self.telegram_token:
            tg, proof, stamp = telegram_identity(body.get("init_data"), self.telegram_token)
            ident = tg["id"]
            name = short(" ".join(short(tg.get(field), 100) for field in ("first_name", "last_name")).strip(), 100)
            username = short(tg.get("username"), 40)
            db.execute("BEGIN IMMEDIATE")
            db.execute("DELETE FROM telegram_proofs WHERE expires < ?", (int(time.time()),))
            if not db.execute("INSERT OR IGNORE INTO telegram_proofs VALUES(?,?)", (proof, stamp + 600)).rowcount:
                raise Error(409, "Откройте миниапку заново из Telegram")
            insert_user(db, ident, name or "Участник ITAM", username)
            user = row_user(db, ident)
            profile = user["profile"]
            profile.update(username=username, telegram_photo=telegram_photo(tg.get("photo_url")))
            db.execute("UPDATE users SET profile=? WHERE id=?", (dump(profile), ident))
            return {"token": session(db, ident), "user": row_user(db, ident)}
        user = self.identity(db, auth)
        uid = user["id"]
        if method != "GET":
            db.execute("BEGIN IMMEDIATE")
        if key == "auth/me" and method == "GET":
            return user
        if key == "me/personal-data-consent" and method == "POST":
            db.execute("UPDATE users SET consent=? WHERE id=?", (flag(body, "accepted"), uid))
            return row_user(db, uid)
        if not user["consent"]:
            raise Error(403, "Для продолжения подтвердите согласие в профиле")
        if bits[:2] == ["community", "articles"]:
            return article_request(db, user, method, bits[2:], query, body, content_type, raw)
        if key == "community/posts" and method == "GET":
            posts = records(db, "community_posts")
            if self.demo:
                posts.extend(COMMUNITY_SEED)
            posts.sort(key=lambda post: datetime.fromisoformat(post["created_at"]), reverse=True)
            if query.get("sort") != "relevance":
                return [public_post(db, post, uid) for post in posts[:30]]
            summaries = [public_post(db, post, uid) for post in posts]
            summaries.sort(key=lambda post: post["likes"] + post["comment_count"], reverse=True)
            return summaries[:30]
        if key == "community/posts" and method == "POST":
            post = create_post(db, add, user, content_type, raw, Error)
            return public_post(db, post, uid)
        if bits[:2] == ["community", "posts"] and 3 <= len(bits) <= 4:
            post_id = bits[2]
            if re.fullmatch(r"[1-9][0-9]{0,17}", post_id):
                post = get_rec(db, "community_posts", int(post_id))
            else:
                post = next((item for item in COMMUNITY_SEED if item["id"] == post_id), None) if self.demo else None
            if post is None:
                raise Error(404, "Новость не найдена")
            if len(bits) == 3 and method == "GET":
                return post_detail(db, post, uid, row_user)
            if bits[3:] == ["like"] and method == "PUT":
                liked = body.get("liked")
                if not isinstance(liked, bool):
                    raise Error(400, "Укажите состояние реакции")
                if liked:
                    db.execute("INSERT OR IGNORE INTO community_likes VALUES(?,?)", (post_id, uid))
                else:
                    db.execute("DELETE FROM community_likes WHERE post_id=? AND user_id=?", (post_id, uid))
                return post_summary(db, post, uid)
            if bits[3:] == ["comments"] and method == "POST":
                comment = body.get("body")
                if not isinstance(comment, str) or not 1 <= len(comment.strip()) <= 1000:
                    raise Error(400, "Комментарий должен содержать от 1 до 1000 символов")
                db.execute(
                    "INSERT INTO community_comments(post_id,user_id,body,created_at) VALUES(?,?,?,?)",
                    (post_id, uid, comment.strip(), now()),
                )
                return post_detail(db, post, uid, row_user)
        if bits and bits[0] == "admin":
            if user["role"] != "admin":
                raise Error(403, "Требуется роль администратора")
            return self.admin(db, method, bits[1:], body, user)
        if key == "me/profile" and method in {"GET", "PATCH"}:
            if method == "GET":
                return user["profile"]
            p = user["profile"]
            for field in PROFILE_KEYS:
                if field not in body or field == "username":
                    continue
                if field in LIST_KEYS:
                    p[field] = list_value(body[field])
                elif field in {"is_alumni", "notifications_enabled"}:
                    p[field] = flag(body, field)
                else:
                    p[field] = short(body[field], 800 if field == "bio" else 100)
            p["public_name"] = p["public_name"] or user["name"]
            db.execute("UPDATE users SET profile=? WHERE id=?", (dump(p), uid))
            return p
        if key == "me/profile/visibility" and method == "POST":
            p = user["profile"]
            p["public_profile"] = flag(body, "public_profile")
            p["public_profile_decided"] = True
            db.execute("UPDATE users SET profile=? WHERE id=?", (dump(p), uid))
            return p
        if bits and bits[0] == "members" and method == "GET":
            people = visible_members(db)
            if len(bits) == 1:
                return member_search(people, query)
            if len(bits) == 2:
                if bits[1] == "facets":
                    return profile_facets(people)
                if bits[1] == "recommendations":
                    return recommend(uid, user["profile"].get("communication_topics"), people)
                for person in people:
                    if str(person["id"]) == bits[1]:
                        return person
            raise Error(404, "Участник не найден")
        if len(bits) == 3 and bits[0] == "clubs" and bits[2] == "members" and method == "GET":
            club = get_rec(db, "clubs", positive(bits[1]))
            return [p for p in visible_members(db) if club["title"] in p["clubs"]]
        if key == "events" and method == "GET":
            return event_feed(db, uid)
        if len(bits) >= 2 and bits[0] == "events":
            e = check_event(db, bits[1])
            if len(bits) == 2 and method == "GET":
                return {**e, "planned": str(e["id"]) in links(db, "plan", uid)}
            if len(bits) == 3:
                action = bits[2]
                if method == "POST" and action in {"applications", "teams"}:
                    return start_application(db, user, e["id"], body, action == "teams")
                if method == "GET" and action == "application-form-options":
                    return {"teams": [{"value": x["team"], "label": x["team"]} for x in records(db, "applications")
                                      if x["event_id"] == e["id"] and x["team"] and x["status"] == "approved"]}
            if len(bits) == 5 and bits[2] == "occurrences" and bits[4] == "calendar" and method == "POST":
                if e["id"] != positive(bits[3]):
                    raise Error(404, "Дата не найдена")
                date = e.get("date")
                if not date:
                    raise Error(400, "Время пока не указано")
                stamp = datetime.fromisoformat(date)
                if stamp.tzinfo is not None:
                    stamp = stamp.astimezone(timezone.utc)
                start = stamp.strftime("%Y%m%dT%H%M%S")
                title = e["title"].replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;")
                title = " ".join(title.splitlines())
                calendar = "\r\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ITAM Rebuild//RU", "BEGIN:VEVENT",
                                        f"UID:itam-{e['id']}@local", f"DTSTAMP:{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}",
                                        f"DTSTART:{start}" + ("Z" if stamp.utcoffset() == timedelta(0) else ""),
                                        f"SUMMARY:{title}", "END:VEVENT", "END:VCALENDAR", ""])
                return {"ics": calendar}
        if len(bits) == 3 and bits[0] == "occurrences" and bits[2] == "plan" and method in {"PUT", "DELETE"}:
            e = check_event(db, bits[1])
            return set_link(db, "plan", uid, e["id"], method == "PUT")
        if key == "me/applications" and method == "GET":
            return records(db, "applications", uid)
        if len(bits) == 3 and bits[:2] == ["me", "applications"] and method in {"PATCH", "DELETE"}:
            rid = positive(bits[2])
            item = get_rec(db, "applications", rid)
            require_owned(item, user)
            if method == "PATCH" and item["status"] != "pending":
                raise Error(409, "Редактировать можно ожидающую заявку")
            if method == "DELETE" and item["status"] not in {"pending", "approved"}:
                raise Error(409, "Заявка уже закрыта")
            return update(db, "applications", rid, {"note": short(body.get("note"))} if method == "PATCH" else {"status": "withdrawn"})
        if len(bits) == 2 and bits[0] == "applications" and method == "DELETE":
            return self.dispatch_as_withdraw(db, "applications", bits[1], user)
        if key in {"courses", "series", "clubs", "mentors", "knowledge/articles", "coworking"} and method == "GET":
            kind = {"series": "courses", "knowledge/articles": "articles"}.get(key, key)
            return published(db, kind) if kind != "coworking" else records(db, kind)
        if key == "knowledge/sections" and method == "GET":
            return [{"title": c} for c in sorted({x.get("category") or "Гид" for x in published(db, "articles")})]
        if len(bits) == 3 and bits[:2] in (["knowledge", "articles"], ["knowledge", "article-by-slug"]) and method == "GET":
            return self.find_published(db, "articles", bits[2], allow_slug=True)
        if len(bits) == 2 and bits[0] == "mentors" and method == "GET":
            return self.find_published(db, "mentors", bits[1])
        if len(bits) == 3 and bits[0] == "subscriptions" and method in {"PUT", "DELETE"}:
            kind = {"club": "clubs", "series": "courses"}.get(bits[1])
            if not kind:
                raise Error(400, "Тип подписки не поддерживается")
            e = self.find_published(db, kind, bits[2])
            return set_link(db, "subscription", uid, f"{bits[1]}:{e['id']}", method == "PUT")
        if key == "me/subscriptions" and method == "GET":
            return links(db, "subscription", uid)
        if key == "mentorship/requests" and method == "POST":
            mentor = self.find_published(db, "mentors", positive(body.get("mentor_id"))) if body.get("mentor_id") else {"title": "Подбор ментора"}
            goal = short(body.get("goal"), 600)
            if not goal:
                raise Error(400, "Опишите цель")
            return add(db, "mentor_requests", uid, {"title": mentor["title"], "mentor_id": mentor.get("id"), "goal": goal,
                "context": short(body.get("context")), "preferred_format": short(body.get("preferred_format"), 60), "status": "pending"})
        if key == "me/mentorship/requests" and method == "GET":
            return records(db, "mentor_requests", uid)
        if len(bits) == 4 and bits[:3] == ["me", "mentorship", "requests"] and method == "DELETE":
            return self.dispatch_as_withdraw(db, "mentor_requests", bits[3], user)
        if key == "attendance/check-in" and method == "POST":
            token = token_hash(short(body.get("token"), 160))
            row = db.execute("SELECT event FROM checkins WHERE token_hash=? AND active=1 AND expires>?", (token, int(time.time()))).fetchone()
            if not row:
                raise Error(400, "Код недействителен или просрочен")
            e = check_event(db, row["event"])
            return set_link(db, "attendance", uid, e["id"], True)
        if key == "me/activity" and method == "GET":
            seen = set(links(db, "attendance", uid))
            attended = [{**e, "next_occurrence": {"id": e["id"], "starts_at": e.get("date"), "place_name": e.get("venue"),
                         "status": e.get("status"), "attended": True}} for e in records(db, "events") if str(e["id"]) in seen]
            return {"attended": attended, "planned": [e for e in event_feed(db, uid) if e["planned"]]}
        if key == "me/achievements" and method == "GET":
            return records(db, "awards", uid)
        if key == "me/onboarding" and method == "GET":
            return {"tasks": published(db, "onboarding"), "profile_completed": bool(user["profile"]["educational_group"]),
                    "planned": len(links(db, "plan", uid)), "articles": len(links(db, "article", uid)),
                    "subscriptions": len(links(db, "subscription", uid))}
        if len(bits) == 4 and bits[:3] == ["me", "onboarding", "article-views"] and method == "POST":
            self.find_published(db, "articles", bits[3])
            return set_link(db, "article", uid, bits[3], True)
        if key in {"me/privacy-requests", "me/feedback"} and method in {"GET", "POST"}:
            kind = "privacy" if key.endswith("requests") else "feedback"
            if method == "GET":
                return records(db, kind, uid)
            msg = short(body.get("message") or body.get("request_message"))
            if not msg:
                raise Error(400, "Напишите сообщение")
            return add(db, kind, uid, {"title": short(body.get("request_type") or body.get("feedback_type"), 100),
                                       "description": msg, "status": "pending"})
        if key == "analytics/events" and method == "POST":
            return {"recorded": bool(body.get("event_name"))}
        if bits and bits[0] == "credit":
            return self.credit(db, method, bits[1:], body, user, query, raw)
        raise Error(404, "Маршрут не найден")

    @staticmethod
    def find_published(db, kind, ident, allow_slug=False):
        for rec in published(db, kind):
            if str(rec["id"]) == str(ident) or (allow_slug and rec.get("slug") == ident):
                return rec
        raise Error(404, "Запись не найдена")

    @staticmethod
    def dispatch_as_withdraw(db, kind, ident, user):
        item = get_rec(db, kind, positive(ident))
        require_owned(item, user)
        if item["status"] not in {"pending", "approved"}:
            raise Error(409, "Заявка уже закрыта")
        return update(db, kind, item["id"], {"status": "withdrawn"})

    def credit(self, db, method, parts, body, user, query, raw):
        uid = user["id"]
        if parts == ["bootstrap"] and method == "GET":
            return {"campaigns": [{"id": 1, "title": "Текущий семестр", "rules_version": "demo-1"}]}
        if len(parts) == 2 and parts[0] == "catalog" and method == "GET":
            return published(db, "courses") if parts[1] in {"subject", "course"} else published(db, "events")
        if parts == ["records"] and method == "GET":
            return records(db, "credit", uid)
        if parts == ["achievements"] and method == "POST":
            data = body.get("data") or {}
            if not isinstance(data, dict):
                raise Error(400, "Некорректные данные заявки")
            title = short(data.get("title") or data.get("name"), 120)
            if not title:
                raise Error(400, "Укажите достижение")
            fields = {"title": title, "description": short(data.get("description")),
                      "achievement_type": short(data.get("achievement_type"), 40),
                      "status": "review" if body.get("submit") else "draft",
                      "campaign_id": 1, "accepted_rules_version": short(data.get("accepted_rules_version"), 50)}
            if body.get("submit") and fields["accepted_rules_version"] != "demo-1":
                raise Error(400, "Подтвердите правила перезачёта")
            request_id = short(body.get("id"), 80)
            existing = next((x for x in records(db, "credit", uid) if x.get("request_id") == request_id), None) if request_id else None
            if existing:
                if existing["version"] != body.get("version") or existing["status"] not in {"draft", "revision"}:
                    raise Error(409, "Версия или статус заявки изменились")
                return update(db, "credit", existing["id"], {**fields, "version": existing["version"] + 1})
            return add(db, "credit", uid, {**fields, "version": 1, "request_id": request_id})
        if parts == ["subjects"] and method == "POST":
            item = get_rec(db, "credit", positive(body.get("parent_id")))
            require_owned(item, user)
            if item["status"] != "approved":
                raise Error(409, "Сначала дождитесь одобрения")
            course = self.find_published(db, "courses", positive(body.get("course_id")))
            return update(db, "credit", item["id"], {"subject_id": course["id"], "subject": course["title"],
                                                    "version": item["version"] + 1})
        if len(parts) >= 2 and parts[0] == "records":
            item = get_rec(db, "credit", positive(parts[1]))
            require_owned(item, user)
            if len(parts) == 2 and method == "GET":
                files = db.execute("SELECT id,filename,mime FROM files WHERE record_id=?", (item["id"],))
                return {**item, "files": [dict(row) for row in files]}
            if len(parts) == 3 and parts[2] == "files" and method == "POST":
                if item["status"] not in {"draft", "revision"} or item["owner"] != uid:
                    raise Error(409, "Вложения доступны в редактируемой заявке")
                name = short(query.get("filename"), 140)
                if not name or not raw or not re.fullmatch(r"[^/\\\r\n]+", name):
                    raise Error(400, "Выберите файл")
                signatures = {".pdf": b"%PDF-", ".png": b"\x89PNG\r\n\x1a\n", ".jpg": b"\xff\xd8\xff",
                              ".jpeg": b"\xff\xd8\xff", ".webp": b"RIFF"}
                ext = Path(name).suffix.lower()
                if ext not in signatures or not raw.startswith(signatures[ext]) or (ext == ".webp" and raw[8:12] != b"WEBP"):
                    raise Error(400, "Допустимы PDF, PNG, JPEG и WebP")
                if db.execute("SELECT count(*) FROM files WHERE record_id=?", (item["id"],)).fetchone()[0] >= 5:
                    raise Error(409, "К заявке уже приложено пять файлов")
                fid = secrets.token_urlsafe(18)
                db.execute("INSERT INTO files VALUES(?,?,?,?,?)", (fid, item["id"], name, "application/octet-stream", raw))
                return {"id": fid, "filename": name}
        if len(parts) == 2 and parts[0] == "files" and method == "GET":
            row = db.execute("SELECT * FROM files WHERE id=?", (parts[1],)).fetchone()
            if not row:
                raise Error(404, "Файл не найден")
            require_owned(get_rec(db, "credit", row["record_id"]), user)
            return Download(row["body"], row["filename"])
        raise Error(404, "Маршрут не найден")

    def admin(self, db, method, parts, body, user):
        uid = user["id"]
        if not parts and method == "GET":
            return [{"key": key, "title": data[0], "fields": data[1].split()} for key, data in ADMIN.items()]
        if not parts or parts[0] not in ADMIN:
            raise Error(404, "Раздел не найден")
        kind = parts[0]
        if kind == "archive" and method == "GET":
            return [e for e in records(db, "events") if e["status"] == "archived"]
        if kind == "analytics" and method == "GET":
            values = [{"metric": label, "value": value} for label, value in {
                "Аккаунты": db.execute("SELECT count(*) FROM users").fetchone()[0],
                "Открытые профили": len(visible_members(db)), "Опубликованные события": len(published(db, "events")),
                "Заявки": len(records(db, "applications")),
                "Посещения": db.execute("SELECT count(*) FROM links WHERE kind='attendance'").fetchone()[0],
            }.items()]
            if len(parts) == 2 and parts[1] == "csv":
                buffer = io.StringIO()
                writer = csv.DictWriter(buffer, fieldnames=["metric", "value"])
                writer.writeheader()
                writer.writerows(values)
                return Download(buffer.getvalue().encode("utf-8-sig"), "itam-analytics.csv")
            return values
        if kind == "roles":
            if len(parts) == 1 and method == "GET":
                return [dict(row) for row in db.execute("SELECT id,name,role FROM users ORDER BY id")]
            if len(parts) == 2 and method == "PATCH":
                ident = positive(parts[1])
                role = body.get("role")
                if role not in {"student", "admin"} or ident == uid:
                    raise Error(400, "Это назначение нельзя изменить")
                row_user(db, ident)
                db.execute("UPDATE users SET role=? WHERE id=?", (role, ident))
                return {"id": ident, "role": role}
        if kind == "checkin":
            if len(parts) == 1 and method == "GET":
                return [dict(row) for row in db.execute("SELECT event,expires,active FROM checkins ORDER BY expires DESC")]
            if len(parts) == 1 and method == "POST":
                e = check_event(db, body.get("event"))
                db.execute("UPDATE checkins SET active=0 WHERE event=?", (e["id"],))
                token = secrets.token_urlsafe(12)
                expires = int(time.time()) + 600
                db.execute("INSERT INTO checkins VALUES(?,?,?,1)", (token_hash(token), e["id"], expires))
                return {"token": token, "expires": expires, "event": e["id"]}
            if len(parts) == 2 and method == "DELETE":
                db.execute("UPDATE checkins SET active=0 WHERE event=?", (positive(parts[1]),))
                return {"closed": True}
        if kind == "awards" and len(parts) == 1 and method == "POST":
            owner = positive(body.get("user_id"))
            row_user(db, owner)
            title = short(body.get("title"), 120)
            if not title:
                raise Error(400, "Укажите название достижения")
            return add(db, "awards", owner, {"title": title, "description": short(body.get("description"))})
        if kind == "broadcasts" and method == "POST":
            targets = [row["id"] for row in db.execute("SELECT id,profile FROM users WHERE consent=1")
                       if json.loads(row["profile"]).get("notifications_enabled")]
            if parts == ["broadcasts", "preview"]:
                return {"recipient_count": len(targets)}
            if len(parts) == 1:
                title = short(body.get("title"), 120)
                message = short(body.get("message"))
                if not title or not message:
                    raise Error(400, "Укажите название и текст")
                scheduled = int(time.time())
                if body.get("scheduled_at"):
                    scheduled = int(datetime.fromisoformat(iso_event_date(body["scheduled_at"])).timestamp())
                item = add(db, "broadcasts", uid, {"title": title, "description": message, "status": "queued",
                                                   "scheduled": scheduled, "recipient_count": len(targets)})
                db.executemany("INSERT INTO broadcast_deliveries VALUES(?,?,?,?)",
                               [(item["id"], target, "pending", int(time.time())) for target in targets])
                return item
        selected = "mentor_requests" if kind == "mentors" and len(parts) > 1 and parts[1] == "requests" else kind
        if selected == "mentor_requests":
            parts = [kind, *parts[2:]]
        if len(parts) == 1 and method == "GET":
            return records(db, selected) + (records(db, "feedback") if kind == "privacy" else [])
        if len(parts) == 1 and method == "POST" and ADMIN[kind][1]:
            return add(db, kind, uid, admin_fields(kind, body))
        if len(parts) == 2 and method == "PATCH":
            ident = positive(parts[1])
            if selected == "privacy" and db.execute("SELECT 1 FROM records WHERE kind='feedback' AND id=?", (ident,)).fetchone():
                selected = "feedback"
            item = get_rec(db, selected, ident)
            if selected in STATUS:
                state = body.get("status")
                if state not in STATUS[selected]:
                    raise Error(400, "Недопустимый статус")
                if selected == "credit" and state not in CREDIT_EDGES.get(item["status"], set()):
                    raise Error(409, "Недопустимый переход статуса")
                if selected in {"applications", "mentor_requests", "privacy"} and item["status"] != "pending":
                    raise Error(409, "Заявка уже обработана")
                if selected == "broadcasts" and (state != "cancelled" or item["status"] != "queued"):
                    raise Error(409, "Отменить можно только рассылку в очереди")
                change = {"status": state, "review_note": short(body.get("note"))}
                if selected == "credit":
                    change["version"] = item["version"] + 1
                return update(db, selected, ident, change)
            if ADMIN[kind][1]:
                return update(db, kind, ident, admin_fields(kind, body, item))
        if len(parts) == 2 and method == "DELETE" and kind in {"events", "courses", "articles", "mentors", "onboarding"}:
            return update(db, kind, positive(parts[1]), {"status": "archived"})
        raise Error(404, "Маршрут не найден")


class Download:
    def __init__(self, data, name):
        self.data = data
        self.name = name


class Handler(BaseHTTPRequestHandler):
    def __init__(self, *args, app, **kwargs):
        self.app = app
        super().__init__(*args, **kwargs)

    def send(self, code, body, content_type, extra=None):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        scripts = " https://telegram.org" if self.app.telegram_token else ""
        photos = " https://t.me https://telegram.org https://*.telegram.org https://*.telegram-cdn.org" if self.app.telegram_token else ""
        self.send_header("Content-Security-Policy", f"default-src 'self'; script-src 'self'{scripts}; style-src 'self'; font-src 'self' https://itatmisis.ru; img-src 'self' https://itatmisis.ru https://misis.ru{photos}; object-src 'none'; base-uri 'none'")
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json(self, code, item):
        self.send(code, dump(item).encode(), "application/json; charset=utf-8")

    def request(self):
        url = urlsplit(self.path)
        host = self.headers.get("Host", "").split(":", 1)[0].lower()
        if self.app.demo and host not in {"127.0.0.1", "localhost"}:
            self.json(403, {"detail": "Демо доступно только по локальному адресу"})
            return
        match = re.fullmatch(r"/community/photos/([A-Za-z0-9_-]{32})", url.path)
        if match and self.command in {"GET", "HEAD"}:
            with self.app.db() as db:
                photo = db.execute("SELECT media_type,content FROM community_photos WHERE id=?", (match[1],)).fetchone()
            if photo:
                self.send(200, photo["content"], photo["media_type"])
            else:
                self.json(404, {"detail": "Фото не найдено"})
            return
        if not url.path.startswith(API + "/"):
            assets = {"/": ("index.html", "text/html"), "/local": ("index.html", "text/html"),
                      "/app.js": ("app.js", "text/javascript"), "/app.css": ("app.css", "text/css"),
                      "/recommendations-ui.js": ("recommendations-ui.js", "text/javascript"),
                      "/community/app/assets/opportunities.js": ("original/assets/opportunities.js", "text/javascript"),
                      "/community/app/assets/opportunities.css": ("original/assets/opportunities.css", "text/css"),
                      "/archive-courses.js": ("archive-courses.js", "text/javascript"),
                      "/archive-courses.css": ("archive-courses.css", "text/css"),
                      "/recommendations.css": ("recommendations.css", "text/css"),
                      "/community-ui.js": ("community-ui.js", "text/javascript"),
                      "/schedule.css": ("schedule.css", "text/css"),
                      "/schedule.js": ("schedule.js", "text/javascript"),
                      "/afisha-reference.webp": ("afisha-reference.webp", "image/webp"),
                      "/ai-agents.webp": ("ai-agents.webp", "image/webp"),
                      "/schedule-reference.webp": ("schedule-reference.webp", "image/webp"),
                      "/community.css": ("community.css", "text/css")}
            original = ROOT / "web" / "original"
            target = None
            if self.app.demo and re.fullmatch(r"/community/news-media/[a-z-]+\.(?:webp|jpg)", url.path):
                target = ROOT / "web" / "news-media" / Path(url.path).name
            if self.app.demo and original.is_dir():
                if url.path in {"/", "/original", "/community/app-v2/", "/community/app/"}:
                    target = original / "index.html"
                elif url.path == "/original-demo.js":
                    target = original / "demo.js"
                elif url.path in {"/community/app/itam.svg", "/community/app/timeweb-cloud-white.svg"}:
                    target = original / Path(url.path).name
                elif re.fullmatch(r"/community/app/assets/[A-Za-z0-9_.-]+\.(?:js|css|woff2)", url.path):
                    target = original / "assets" / Path(url.path).name
            if target is not None and self.command in {"GET", "HEAD"} and target.is_file():
                mime = {".js": "text/javascript", ".woff2": "font/woff2"}.get(target.suffix)
                self.send(200, target.read_bytes(), mime or mimetypes.guess_type(target.name)[0] or "application/octet-stream")
                return
            if self.command not in {"GET", "HEAD"} or url.path not in assets:
                self.json(404, {"detail": "Страница не найдена"})
                return
            name, mime = assets[url.path]
            self.send(200, (ROOT / "web" / name).read_bytes(), mime + "; charset=utf-8")
            return
        try:
            size = int(self.headers.get("Content-Length", 0))
            is_news_upload = self.command == "POST" and (
                url.path == API + "/community/posts" or
                re.fullmatch(API + r"/community/articles(?:/[0-9]+)?", url.path)
            )
            limit = MAX_PHOTOS * PHOTO_LIMIT + 96 * 1024 if is_news_upload else LIMIT
            if size < 0 or size > limit:
                raise Error(413, "Превышен допустимый размер загрузки" if is_news_upload else "Файл превышает 20 МиБ")
            raw = self.rfile.read(size) if size else b""
            content_type = self.headers.get("Content-Type", "")
            is_json = content_type.partition(";")[0] == "application/json"
            if (not is_json and len(raw) > 96 * 1024 and not is_news_upload
                    and not re.fullmatch(r"/community/api/v1/credit/records/\d+/files", url.path)):
                raise Error(413, "Слишком большой запрос")
            if is_json and len(raw) > 96 * 1024:
                raise Error(413, "Слишком большой JSON")
            body = json.loads(raw) if raw and is_json else {}
            if not isinstance(body, dict):
                raise Error(400, "Ожидается JSON-объект")
            query = {key: values[0] for key, values in parse_qs(url.query, max_num_fields=50).items()}
            with self.app.db() as db:
                item = self.app.dispatch(db, self.command, url.path[len(API):], query, body,
                                         self.headers.get("Authorization", ""), raw=raw, content_type=content_type)
            if isinstance(item, Download):
                from urllib.parse import quote
                self.send(200, item.data, "application/octet-stream",
                          {"Content-Disposition": "attachment; filename*=UTF-8''" + quote(item.name, safe="")})
            else:
                self.json(200, item)
        except Error as exc:
            self.json(exc.status, {"detail": str(exc)})
        except (ValueError, UnicodeError):
            self.json(400, {"detail": "Некорректные данные запроса"})
        except sqlite3.Error:
            self.json(503, {"detail": "Хранилище временно недоступно"})

    def log_request(self, code="-", size="-"):
        self.log_message("%s %s %s", self.command, urlsplit(self.path).path, code)

    do_GET = do_HEAD = do_POST = do_PATCH = do_PUT = do_DELETE = request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8777)
    parser.add_argument("--db", type=Path)
    parser.add_argument("--telegram", action="store_true", help="Enable Telegram Mini App sign-in")
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    if args.host not in {"127.0.0.1", "localhost"}:
        parser.error("Демо допускается только на loopback")
    token = os.environ.get("ITAM_BOT_TOKEN", "").strip() if args.telegram else ""
    if args.telegram and not token:
        parser.error("Для входа через Telegram задайте ITAM_BOT_TOKEN")
    default_db = "itam-telegram.sqlite3" if args.telegram else "itam-demo.sqlite3"
    app = App(args.db or ROOT / default_db, not args.telegram, token)
    with ThreadingHTTPServer((args.host, args.port), partial(Handler, app=app)) as server:
        print(f"ITAM: http://{args.host}:{server.server_port}/", flush=True)
        if args.open:
            import webbrowser
            webbrowser.open(f"http://{args.host}:{server.server_port}/")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
