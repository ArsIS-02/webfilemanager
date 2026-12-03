import hmac
import io
import mimetypes
import os
import re
import secrets
import shutil
import stat
import tempfile
import threading
import time
import zipfile
from collections import defaultdict, deque
from datetime import datetime, timedelta
from functools import wraps
from pathlib import Path
from xml.etree import ElementTree

from flask import Flask, Response, jsonify, render_template, request, send_file, session
from PIL import Image, ImageOps, UnidentifiedImageError
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = Path(os.environ.get("ROOT_DIR", str(BASE_DIR / "data"))).expanduser().resolve(strict=True)
ROOT_NAME = os.environ.get("WEBFM_ROOT_NAME", "Files")
AUTH_USER = os.environ.get("WEBFM_USER", "user")
AUTH_PASS = os.environ.get("WEBFM_PASS")
AUTH_PASS_HASH = os.environ.get("WEBFM_PASS_HASH")
SECRET_KEY = os.environ.get("SECRET_KEY")
PORT = int(os.environ.get("PORT", "8081"))
HOST = os.environ.get("HOST", "127.0.0.1")
MAX_UPLOAD_BYTES = int(os.environ.get("WEBFM_MAX_UPLOAD_BYTES", str(16 * 1024**3)))
TEXT_FILE_LIMIT = int(os.environ.get("WEBFM_TEXT_FILE_LIMIT", str(2 * 1024**2)))
SECURE_COOKIE = os.environ.get("WEBFM_SECURE_COOKIE", "0").lower() in {"1", "true", "yes"}
TRUST_PROXY = os.environ.get("WEBFM_TRUST_PROXY", "0").lower() in {"1", "true", "yes"}
LOGIN_WINDOW_SECONDS = 300
LOGIN_BLOCK_SECONDS = 60
LOGIN_MAX_ATTEMPTS = 5
TEXT_EXTENSIONS = {
    ".c", ".cfg", ".conf", ".cpp", ".css", ".csv", ".go", ".h", ".hpp",
    ".html", ".ini", ".java", ".js", ".json", ".log", ".md", ".php", ".py",
    ".rb", ".rs", ".sh", ".sql", ".svg", ".toml", ".ts", ".txt", ".xml", ".yaml", ".yml",
}

if not ROOT_DIR.is_dir():
    raise RuntimeError(f"ROOT_DIR is not a directory: {ROOT_DIR}")
if not AUTH_PASS and not AUTH_PASS_HASH:
    raise RuntimeError("Set WEBFM_PASS_HASH or WEBFM_PASS")
if not SECRET_KEY:
    raise RuntimeError("Set SECRET_KEY to a persistent random value")

app = Flask(__name__)
app.config.update(
    SECRET_KEY=SECRET_KEY,
    MAX_CONTENT_LENGTH=MAX_UPLOAD_BYTES,
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=SECURE_COOKIE,
    PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
)
if TRUST_PROXY:
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

mimetypes.init()
Image.MAX_IMAGE_PIXELS = 50_000_000
_login_failures = defaultdict(deque)
_login_blocks = {}
_login_lock = threading.Lock()


class InvalidPath(ValueError):
    pass


def relative_path(path):
    path = Path(path)
    if path == ROOT_DIR:
        return ""
    return path.relative_to(ROOT_DIR).as_posix()


def ensure_within_root(path):
    try:
        Path(path).relative_to(ROOT_DIR)
    except ValueError as exc:
        raise InvalidPath("Path is outside the storage root") from exc


def safe_path(rel_path="", *, follow_final=True):
    if not isinstance(rel_path, str) or "\x00" in rel_path:
        raise InvalidPath("Invalid path")
    raw_path = Path(rel_path)
    if raw_path.is_absolute():
        raise InvalidPath("Absolute paths are not allowed")

    if follow_final:
        target = (ROOT_DIR / raw_path).resolve(strict=True)
        ensure_within_root(target)
        return target

    if rel_path in {"", "."}:
        raise InvalidPath("The storage root cannot be modified")
    validate_name(raw_path.name)
    parent = (ROOT_DIR / raw_path.parent).resolve(strict=True)
    ensure_within_root(parent)
    return parent / raw_path.name


def validate_name(name):
    if not isinstance(name, str):
        raise ValueError("Invalid name")
    if not name or name in {".", ".."} or name != name.strip():
        raise ValueError("Invalid name")
    if "/" in name or "\\" in name or "\x00" in name or len(name.encode()) > 255:
        raise ValueError("Invalid name")


def new_child(parent, name):
    validate_name(name)
    ensure_within_root(parent)
    return parent / name


def path_exists(path):
    return os.path.lexists(path)


def entry_to_dict(entry):
    raw_path = Path(entry.path)
    is_symlink = raw_path.is_symlink()
    accessible = True
    try:
        resolved = raw_path.resolve(strict=True)
        ensure_within_root(resolved)
        info = resolved.stat()
        is_dir = resolved.is_dir()
    except (OSError, InvalidPath):
        accessible = False
        info = entry.stat(follow_symlinks=False)
        is_dir = False

    mime, _ = mimetypes.guess_type(raw_path.name)
    return {
        "name": raw_path.name,
        "path": relative_path(raw_path),
        "is_dir": is_dir,
        "is_symlink": is_symlink,
        "accessible": accessible,
        "size": None if is_dir else info.st_size,
        "modified": datetime.fromtimestamp(info.st_mtime).astimezone().isoformat(timespec="seconds"),
        "modified_ns": info.st_mtime_ns,
        "mime": "inode/directory" if is_dir else (mime or "application/octet-stream"),
        "ext": raw_path.suffix.lower(),
    }


def session_payload():
    token = session.get("csrf_token")
    if not token:
        token = secrets.token_urlsafe(32)
        session["csrf_token"] = token
    return {
        "auth": True,
        "user": session.get("user", AUTH_USER),
        "csrfToken": token,
        "rootName": ROOT_NAME,
        "secureCookie": SECURE_COOKIE,
    }


def require_auth(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("authenticated"):
            return jsonify({"error": "unauthorized"}), 401
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            expected = session.get("csrf_token", "")
            supplied = request.headers.get("X-CSRF-Token", "")
            if not expected or not supplied or not hmac.compare_digest(
                expected.encode(), supplied.encode()
            ):
                return jsonify({"error": "invalid_csrf"}), 403
        return view(*args, **kwargs)

    return wrapped


def login_key():
    return request.remote_addr or "unknown"


def login_retry_after():
    key = login_key()
    now = time.monotonic()
    with _login_lock:
        blocked_until = _login_blocks.get(key, 0)
        if blocked_until > now:
            return max(1, int(blocked_until - now) + 1)
        _login_blocks.pop(key, None)
        failures = _login_failures[key]
        while failures and failures[0] <= now - LOGIN_WINDOW_SECONDS:
            failures.popleft()
    return None


def register_login_failure():
    key = login_key()
    now = time.monotonic()
    with _login_lock:
        failures = _login_failures[key]
        while failures and failures[0] <= now - LOGIN_WINDOW_SECONDS:
            failures.popleft()
        failures.append(now)
        if len(failures) >= LOGIN_MAX_ATTEMPTS:
            _login_blocks[key] = now + LOGIN_BLOCK_SECONDS
            failures.clear()
            return LOGIN_BLOCK_SECONDS
    return None


def clear_login_failures():
    key = login_key()
    with _login_lock:
        _login_failures.pop(key, None)
        _login_blocks.pop(key, None)


def credentials_match(username, password):
    if not isinstance(username, str) or not isinstance(password, str):
        return False
    user_matches = hmac.compare_digest(username.encode(), AUTH_USER.encode())
    if AUTH_PASS_HASH:
        password_matches = check_password_hash(AUTH_PASS_HASH, password)
    else:
        password_matches = hmac.compare_digest(password.encode(), AUTH_PASS.encode())
    return user_matches and password_matches


def json_body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object")
    return data


def is_text_file(path, mime=None):
    mime = mime or mimetypes.guess_type(path.name)[0] or ""
    return mime.startswith("text/") or path.suffix.lower() in TEXT_EXTENSIONS or mime in {
        "application/json", "application/xml", "application/javascript", "application/x-sh",
    }


def file_response(path, *, attachment=False):
    mime, _ = mimetypes.guess_type(path.name)
    if mime in {"image/svg+xml", "text/html", "application/xhtml+xml", "application/xml"}:
        mime = "text/plain"
    response = send_file(
        path,
        mimetype=mime or "application/octet-stream",
        as_attachment=attachment,
        download_name=path.name,
        conditional=True,
        max_age=0,
    )
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; "
        "frame-ancestors 'self'; sandbox"
    )
    return response


def zip_xml(archive, name):
    info = archive.getinfo(name)
    if info.file_size > 20 * 1024**2:
        raise ValueError("Office document XML is too large")
    return ElementTree.fromstring(archive.read(name))


def extract_docx(archive):
    root = zip_xml(archive, "word/document.xml")
    paragraphs = []
    for paragraph in root.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p"):
        text = "".join(
            node.text or ""
            for node in paragraph.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t")
        )
        if text.strip():
            paragraphs.append(text)
    return "\n\n".join(paragraphs)


def extract_pptx(archive):
    slide_names = sorted(
        (name for name in archive.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)),
        key=lambda name: int(re.search(r"(\d+)", Path(name).stem).group(1)),
    )
    slides = []
    for index, name in enumerate(slide_names[:100], start=1):
        root = zip_xml(archive, name)
        paragraphs = []
        for paragraph in root.iter("{http://schemas.openxmlformats.org/drawingml/2006/main}p"):
            text = "".join(
                node.text or ""
                for node in paragraph.iter("{http://schemas.openxmlformats.org/drawingml/2006/main}t")
            )
            if text.strip():
                paragraphs.append(text)
        slides.append(f"--- Slide {index} ---\n" + "\n".join(paragraphs))
    return "\n\n".join(slides)


def extract_xlsx(archive):
    shared_strings = []
    if "xl/sharedStrings.xml" in archive.namelist():
        root = zip_xml(archive, "xl/sharedStrings.xml")
        shared_strings = ["".join(node.itertext()) for node in root]
    workbook = zip_xml(archive, "xl/workbook.xml")
    relationships = zip_xml(archive, "xl/_rels/workbook.xml.rels")
    targets = {
        relationship.attrib["Id"]: relationship.attrib["Target"]
        for relationship in relationships
    }
    sheets = []
    for sheet in workbook.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}sheet"):
        if len(sheets) >= 50:
            break
        relationship_id = sheet.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
        target = targets.get(relationship_id, "")
        target = target.lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target
        root = zip_xml(archive, target)
        rows = []
        for row in root.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}row"):
            values = []
            for cell in row.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}c"):
                cell_type = cell.attrib.get("t")
                if cell_type == "inlineStr":
                    value = "".join(cell.itertext())
                else:
                    value_node = cell.find("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}v")
                    value = value_node.text if value_node is not None and value_node.text else ""
                    if cell_type == "s" and value.isdigit() and int(value) < len(shared_strings):
                        value = shared_strings[int(value)]
                values.append(value)
            rows.append("\t".join(values))
            if len(rows) >= 5000:
                break
        sheets.append(f"--- {sheet.attrib.get('name', 'Sheet')} ---\n" + "\n".join(rows))
    return "\n\n".join(sheets)


def extract_open_document(archive, spreadsheet=False):
    root = zip_xml(archive, "content.xml")
    if not spreadsheet:
        paragraphs = []
        for element in root.iter():
            if element.tag.rsplit("}", 1)[-1] in {"h", "p"}:
                text = "".join(element.itertext()).strip()
                if text:
                    paragraphs.append(text)
        return "\n\n".join(paragraphs)
    tables = []
    for table in root.iter("{urn:oasis:names:tc:opendocument:xmlns:table:1.0}table"):
        rows = []
        for row in table.iter("{urn:oasis:names:tc:opendocument:xmlns:table:1.0}table-row"):
            cells = []
            for cell in row.iter("{urn:oasis:names:tc:opendocument:xmlns:table:1.0}table-cell"):
                text = " ".join("".join(element.itertext()) for element in cell.iter() if element.tag.rsplit("}", 1)[-1] == "p")
                repeated = min(int(cell.attrib.get("{urn:oasis:names:tc:opendocument:xmlns:table:1.0}number-columns-repeated", "1")), 1000)
                cells.extend([text] * repeated)
            rows.append("\t".join(cells))
            if len(rows) >= 5000:
                break
        tables.append(f"--- {table.attrib.get('{urn:oasis:names:tc:opendocument:xmlns:table:1.0}name', 'Table')} ---\n" + "\n".join(rows))
    return "\n\n".join(tables)


def extract_office_document(path):
    with zipfile.ZipFile(path) as archive:
        extension = path.suffix.lower()
        if extension == ".docx":
            return extract_docx(archive)
        if extension == ".xlsx":
            return extract_xlsx(archive)
        if extension == ".pptx":
            return extract_pptx(archive)
        if extension == ".odt":
            return extract_open_document(archive)
        if extension == ".ods":
            return extract_open_document(archive, spreadsheet=True)
    raise ValueError("Unsupported office document")


@app.after_request
def security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; "
        "media-src 'self' blob:; frame-src 'self'; worker-src 'self'; object-src 'none'; "
        "base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
    )
    if request.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.errorhandler(InvalidPath)
def invalid_path(_error):
    return jsonify({"error": "invalid_path"}), 403


@app.errorhandler(RequestEntityTooLarge)
def upload_too_large(_error):
    return jsonify({"error": "upload_too_large"}), 413


@app.errorhandler(OSError)
def operating_system_error(_error):
    app.logger.exception("Unhandled operating system error")
    return jsonify({"error": "operation_failed"}), 500


@app.route("/")
def index():
    lang = request.args.get("lang", "ru")
    if lang not in {"ru", "en"}:
        lang = "ru"
    return render_template("index.html", lang=lang)


@app.route("/favicon.ico")
def favicon():
    return send_file(BASE_DIR / "static" / "favicon.ico", mimetype="image/x-icon", max_age=86400)


@app.route("/api/health")
def api_health():
    return jsonify({"ok": True})


@app.route("/api/login", methods=["POST"])
def api_login():
    retry_after = login_retry_after()
    if retry_after:
        response = jsonify({"error": "too_many_attempts", "retryAfter": retry_after})
        response.status_code = 429
        response.headers["Retry-After"] = str(retry_after)
        return response
    try:
        data = json_body()
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if credentials_match(data.get("username"), data.get("password")):
        clear_login_failures()
        session.clear()
        session["authenticated"] = True
        session["user"] = AUTH_USER
        session["csrf_token"] = secrets.token_urlsafe(32)
        session.permanent = True
        return jsonify({"ok": True, **session_payload()})

    retry_after = register_login_failure()
    if retry_after:
        response = jsonify({"error": "too_many_attempts", "retryAfter": retry_after})
        response.status_code = 429
        response.headers["Retry-After"] = str(retry_after)
        return response
    return jsonify({"error": "invalid_credentials"}), 401


@app.route("/api/logout", methods=["POST"])
@require_auth
def api_logout():
    session.clear()
    return jsonify({"ok": True})


@app.route("/api/me")
def api_me():
    if not session.get("authenticated"):
        return jsonify({"auth": False})
    return jsonify(session_payload())


@app.route("/api/storage")
@require_auth
def api_storage():
    usage = shutil.disk_usage(ROOT_DIR)
    return jsonify({
        "total": usage.total,
        "used": usage.used,
        "free": usage.free,
        "percent": round(usage.used / usage.total * 100, 1),
    })


@app.route("/api/files")
@require_auth
def api_files():
    rel_path = request.args.get("path", "")
    try:
        directory = safe_path(rel_path)
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    if not directory.is_dir():
        return jsonify({"error": "not_directory"}), 400

    sort_field = request.args.get("sort", "name")
    if sort_field not in {"name", "size", "modified"}:
        sort_field = "name"
    reverse = request.args.get("order", "asc") == "desc"
    query = request.args.get("q", "").casefold()
    items = []
    try:
        with os.scandir(directory) as entries:
            for entry in entries:
                if query and query not in entry.name.casefold():
                    continue
                try:
                    items.append(entry_to_dict(entry))
                except OSError:
                    continue
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403

    sort_keys = {
        "name": lambda item: item["name"].casefold(),
        "size": lambda item: item["size"] if item["size"] is not None else -1,
        "modified": lambda item: item["modified"],
    }
    items.sort(key=sort_keys[sort_field], reverse=reverse)
    items.sort(key=lambda item: not item["is_dir"])

    breadcrumbs = []
    current = ""
    if directory != ROOT_DIR:
        for part in directory.relative_to(ROOT_DIR).parts:
            current = f"{current}/{part}" if current else part
            breadcrumbs.append({"name": part, "path": current})
    return jsonify({
        "items": items,
        "current_path": relative_path(directory),
        "breadcrumbs": [{"name": ROOT_NAME, "path": ""}, *breadcrumbs],
    })


@app.route("/api/preview")
@require_auth
def api_preview():
    try:
        path = safe_path(request.args.get("path", ""))
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    if not path.is_file():
        return jsonify({"error": "not_file"}), 400
    return file_response(path)


@app.route("/api/thumbnail")
@require_auth
def api_thumbnail():
    try:
        path = safe_path(request.args.get("path", ""))
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    if not path.is_file():
        return jsonify({"error": "not_file"}), 400
    mime, _ = mimetypes.guess_type(path.name)
    if not mime or not mime.startswith("image/") or mime == "image/svg+xml":
        return jsonify({"error": "unsupported_preview"}), 415
    try:
        size = max(64, min(int(request.args.get("size", "256")), 512))
    except ValueError:
        size = 256
    info = path.stat()
    etag = f'"webfm-{info.st_mtime_ns}-{info.st_size}-{size}"'
    cache_control = "private, max-age=3600"
    if request.if_none_match.contains(etag.strip('"')):
        return Response(status=304, headers={"ETag": etag, "Cache-Control": cache_control})
    try:
        with Image.open(path) as source:
            image = ImageOps.exif_transpose(source)
            image.thumbnail((size, size))
            if image.mode in {"RGBA", "LA"} or "transparency" in image.info:
                rgba = image.convert("RGBA")
                background = Image.new("RGB", rgba.size, "white")
                background.paste(rgba, mask=rgba.getchannel("A"))
                image = background
            else:
                image = image.convert("RGB")
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=82, optimize=True)
    except (UnidentifiedImageError, Image.DecompressionBombError):
        return jsonify({"error": "invalid_image"}), 415
    response = Response(output.getvalue(), mimetype="image/jpeg")
    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = cache_control
    return response


@app.route("/api/download")
@require_auth
def api_download():
    try:
        path = safe_path(request.args.get("path", ""))
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    if not path.is_file():
        return jsonify({"error": "not_file"}), 400
    return file_response(path, attachment=True)


@app.route("/api/text", methods=["GET", "PUT"])
@require_auth
def api_text():
    data = request.get_json(silent=True) if request.method == "PUT" else None
    rel_path = data.get("path", "") if isinstance(data, dict) else request.args.get("path", "")
    try:
        path = safe_path(rel_path)
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    if not path.is_file():
        return jsonify({"error": "not_file"}), 400
    mime, _ = mimetypes.guess_type(path.name)
    if not is_text_file(path, mime):
        return jsonify({"error": "unsupported_preview"}), 415

    if request.method == "GET":
        with path.open("rb") as file_obj:
            content = file_obj.read(TEXT_FILE_LIMIT + 1)
        if b"\x00" in content:
            return jsonify({"error": "binary_file"}), 415
        truncated = len(content) > TEXT_FILE_LIMIT
        return jsonify({
            "content": content[:TEXT_FILE_LIMIT].decode("utf-8", errors="replace"),
            "truncated": truncated,
            "modified_ns": str(path.stat().st_mtime_ns),
        })

    if not isinstance(data, dict) or not isinstance(data.get("content"), str):
        return jsonify({"error": "invalid_content"}), 400
    content = data["content"]
    if len(content.encode()) > TEXT_FILE_LIMIT:
        return jsonify({"error": "text_too_large"}), 413
    try:
        expected_modified = int(data.get("modified_ns"))
    except (TypeError, ValueError):
        return jsonify({"error": "invalid_version"}), 400
    if path.stat().st_mtime_ns != expected_modified:
        return jsonify({"error": "file_changed"}), 409

    info = path.stat()
    temp_name = None
    try:
        descriptor, temp_name = tempfile.mkstemp(prefix=".webfm-", dir=path.parent)
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="") as file_obj:
            file_obj.write(content)
        os.chmod(temp_name, stat.S_IMODE(info.st_mode))
        os.replace(temp_name, path)
        temp_name = None
    finally:
        if temp_name:
            os.unlink(temp_name)
    return jsonify({"ok": True, "modified_ns": str(path.stat().st_mtime_ns)})


@app.route("/api/document")
@require_auth
def api_document():
    try:
        path = safe_path(request.args.get("path", ""))
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    if not path.is_file():
        return jsonify({"error": "not_file"}), 400
    if path.suffix.lower() not in {".docx", ".xlsx", ".pptx", ".odt", ".ods"}:
        return jsonify({"error": "unsupported_preview"}), 415
    if path.stat().st_size > 50 * 1024**2:
        return jsonify({"error": "document_too_large"}), 413
    try:
        content = extract_office_document(path)
    except (zipfile.BadZipFile, KeyError, ElementTree.ParseError, ValueError, IndexError):
        return jsonify({"error": "invalid_document"}), 415
    truncated = len(content.encode()) > TEXT_FILE_LIMIT
    if truncated:
        content = content.encode()[:TEXT_FILE_LIMIT].decode("utf-8", errors="ignore")
    return jsonify({
        "kind": "text",
        "content": content,
        "truncated": truncated,
        "notice": "office_text_only",
    })


@app.route("/api/upload", methods=["POST"])
@require_auth
def api_upload():
    try:
        parent = safe_path(request.args.get("path", ""))
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    if not parent.is_dir():
        return jsonify({"error": "not_directory"}), 400
    files = request.files.getlist("file")
    if not files:
        return jsonify({"error": "empty_upload"}), 400

    saved = []
    errors = []
    for file_obj in files:
        target = None
        created = False
        try:
            name = file_obj.filename.replace("\\", "/").rsplit("/", 1)[-1]
            validate_name(name)
            target = new_child(parent, name)
            if path_exists(target):
                raise FileExistsError(name)
            with target.open("xb") as output:
                created = True
                shutil.copyfileobj(file_obj.stream, output, length=1024 * 1024)
            saved.append(name)
        except FileExistsError:
            errors.append({"name": file_obj.filename, "error": "exists"})
        except (ValueError, InvalidPath):
            errors.append({"name": file_obj.filename, "error": "invalid_name"})
        except OSError:
            if created:
                target.unlink(missing_ok=True)
            errors.append({"name": file_obj.filename, "error": "write_failed"})
    status = 200 if not errors else (409 if not saved else 207)
    return jsonify({"ok": not errors, "saved": saved, "errors": errors}), status


@app.route("/api/mkdir", methods=["POST"])
@require_auth
def api_mkdir():
    try:
        data = json_body()
        parent = safe_path(data.get("parent", ""))
        if not parent.is_dir():
            return jsonify({"error": "not_directory"}), 400
        name = data.get("name", "")
        if not isinstance(name, str):
            return jsonify({"error": "invalid_name"}), 400
        target = new_child(parent, name.strip())
        target.mkdir()
    except ValueError:
        return jsonify({"error": "invalid_name"}), 400
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except FileExistsError:
        return jsonify({"error": "exists"}), 409
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify({"ok": True, "path": relative_path(target)}), 201


@app.route("/api/rename", methods=["POST"])
@require_auth
def api_rename():
    try:
        data = json_body()
        source = safe_path(data.get("old", ""), follow_final=False)
        if not path_exists(source):
            return jsonify({"error": "not_found"}), 404
        name = data.get("new", "")
        if not isinstance(name, str):
            return jsonify({"error": "invalid_name"}), 400
        target = new_child(source.parent, name.strip())
        if path_exists(target):
            return jsonify({"error": "exists"}), 409
        os.rename(source, target)
    except ValueError:
        return jsonify({"error": "invalid_name"}), 400
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify({"ok": True, "path": relative_path(target)})


@app.route("/api/copy", methods=["POST"])
@require_auth
def api_copy():
    try:
        data = json_body()
        paths = data.get("paths")
        if not isinstance(paths, list) or not paths or len(paths) > 1000:
            return jsonify({"error": "invalid_selection"}), 400
        destination = safe_path(data.get("destination", ""))
        if not destination.is_dir():
            return jsonify({"error": "not_directory"}), 400
        sources = [safe_path(path, follow_final=False) for path in paths]
        if len(set(sources)) != len(sources):
            return jsonify({"error": "invalid_selection"}), 400
        targets = []
        for source in sources:
            if not path_exists(source):
                return jsonify({"error": "not_found", "path": relative_path(source)}), 404
            if source.is_dir() and not source.is_symlink() and (
                destination == source or source in destination.parents
            ):
                return jsonify({"error": "invalid_destination"}), 400
            target = new_child(destination, source.name)
            if path_exists(target):
                return jsonify({"error": "exists", "name": source.name}), 409
            targets.append(target)
        for source, target in zip(sources, targets):
            if source.is_dir() and not source.is_symlink():
                shutil.copytree(source, target, symlinks=True)
            else:
                shutil.copy2(source, target, follow_symlinks=False)
    except ValueError:
        return jsonify({"error": "invalid_path"}), 400
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify({"ok": True, "copied": len(sources)})


@app.route("/api/move", methods=["POST"])
@require_auth
def api_move():
    try:
        data = json_body()
        paths = data.get("paths")
        if not isinstance(paths, list) or not paths or len(paths) > 1000:
            return jsonify({"error": "invalid_selection"}), 400
        destination = safe_path(data.get("destination", ""))
        if not destination.is_dir():
            return jsonify({"error": "not_directory"}), 400
        sources = [safe_path(path, follow_final=False) for path in paths]
        if len(set(sources)) != len(sources):
            return jsonify({"error": "invalid_selection"}), 400
        targets = []
        for source in sources:
            if not path_exists(source):
                return jsonify({"error": "not_found", "path": relative_path(source)}), 404
            if source.is_dir() and not source.is_symlink() and (
                destination == source or source in destination.parents
            ):
                return jsonify({"error": "invalid_destination"}), 400
            target = new_child(destination, source.name)
            if path_exists(target):
                return jsonify({"error": "exists", "name": source.name}), 409
            targets.append(target)
        for source, target in zip(sources, targets):
            os.rename(source, target)
    except ValueError:
        return jsonify({"error": "invalid_path"}), 400
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify({"ok": True, "moved": len(sources)})


@app.route("/api/delete", methods=["DELETE"])
@require_auth
def api_delete():
    data = request.get_json(silent=True) or {}
    paths = data.get("paths") if isinstance(data, dict) else None
    if paths is None:
        paths = [request.args.get("path", "")]
    if not isinstance(paths, list) or not paths or len(paths) > 1000:
        return jsonify({"error": "invalid_selection"}), 400
    try:
        targets = [safe_path(path, follow_final=False) for path in paths]
        if len(set(targets)) != len(targets):
            return jsonify({"error": "invalid_selection"}), 400
        for target in targets:
            if not path_exists(target):
                return jsonify({"error": "not_found"}), 404
        for target in targets:
            if target.is_dir() and not target.is_symlink():
                shutil.rmtree(target)
            else:
                target.unlink()
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify({"ok": True, "deleted": len(targets)})


if __name__ == "__main__":
    app.run(host=HOST, port=PORT, threaded=True)
