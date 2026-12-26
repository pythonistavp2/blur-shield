# Политика конфиденциальности Blur Shield / Blur Shield Privacy Policy

**Дата вступления в силу / Effective date:** 26 декабря 2026 г.

## Русский

**Blur Shield не собирает, не хранит и не передаёт никакие пользовательские данные.**

- Содержимое страниц (email, телефоны, номера карт, имена, ссылки, пользовательские фразы) обрабатывается локально в браузере в момент нажатия на иконку расширения и никуда не отправляется.
- Настройки расширения (включённые категории, список своих слов и фраз, сила размытия, согласие на обновление) хранятся только локально в `browser.storage.local` на устройстве пользователя и не покидают его.
- Расширение не читает и не сохраняет содержимое страниц, пока пользователь не нажмёт кнопку размытия; доступ к активной вкладке предоставляется браузером только по действию пользователя (`activeTab`).

**Проверка обновлений.** Для проверки обновлений расширение делает один HTTPS-запрос `GET` к GitHub API:

`https://api.github.com/repos/pythonistavp2/blur-shield/releases/latest`

Запрос выполняется при открытии страницы настроек (если включена опция «Проверять обновления при открытии настроек») или по кнопке «Проверить сейчас». В запросе не передаются ваши данные, содержимое страниц или настройки — только стандартные HTTP-заголовки браузера. Ответ используется лишь для получения номера последней версии и ссылки на релиз. GitHub может видеть IP-адрес и стандартные заголовки запроса в соответствии со своей политикой конфиденциальности: https://docs.github.com/privacy. Проверку обновлений можно отключить в настройках расширения — тогда расширение вообще не обращается к сети.

- Расширение не использует аналитику, телеметрию, рекламу, трекеры и сторонние сервисы.
- Расширение не передаёт данные третьим лицам и не продаёт их.

Связаться с автором: через профиль на addons.mozilla.org — https://addons.mozilla.org/ru/firefox/user/20338543/

## English

**Blur Shield does not collect, store, or transmit any user data.**

- Page data (emails, phone numbers, card numbers, names, links, custom phrases) is processed locally in the browser when the user clicks the extension button and never leaves the device.
- Extension settings (enabled categories, custom words, blur strength, update consent) are stored only locally in `browser.storage.local` on the user's device.
- The extension does not read or save page content until the user triggers blurring; access to the active tab is granted by the browser only on user action (`activeTab`).

**Update check.** To check for updates, the extension makes a single HTTPS `GET` request to the GitHub API:

`https://api.github.com/repos/pythonistavp2/blur-shield/releases/latest`

The request is made when the settings page is opened (if "Check for updates when settings open" is enabled) or when the user clicks "Check now". It does not include page content, settings, or other user data — only standard browser HTTP headers. The response is used only to read the latest version number and release URL. GitHub may see the IP address and standard request headers under its privacy policy: https://docs.github.com/privacy. Update checks can be disabled in the extension settings, in which case the extension makes no network requests at all.

- No analytics, telemetry, ads, trackers, or third-party services.
- No selling or sharing of data with third parties.

Contact: https://addons.mozilla.org/ru/firefox/user/20338543/
