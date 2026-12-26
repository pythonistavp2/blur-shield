# Публикация и автообновление Blur Shield

## Важно про безопасность

**Никому не отправляй пароль от аккаунта Mozilla / AMO в чат.** Для автоматизации используй API-ключи AMO и GitHub Secrets — они хранятся в закрытых настройках репозитория и не попадают в код.

## Схема работы

```
git tag v1.1.0 → git push --tags
        │
        ▼
GitHub Actions (.github/workflows/release.yml)
  ├─ сверяет версию в manifest.json с тегом
  ├─ запускает web-ext lint
  ├─ собирает dist/blur-shield-<версия>.zip
  ├─ подписывает / отправляет версию в AMO через API
  │     ├─ канал listed   → версия уходит в каталог AMO (ревью), обновления раздаёт AMO
  │     └─ канал unlisted → подписанный XPI + updates.json кладутся в GitHub Release,
  │                          Firefox обновляется с GitHub по update_url
  └─ создаёт GitHub Release с файлами
```

В самом расширении при открытии настроек выполняется проверка последнего релиза GitHub. Если версия новее — показывается предложение **«Разрешить обновление?»**. Согласие сохраняется, и когда Firefox получает обновление (`runtime.onUpdateAvailable`), фон применяет его (`runtime.reload()`), только если версия совпадает с разрешённой.

## Что нужно сделать один раз

### 1. GitHub-репозиторий

Создать **публичный** репозиторий `pythonistavp2/blur-shield` (публичный нужен, чтобы Firefox мог скачивать `updates.json` и подписанный XPI с GitHub Releases). Загрузить туда содержимое папки `blur-shield` (это корень репозитория).

### 2. API-ключ AMO

1. Открыть https://addons.mozilla.org/ru/developers/addon/api/key/ под своим аккаунтом.
2. Сгенерировать пару **JWT issuer / JWT secret**.
3. В GitHub-репозитории: **Settings → Secrets and variables → Actions → Secrets** добавить:
   - `AMO_JWT_ISSUER` — JWT issuer;
   - `AMO_JWT_SECRET` — JWT secret.

Секреты не выводятся в логи и не попадают в код.

### 3. Канал публикации

В **Settings → Secrets and variables → Actions → Variables** создать переменную:

- `AMO_CHANNEL = listed` — публикация в каталог AMO (по умолчанию, если переменная не задана). Обновления раздаёт AMO.
- `AMO_CHANNEL = unlisted` — self-hosted: подписанный XPI и `updates.json` публикуются в GitHub Releases, Firefox обновляется с GitHub по `update_url`.

### 4. Первый выпуск в AMO (только для listed)

Если `web-ext sign --channel listed` для нового дополнения вернёт ошибку «add-on not found» — один раз загрузи `dist/blur-shield-1.1.0.zip` вручную через Developer Hub:
1. https://addons.mozilla.org/ru/developers/ → «Отправить новое дополнение».
2. Выбрать **On this site (listed)**, загрузить ZIP.
3. Заполнить карточку (текст и скриншоты — в `store/listing-ru.md` и `store/`).
4. После одобрения последующие версии можно отправлять тегами через GitHub Actions.

## Как выпускать обновления

1. Поднять версию в `manifest.json` (например, `1.1.1`), обновить `CHANGELOG.md`.
2. Закоммитить изменения:
   ```powershell
   git add .
   git commit -m "Release 1.1.1"
   git tag v1.1.1
   git push origin main --tags
   ```
3. GitHub Actions соберёт, подпишет/отправит версию в AMO и создаст GitHub Release.
4. Когда у пользователей откроются настройки расширения и GitHub уже содержит новый релиз, появится предложение «Разрешить обновление?».

## Локальная проверка

```powershell
python tools/build_zip.py
python tools/stage_extension.py --out build/ext-listed
python tools/stage_extension.py --out build/ext-unlisted --selfhosted
python tools/make_updates.py --version 1.1.0 --xpi-url https://github.com/pythonistavp2/blur-shield/releases/download/v1.1.0/blur-shield-1.1.0.xpi --out build/updates.json
python tools/test_update.py
```

## Что не умеет расширение

- Оно не может установить неподписанный XPI: Firefox ставит только подписанные дополнения (AMO listed или AMO unlisted).
- Оно не может заставить Firefox обновиться, если версия ещё не одобрена в AMO (для канала `listed`) — в этом случае в настройках останется ссылка «Открыть релиз».
- Отключить автоматические обновления Firefox из расширения нельзя; предложение «Разрешить обновление?» управляет применением уже полученного обновления (`runtime.reload()`), а не отключает проверку обновлений браузером.
