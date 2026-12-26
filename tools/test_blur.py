# -*- coding: utf-8 -*-
"""Тест ядра размытия Blur Shield в реальном браузерном движке (Playwright Chromium)."""
import os
import sys
import json
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, "background.js"), encoding="utf-8").read()
start = src.index("function blurShieldMain(command, incomingSettings) {")
end = src.index("/* --------------------------------------------------------------------------\n * Фоновая часть")
fn_src = src[start:end].rstrip()
assert fn_src.endswith("}")

HTML = """<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Тест Blur Shield</title></head>
<body>
<h1>Контакты компании</h1>
<p id="emails">Почта: support@example.com, второе — Ivan.Petrov+test@sub.domain.ru.</p>
<p id="phones">Телефоны: +7 (999) 123-45-67 и 8 800 555-35-35. Ещё +49 30 12345678.</p>
<p id="cards">Карта: 4111 1111 1111 1111. Неверная: 1234 5678 9012 3456. Число 1234567890123.</p>
<p id="names">Имена: Иван Петров, Анна Смирнова, Пётр Ильич Чайковский, И. И. Иванов, John Smith, Maria Garcia.</p>
<p id="notnames">Не имена: Москва Россия, Новости Политика, Sign In, Read More, Иван, Надежда.</p>
<p id="custom">Свои: ООО Ромашка и @my_nickname.</p>
<p id="links">Ссылки: <a href="mailto:test@example.com">test@example.com</a>, <a href="tel:+79991234567">+7 999 123-45-67</a>.</p>
<p id="date">Дата 26.12.2026 08:08:10 не телефон.</p>
<pre id="code">code@example.com</pre>
<script>var x = "script@example.com";</script>
</body></html>"""

SETTINGS = {"emails": True, "phones": True, "cards": True, "names": True,
            "extraWords": "ООО Ромашка\n@my_nickname", "blur": 8}


def spans(page):
    return page.evaluate("""() => Array.from(document.querySelectorAll('[data-blur-shield="1"]')).map(s => ({cat: s.getAttribute('data-blur-shield-cat'), text: s.textContent}))""")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.set_content(HTML)
        page.evaluate("window.blurShieldMain = " + fn_src)
        original = page.evaluate("document.body.innerText")
        assert "support@example.com" in original

        res = page.evaluate("([cmd, st]) => blurShieldMain(cmd, st)", ["toggle", SETTINGS])
        print("toggle on:", json.dumps(res, ensure_ascii=False))
        assert res["active"] is True
        sp = spans(page)
        by = {}
        for s in sp:
            by.setdefault(s["cat"], []).append(s["text"])
        print("counts:", {k: len(v) for k, v in by.items()})
        for k, v in by.items():
            print(" ", k, "=>", v)

        expected = {"email": 4, "card": 1, "phone": 4, "name": 6, "custom": 2}
        for k, n in expected.items():
            assert len(by.get(k, [])) == n, f"{k}: got {len(by.get(k, []))}, expected {n}"
        assert "1234 5678 9012 3456" not in " ".join(by.get("card", []))
        assert "4111 1111 1111 1111" in by["card"]
        assert "Пётр Ильич Чайковский" in by["name"], by["name"]
        assert "И. И. Иванов" in by["name"], by["name"]
        assert "John Smith" in by["name"]
        assert "Maria Garcia" in by["name"]
        assert "Иван Петров" in by["name"]
        assert "Анна Смирнова" in by["name"]
        # в «не именах» ничего не размыто
        notnames = page.evaluate("document.querySelector('#notnames').innerText")
        assert "Москва Россия" in notnames and "Sign In" in notnames and "Надежда" in notnames
        # фильтр реально размывает
        style = page.evaluate("getComputedStyle(document.querySelector('[data-blur-shield]')).filter")
        assert "blur" in style, style
        # дата не должна быть телефоном
        assert "26.12.2026" not in " ".join(by.get("phone", [])), by.get("phone")
        # script не должен размываться
        assert all("script@example.com" not in s["text"] for s in sp)

        # текст страницы не изменился визуально по innerText
        after_on = page.evaluate("document.body.innerText")
        assert after_on == original, "innerText changed after blur"

        # повторный клик — всё возвращается
        res2 = page.evaluate("([cmd, st]) => blurShieldMain(cmd, st)", ["toggle", SETTINGS])
        print("toggle off:", json.dumps(res2, ensure_ascii=False))
        assert res2["active"] is False
        assert len(spans(page)) == 0
        after_off = page.evaluate("document.body.innerText")
        assert after_off == original, "innerText changed after restore"
        # DOM restored: нет оставшихся обёрток
        assert page.evaluate("document.querySelectorAll('[data-blur-shield]').length") == 0

        # повторное включение с выключенными именами
        s2 = dict(SETTINGS, names=False, extraWords="")
        res3 = page.evaluate("([cmd, st]) => blurShieldMain(cmd, st)", ["toggle", s2])
        by3 = {}
        for s in spans(page):
            by3.setdefault(s["cat"], []).append(s["text"])
        print("no names counts:", {k: len(v) for k, v in by3.items()})
        assert "name" not in by3 and "custom" not in by3
        assert len(by3.get("email", [])) == 4 and len(by3.get("phone", [])) == 4 and len(by3.get("card", [])) == 1

        # динамическое добавление контента при активном размытии
        page.evaluate("""() => { const p = document.createElement('p'); p.id='dyn'; p.textContent='Новый email: dynamic@new-domain.org'; document.body.appendChild(p); }""")
        page.wait_for_timeout(500)
        dyn = page.evaluate("Array.from(document.querySelectorAll('#dyn [data-blur-shield]')).map(x => x.textContent)")
        print("dynamic spans:", dyn)
        assert dyn == ["dynamic@new-domain.org"], dyn

        # выключаем — динамический контент тоже восстановлен
        page.evaluate("([cmd, st]) => blurShieldMain(cmd, st)", ["toggle", s2])
        assert len(spans(page)) == 0

        # статус
        st = page.evaluate("() => blurShieldMain('status', null)")
        assert st["active"] is False and st["count"] == 0

        browser.close()
        print("ALL TESTS PASSED")


if __name__ == "__main__":
    main()
