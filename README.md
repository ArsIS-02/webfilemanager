# WebFileManager

**Русский** | [English](README.en.md)

Самохостируемый веб-менеджер файлов для одного каталога хранения. Работает на Flask и vanilla JavaScript, поддерживает русский и английский интерфейсы и не зависит от внешних CDN.

## Возможности

- Представления сеткой и списком, миниатюры изображений, сортировка, рекурсивный поиск, избранное и недавние файлы.
- Загрузка файлов и папок через диалог или перетаскивание с сохранением структуры каталогов; очередь с паузой, отменой, повторными попытками и продолжением с принятой сервером позиции.
- Выбор действия при совпадении имён: заменить, сохранить оба или пропустить; скорость, оставшееся время и прогресс каждого файла.
- Создание, переименование, копирование, перемещение и скачивание файлов и папок.
- Корзина с восстановлением, окончательным удалением и автоматической очисткой через 30 дней.
- Создание и распаковка ZIP-архивов, скачивание папок в ZIP, защита от опасных путей и символических ссылок.
- Фоновая очередь архивирования, распаковки и удаления с прогрессом, текущим файлом, уведомлениями и списком завершённых задач.
- Предпросмотр изображений, аудио, видео, текста и PDF; редактирование текстовых файлов с обнаружением конфликтов изменений.
- Извлечение текста из документов DOCX, XLSX, PPTX, ODT и ODS. Предпросмотр Office сохраняет текст и значения таблиц, но не исходную вёрстку.
- Двухпанельный режим в стиле FAR с клавишами `Tab`, стрелками, `Insert` и сочетаниями `F3`–`F8`.
- Светлая и тёмная темы, настройка размера значков и плотности списка, русская и английская локализация.
- Аутентификация по хешу пароля, ограничение попыток входа, защита от CSRF, ограничение доступа корневым каталогом, защитные заголовки и изолированный systemd-юнит.
- Локальный просмотрщик PDF.js: документы не передаются сторонним сервисам.

## Скриншоты

### Основной интерфейс

![Основной интерфейс WebFileManager в светлой теме](docs/screenshots/01-main-light.png)

### Предпросмотр PDF

![Предпросмотр PDF-документа](docs/screenshots/02-pdf-preview.png)

### Двухпанельный режим

![Двухпанельный режим в стиле FAR](docs/screenshots/03-dual-panel.png)

### Тёмная тема и список файлов

![Тёмная тема и представление списком](docs/screenshots/04-dark-list.png)

### Мобильная версия

![WebFileManager на экране смартфона](docs/screenshots/05-mobile.png)

### Рекурсивный поиск

![Поиск файлов по всему хранилищу](docs/screenshots/06-global-search.png)

### Корзина

![Корзина с восстановлением файлов](docs/screenshots/07-trash.png)

### Очередь загрузок

![Пауза и продолжение загрузки](docs/screenshots/08-upload-queue.png)

### Фоновые задачи

![Прогресс создания ZIP-архива](docs/screenshots/09-background-tasks.png)

## Требования

- Python 3.10 или новее.
- Современный браузер с включённым JavaScript.
- Linux с systemd для использования готового служебного юнита (необязательно).

## Быстрый старт

Клонируйте репозиторий и установите зависимости:

```bash
git clone https://github.com/ArsIS-02/webfilemanager.git
cd webfilemanager
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
mkdir -p data
cp webfilemanager.env.example .env
```

Сгенерируйте хеш пароля и постоянный секрет сессий:

```bash
.venv/bin/python -c 'from werkzeug.security import generate_password_hash; print(generate_password_hash(input("Password: ")))'
.venv/bin/python -c 'import secrets; print(secrets.token_hex(32))'
```

Отредактируйте `.env`: вставьте полученные значения между одинарными кавычками в `WEBFM_PASS_HASH` и `SECRET_KEY`. Затем запустите сервер:

```bash
set -a && source .env && set +a && .venv/bin/python app.py
```

Откройте `http://127.0.0.1:8081`. Имя пользователя по умолчанию — `admin`, пароль — тот, который вы ввели при генерации хеша. По умолчанию файлы обслуживаются из каталога `./data`.

Встроенный сервер Flask предназначен для локального ознакомления. В production используйте Gunicorn и HTTPS reverse proxy.

Фоновые задачи выполняются двумя потоками внутри процесса приложения. Их список и прогресс хранятся в памяти и очищаются при перезапуске службы; уже завершённые файловые изменения сохраняются. Для корректной работы очереди используйте один процесс Gunicorn с несколькими потоками, как в поставляемом юните.

## Настройка

Приложение читает переменные окружения и не загружает `.env` автоматически. Команда быстрого запуска экспортирует их через shell, а systemd читает указанный `EnvironmentFile`.

| Переменная | По умолчанию | Описание |
| --- | --- | --- |
| `ROOT_DIR` | `./data` | Существующий каталог, доступный через файловый менеджер. |
| `WEBFM_ROOT_NAME` | `Files` | Отображаемое имя корневого каталога. |
| `WEBFM_USER` | `user` в приложении, `admin` в примере | Имя пользователя для входа. |
| `WEBFM_PASS_HASH` | — | Хеш пароля Werkzeug. Обязателен, если не задан `WEBFM_PASS`. |
| `WEBFM_PASS` | — | Альтернатива с паролем в открытом виде; предпочтительнее `WEBFM_PASS_HASH`. |
| `SECRET_KEY` | — | Постоянный случайный секрет сессий Flask. Обязателен. |
| `HOST` | `127.0.0.1` | Адрес прослушивания при запуске через `python app.py`. |
| `PORT` | `8081` | Порт прослушивания при запуске через `python app.py`. |
| `WEBFM_SECURE_COOKIE` | `0` | Установите `1`, если приложение доступно через HTTPS. |
| `WEBFM_TRUST_PROXY` | `0` | Установите `1` только при работе за одним доверенным reverse proxy. |
| `WEBFM_MAX_UPLOAD_BYTES` | `17179869184` | Максимальный размер одного файла (16 ГиБ). |
| `WEBFM_UPLOAD_SESSION_HOURS` | `24` | Срок хранения незавершённой загрузки для продолжения; `0` отключает автоматическую очистку. |
| `WEBFM_TEXT_FILE_LIMIT` | `2097152` | Максимальный размер текста для предпросмотра и редактирования (2 МиБ). |
| `WEBFM_TRASH_RETENTION_DAYS` | `30` | Срок хранения элементов в корзине в днях; `0` отключает автоматическую очистку. |
| `WEBFM_ARCHIVE_MAX_BYTES` | `10737418240` | Максимальный суммарный размер файлов в ZIP (10 ГиБ). |
| `WEBFM_ARCHIVE_MAX_FILES` | `10000` | Максимальное количество файлов в ZIP-операции. |

## Production с systemd

Поставляемый `webfilemanager.service` предполагает размещение приложения в `/opt/webfilemanager`, хранилища в `/srv/webfilemanager/data`, а конфигурации в `/etc/webfilemanager/webfilemanager.env`.

Создайте служебную учётную запись и каталоги из каталога с клонированным репозиторием:

```bash
sudo useradd --system --home-dir /opt/webfilemanager --shell /usr/sbin/nologin webfilemanager
sudo mkdir -p /opt/webfilemanager /srv/webfilemanager/data /etc/webfilemanager
sudo cp -a app.py requirements.txt static templates webfilemanager.env.example /opt/webfilemanager/
sudo python3 -m venv /opt/webfilemanager/.venv
sudo /opt/webfilemanager/.venv/bin/pip install -r /opt/webfilemanager/requirements.txt
sudo cp /opt/webfilemanager/webfilemanager.env.example /etc/webfilemanager/webfilemanager.env
```

Отредактируйте `/etc/webfilemanager/webfilemanager.env`, установите `ROOT_DIR=/srv/webfilemanager/data` и укажите хеш пароля и секрет. Для HTTPS установите `WEBFM_SECURE_COOKIE=1` и `WEBFM_TRUST_PROXY=1`. Затем установите и запустите службу:

```bash
sudo chown -R webfilemanager:webfilemanager /opt/webfilemanager /srv/webfilemanager/data
sudo chmod 600 /etc/webfilemanager/webfilemanager.env
sudo cp webfilemanager.service /etc/systemd/system/webfilemanager.service
sudo systemctl daemon-reload
sudo systemctl enable --now webfilemanager
```

Юнит привязывает Gunicorn к `127.0.0.1:8081`. Настройте reverse proxy для передачи запросов на этот адрес. Если вместо этого вы открываете порт напрямую, измените адрес привязки в юните и настройте firewall: приложение само не обеспечивает TLS.

## Рекомендации по безопасности

- Используйте надёжный уникальный пароль и HTTPS. Не добавляйте `.env` или production-конфигурацию в репозиторий.
- Включайте `WEBFM_TRUST_PROXY` только если запросы проходят ровно через один доверенный proxy; иначе клиенты смогут подделывать заголовки пересылки.
- Служебной учётной записи нужен доступ на запись к `ROOT_DIR` для загрузки и файловых операций.
- Корзина хранится в служебном каталоге `.webfm-trash` и занимает место в хранилище. Окончательное удаление и очистка корзины необратимы; храните независимые резервные копии важных данных.
- Это однопользовательский файловый менеджер, а не многопользовательская система разграничения прав.

## Сторонние компоненты

PDF.js 4.10.38 распространяется по лицензии Apache License 2.0. Её текст находится в `static/vendor/pdfjs/LICENSE`.

## Лицензия

WebFileManager доступен по [лицензии MIT](LICENSE).
