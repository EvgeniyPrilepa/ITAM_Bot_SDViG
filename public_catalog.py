"""Published ITAM catalog snapshot collected on 2026-12-11."""

from hashlib import sha256
from pathlib import Path

ITAM = "https://itatmisis.ru"
EDUCATION = "https://edu.itatmisis.ru"
MISIS_CLUBS = "https://misis.ru/students/card_student/communities/itam"
MISIS_PUBLIC_CLUBS = "https://www.en.misis.ru/students/card_student/communities/itam"

COURSES = (
    ("3d-game-art", "3D Game Art", "Полигональное моделирование и игровая графика в Blender."),
    ("advanced-golang", "Advanced Golang", "Продвинутые темы Go и практические занятия."),
    ("classic-ml", "Classic ML", "Классические методы машинного обучения."),
    ("ctf", "CTF Crash Course", "Введение в формат Capture the Flag."),
    ("flutter", "Flutter", "Интерфейсы и разработка мобильных приложений на Dart и Flutter."),
    ("frontend", "Frontend", "Основы веб-разработки: HTML, CSS и JavaScript."),
    ("touchdesigner", "TouchDesigner", "Нодовая среда TouchDesigner для интерактивной графики."),
    ("analytics", "Аналитика", "Работа с данными, SQL и Python для анализа."),
    ("backend-golang", "Бэкенд на Golang", "Серверная разработка на Go, базы данных и деплой."),
    ("gamedesign", "Геймдизайн", "Основы геймдизайна и психология игрока."),
    ("graphic-design", "Графический Дизайн", "Композиция, цвет, типографика и работа в Figma."),
    ("product-design", "Продуктовый Дизайн", "Исследования, проектирование интерфейсов и дизайн-системы."),
)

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

MENTORS = (
    ("arseniy-koveshnikov", "Арсений Ковешников", "Дизайн и CG", "Наставник по дизайну и компьютерной графике.",
     f"{ITAM}/team"),
    ("vadim-porvatov", "Вадим Порватов", "Аналитика данных", "Консультации по исследовательской работе и публикациям.",
     "https://info.itatmisis.ru/itam/programma-mentorstva/vadim-porvatov"),
)

# Exact signatures of the original placeholder records. Edited records stay visible.
DEMO_PLACEHOLDERS = {
    ("clubs", "AI Knowledge Club"): "ML, данные и разбор статей.",
    ("clubs", "Design Club"): "Интерфейсы, дизайн и студенческие проекты.",
    ("courses", "Python для проектов"): "Практический курс по Python.",
    ("articles", "Как присоединиться к ITAM"): "Выбери клуб по интересам, заполни профиль и приходи на открытую встречу.",
    ("mentors", "Мария"): "Помогаю с первыми ML-проектами и портфолио.",
}


def import_public_catalog(db, add, records, update, demo):
    imported = db.execute("INSERT OR IGNORE INTO settings VALUES('public_catalog_20261211', '1')")
    if not imported.rowcount:
        return
    owner = 102 if demo else None
    catalog = {
        "courses": [(f"itam-edu-2026-autumn-{slug}", title, description,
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


def import_club_covers(db, clubs, update):
    folder = Path(__file__).resolve().parent / "web" / "club-covers"
    for club in clubs:
        slug = club.get("slug", "")
        if club.get("cover_image_url") or not slug.startswith("itam-club-"):
            continue
        name = slug.removeprefix("itam-club-")
        if name not in ("acm", "ai-knowledge", "design", "gamedev", "hakaton", "robotics"):
            continue
        picture = folder / (name + ".png")
        if not picture.is_file():
            continue
        content = picture.read_bytes()
        image_id = sha256(content).hexdigest()[:32]
        db.execute("INSERT OR IGNORE INTO community_photos VALUES(?,?,?)",
                   (image_id, "image/png", content))
        update(db, "clubs", club["id"], {"cover_image_url": "/community/photos/" + image_id})
