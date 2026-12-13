"""Published ITAM catalog snapshot collected on 2026-12-11."""

from datetime import date, timedelta
from hashlib import sha256
from pathlib import Path
from random import Random

ITAM = "https://itatmisis.ru"
EDUCATION = "https://edu.itatmisis.ru"
MISIS_CLUBS = "https://misis.ru/students/card_student/communities/itam"
MISIS_PUBLIC_CLUBS = "https://www.en.misis.ru/students/card_student/communities/itam"

COURSES = (
    ("3d-game-art", "3D Game Art", "Полигональное моделирование и игровая графика в Blender."),
    ("classic-ml", "Classic ML", "Классические методы машинного обучения."),
    ("ctf", "CTF", "Введение в формат Capture the Flag."),
    ("flutter", "Flutter", "Интерфейсы и разработка мобильных приложений на Dart и Flutter."),
    ("frontend", "Frontend", "Основы веб-разработки: HTML, CSS и JavaScript."),
    ("touchdesigner", "TouchDesigner", "Нодовая среда TouchDesigner для интерактивной графики."),
    ("analytics", "Analytics", "Работа с данными, SQL и Python для анализа."),
    ("backend-golang", "Backend Go", "Серверная разработка на Go, базы данных и деплой."),
    ("gamedesign", "Game Design", "Основы геймдизайна и психология игрока."),
    ("graphic-design", "Graphic Design", "Композиция, цвет, типографика и работа в Figma."),
    ("product-design", "Product Design", "Исследования, проектирование интерфейсов и дизайн-системы."),
)

ACM_COURSE_TITLE = "Секция ACM MISIS"
COURSE_SLUG_PREFIX = "itam-edu-2026-autumn-"

CLUBS = (
    ("hakaton", "Хакатон клуб", "Хакатоны, короткие соревнования и обмен опытом.", f"{ITAM}/club/hakaton"),
    ("design", "Дизайн Клуб", "Сообщество дизайнеров, мастер-классы и соревнования.", f"{MISIS_PUBLIC_CLUBS}/design/"),
    ("ai-knowledge", "AI Knowledge Club", "Машинное обучение, встречи, курсы и разбор исследований.",
     f"{MISIS_CLUBS}/ai-knowledge/"),
    ("gamedev", "GameDev клуб", "Разработка игр, геймджемы и обмен практическим опытом.", f"{MISIS_CLUBS}/gamedev/"),
    ("robotics", "Клуб робототехники", "Проекты по робототехнике и участие в соревнованиях.",
     f"{ITAM}/club/klub-robototehniki"),
    ("acm", "ACM клуб", "Алгоритмы, спортивное программирование и подготовка к контестам.",
     "https://1ctask.msk.misis.ru/students/card_student/communities/itam/acm/"),
    ("ctf", "CTF клуб", "Студенческое сообщество по кибербезопасности и соревнованиям CTF.",
     f"{MISIS_PUBLIC_CLUBS}/ctf/"),
)

OPPORTUNITIES = (
    ("festival", "Фестиваль ИКН 2025", "Проект из портфолио ITAM: знакомство с клубами и направлениями ИКН.", f"{ITAM}/projects"),
    ("shorthack", "ShortHack", "Формат коротких хакатонов ITAM.", f"{ITAM}/club/hakaton"),
    ("community-school", "Школа Комьюнити Менеджмента", "Образовательный проект ITAM по развитию сообществ.", f"{ITAM}/projects"),
    ("course-hack", "Хакатон курсов", "Проект ITAM, связанный с программой студенческих курсов.", f"{ITAM}/projects"),
    ("education", "ITAM Education", "Официальный каталог курсов и учебных материалов.", f"{EDUCATION}/"),
    ("alumni", "Менторская программа ITAM Alumni", "Программа наставничества для студентов ITAM.", f"{ITAM}/team"),
    ("teamfinder", "Teamfinder", "Telegram-бот для поиска команды на хакатон.", "https://t.me/teamfinder_hack_bot"),
)

MENTORS = ()

# Exact signatures of the original placeholder records. Edited records stay visible.
DEMO_PLACEHOLDERS = {
    ("clubs", "AI Knowledge Club"): "ML, данные и разбор статей.",
    ("clubs", "Design Club"): "Интерфейсы, дизайн и студенческие проекты.",
    ("courses", "Python для проектов"): "Практический курс по Python.",
    ("articles", "Как присоединиться к ITAM"): "Выбери клуб по интересам, заполни профиль и приходи на открытую встречу.",
}


def import_public_catalog(db, add, records, update, demo):
    imported = db.execute("INSERT OR IGNORE INTO settings VALUES('public_catalog_20261211', '1')")
    if not imported.rowcount:
        return
    owner = 102 if demo else None
    catalog = {
        "courses": [(COURSE_SLUG_PREFIX + slug, title, description,
                     f"{EDUCATION}/c/2026/autumn/{slug}", "Осень 2026")
                    for slug, title, description in COURSES],
        "clubs": [(f"itam-club-{slug}", title, description, url, "Клуб")
                  for slug, title, description, url in CLUBS],
        "articles": [(f"itam-project-{slug}", title, description, url, "Возможности")
                     for slug, title, description, url in OPPORTUNITIES],
        "mentors": [(f"itam-mentor-{slug}", title, description, url, category)
                    for slug, title, category, description, url in MENTORS],
    }

    for kind, entries in catalog.items():
        existing = records(db, kind)
        placeholders = [
            entry for entry in existing
            if demo and entry["owner"] == owner
            and entry.get("status", "published") == "published"
            and DEMO_PLACEHOLDERS.get((kind, entry["title"])) == entry.get("description", "")
        ]
        existing_slugs = {entry.get("slug") for entry in existing}
        for slug, title, description, url, category in reversed(entries):
            if slug in existing_slugs:
                continue
            data = {
                "slug": slug, "title": title, "description": description,
                "source_url": url, "category": category, "status": "published",
            }
            if kind == "mentors":
                data["availability_status"] = "unverified"
            previous = next((entry for entry in placeholders if entry["title"] == title), None)
            if previous:
                placeholders.remove(previous)
                update(db, kind, previous["id"], data)
            else:
                add(db, kind, owner, data)
        for previous in placeholders:
            update(db, kind, previous["id"], {"status": "archived"})


def sync_course_catalog(db, add, records, update, demo):
    applied = db.execute("INSERT OR IGNORE INTO settings VALUES('miniapp_courses_20261213', '1')")
    if not applied.rowcount:
        return
    folder = Path(__file__).resolve().parent / "web" / "course-covers"
    titles = {slug: title for slug, title, _ in COURSES}
    titles["acm-misis"] = ACM_COURSE_TITLE
    entries = records(db, "courses")
    if not any(item.get("slug") == COURSE_SLUG_PREFIX + "acm-misis" for item in entries):
        entries.append(add(db, "courses", 102 if demo else None, {
            "slug": COURSE_SLUG_PREFIX + "acm-misis",
            "title": ACM_COURSE_TITLE,
            "description": "Секция по спортивному программированию.",
            "category": "Осень 2026",
            "status": "published",
        }))
    for item in entries:
        slug = item.get("slug", "")
        if not slug.startswith(COURSE_SLUG_PREFIX):
            continue
        name = slug.removeprefix(COURSE_SLUG_PREFIX)
        if name == "advanced-golang":
            fields = {"status": "archived"}
        elif name in titles:
            fields = {"title": titles[name]}
        else:
            continue
        picture = folder / (name + ".webp")
        if picture.is_file():
            content = picture.read_bytes()
            image_id = sha256(content).hexdigest()[:32]
            db.execute("INSERT OR IGNORE INTO community_photos VALUES(?,?,?)",
                       (image_id, "image/webp", content))
            fields["cover_image_url"] = "/community/photos/" + image_id
        update(db, "courses", item["id"], fields)


def import_club_covers(db, clubs, update):
    folder = Path(__file__).resolve().parent / "web" / "club-covers"
    for club in clubs:
        slug = club.get("slug", "")
        if club.get("cover_image_url") or not slug.startswith("itam-club-"):
            continue
        name = slug.removeprefix("itam-club-")
        if name not in ("acm", "ai-knowledge", "ctf", "design", "gamedev", "hakaton", "robotics"):
            continue
        picture = folder / (name + ".png")
        if not picture.is_file():
            continue
        content = picture.read_bytes()
        image_id = sha256(content).hexdigest()[:32]
        db.execute("INSERT OR IGNORE INTO community_photos VALUES(?,?,?)",
                   (image_id, "image/png", content))
        update(db, "clubs", club["id"], {"cover_image_url": "/community/photos/" + image_id})


def import_lms_banners(db):
    folder = Path(__file__).resolve().parent / "web" / "lms-course-banners"
    for picture in folder.glob("*.webp"):
        content = picture.read_bytes()
        image_id = sha256(content).hexdigest()[:32]
        db.execute("INSERT OR IGNORE INTO community_photos VALUES(?,?,?)",
                   (image_id, "image/webp", content))


def seed_demo_course_starts(db, courses, update):
    slugs = sorted([slug for slug, _, _ in COURSES] + ["acm-misis"])
    offsets = [index % 9 for index in range(len(slugs))]
    Random(20260927).shuffle(offsets)
    start = date(2026, 9, 27)
    dates = {COURSE_SLUG_PREFIX + slug: (start + timedelta(days=offset)).isoformat()
             for slug, offset in zip(slugs, offsets)}
    for course in courses:
        assigned = dates.get(course.get("slug"))
        if assigned and not any(course.get(key) for key in ("start_date", "starts_at", "date")):
            update(db, "courses", course["id"], {"start_date": assigned})
