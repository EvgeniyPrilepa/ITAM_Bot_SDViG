"""Заполняет реальную базу (itam-live.sqlite3) стартовыми событиями, курсами, клубами и менторами.

Тестовые пользователи не создаются. Запускать один раз, когда сервер остановлен:
    python seed_live.py
Повторный запуск ничего не дублирует.
"""
import argparse
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3

from app import ROOT, add, init_db


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=ROOT / "itam-live.sqlite3")
    args = parser.parse_args()

    ids = [int(x) for x in os.environ.get("ITAM_ADMIN_IDS", "").split(",") if x.strip()]
    owner = ids[0] if ids else 0

    db = sqlite3.connect(args.db)
    db.row_factory = sqlite3.Row
    try:
        init_db(db, demo=False)
        if db.execute("SELECT 1 FROM settings WHERE key='live_seed_v1'").fetchone():
            print("База уже заполнена ранее, ничего не изменено.")
            return
        soon = lambda days: (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()

        for title, venue, category, days, desc in [
            ("Как устроен дататон", "Коворкинг, аудитория 204", "Встреча", 2,
             "Разберём кейс от постановки задачи до защиты."),
            ("Введение в дизайн интерфейсов", "Онлайн", "Практикум", 5,
             "Принеси один экран проекта для совместного разбора."),
            ("ITAM Build Night", "Коворкинг ITAM", "Хакатон", 9,
             "Вечер открытых проектов. Можно прийти со своей идеей."),
        ]:
            add(db, "events", owner, {"title": title, "venue": venue, "category": category,
                                      "date": soon(days), "description": desc, "status": "published"})
        add(db, "events", owner, {
            "title": "Мастер-класс по ИИ-агентам", "venue": "Б-734", "category": "Мастер-класс",
            "date": "2026-12-14T18:00:00+03:00",
            "description": "Никита Беловашин и Максим Хандусь разберут, как устроены ИИ-агенты. "
                           "На практической части участники настроят агента и проверят его на тестовом проекте.",
            "status": "published", "participation_policy": "registration", "registration_open": True,
            "source_url": "https://t.me/itatmisis/1890",
        })
        add(db, "courses", owner, {"title": "Python для проектов", "description": "Практический курс по Python.",
                                   "date": soon(7), "venue": "Онлайн", "status": "published"})
        for club, desc in [("AI Knowledge Club", "ML, данные и разбор статей."),
                           ("Design Club", "Интерфейсы, дизайн и студенческие проекты.")]:
            add(db, "clubs", owner, {"title": club, "description": desc})
        add(db, "articles", owner, {"title": "Как присоединиться к ITAM", "category": "Гид",
                                    "description": "Выбери клуб по интересам, заполни профиль и приходи на открытую встречу.",
                                    "status": "published"})
        add(db, "mentors", owner, {"title": "Мария", "category": "Data Science",
                                   "description": "Помогаю с первыми ML-проектами и портфолио.", "status": "published"})
        add(db, "coworking", owner, {"title": "Коворкинг ITAM", "venue": "Аудитория 204", "status": "Открыт",
                                     "description": "Место для совместной работы участников клуба."})
        add(db, "onboarding", owner, {"title": "Открой профиль", "description": "Добавь группу и темы для общения.",
                                      "status": "published"})
        add(db, "onboarding", owner, {"title": "Добавь встречу в планы", "description": "Подбери событие в афише.",
                                      "status": "published"})
        db.execute("INSERT INTO settings VALUES('live_seed_v1','1')")
        db.commit()
        print("Готово: в базу добавлены 4 события, курс, 2 клуба, материал, ментор, коворкинг и онбординг.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
