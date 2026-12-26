# -*- coding: utf-8 -*-
"""Интеграционный тест Blur Shield в настоящем Firefox (Selenium, временное дополнение)."""
import os
import sys
import json
import time
import shutil
import threading
import functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")
with open(os.path.join(ROOT, "manifest.json"), encoding="utf-8") as _mf:
    VERSION = json.load(_mf)["version"]
DIST_ZIP = os.path.join(ROOT, "dist", f"blur-shield-{VERSION}.zip")
TMP_ZIP = os.path.join(os.environ.get("TEMP", "."), "opencode", "blur-shield-test.zip")
ADDON_ID = "blur-shield@pythonistavp2"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=TOOLS)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def wait(pred, timeout=8, msg="timeout"):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        try:
            v = pred()
            if v:
                return v
        except Exception as e:
            last = e
        time.sleep(0.15)
    raise AssertionError(msg + (f" ({last})" if last else ""))


def counts(driver):
    return driver.execute_script("""return (() => {
      const out = {};
      for (const s of document.querySelectorAll('[data-blur-shield="1"]')) {
        const c = s.getAttribute('data-blur-shield-cat');
        out[c] = (out[c] || 0) + 1;
      }
      return out;
    })()""")


def main():
    os.makedirs(os.path.dirname(TMP_ZIP), exist_ok=True)
    shutil.copyfile(DIST_ZIP, TMP_ZIP)
    srv, port = start_server()
    url = f"http://127.0.0.1:{port}/testpage.html"

    os.environ["MOZ_REMOTE_ALLOW_SYSTEM_ACCESS"] = "1"
    opts = Options()
    opts.add_argument("-headless")
    opts.set_preference("intl.accept_languages", "ru-RU,ru,en-US,en")
    opts.set_preference("browser.shell.checkDefaultBrowser", False)
    opts.set_preference("datareporting.policy.dataSubmissionEnabled", False)
    driver = webdriver.Firefox(options=opts)
    driver.set_page_load_timeout(20)
    try:
        addon_id = driver.install_addon(TMP_ZIP, temporary=True)
        print("installed addon:", addon_id)
        driver.get(url)
        original = driver.find_element(By.TAG_NAME, "body").text
        assert "support@example.com" in original

        def click_action():
            # Нажимаем кнопку расширения в панели «Расширения» (unified extensions).
            driver.set_context("chrome")
            try:
                driver.execute_script("""const panel = document.getElementById('unified-extensions-panel');
                    if (!panel || panel.state !== 'open') {
                      const b = document.getElementById('unified-extensions-button');
                      if (b) b.click();
                    }""")
                time.sleep(0.45)
                ok = driver.execute_script("""const el = document.getElementById('blur-shield_pythonistavp2-BAP') ||
                      document.querySelector('[data-extensionid="blur-shield@pythonistavp2"].unified-extensions-item-action-button');
                    if (!el) return false;
                    el.click();
                    return true;""")
                assert ok, "action button not found in unified extensions panel"
                time.sleep(0.2)
            finally:
                driver.set_context("content")

        click_action()
        wait(lambda: len(driver.find_elements(By.CSS_SELECTOR, '[data-blur-shield="1"]')) > 0, msg="blur did not appear after action click")
        c1 = counts(driver)
        print("after action click:", c1)
        assert c1 == {"email": 3, "phone": 4, "card": 1, "name": 6}, c1

        # Повторный клик — снимаем
        click_action()
        wait(lambda: len(driver.find_elements(By.CSS_SELECTOR, '[data-blur-shield="1"]')) == 0, msg="blur did not clear after second click")
        assert driver.find_element(By.TAG_NAME, "body").text == original

        # Открываем страницу настроек через moz-extension URL
        driver.set_context("chrome")
        uuid = driver.execute_script("return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname", ADDON_ID)
        driver.set_context("content")
        assert uuid, "extension uuid not found"
        driver.get(f"moz-extension://{uuid}/options/options.html")
        WebDriverWait(driver, 10).until(lambda d: d.execute_script("return document.readyState") == "complete")
        # ждём загрузку настроек
        time.sleep(0.4)
        assert driver.find_element(By.ID, "opt-emails").is_selected()
        print("options page title:", driver.title)

        # Меняем настройки: выключаем имена, добавляем свои фразы, сила 10
        driver.execute_script("""const n = document.getElementById('opt-names');
            if (n.checked) n.click();
            document.getElementById('opt-words').value = 'ООО Ромашка\\n@my_nickname';
            document.getElementById('opt-words').dispatchEvent(new Event('input', {bubbles: true}));
            const b = document.getElementById('opt-blur');
            b.value = '10';
            b.dispatchEvent(new Event('input', {bubbles: true}));""")
        wait(lambda: "Сохранено" in driver.find_element(By.ID, "save-state").text, timeout=5, msg="settings not saved")
        print("saved state:", driver.find_element(By.ID, "save-state").text)

        # Возвращаемся на тестовую страницу (новая вкладка/навигация)
        driver.get(url)
        click_action()
        wait(lambda: len(driver.find_elements(By.CSS_SELECTOR, '[data-blur-shield="1"]')) > 0, msg="blur did not appear after settings change")
        c2 = counts(driver)
        print("after settings change:", c2)
        assert "name" not in c2, c2
        assert c2.get("custom") == 2, c2
        assert c2.get("email") == 3 and c2.get("phone") == 4 and c2.get("card") == 1, c2
        blurred_texts = driver.execute_script("return Array.from(document.querySelectorAll('[data-blur-shield-cat=\"custom\"]')).map(function(x){ return x.textContent; })")
        print("custom blurred:", blurred_texts)
        assert set(blurred_texts) == {"ООО Ромашка", "@my_nickname"}
        # сила размытия из настроек (10px для обычного текста 16px: max(10, 6.4)=10)
        flt = driver.execute_script("return getComputedStyle(document.querySelector('[data-blur-shield-cat=\"email\"]')).filter")
        print("filter:", flt)
        assert "blur(10px)" in flt or "blur(10.0px)" in flt, flt

        # Снимаем размытие
        click_action()
        wait(lambda: len(driver.find_elements(By.CSS_SELECTOR, '[data-blur-shield="1"]')) == 0, msg="blur did not clear")
        assert driver.find_element(By.TAG_NAME, "body").text == original

        # Возвращаем настройки по умолчанию через кнопку сброса
        driver.get(f"moz-extension://{uuid}/options/options.html")
        WebDriverWait(driver, 10).until(lambda d: d.execute_script("return document.readyState") == "complete")
        time.sleep(0.4)
        driver.find_element(By.ID, "reset").click()
        wait(lambda: "Сохранено" in driver.find_element(By.ID, "save-state").text, timeout=5, msg="reset not saved")
        assert driver.find_element(By.ID, "opt-names").is_selected()
        print("reset ok")

        print("FIREFOX INTEGRATION TESTS PASSED")
    finally:
        try:
            driver.quit()
        except Exception:
            pass
        srv.shutdown()
        try:
            os.remove(TMP_ZIP)
        except OSError:
            pass


if __name__ == "__main__":
    main()
