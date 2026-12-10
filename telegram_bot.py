"""Optional Telegram polling entry point. Set token and public HTTPS Mini App URL."""
import json
import os
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


def telegram(token, method, params, timeout=40):
    payload = json.dumps(params).encode("utf-8")
    req = Request(f"https://api.telegram.org/bot{token}/{method}", data=payload,
                  headers={"Content-Type": "application/json"}, method="POST")
    with urlopen(req, timeout=timeout) as response:
        result = json.load(response)
    if not result.get("ok"):
        raise RuntimeError("Telegram API rejected the request")
    return result["result"]


def main():
    token = os.environ.get("ITAM_BOT_TOKEN", "").strip()
    url = os.environ.get("ITAM_WEBAPP_URL", "").strip()
    target = urlsplit(url)
    if not token or target.scheme != "https" or not target.netloc or target.username:
        raise SystemExit("Задайте ITAM_BOT_TOKEN и публичный HTTPS-адрес ITAM_WEBAPP_URL")
    next_offset = 0
    print("Ожидаю команды /start, /app и /help", flush=True)
    while True:
        try:
            updates = telegram(token, "getUpdates", {"offset": next_offset, "timeout": 25,
                                                    "allowed_updates": ["message"]})
            for update in updates:
                msg = update.get("message", {})
                chat = msg.get("chat", {})
                command = (msg.get("text", "").split() or [""])[0].split("@")[0]
                if chat.get("type") == "private" and command in {"/start", "/app", "/help"}:
                    telegram(token, "sendMessage", {"chat_id": chat["id"],
                             "text": "ITAM · Кампус\nАфиша, клубы, участники и личные заявки.",
                             "reply_markup": {"inline_keyboard": [[{"text": "Открыть кампус", "web_app": {"url": url}}]]}})
                next_offset = update["update_id"] + 1
        except KeyboardInterrupt:
            return
        except Exception as exc:
            print(f"Связь с Telegram прервана ({type(exc).__name__}). Повтор через 5 секунд.", flush=True)
            time.sleep(5)


if __name__ == "__main__":
    main()
