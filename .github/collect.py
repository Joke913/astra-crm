"""Produce an allowlisted, short index of public project links. No profiles or bodies."""

import concurrent.futures
import html
import json
import re
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

URLS = {
    "fl": "https://www.fl.ru/rss/projects.xml",
    "freelance": "https://freelance.ru/task",
    "workspace": "https://workspace.ru/tenders/rss/",
}
PUBLISHED = "https://joke913.github.io/astra-crm/jobs.json"
MSK = timezone(timedelta(hours=3))
FORBIDDEN = re.compile(
    r"кворк|kwork|роблокс|roblox|накрут|спам|\bspam\b|взлом|краж[ауи] аккаунт|угон аккаунт|обход.{0,20}(защит|капч|kyc)|вредоносн|стилер|фишинг|malware|фейков|куплю аккаунт|оставить отзывы?|написа\w* отзыв|нагнать трафик|отзыв авито|предоплат.{0,18}доступ|внес.{0,12}залог|введите пароль|пирамида|bit\.ly/|tinyurl\.com|upwork\.com|fiverr\.com",
    re.IGNORECASE,
)
CONTACT = re.compile(
    r"@|https?://|www\.|t\.me/|(?:\+?\d[ ()-]*){9,}|(?:sk-|ghp_)\w{16,}|[<>]|[\u202a-\u202e\u2066-\u2069]",
    re.IGNORECASE,
)
TOPICS = {
    "bots": r"(?<!\w)бот(?:а|ов|ы|у|ом)?\b|chatbot|telegram.bot|\bmini.?app|чат.?бот",
    "ai": r"\bии\b|нейросет|\bai\b|gpt|нейронн|llm",
    "automation": r"автоматизац|интеграц|\bapi\b|\bcrm\b|парсинг|парсер|скрипт|n8n|битрикс.?24|амо.срм|amocrm",
    "sites": r"сайт|сайта|веб|лендинг|верстк|вёрстк|верстать|tilda|wordpress|битрикс|интернет.магазин|frontend|backend|web|html|css|php|react|тильд|landing|домен|хостинг|маркетплейс",
    "code": r"разработ|программи|приложени|python|программ|плагин|расширени|minecraft|браузерн|игр[ауеы]|javascript|сервис|sql|software|доработ|тестиров",
}
TECH = [
    "Telegram",
    "Mini App",
    "Discord",
    "Python",
    "PHP",
    "Tilda",
    "Figma",
    "WordPress",
    "Битрикс",
    "Bitrix",
    "JavaScript",
    "TypeScript",
    "React",
    "Vue",
    "Next.js",
    "Laravel",
    "Django",
    "FastAPI",
    "PostgreSQL",
    "API",
    "CRM",
    "n8n",
    "OpenAI",
    "GPT",
    "ИИ",
    "AI",
    "HTML",
    "CSS",
    "1С",
    "Android",
    "iOS",
    "PWA",
    "Shopify",
    "Excel",
    "WooCommerce",
    "Wix",
    "Node.js",
    "SQL",
]


def clean(text):
    return " ".join(
        html.unescape(re.sub(r"<[^>]{1,500}>", " ", html.unescape(text or ""))).split()
    )


def field(expr, text):
    m = re.search(expr, text, re.DOTALL | re.IGNORECASE)
    return clean(m[1]) if m else ""


def money(raw):
    text = clean(raw)
    currency = re.search(r"₽|руб|\bRUB\b|\bUSD\b|\$|€|\bEUR\b", text, re.IGNORECASE)
    if not currency:
        return None, None, None
    cur = {"USD": "USD", "$": "USD", "€": "EUR", "EUR": "EUR"}.get(
        currency[0].upper(), "RUB"
    )
    nums = re.findall(r"\d+(?: \d{3})*", text[: currency.start()])
    if not nums:
        return None, None, None
    vals = [int(v.replace(" ", "")) for v in nums]
    if max(vals) > 10**11 or not min(vals):
        return None, None, None
    if len(vals) == 2 and vals[1] >= vals[0]:
        return vals[1], cur, str(vals[0])
    if len(vals) != 1:
        return None, None, None
    prefix = field(r"\b(от|до)\s*\d", text).lower()
    if re.search(r"/\s*(час|день|мес)", text):
        return None, None, None
    return vals[0], cur, prefix


def record(source, url, title, date, cat, desc, price, premium=False, deadline=None):
    title = clean(title)
    title = re.sub(
        r"\s*\((?:Бюджет:.*|для всех)\)\s*$", "", title, flags=re.IGNORECASE
    ).strip(" .")
    full = title + " " + cat + " " + desc
    if (
        not title
        or CONTACT.search(title)
        or CONTACT.search(url.split("/", 3)[-1])
        or FORBIDDEN.search(full)
    ):
        return
    if re.search(
        r"объявление закрыто|проект закрыт|исполнитель найден|заказ снят",
        title,
        re.IGNORECASE,
    ):
        return
    primary = title + " " + cat
    topic = next(
        (k for k, r in TOPICS.items() if re.search(r, primary, re.IGNORECASE)), "other"
    )
    if re.search(
        "продвижен|seo|отзыв|видеомейкер|видеомонтаж|скачать видео|амбассадор|картинк|сделать 3д|3d.рендер|съемк|видеокруж|модель карьера|гараж|3[дd].модел|музыкальн|схему KiCad|визитки для|geo / aeo|инстаграм|проверке ссылок|перформанс-роликов|аудит.{0,50}152|контент.менеджер|положительн.{0,10}отзыв|лидогенерац",
        title,
        re.IGNORECASE,
    ):
        topic = "other"
    tags = [
        t
        for t in TECH
        if re.search(r"(?<!\w)" + re.escape(t) + r"(?!\w)", full, re.IGNORECASE)
    ][:5]
    amount, cur, bound = money(price)
    return {
        "source": source,
        "url": url,
        "title": title[:155],
        "published": int(date.timestamp()),
        "expiry": deadline or int(date.timestamp()) + 3 * 86400,
        "topic": topic,
        "tags": tags,
        "budget": amount,
        "currency": cur,
        "bound": bound,
        "premium": premium,
    }


def rss(source, raw):
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise ValueError("DTD")
    for node in ET.fromstring(raw).findall("channel/item")[:150]:
        url = node.findtext("link", "").strip()
        title = node.findtext("title", "")
        desc = clean(node.findtext("description", ""))
        cat = clean(node.findtext("category", ""))
        try:
            date = parsedate_to_datetime(node.findtext("pubDate", ""))
        except (ValueError, TypeError, OverflowError):
            continue
        if not date.tzinfo:
            continue
        end = None
        if source == "fl":
            if not re.fullmatch(r"https://www\.fl\.ru/projects/\d+/[\w%.-]+", url):
                continue
            price = field(r"бюджет\s*:\s*([^),;]{1,38})", clean(title)) or field(
                r"бюджет\s*:\s*([^,;]{1,38}?(?:руб|₽|USD|EUR|\$|€))", desc
            )
        else:
            if not re.fullmatch(r"https://workspace\.ru/tenders/[\w-]+-\d+/", url):
                continue
            until = field(r"при[её]ма заявок\s*:\s*(\d\d\.\d\d\.\d{4})", desc)
            if not until:
                continue
            end = int(
                (
                    datetime.strptime(until, "%d.%m.%Y").replace(tzinfo=MSK)
                    + timedelta(days=1)
                ).timestamp()
            )
            cat = field(r"Требуем\S+ услуг\S*\s*:\s*(.+?) Дата публикации", desc)
            price = field(r"Бюджет\s*:\s*(.+?) Описание", desc)
        yield record(source, url, title, date, cat, desc, price, deadline=end)


def tasks(raw):
    for part in re.findall(
        r'<article class="task-card[^"]*">(.*?)</article>',
        raw.decode("utf-8"),
        re.DOTALL,
    ):
        key = field('href="/task/view/([0-9]+)"', part)
        title = field('class="task-card__title-link"[^>]*>(.*?)</a>', part)
        stamp = field(r'title="(\d\d\.\d\d\.\d{4} \d\d:\d\d)"', part)
        if not key or not stamp or not title:
            continue
        date = datetime.strptime(stamp, "%d.%m.%Y %H:%M").replace(tzinfo=MSK)
        desc = field('class="task-card__desc">(.*?)</p>', part)
        cat = field('class="task-card__chips">(.*?)</div>', part)
        price = field('class="task-card__budget(?: [^"]*)?">(.*?)</div>', part)
        yield record(
            "freelance",
            "https://freelance.ru/task/view/" + key,
            title,
            date,
            cat,
            desc,
            price,
            "task-badge--premium" in part,
        )


def parse(source, raw):
    rows = list(tasks(raw) if source == "freelance" else rss(source, raw))
    if not rows:
        raise ValueError("unexpected feed format")
    return [r for r in rows if r]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(url):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "AstraPersonalReader/1.0 (+https://github.com/Joke913/astra-crm)"
        },
    )
    with urllib.request.build_opener(NoRedirect).open(req, timeout=18) as response:
        raw = response.read(2000001)
        if len(raw) > 2000000:
            raise ValueError("too large")
        return raw


def snapshot(prev, reader=fetch, now=None):
    now = now or int(time.time())

    def collect(src):
        before = prev.get("status", {}).get(src, {})
        old = [j for j in prev.get("items", []) if j["source"] == src]
        if before.get("next", 0) > now:
            return before, old
        try:
            rows = parse(src, reader(URLS[src]))
            return {"ok": True, "at": now, "next": now + 840}, rows
        except Exception as e:  # noqa: BLE001 - isolate each source
            code = getattr(e, "code", None)
            failures = before.get("failures", 0) + 1
            delay = (
                86400
                if code in (401, 403, 429)
                else min(6 * 3600, 900 * 2 ** min(failures, 5))
            )
            if isinstance(e, urllib.error.HTTPError):
                secs = e.headers.get("Retry-After", "")
                if secs.isdecimal():
                    delay = max(delay, int(secs))
            return {
                "ok": False,
                "error": "HTTP " + str(code) if code else type(e).__name__,
                "attempt": now,
                "at": before.get("at", 0),
                "next": now + delay,
                "failures": failures,
            }, old

    result = {"generated": now, "status": {}, "items": []}
    unique = set()
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for src, (state, rows) in zip(URLS, pool.map(collect, URLS)):
            result["status"][src] = state
            for r in rows:
                if (
                    r["url"] in unique
                    or r["expiry"] <= now
                    or r["published"] > now + 300
                    or now - state["at"] > 86400
                ):
                    continue
                unique.add(r["url"])
                result["items"].append(r)
    result["items"].sort(key=lambda a: a["published"], reverse=True)
    return result


if __name__ == "__main__":
    import sys

    try:
        previous = json.loads(fetch(PUBLISHED))
    except (OSError, ValueError, TimeoutError):
        previous = {}
    data = snapshot(previous)
    print("Source status:", data["status"])
    if not data["items"] and not any(r["ok"] for r in data["status"].values()):
        raise SystemExit("No verified data available")
    print("Eligible links:", len(data["items"]))
    Path(sys.argv[1]).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
