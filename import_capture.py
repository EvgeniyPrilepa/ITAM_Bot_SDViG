from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3

IMAGE_LINK = re.compile(r'(!\[[^\]\n]*\]\()(<[^>\n]+>|[^\s)]+)')


def text(row, field):
    value = row.get(field)
    return value.strip() if isinstance(value, str) else ""


def photo_url(db, folder, relative):
    if not isinstance(relative, str) or not relative:
        return ""
    picture = (folder / relative).resolve()
    if not picture.is_relative_to(folder) or not picture.is_file():
        return ""
    if picture.stat().st_size > 16 * 1024 * 1024:
        return ""
    content = picture.read_bytes()
    if not content.startswith(b"\x89PNG\r\n\x1a\n"):
        return ""
    ident = sha256(content).hexdigest()[:32]
    db.execute("INSERT OR IGNORE INTO community_photos VALUES (?, ?, ?)", (ident, "image/png", content))
    return f"/community/photos/{ident}"


def article_body(db, folder, row):
    body = text(row, "body")
    illustrations = {}
    for image in row.get("images") or []:
        if not isinstance(image, str):
            continue
        match = re.fullmatch(r"\d+-(\d+)\.png", Path(image).name)
        url = photo_url(db, folder, image)
        if match and url:
            illustrations[int(match[1])] = url
    matches = list(IMAGE_LINK.finditer(body))
    if not matches and illustrations:
        images = [f"![Иллюстрация {number}]({url})" for number, url in illustrations.items()]
        return "\n\n".join(filter(None, [body, *images]))
    if set(illustrations) != set(range(1, len(matches) + 1)):
        return body
    for number, match in reversed(list(enumerate(matches, 1))):
        start, end = match.span(2)
        body = body[:start] + illustrations[number] + body[end:]
    return body


def import_index(db, index, section, add, records, update):
    index = index.resolve(strict=True)
    folder = index.parent
    data = json.loads(index.read_text(encoding="utf-8-sig"))
    if not isinstance(data, list) or not data:
        raise ValueError(f"{index}: пустая или неверная выгрузка")
    mentors = section == "mentors"
    kind = "mentors" if mentors else "articles"
    existing = records(db, kind)
    count = 0
    for row in reversed(data):
        if not isinstance(row, dict):
            continue
        title = text(row, "name" if mentors else "title")
        if not title:
            continue
        if not mentors and (text(row, "type") not in {"", "opportunity"} or
                            text(row, "section") not in {"", "opportunities"}):
            continue
        source_id = text(row, "id") or title.casefold()
        capture_key = sha256(source_id.encode()).hexdigest()[:20]
        fields = {"title": title, "status": "published", "capture_key": capture_key}
        if mentors:
            fields.update(
                description=text(row, "description"), headline=text(row, "headline"),
                work_experience=text(row, "work_experience"), help_topics=text(row, "help_topics"),
            )
            for key in ("specialties", "tags"):
                values = row.get(key)
                if isinstance(values, list):
                    fields[key] = [value.strip() for value in values if isinstance(value, str) and value.strip()]
            availability = text(row, "availability_status")
            if availability:
                fields["availability_status"] = availability
            slug = text(row, "slug")
            if re.fullmatch(r"[a-z0-9-]+", slug):
                fields["slug"] = slug
            image = photo_url(db, folder, row.get("photo"))
            if image:
                fields["photo_url"] = image
        else:
            fields.update(
                description=text(row, "summary"), body=article_body(db, folder, row),
                article_type=text(row, "type") or "opportunity",
                section_slug=text(row, "section") or "opportunities",
            )
            slug = text(row, "slug")
            if re.fullmatch(r"[a-z0-9-]+", slug):
                fields["slug"] = slug
            image = photo_url(db, folder, row.get("cover"))
            if image:
                fields["cover_image_url"] = image
        previous = next((item for item in existing if item.get("capture_key") == capture_key), None)
        if previous is None:
            previous = next((item for item in existing if not item.get("capture_key") and (
                item.get("title", "").casefold() == title.casefold() or
                (fields.get("slug") and item.get("slug") == fields["slug"])
            )), None)
        if previous:
            merged = {key: value for key, value in fields.items() if value != ""}
            existing.remove(previous)
            existing.append(update(db, kind, previous["id"], merged))
        else:
            fields.setdefault("slug", f"capture-{kind}-{capture_key}")
            existing.append(add(db, kind, None, fields))
        count += 1
    if not count:
        raise ValueError(f"{index}: записи для импорта не найдены")
    return count


if __name__ == "__main__":
    from app import add, records, update

    parser = ArgumentParser(description="Импорт выгрузок ITAM Mini App в локальный прототип.")
    parser.add_argument("--db", type=Path, default=Path(__file__).with_name("itam-demo.sqlite3"))
    parser.add_argument("--mentors", type=Path, help="Путь к mentors/index.json")
    parser.add_argument("--knowledge", type=Path, help="Путь к knowledge/index.json")
    args = parser.parse_args()
    if not (args.mentors or args.knowledge):
        parser.error("Укажи --mentors и/или --knowledge.")
    db_path = args.db.resolve(strict=True)
    counts = {}
    with sqlite3.connect(db_path, timeout=10) as db:
        db.row_factory = sqlite3.Row
        for section in ("mentors", "knowledge"):
            index = getattr(args, section)
            if index:
                counts[section] = import_index(db, index, section, add, records, update)
    print(json.dumps(counts, ensure_ascii=False))
