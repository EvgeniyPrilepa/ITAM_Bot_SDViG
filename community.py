"""News demo content, discussion, reactions and photo uploads."""
from email import policy
from email.parser import BytesParser
import secrets

PHOTO_LIMIT = 6 * 1024 * 1024
MAX_PHOTOS = 9


def demo_photo(filename, alt):
    return {"url": "/community/news-media/" + filename + ".webp", "alt": alt}


SEED = (
    {
        "id": "misis-vibe-mosprom", "competition": "Открой#Моспром", "team": "MISIS VIBE",
        "result": "3-е место · 100 000 ₽", "author": "ITAM",
        "author_avatar_url": "/community/news-media/author-itam.jpg",
        "author_theme": "itam", "author_verified": True,
        "created_at": "2026-12-10T18:40:00+03:00",
        "demo_likes": 8,
        "description": "Михаил Евсеев, Иван Кутепов, Иван Лобода и Анастасия Петина разработали сервис промышленной безопасности. Он анализирует камеры цеха на ускорителе LinQ и сообщает о нарушениях, например об отсутствии каски или входе в опасную зону. Ответственный сотрудник получает кадр и короткий фрагмент видео.",
        "source_url": "https://telemetr.io/ru/channel/4k0Yj0/posts",
        "source_label": "Сообщение клуба в архиве @hack_misis",
        "report_url": "https://hackathon2026.otkroimosprom.ru/",
        "photos": [demo_photo("misis-vibe", "Постер о награде MISIS VIBE на хакатоне «Открой#Моспром»")],
    },
    {
        "id": "misis-digital-leaders-2026", "competition": "Лидеры цифровой трансформации · 2026",
        "team": "Команды МИСИС на награждении", "result": "1-е и 2-е места",
        "author": "Евгений", "author_avatar_url": "/community/news-media/author-evgeniy.jpg",
        "created_at": "2026-12-10T18:20:00+03:00",
        "demo_likes": 5,
        "description": "Команды МИСИС поднялись на сцену конкурса «Лидеры цифровой трансформации». MISIS_A777MP заняла первое место и получила 1 000 000 ₽, а YSL MISIS заняла второе место и получила 600 000 ₽.\n\nВ галерее — общий кадр с флагом ITAM и отдельные фотографии призёров с наградами.",
        "photos": [
            demo_photo("digital-leaders-group", "Участники конкурса с наградами и флагом ITAM"),
            demo_photo("digital-leaders-teams", "Команды MISIS_A777MP и YSL MISIS на награждении"),
            demo_photo("digital-leaders-first", "Команда MISIS_A777MP с наградой за первое место"),
            demo_photo("digital-leaders-second", "Команда YSL MISIS с наградой за второе место"),
        ],
    },
    {
        "id": "itam-student-photo", "team": "Кадр из студенческой жизни", "author": "Hack Club MISIS",
        "author_avatar_url": "/community/news-media/author-hack-club.jpg", "author_theme": "hack-club",
        "created_at": "2026-12-10T18:00:00+03:00",
        "demo_likes": 10,
        "description": "Трое участников на встрече в аудитории. В галерее можно посмотреть фотографию целиком.",
        "photos": [demo_photo("student-meeting", "Трое участников за столом в аудитории")],
    },
)


def init_community(db):
    db.execute("""
        CREATE TABLE IF NOT EXISTS community_photos(
            id TEXT PRIMARY KEY, media_type TEXT NOT NULL, content BLOB NOT NULL
        )
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS community_likes(
            post_id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
            PRIMARY KEY(post_id, user_id)
        )
    """)
    db.execute("""
        CREATE TABLE IF NOT EXISTS community_comments(
            id INTEGER PRIMARY KEY, post_id TEXT NOT NULL,
            user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL
        )
    """)
    if not any(row[1] == "parent_id" for row in db.execute("PRAGMA table_info(community_comments)")):
        db.execute("ALTER TABLE community_comments ADD COLUMN parent_id INTEGER REFERENCES community_comments(id)")
    db.execute("""
        CREATE TABLE IF NOT EXISTS community_comment_likes(
            comment_id INTEGER NOT NULL REFERENCES community_comments(id) ON DELETE CASCADE,
            user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY(comment_id, user_id))
    """)
    db.execute("CREATE INDEX IF NOT EXISTS community_comments_post ON community_comments(post_id, id)")


def public_author(user):
    if user["profile"].get("public_profile"):
        return user["profile"].get("public_name") or "Участник ITAM"
    return "Участник ITAM"


def post_summary(db, post, user_id):
    post_id = str(post["id"])
    likes = db.execute(
        "SELECT COUNT(*) AS count, MAX(user_id = ?) AS liked FROM community_likes WHERE post_id=?",
        (user_id, post_id),
    ).fetchone()
    comments = db.execute("SELECT COUNT(*) FROM community_comments WHERE post_id=?", (post_id,)).fetchone()[0]
    return {
        "likes": post.get("demo_likes", 0) + likes["count"],
        "liked": bool(likes["liked"]),
        "comment_count": comments,
    }


def public_post(db, post, user_id, detail=False):
    public = {key: value for key, value in post.items() if key not in {"owner", "tags", "demo_likes"}}
    photos = post.get("photos")
    if photos is None:
        photos = [{"url": post["photo_url"], "alt": post.get("photo_alt", "")}] if post.get("photo_url") else []
    public.update(post_summary(db, post, user_id))
    public["photos"] = photos
    if not detail and photos:
        public.update({"photo_url": photos[0]["url"], "photo_alt": photos[0]["alt"]})
    return public


def post_detail(db, post, user_id, row_user):
    detail = public_post(db, post, user_id, detail=True)
    comments = db.execute(
        """SELECT c.*, count(l.user_id) AS likes, max(l.user_id=?) AS liked
           FROM community_comments c LEFT JOIN community_comment_likes l ON l.comment_id=c.id
           WHERE c.post_id=? GROUP BY c.id ORDER BY c.id""",
        (user_id, str(post["id"])),
    )
    authors = {}
    detail["comments"] = []
    for comment in comments:
        uid = comment["user_id"]
        if uid not in authors:
            authors[uid] = public_author(row_user(db, uid))
        detail["comments"].append({
            "id": comment["id"], "body": comment["body"], "created_at": comment["created_at"],
            "author": authors[uid], "parent_id": comment["parent_id"],
            "likes": comment["likes"], "liked": bool(comment["liked"]),
        })
    return detail


def parse_submission(content_type, raw, error, article=False):
    if not raw:
        raise error(400, "Добавьте описание и фотографии")
    try:
        if "\r" in content_type or "\n" in content_type or not content_type.lower().startswith("multipart/form-data;"):
            raise ValueError()
        message = BytesParser(policy=policy.default).parsebytes(
            ("Content-Type: " + content_type + "\r\nMIME-Version: 1.0\r\n\r\n").encode("ascii") + raw
        )
        if not message.is_multipart() or message.defects:
            raise ValueError()
        fields = {}
        photos = []
        for part in message.iter_parts():
            name = part.get_param("name", header="content-disposition")
            value = part.get_payload(decode=True) or b""
            if name == "photo" and (value or part.get_filename()):
                photos.append(value)
            elif name in ({"team", "description", "topics", "action", "source_url"} if article else {"competition", "team", "result", "description"}):
                if name in fields or len(value) > (80000 if article else 16000):
                    raise ValueError()
                fields[name] = value.decode("utf-8").replace("\r\n", "\n").strip()
    except (ValueError, UnicodeError, TypeError):
        raise error(400, "Не удалось прочитать публикацию")
    limits = {"competition": 160, "team": 160, "result": 160, "description": 1600}
    if article:
        limits = {"team": 160, "description": 20000, "topics": 200, "source_url": 500}
        if not fields.get("team") or not fields.get("description"):
            raise error(400, "Заполните заголовок и текст статьи")
    elif not any(fields.get(key) for key in ("team", "description")) and not photos:
        raise error(400, "Напишите пост или прикрепите фото")
    if any(len(fields.get(key, "")) > limit for key, limit in limits.items()):
        raise error(400, "Сократите текст публикации")
    if len(photos) > (10 if article else MAX_PHOTOS):
        raise error(400, "Слишком много фотографий")
    if not article and any(len(image) > PHOTO_LIMIT for image in photos):
        raise error(413, "Каждое фото должно быть до 6 МиБ")
    images = [(image, image_type(image)) for image in photos]
    if any(not mime for _, mime in images):
        raise error(400, "Добавьте фото в формате JPEG, PNG или WebP")
    return fields, images


def image_type(image):
    if image.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if image.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if image.startswith(b"RIFF") and image[8:12] == b"WEBP":
        return "image/webp"
    return None


def create_post(db, add, user, content_type, raw, error):
    fields, images = parse_submission(content_type, raw, error)
    photos = save_photos(db, images)
    return add(db, "community_posts", user["id"], {
        **fields, "photos": photos, "author": public_author(user),
    })


def save_photos(db, images):
    photos = []
    for index, (image, mime) in enumerate(images, start=1):
        photo_id = secrets.token_urlsafe(24)
        db.execute("INSERT INTO community_photos VALUES(?,?,?)", (photo_id, mime, image))
        photos.append({"url": "/community/photos/" + photo_id, "alt": f"Фото публикации {index}"})
    return photos
