"""Optional delivery worker. Use --deliver only for an authorized live instance."""
import argparse
import json
import os
from pathlib import Path
import time

from app import App, ROOT, records, update
from telegram_bot import telegram


def claim(app):
    stamp = int(time.time())
    with app.db() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("UPDATE broadcast_deliveries SET state='unknown',updated=? WHERE state='sending' AND updated<?",
                   (stamp, stamp - 180))
        for item in reversed(records(db, "broadcasts")):
            if item["status"] not in {"queued", "sending"} or item.get("scheduled", stamp) > stamp:
                continue
            bid = item["id"]
            recipient = db.execute("SELECT user_id FROM broadcast_deliveries WHERE broadcast=? AND state='pending' ORDER BY user_id LIMIT 1",
                                   (bid,)).fetchone()
            if recipient is None:
                rows = db.execute("SELECT state,count(*) AS n FROM broadcast_deliveries WHERE broadcast=? GROUP BY state", (bid,))
                counts = {row["state"]: row["n"] for row in rows}
                if not counts.get("sending"):
                    status = "completed_with_errors" if counts.get("failed") or counts.get("unknown") else "completed"
                    update(db, "broadcasts", bid, {"status": status, "delivery_counts": counts})
                continue
            uid = recipient["user_id"]
            user = db.execute("SELECT consent,profile FROM users WHERE id=?", (uid,)).fetchone()
            if not user or not user["consent"] or not json.loads(user["profile"]).get("notifications_enabled"):
                db.execute("UPDATE broadcast_deliveries SET state='skipped',updated=? WHERE broadcast=? AND user_id=?",
                           (stamp, bid, uid))
                return ()
            db.execute("UPDATE broadcast_deliveries SET state='sending',updated=? WHERE broadcast=? AND user_id=?",
                       (stamp, bid, uid))
            if item["status"] == "queued":
                update(db, "broadcasts", bid, {"status": "sending"})
            return bid, uid, item["description"]
    return None


def finish(app, bid, uid, outcome):
    with app.db() as db:
        db.execute("UPDATE broadcast_deliveries SET state=?,updated=? WHERE broadcast=? AND user_id=? AND state='sending'",
                   (outcome, int(time.time()), bid, uid))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--deliver", action="store_true")
    parser.add_argument("--db", type=Path, default=ROOT / "itam-live.sqlite3")
    args = parser.parse_args()
    token = os.environ.get("ITAM_BOT_TOKEN", "").strip()
    if not args.deliver or not token or not args.db.is_file():
        parser.error("Нужны --deliver, токен и существующая база реального режима")
    app = App(args.db, demo=False, token=token)
    try:
        while True:
            work = claim(app)
            if work is None:
                time.sleep(3)
                continue
            if not work:
                continue
            bid, uid, message = work
            try:
                telegram(token, "sendMessage", {"chat_id": uid, "text": message}, timeout=25)
                state = "sent"
            except Exception:
                # The remote service might have accepted a timed-out request.
                state = "unknown"
            finish(app, bid, uid, state)
            time.sleep(.15)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
