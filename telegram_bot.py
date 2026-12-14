"""Optional Telegram polling entry point. Set token and public HTTPS Mini App URL."""
import json
import os
import time
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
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


MAIN_MENU = "🏠 Главное меню"
COWORKING_ACTION = "coworking"
COWORKING_URL = "https://itatmisis.notion.site/ITAM-8657f44d7525437c9b8bcd681fa65634"


def achievements_url(url):
    parts = urlsplit(url)
    query = [(key, value) for key, value in parse_qsl(parts.query, keep_blank_values=True)
             if key != "view"]
    query.append(("view", "achievements"))
    return urlunsplit(parts._replace(query=urlencode(query)))


def send_menu(token, chat_id, url, first_name):
    text = (
        f"Привет, {first_name or 'участник ITAM'}! 👋\n\n"
        "В ITAM Community собраны афиша, курсы, клубы и возможности. "
        "Для открытых мероприятий регистрация не обязательна: «Добавить в планы» нужно "
        "только для напоминания. Если мест мало, мы явно покажем, что нужна заявка.\n\n"
        "На мероприятии нажми «Чекин» и отсканируй QR организатора или отправь фото "
        "этого QR-кода сюда в чат. Код быстро обновляется: отправляй свежий снимок сразу."
    )
    telegram(token, "sendMessage", {
        "chat_id": chat_id,
        "text": text,
        "reply_markup": {"inline_keyboard": [
            [{"text": "🏆 Мои достижения", "web_app": {"url": achievements_url(url)}}],
            [{"text": "✨ Открыть ITAM Community", "web_app": {"url": url}}],
            [{"text": "👥 Коворкинг", "callback_data": COWORKING_ACTION}],
        ]},
    })


def handle_update(token, url, update):
    callback = update.get("callback_query")
    if callback:
        chat = callback.get("message", {}).get("chat", {})
        telegram(token, "answerCallbackQuery", {"callback_query_id": callback["id"]})
        if chat.get("type") == "private" and callback.get("data") == COWORKING_ACTION:
            text = (
                "<b>👥 Коворкинг</b>\n\n"
                "<b>ITAM Coworking</b> — место, где можно учиться, работать и отдыхать с чаем.\n\n"
                "Находится на 5 этаже корпуса Г МИСИС в аудитории Г-513.\n\n"
                "Часы работы: <b>12:00–19:00</b>\n\n"
                f'<a href="{COWORKING_URL}">По ссылке</a> можно узнать, как добраться '
                "до коворкинга, и ознакомиться с правилами пользования."
            )
            telegram(token, "sendMessage", {
                "chat_id": chat["id"],
                "text": text,
                "parse_mode": "HTML",
                "link_preview_options": {"url": COWORKING_URL, "prefer_large_media": True},
            })
        return

    message = update.get("message", {})
    chat = message.get("chat", {})
    if chat.get("type") != "private":
        return
    text = message.get("text", "").strip()
    command = (text.split() or [""])[0].split("@")[0]
    if command in {"/start", "/app", "/help"}:
        # Telegram accepts one reply markup per message.
        telegram(token, "sendMessage", {
            "chat_id": chat["id"],
            "text": "ITAM Community",
            "reply_markup": {"keyboard": [[{"text": MAIN_MENU}]],
                             "resize_keyboard": True, "is_persistent": True},
        })
    elif text != MAIN_MENU:
        return
    send_menu(token, chat["id"], url, message.get("from", {}).get("first_name"))


def main():
    token = os.environ.get("ITAM_BOT_TOKEN", "").strip()
    url = os.environ.get("ITAM_WEBAPP_URL", "").strip()
    target = urlsplit(url)
    if not token or target.scheme != "https" or not target.netloc or target.username:
        raise SystemExit("Задайте ITAM_BOT_TOKEN и публичный HTTPS-адрес ITAM_WEBAPP_URL")
    telegram(token, "setChatMenuButton", {
        "menu_button": {"type": "web_app", "text": "ITAM Community", "web_app": {"url": url}},
    })
    next_offset = 0
    print("Ожидаю команды /start, /app и /help", flush=True)
    while True:
        try:
            updates = telegram(token, "getUpdates", {"offset": next_offset, "timeout": 25,
                                                    "allowed_updates": ["message", "callback_query"]})
            for update in updates:
                handle_update(token, url, update)
                next_offset = update["update_id"] + 1
        except KeyboardInterrupt:
            return
        except Exception as exc:
            print(f"Связь с Telegram прервана ({type(exc).__name__}). Повтор через 5 секунд.", flush=True)
            time.sleep(5)


if __name__ == "__main__":
    main()
