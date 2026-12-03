# WebFileManager

[Русский](README.md) | **English**

A self-hosted web file manager for a single storage directory. Built with Flask and vanilla JavaScript, with Russian and English interfaces and no external CDN dependencies.

## Features

- Grid and list views, image thumbnails, sorting, recursive search, favorites, and recent files.
- Upload files and folders by picker or drag and drop with directory structure preserved; queue with pause, cancellation, retries, and resume from the server-acknowledged offset.
- Choose to overwrite, keep both, or skip on name conflicts; per-file progress, transfer speed, and time remaining.
- Create, rename, copy, move, and download files and folders.
- Trash with restore, permanent deletion, and automatic cleanup after 30 days.
- Create and extract ZIP archives, download folders as ZIP, and block unsafe paths and symbolic links.
- Background queue for archiving, extraction, and deletion with progress, current file, notifications, and completed task history.
- Public links for files and folders: preview and download or receive files without access to the rest of the storage. Expiration, separate password, download limit, and revocation; the token is shown only when created.
- Preview images, audio, video, text, and PDF files; edit text files with modification conflict detection.
- Extract text from DOCX, XLSX, PPTX, ODT, and ODS documents. Office previews preserve text and table values, not the original layout.
- Dual-panel FAR-style mode with `Tab`, arrows, `Insert`, and `F3`–`F8` shortcuts.
- Light and dark themes, adjustable icon size and list density, Russian and English localization.
- Password-hash authentication, login throttling, CSRF protection, storage root confinement, security headers, and a sandboxed systemd unit.
- Local PDF.js viewer; no third-party service receives your documents.

## Screenshots

### Main interface

![WebFileManager main interface in the light theme](docs/screenshots/01-main-light.png)

### PDF preview

![PDF document preview](docs/screenshots/02-pdf-preview.png)

### Dual-panel mode

![FAR-style dual-panel mode](docs/screenshots/03-dual-panel.png)

### Dark theme and list view

![Dark theme and list view](docs/screenshots/04-dark-list.png)

### Mobile version

![WebFileManager on a smartphone screen](docs/screenshots/05-mobile.png)

### Recursive search

![Search files across the entire storage](docs/screenshots/06-global-search.png)

### Trash

![Trash with file restoration](docs/screenshots/07-trash.png)

### Upload queue

![Pause and resume in the upload queue](docs/screenshots/08-upload-queue.png)

### Background tasks

![ZIP creation progress](docs/screenshots/09-background-tasks.png)

### Public links

![File preview through a public link](docs/screenshots/10-public-links.png)

## Requirements

- Python 3.10 or newer.
- A modern browser with JavaScript enabled.
- Linux with systemd for the supplied production service unit (optional).

## Quick start

Clone the repository and install the dependencies:

```bash
git clone https://github.com/ArsIS-02/webfilemanager.git
cd webfilemanager
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
mkdir -p data
cp webfilemanager.env.example .env
```

Generate a password hash and a persistent session secret:

```bash
.venv/bin/python -c 'from werkzeug.security import generate_password_hash; print(generate_password_hash(input("Password: ")))'
.venv/bin/python -c 'import secrets; print(secrets.token_hex(32))'
```

Edit `.env`: paste the generated values between the single quotes of `WEBFM_PASS_HASH` and `SECRET_KEY`. Then start the server:

```bash
set -a && source .env && set +a && .venv/bin/python app.py
```

Open `http://127.0.0.1:8081`. The default username is `admin`; the password is the one used to generate the hash. Files are served from `./data` by default.

The built-in Flask server is intended for local evaluation. Use Gunicorn and an HTTPS reverse proxy in production.

Background tasks run in two threads inside the application process. Their list and progress are kept in memory and cleared when the service restarts; completed file changes are preserved. Use one Gunicorn process with multiple threads, as configured in the supplied service unit, for a reliable queue and accurate download counters.

## Configuration

The application reads environment variables; it does not load `.env` automatically. The quick-start command exports them through the shell, while systemd reads the configured `EnvironmentFile`.

| Variable | Default | Description |
| --- | --- | --- |
| `ROOT_DIR` | `./data` | Existing directory exposed by the file manager. |
| `WEBFM_ROOT_NAME` | `Files` | Display name of the storage root. |
| `WEBFM_USER` | `user` in the app, `admin` in the example | Login username. |
| `WEBFM_PASS_HASH` | — | Werkzeug password hash. Required unless `WEBFM_PASS` is set. |
| `WEBFM_PASS` | — | Plain-text password alternative; prefer `WEBFM_PASS_HASH`. |
| `SECRET_KEY` | — | Persistent random Flask session secret. Required. |
| `HOST` | `127.0.0.1` | Listen address used by `python app.py`. |
| `PORT` | `8081` | Listen port used by `python app.py`. |
| `WEBFM_SECURE_COOKIE` | `0` | Set to `1` when the application is accessed through HTTPS. |
| `WEBFM_TRUST_PROXY` | `0` | Set to `1` only behind one trusted reverse proxy. |
| `WEBFM_MAX_UPLOAD_BYTES` | `17179869184` | Maximum size of one file (16 GiB). |
| `WEBFM_UPLOAD_SESSION_HOURS` | `24` | How long incomplete uploads are kept for resume; `0` disables automatic cleanup. |
| `WEBFM_TEXT_FILE_LIMIT` | `2097152` | Maximum text preview/edit size (2 MiB). |
| `WEBFM_TRASH_RETENTION_DAYS` | `30` | Number of days to keep trash items; `0` disables automatic cleanup. |
| `WEBFM_ARCHIVE_MAX_BYTES` | `10737418240` | Maximum total uncompressed file size for a ZIP operation (10 GiB). |
| `WEBFM_ARCHIVE_MAX_FILES` | `10000` | Maximum number of files in a ZIP operation. |

## Production with systemd

The supplied `webfilemanager.service` expects the application in `/opt/webfilemanager`, storage in `/srv/webfilemanager/data`, and configuration in `/etc/webfilemanager/webfilemanager.env`.

Create the service account and directories from the repository checkout:

```bash
sudo useradd --system --home-dir /opt/webfilemanager --shell /usr/sbin/nologin webfilemanager
sudo mkdir -p /opt/webfilemanager /srv/webfilemanager/data /etc/webfilemanager
sudo cp -a app.py requirements.txt static templates webfilemanager.env.example /opt/webfilemanager/
sudo python3 -m venv /opt/webfilemanager/.venv
sudo /opt/webfilemanager/.venv/bin/pip install -r /opt/webfilemanager/requirements.txt
sudo cp /opt/webfilemanager/webfilemanager.env.example /etc/webfilemanager/webfilemanager.env
```

Edit `/etc/webfilemanager/webfilemanager.env`, set `ROOT_DIR=/srv/webfilemanager/data`, and fill in the password hash and secret. For HTTPS, set `WEBFM_SECURE_COOKIE=1` and `WEBFM_TRUST_PROXY=1`. Then install and start the service:

```bash
sudo chown -R webfilemanager:webfilemanager /opt/webfilemanager /srv/webfilemanager/data
sudo chmod 600 /etc/webfilemanager/webfilemanager.env
sudo cp webfilemanager.service /etc/systemd/system/webfilemanager.service
sudo systemctl daemon-reload
sudo systemctl enable --now webfilemanager
```

The unit binds Gunicorn to `127.0.0.1:8081`. Configure your reverse proxy to forward requests to that address. If you expose the port directly instead, adjust the bind address in the unit and use a firewall; the application itself does not provide TLS.

## Security notes

- Use a strong unique password and HTTPS. Do not commit `.env` or production configuration.
- Enable `WEBFM_TRUST_PROXY` only when requests arrive through exactly one trusted proxy; otherwise clients may spoof forwarding headers.
- The service account needs write access to `ROOT_DIR` for uploads and file operations.
- Trash uses the `.webfm-trash` service directory and consumes storage space. Permanent deletion and emptying the trash are irreversible; keep independent backups of important data.
- A public link is a secret that exposes the selected file or the entire contents of the selected folder. Share it only with the intended recipient and use HTTPS, expiration, a separate password, and a download limit. File-receiving links do not allow reading or overwriting content. Metadata and token hashes are stored in `.webfm-shares`; deleting or renaming the source makes the link stop working.
- This is a single-user file manager, not a multi-tenant permission system.

## Third-party components

PDF.js 4.10.38 is distributed under Apache License 2.0. Its license is included in `static/vendor/pdfjs/LICENSE`.

## License

WebFileManager is available under the [MIT License](LICENSE).
