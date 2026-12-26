# -*- coding: utf-8 -*-
"""Готовит скриншоты для карточки Blur Shield на addons.mozilla.org (1280x800)."""
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORE = os.path.join(ROOT, "store")
TMP = os.path.join(os.environ.get("TEMP", "."), "opencode", "bs-shots")
os.makedirs(STORE, exist_ok=True)
os.makedirs(TMP, exist_ok=True)


def font(size, bold=False):
    names = ["C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
             "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf"]
    for n in names:
        if os.path.exists(n):
            return ImageFont.truetype(n, size)
    return ImageFont.load_default()


def rounded_paste(canvas, img, xy, radius=14, border="#24344c"):
    x, y = xy
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
    # тень
    shadow = Image.new("RGBA", (w + 40, h + 40), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([20, 24, w + 19, h + 23], radius=radius, fill=(0, 0, 0, 150))
    shadow = shadow.filter(ImageFilter.GaussianBlur(12))
    canvas.alpha_composite(shadow, (x - 20, y - 20))
    canvas.paste(img, (x, y), mask)
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle([x, y, x + w - 1, y + h - 1], radius=radius, outline=border, width=1)


def main():
    testpage = Path(os.path.join(ROOT, "tools", "testpage.html")).resolve().as_uri()
    options = Path(os.path.join(ROOT, "options", "options.html")).resolve().as_uri()
    bg_src = open(os.path.join(ROOT, "background.js"), encoding="utf-8").read()
    start = bg_src.index("function blurShieldMain(command, incomingSettings) {")
    end = bg_src.index("/* --------------------------------------------------------------------------\n * Фоновая часть")
    fn_src = bg_src[start:end].rstrip()

    import json
    version = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))["version"]
    options_mock = r"""
    (() => {
      const storage = {};
      window.browser = {
        runtime: {
          getManifest: () => ({ version: __VERSION__ }),
          sendMessage: async () => ({ reloading: false })
        },
        storage: { local: {
          get: async (key) => (typeof key === 'string' ? { [key]: storage[key] } : storage),
          set: async (obj) => { Object.assign(storage, obj); },
          remove: async () => {}
        } }
      };
      window.fetch = async () => ({
        ok: true, status: 200,
        json: async () => ({ tag_name: 'v' + __VERSION__, html_url: 'https://github.com/pythonistavp2/blur-shield/releases/tag/v' + __VERSION__ })
      });
    })();
    """.replace("__VERSION__", json.dumps(version))

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # --- скриншот страницы настроек ---
        page = browser.new_page(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
        page.add_init_script(options_mock)
        page.goto(options)
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(TMP, "options.png"))
        page.close()

        # --- до / после на тестовой странице ---
        page = browser.new_page(viewport={"width": 900, "height": 900}, device_scale_factor=2)
        page.goto(testpage)
        page.wait_for_timeout(200)
        card = page.locator(".card")
        card.screenshot(path=os.path.join(TMP, "before.png"))
        page.evaluate("window.blurShieldMain = " + fn_src)
        page.evaluate("() => blurShieldMain('toggle', {emails:true, phones:true, cards:true, names:true, extraWords:'', blur:8})")
        page.wait_for_timeout(150)
        card.screenshot(path=os.path.join(TMP, "after.png"))
        page.close()
        browser.close()

    # ---------- собираем промо-скриншот «до/после» ----------
    W, H = 1280, 800
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 255))
    d = ImageDraw.Draw(canvas)
    for y in range(H):
        t = y / (H - 1)
        r = int(8 + 8 * (1 - t)); g = int(13 + 14 * (1 - t)); b = int(21 + 22 * (1 - t))
        d.line([(0, y), (W, y)], fill=(r, g, b, 255))
    # свечения
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([820, -260, 1500, 420], fill=(63, 240, 207, 42))
    gd.ellipse([-320, 480, 420, 1150], fill=(139, 124, 255, 36))
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    canvas.alpha_composite(glow)
    d = ImageDraw.Draw(canvas)

    # шапка
    icon = Image.open(os.path.join(ROOT, "icons", "icon-96.png")).convert("RGBA").resize((92, 92), Image.LANCZOS)
    canvas.alpha_composite(icon, (58, 40))
    d.text((174, 44), "Blur Shield", font=font(46, True), fill=(233, 242, 252, 255))
    d.text((176, 106), "Один клик — и email, телефоны, карты и имена скрыты", font=font(22), fill=(150, 170, 194, 255))

    before = Image.open(os.path.join(TMP, "before.png")).convert("RGB")
    after = Image.open(os.path.join(TMP, "after.png")).convert("RGB")
    panel_w = 560
    def fit(im):
        h = int(im.height * panel_w / im.width)
        return im.resize((panel_w, h), Image.LANCZOS)
    before = fit(before); after = fit(after)
    ph = max(before.height, after.height)
    # подложка карточек
    top = 190
    d.text((64, 152), "До", font=font(22, True), fill=(255, 150, 150, 255))
    d.text((656, 152), "После", font=font(22, True), fill=(63, 240, 207, 255))
    frame_h = ph + 28
    for x in (64, 656):
        d.rounded_rectangle([x, top, x + panel_w, top + frame_h], radius=16, fill=(13, 21, 35, 255), outline=(36, 52, 76, 255), width=1)
    canvas.paste(before, (64, top + 14))
    canvas.paste(after, (656, top + 14))
    # рамки поверх
    for x in (64, 656):
        d.rounded_rectangle([x, top, x + panel_w, top + frame_h], radius=16, outline=(36, 52, 76, 255), width=1)

    footer = "Работает локально  ·  без сети и аналитики  ·  счётчик на иконке  ·  свои слова и фразы"
    d.text((64, top + frame_h + 34), footer, font=font(17), fill=(125, 144, 168, 255))
    out1 = os.path.join(STORE, "screenshot-before-after.png")
    canvas.convert("RGB").save(out1, "PNG", optimize=True)
    print("saved", out1, canvas.size)

    # ---------- страница настроек: обрезаем/масштабируем под 1280x800 ----------
    opt = Image.open(os.path.join(TMP, "options.png")).convert("RGB")
    if opt.size != (W, H):
        opt = opt.resize((W, H), Image.LANCZOS)
    out2 = os.path.join(STORE, "screenshot-options.png")
    opt.save(out2, "PNG", optimize=True)
    print("saved", out2, opt.size)


if __name__ == "__main__":
    main()
