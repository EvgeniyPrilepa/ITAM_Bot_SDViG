"""Copy published prototype content into an existing Telegram SQLite database."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3

# Only public editorial records and the images they reference are transferable.
COMMON = "slug title description status source_url cover_image_url category"
FIELDS = {
    "clubs": COMMON + " url logo_url image_url",
    "courses": COMMON + " start_date date starts_at end_date venue level difficulty club_name",
    "mentors": COMMON + " headline photo_url specialties tags availability_status work_experience help_topics",
    "articles": COMMON + " article_type section_slug body summary",
    "events": COMMON + " date venue end_date event_type series_type course_id series_id activity_origin club_name"
    " poster_order poster_days poster_place event_url participation_policy registration_open",
    "lab_articles": "team description topics source_url status created_at photos",
}
PHOTO_URL = re.compile(r"/community/photos/([A-Za-z0-9_-]{32})")


def record_key(kind, row):
    if row.get("slug"):
        return ("slug", row["slug"])
    if kind == "lab_articles":
        return ("article", row.get("team"), row.get("description"))
    if kind == "events":
        return ("event", row.get("title"), row.get("venue"), row.get("date"), row.get("activity_origin"))
    return ("title", row.get("title"))


def event_matches_seed(source, target):
    return bool(source.get("description")) and all(
        source.get(key) == target.get(key) for key in ("title", "venue", "description", "activity_origin")
    )


def transfer(source, target):
    counts = {}
    transferred_ids = {}
    missing_photos = set()
    for kind, allowed in FIELDS.items():
        dest = [(ident, json.loads(data)) for ident, data in
                target.execute("SELECT id,data FROM records WHERE kind=?", (kind,))]
        counts[kind] = {"added": 0, "updated": 0, "existing": 0}
        for source_id, raw in source.execute("SELECT id,data FROM records WHERE kind=? ORDER BY id", (kind,)):
            row = json.loads(raw)
            if row.get("status", "published") != "published":
                continue
            fields = {key: row[key] for key in allowed.split() if key in row}
            if kind == "events":
                if fields.get("course_id") and not fields.get("event_type"):
                    fields["event_type"] = "course_lesson"
                for key in ("course_id", "series_id"):
                    if fields.get(key) is not None:
                        local_id = transferred_ids.get(("courses", str(fields[key])))
                        if local_id is not None:
                            fields[key] = local_id
                        else:
                            fields.pop(key)
            fields["status"] = "published"
            fields["created_at"] = row.get("created_at") or datetime.now(timezone.utc).isoformat()
            fields["prototype_source_id"] = source_id
            key = record_key(kind, row)
            imported = next(((ident, data) for ident, data in dest
                             if data.get("prototype_source_id") == source_id), None)
            collision = next(((ident, data) for ident, data in dest if record_key(kind, data) == key), None)
            legacy = next(((ident, data) for ident, data in dest
                           if kind == "events" and event_matches_seed(row, data)), None)
            if collision and imported is None and legacy != collision:
                transferred_ids[kind, str(source_id)] = collision[0]
                counts[kind]["existing"] += 1
                continue
            for photo_id in set(PHOTO_URL.findall(json.dumps(fields))):
                blob = source.execute(
                    "SELECT media_type,content FROM community_photos WHERE id=?", (photo_id,)
                ).fetchone()
                if blob:
                    target.execute("INSERT OR IGNORE INTO community_photos VALUES(?,?,?)", (photo_id, *blob))
                elif not target.execute("SELECT 1 FROM community_photos WHERE id=?", (photo_id,)).fetchone():
                    missing_photos.add(photo_id)
            draft = imported or legacy
            if draft:
                ident, current = draft
                merged = {**current, **fields}
                if merged != current:
                    target.execute("UPDATE records SET data=? WHERE id=?", (json.dumps(merged, ensure_ascii=False), ident))
                    dest.remove(draft)
                    dest.append((ident, merged))
                    counts[kind]["updated"] += 1
                else:
                    counts[kind]["existing"] += 1
            else:
                ident = target.execute("INSERT INTO records(kind,owner,data) VALUES(?,NULL,?)",
                                       (kind, json.dumps(fields, ensure_ascii=False))).lastrowid
                dest.append((ident, fields))
                counts[kind]["added"] += 1
            transferred_ids[kind, str(source_id)] = ident
    return {"records": counts, "missing_photos": len(missing_photos)}


def copy_published(source_path, target_path):
    source_path = Path(source_path).resolve(strict=True)
    target_path = Path(target_path).resolve(strict=True)
    if source_path.samefile(target_path):
        raise ValueError("Укажи разные файлы исходной и Telegram-базы")
    with closing(sqlite3.connect(source_path.as_uri() + "?mode=ro", uri=True)) as source, \
            closing(sqlite3.connect(target_path, timeout=10)) as target:
        for db, expected in ((source, "demo"), (target, "live")):
            mode = db.execute("SELECT value FROM settings WHERE key='mode'").fetchone()
            if mode != (expected,):
                raise ValueError(f"Ожидалась база в режиме {expected}")
        source.execute("BEGIN")
        with target:
            target.execute("BEGIN IMMEDIATE")
            return transfer(source, target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--target", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(copy_published(args.source, args.target), ensure_ascii=False, indent=2))
