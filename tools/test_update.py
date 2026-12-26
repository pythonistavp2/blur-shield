# -*- coding: utf-8 -*-
"""Тест логики проверки обновлений в настройках Blur Shield (Playwright Chromium, мок browser/fetch)."""
import os
import sys
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OPTIONS_URL = Path(os.path.join(ROOT, "options", "options.html")).resolve().as_uri()
CURRENT = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))["version"]


def make_page(browser, storage=None, fetch_spec=None, allow_reload=None):
    page = browser.new_page(viewport={"width": 1000, "height": 900})
    config = {
        "storage": storage or {},
        "fetch": fetch_spec if fetch_spec is not None else {"json": {"tag_name": "v" + CURRENT, "html_url": "https://github.com/pythonistavp2/blur-shield/releases/tag/v" + CURRENT}},
        "allowReload": bool(allow_reload),
        "version": CURRENT,
    }
    mock = r"""
    (() => {
      const cfg = __CONFIG__;
      const state = {
        storage: JSON.parse(JSON.stringify(cfg.storage)),
        fetch: cfg.fetch,
        fetchCalls: [],
        messages: [],
        checks: 0,
        allowReload: !!cfg.allowReload,
        version: cfg.version
      };
      window.__mock = state;
      window.browser = {
        runtime: {
          getManifest: () => ({ version: state.version }),
          sendMessage: async (msg) => {
            state.messages.push(msg);
            if (msg && msg.type === 'bs-apply-update') {
              if (state.allowReload) return { reloading: true, version: msg.version };
              return { reloading: false, pending: null };
            }
            return undefined;
          },
        },
        storage: {
          local: {
            get: async (key) => {
              if (typeof key === 'string') return { [key]: state.storage[key] };
              if (Array.isArray(key)) { const out = {}; for (const k of key) out[k] = state.storage[k]; return out; }
              return JSON.parse(JSON.stringify(state.storage));
            },
            set: async (obj) => {
              state.storage = Object.assign({}, state.storage, obj);
              state.sets = (state.sets || 0) + 1;
            },
            remove: async (keys) => {
              for (const k of (Array.isArray(keys) ? keys : [keys])) delete state.storage[k];
            }
          }
        }
      };
      // runtime.requestUpdateCheck в Firefox отсутствует — специально его не добавляем.
      window.fetch = async (url, opts) => {
        state.fetchCalls.push(String(url));
        if (state.fetch && state.fetch.error) throw new Error(state.fetch.error);
        const status = state.fetch && state.fetch.status ? state.fetch.status : 200;
        return {
          ok: status >= 200 && status < 300,
          status,
          json: async () => (state.fetch ? state.fetch.json : {})
        };
      };
    })();
    """.replace("__CONFIG__", json.dumps(config))
    page.add_init_script(mock)
    page.goto(OPTIONS_URL)
    return page


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # 1. Доступно обновление 1.2.0 — баннер появляется сам при открытии настроек
        rel = {
            "tag_name": "v9.9.9",
            "html_url": "https://github.com/pythonistavp2/blur-shield/releases/tag/v9.9.9",
        }
        page = make_page(browser, fetch_spec={"json": rel}, allow_reload=True)
        page.wait_for_selector("#update-banner:not([hidden])", timeout=5000)
        assert "9.9.9" in page.inner_text("#banner-version")
        assert CURRENT in page.inner_text("#banner-current")
        assert "Доступно обновление 9.9.9" in page.inner_text("#update-result")
        calls = page.evaluate("window.__mock.fetchCalls")
        assert len(calls) == 1 and "api.github.com/repos/pythonistavp2/blur-shield/releases/latest" in calls[0], calls
        print("1) auto-check banner OK:", page.inner_text("#banner-version"))

        # "Позже" скрывает баннер
        page.click("#banner-later")
        assert page.is_hidden("#update-banner")
        assert "Напомним" in page.inner_text("#update-result")

        # "Проверить сейчас" возвращает баннер, "Разрешить обновление" сохраняет согласие и просит фон применить
        page.evaluate("window.__mock.allowReload = true")
        page.click("#check-now")
        page.wait_for_selector("#update-banner:not([hidden])", timeout=5000)
        page.click("#banner-allow")
        page.wait_for_function("() => window.__mock.storage.updateConsent && window.__mock.storage.updateConsent.version === '9.9.9'", timeout=5000)
        st = page.evaluate("window.__mock.storage.updateConsent")
        assert st["version"] == "9.9.9" and st["approvedAt"] > 0, st
        mock = page.evaluate("({messages: window.__mock.messages})")
        assert any(m.get("type") == "bs-apply-update" and m.get("version") == "9.9.9" for m in mock["messages"]), mock
        page.wait_for_function("() => document.getElementById('banner-status').textContent.includes('применяется')", timeout=5000)
        print("2) allow update (pending) OK:", page.inner_text("#banner-status")[:80])
        page.close()

        # 1b. Разрешение сохранено, но обновление ещё не скачано Firefox — показываем честное ожидание
        page = make_page(browser, fetch_spec={"json": rel}, allow_reload=False)
        page.wait_for_selector("#update-banner:not([hidden])", timeout=5000)
        page.click("#banner-allow")
        page.wait_for_function("() => window.__mock.storage.updateConsent && window.__mock.storage.updateConsent.version === '9.9.9'", timeout=5000)
        page.wait_for_function("() => document.getElementById('banner-status').textContent.includes('Разрешение сохранено')", timeout=5000)
        print("2b) allow update (waiting for Firefox) OK:", page.inner_text("#banner-status")[:80])
        page.close()

        # 2. Версия совпадает — баннера нет
        page = make_page(browser, fetch_spec={"json": {"tag_name": "v" + CURRENT, "html_url": "https://github.com/pythonistavp2/blur-shield/releases/tag/v" + CURRENT}})
        page.wait_for_function("() => document.getElementById('update-result').textContent.includes('последняя версия')", timeout=5000)
        assert page.is_hidden("#update-banner")
        assert "ok" in page.get_attribute("#update-result", "class")
        print("3) up-to-date OK:", page.inner_text("#update-result"))
        page.close()

        # 3. Проверка выключена в настройках — авто-запроса нет, ручная работает
        page = make_page(browser, storage={"settings": {"checkUpdates": False}}, fetch_spec={"json": rel})
        page.wait_for_timeout(500)
        assert page.evaluate("window.__mock.fetchCalls.length") == 0, "fetch must not run when checkUpdates=false"
        assert page.is_hidden("#update-banner")
        page.click("#check-now")
        page.wait_for_selector("#update-banner:not([hidden])", timeout=5000)
        assert page.evaluate("window.__mock.fetchCalls.length") == 1
        print("4) disabled auto-check / manual check OK")
        page.close()

        # 4. Ошибка сети/500 — аккуратно показываем ошибку
        page = make_page(browser, fetch_spec={"status": 500, "json": {}})
        page.wait_for_function("() => document.getElementById('update-result').textContent.includes('Не удалось проверить обновления')", timeout=5000)
        assert "err" in page.get_attribute("#update-result", "class")
        assert page.is_hidden("#update-banner")
        print("5) fetch error OK:", page.inner_text("#update-result"))
        page.close()

        # 4b. Релизов ещё нет (404) — считаем, что установлена актуальная версия
        page = make_page(browser, fetch_spec={"status": 404, "json": {}})
        page.wait_for_function("() => document.getElementById('update-result').textContent.includes('Опубликованных релизов пока нет')", timeout=5000)
        assert "ok" in page.get_attribute("#update-result", "class")
        assert page.is_hidden("#update-banner")
        print("5b) no releases yet OK:", page.inner_text("#update-result"))
        page.close()

        # 5. Сравнение версий (1.10.0 > 1.9.0 и т.п.)
        page = make_page(browser)
        cmp = page.evaluate("""() => [
            compareVersions('1.10.0', '1.9.0'),
            compareVersions('1.2.0', '1.1.0'),
            compareVersions('v1.1.0', '1.1.0'),
            compareVersions('1.1.0', '1.1.1'),
            compareVersions('2.0', '1.99.99')
        ]""")
        assert cmp == [1, 1, 0, -1, 1], cmp
        print("6) version compare OK:", cmp)
        page.close()

        browser.close()
        print("UPDATE TESTS PASSED")


if __name__ == "__main__":
    main()
