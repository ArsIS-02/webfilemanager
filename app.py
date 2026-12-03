import hashlib
import hmac
import io
import json
import mimetypes
import os
import queue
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
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree

from flask import Flask, Response, jsonify, render_template, request, send_file, session
from PIL import Image, ImageOps, UnidentifiedImageError
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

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
TRASH_DIR_NAME = ".webfm-trash"
UPLOAD_DIR_NAME = ".webfm-uploads"
SHARE_DIR_NAME = ".webfm-shares"
RESERVED_DIR_NAMES = {TRASH_DIR_NAME, UPLOAD_DIR_NAME, SHARE_DIR_NAME}
TRASH_DIR = ROOT_DIR / TRASH_DIR_NAME
UPLOAD_DIR = ROOT_DIR / UPLOAD_DIR_NAME
SHARE_DIR = ROOT_DIR / SHARE_DIR_NAME
TRASH_RETENTION_SECONDS = int(os.environ.get("WEBFM_TRASH_RETENTION_DAYS", "30")) * 86400
UPLOAD_SESSION_SECONDS = int(os.environ.get("WEBFM_UPLOAD_SESSION_HOURS", "24")) * 3600
UPLOAD_CHUNK_BYTES = 4 * 1024**2
ARCHIVE_MAX_BYTES = int(os.environ.get("WEBFM_ARCHIVE_MAX_BYTES", str(10 * 1024**3)))
ARCHIVE_MAX_FILES = int(os.environ.get("WEBFM_ARCHIVE_MAX_FILES", "10000"))
SEARCH_MAX_RESULTS = 200
SEARCH_MAX_SCANNED = 100000
SEARCH_MAX_SECONDS = 8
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
for reserved_dir in (TRASH_DIR, UPLOAD_DIR, SHARE_DIR):
    if os.path.lexists(reserved_dir) and (reserved_dir.is_symlink() or not reserved_dir.is_dir()):
        raise RuntimeError(f"Reserved path is not a real directory: {reserved_dir}")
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
_upload_lock = threading.RLock()
_tasks = {}
_tasks_lock = threading.RLock()
_task_queue = queue.Queue()
_share_lock = threading.RLock()


class InvalidPath(ValueError):
    pass


class ArchiveError(ValueError):
    def __init__(self, code, status=400):
        super().__init__(code)
        self.code = code
        self.status = status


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
    if RESERVED_DIR_NAMES.intersection(raw_path.parts):
        raise InvalidPath("A reserved directory is not accessible")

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


def unlink_missing(path):
    try:
        os.unlink(path)
    except FileNotFoundError:
        pass


def purge_uploads():
    if not UPLOAD_SESSION_SECONDS or not UPLOAD_DIR.is_dir():
        return
    cutoff = time.time() - UPLOAD_SESSION_SECONDS
    for entry in UPLOAD_DIR.iterdir():
        try:
            if entry.is_symlink() or not entry.is_dir():
                continue
            payload = entry / "payload"
            changed = max(entry.stat().st_mtime, payload.stat(follow_symlinks=False).st_mtime)
            if changed < cutoff:
                shutil.rmtree(entry)
        except OSError:
            continue


def upload_session(upload_id):
    if not isinstance(upload_id, str) or not re.fullmatch(r"[a-f0-9]{32}", upload_id):
        raise ValueError("Invalid upload session")
    entry = UPLOAD_DIR / upload_id
    if not entry.is_dir() or entry.is_symlink():
        raise FileNotFoundError(upload_id)
    with (entry / "metadata.json").open(encoding="utf-8") as file_obj:
        metadata = json.load(file_obj)
    if not isinstance(metadata, dict) or not isinstance(metadata.get("target"), str):
        raise ValueError("Invalid upload metadata")
    if not isinstance(metadata.get("size"), int) or metadata["size"] < 0:
        raise ValueError("Invalid upload metadata")
    return entry, metadata


def upload_status(upload_id, metadata):
    payload = UPLOAD_DIR / upload_id / "payload"
    received = payload.stat(follow_symlinks=False).st_size if path_exists(payload) else 0
    return {
        "id": upload_id,
        "target": metadata["target"],
        "size": metadata["size"],
        "received": received,
        "chunkBytes": UPLOAD_CHUNK_BYTES,
    }


def unique_upload_target(target):
    counter = 1
    while True:
        name = f"{target.stem} ({counter}){target.suffix}"
        candidate = target.with_name(name)
        if not path_exists(candidate):
            return candidate
        counter += 1


def prepare_upload_target(parent, name, *, directory=False):
    if not isinstance(name, str) or not name:
        raise ValueError("Invalid upload name")
    parts = name.split("/")
    for part in parts:
        validate_name(part)
        if part in RESERVED_DIR_NAMES:
            raise InvalidPath("A reserved directory is not accessible")
    current = parent
    for part in parts[:-1]:
        current = new_child(current, part)
        if path_exists(current):
            if current.is_symlink() or not current.is_dir():
                raise NotADirectoryError(name)
        else:
            current.mkdir()
    target = new_child(current, parts[-1])
    if directory:
        if path_exists(target):
            if target.is_symlink() or not target.is_dir():
                raise FileExistsError(name)
        else:
            target.mkdir()
    return target


def save_share(metadata, token_hash):
    SHARE_DIR.mkdir(mode=0o700, exist_ok=True)
    descriptor, temp_name = tempfile.mkstemp(prefix=".share-", dir=SHARE_DIR)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as file_obj:
            json.dump(metadata, file_obj, ensure_ascii=False)
        os.chmod(temp_name, 0o600)
        os.replace(temp_name, SHARE_DIR / f"{token_hash}.json")
    finally:
        unlink_missing(temp_name)


def load_share(token):
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        raise ArchiveError("share_not_found", 404)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    try:
        with (SHARE_DIR / f"{token_hash}.json").open(encoding="utf-8") as file_obj:
            metadata = json.load(file_obj)
    except (FileNotFoundError, json.JSONDecodeError):
        raise ArchiveError("share_not_found", 404) from None
    if not isinstance(metadata, dict) or not isinstance(metadata.get("id"), str):
        raise ArchiveError("share_not_found", 404)
    if metadata.get("revoked"):
        raise ArchiveError("share_revoked", 410)
    expires_ts = metadata.get("expires_ts")
    if expires_ts is not None and expires_ts <= time.time():
        raise ArchiveError("share_expired", 410)
    return metadata, token_hash


def share_to_dict(metadata):
    expires_ts = metadata.get("expires_ts")
    expired = expires_ts is not None and expires_ts <= time.time()
    limit = metadata.get("max_downloads", 0)
    exhausted = bool(limit) and metadata.get("downloads", 0) >= limit
    return {
        "id": metadata["id"], "path": metadata["path"], "mode": metadata["mode"],
        "created": metadata["created"], "expires": metadata.get("expires"),
        "downloads": metadata.get("downloads", 0), "maxDownloads": limit,
        "passwordProtected": bool(metadata.get("password_hash")),
        "revoked": bool(metadata.get("revoked")), "expired": expired,
        "exhausted": exhausted, "active": not metadata.get("revoked") and not expired and not exhausted,
    }


def share_password_allowed(metadata):
    if not metadata.get("password_hash"):
        return True
    return metadata["id"] in session.get("share_access", [])


def consume_share_access(token):
    with _share_lock:
        metadata, token_hash = load_share(token)
        if metadata["mode"] != "download":
            raise ArchiveError("share_not_found", 404)
        limit = metadata.get("max_downloads", 0)
        if limit and metadata.get("downloads", 0) >= limit:
            raise ArchiveError("download_limit", 410)
        metadata["downloads"] = metadata.get("downloads", 0) + 1
        save_share(metadata, token_hash)
        return metadata


def trash_metadata(entry):
    with (entry / "metadata.json").open(encoding="utf-8") as file_obj:
        metadata = json.load(file_obj)
    if not isinstance(metadata, dict) or not isinstance(metadata.get("path"), str):
        raise ValueError("Invalid trash metadata")
    return metadata


def trash_entry(entry_id):
    if not isinstance(entry_id, str) or not re.fullmatch(r"[a-f0-9]{32}", entry_id):
        raise ValueError("Invalid trash entry")
    entry = TRASH_DIR / entry_id
    if not entry.is_dir() or entry.is_symlink():
        raise FileNotFoundError(entry_id)
    return entry


def purge_trash():
    if not TRASH_RETENTION_SECONDS or not TRASH_DIR.is_dir():
        return
    cutoff = time.time() - TRASH_RETENTION_SECONDS
    for entry in TRASH_DIR.iterdir():
        try:
            metadata = trash_metadata(entry)
            if float(metadata.get("deleted_ts", 0)) < cutoff:
                shutil.rmtree(entry)
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            continue


def list_trash():
    purge_trash()
    if not TRASH_DIR.is_dir():
        return []
    items = []
    for entry in TRASH_DIR.iterdir():
        try:
            metadata = trash_metadata(entry)
            metadata["id"] = entry.name
            items.append(metadata)
        except (OSError, ValueError, json.JSONDecodeError):
            continue
    items.sort(key=lambda item: item.get("deleted_ts", 0), reverse=True)
    return items


def move_to_trash(target):
    TRASH_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    entry_id = secrets.token_hex(16)
    entry = TRASH_DIR / entry_id
    entry.mkdir()
    is_dir = target.is_dir() and not target.is_symlink()
    size = None if is_dir else target.stat(follow_symlinks=False).st_size
    now = time.time()
    metadata = {
        "id": entry_id,
        "name": target.name,
        "path": relative_path(target),
        "is_dir": is_dir,
        "size": size,
        "deleted": datetime.now().astimezone().isoformat(timespec="seconds"),
        "deleted_ts": now,
    }
    try:
        with (entry / "metadata.json").open("w", encoding="utf-8") as file_obj:
            json.dump(metadata, file_obj, ensure_ascii=False)
        os.rename(target, entry / "payload")
    except Exception:
        shutil.rmtree(entry, ignore_errors=True)
        raise
    return metadata


def restore_trash_entry(entry_id):
    entry = trash_entry(entry_id)
    metadata = trash_metadata(entry)
    payload = entry / "payload"
    if not path_exists(payload):
        raise FileNotFoundError(entry_id)
    target = safe_path(metadata["path"], follow_final=False)
    if path_exists(target):
        raise FileExistsError(metadata["path"])
    os.rename(payload, target)
    shutil.rmtree(entry)
    return target


def remove_trash_entry(entry_id):
    entry = trash_entry(entry_id)
    shutil.rmtree(entry)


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


def login_retry_after(key=None):
    key = key or login_key()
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


def register_login_failure(key=None):
    key = key or login_key()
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


def clear_login_failures(key=None):
    key = key or login_key()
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


def file_response(path, *, attachment=False, conditional=True):
    mime, _ = mimetypes.guess_type(path.name)
    if mime in {"image/svg+xml", "text/html", "application/xhtml+xml", "application/xml"}:
        mime = "text/plain"
    response = send_file(
        path,
        mimetype=mime or "application/octet-stream",
        as_attachment=attachment,
        download_name=path.name,
        conditional=conditional,
        max_age=0,
    )
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; "
        "frame-ancestors 'self'; sandbox"
    )
    return response


def iter_zip_entries(sources):
    total_size = 0
    file_count = 0
    for source in sources:
        if source.is_symlink():
            raise ArchiveError("unsupported_symlink", 415)
        if source.is_dir():
            for current, directories, files in os.walk(source, followlinks=False):
                current_path = Path(current)
                if current_path == ROOT_DIR:
                    directories[:] = [name for name in directories if name not in RESERVED_DIR_NAMES]
                if any((current_path / name).is_symlink() for name in [*directories, *files]):
                    raise ArchiveError("unsupported_symlink", 415)
                directories.sort(key=str.casefold)
                files.sort(key=str.casefold)
                relative = current_path.relative_to(source)
                directory_name = Path(source.name) / relative
                yield current_path, directory_name.as_posix() + "/", True
                for name in files:
                    file_path = current_path / name
                    if not file_path.is_file():
                        raise ArchiveError("unsupported_file_type", 415)
                    info = file_path.stat()
                    total_size += info.st_size
                    file_count += 1
                    if total_size > ARCHIVE_MAX_BYTES or file_count > ARCHIVE_MAX_FILES:
                        raise ArchiveError("archive_too_large", 413)
                    archive_name = Path(source.name) / file_path.relative_to(source)
                    yield file_path, archive_name.as_posix(), False
        elif source.is_file():
            info = source.stat()
            total_size += info.st_size
            file_count += 1
            if total_size > ARCHIVE_MAX_BYTES or file_count > ARCHIVE_MAX_FILES:
                raise ArchiveError("archive_too_large", 413)
            yield source, source.name, False
        else:
            raise ArchiveError("unsupported_file_type", 415)


def write_zip(sources, output_name, progress=None):
    total_files = None
    if progress:
        total_files = sum(1 for _path, _name, is_dir in iter_zip_entries(sources) if not is_dir)
    file_count = 0
    with zipfile.ZipFile(output_name, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True) as archive:
        for file_path, archive_name, is_dir in iter_zip_entries(sources):
            archive.write(file_path, archive_name)
            if not is_dir:
                file_count += 1
                if progress:
                    progress(file_count, total_files, relative_path(file_path))


def directory_zip_response(path, *, conditional=True):
    descriptor, temp_name = tempfile.mkstemp(prefix="webfm-download-", suffix=".zip")
    os.close(descriptor)
    try:
        write_zip([path], temp_name)
    except Exception:
        os.unlink(temp_name)
        raise
    response = send_file(
        temp_name,
        mimetype="application/zip",
        as_attachment=True,
        download_name=f"{path.name}.zip",
        conditional=conditional,
        max_age=0,
    )
    response.call_on_close(lambda: unlink_missing(temp_name))
    return response


def validated_archive_path(info):
    name = info.filename
    if not name or "\x00" in name or "\\" in name:
        raise ArchiveError("invalid_archive", 415)
    path = PurePosixPath(name)
    if path.is_absolute() or any(part in {"", ".", ".."} for part in path.parts):
        raise ArchiveError("invalid_archive", 415)
    if path.parts[0] in RESERVED_DIR_NAMES or ":" in path.parts[0]:
        raise ArchiveError("invalid_archive", 415)
    mode = info.external_attr >> 16
    if stat.S_IFMT(mode) not in {0, stat.S_IFREG, stat.S_IFDIR}:
        raise ArchiveError("unsupported_symlink", 415)
    return path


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
    if request.path.startswith(("/api/", "/s/")):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.errorhandler(InvalidPath)
def invalid_path(_error):
    return jsonify({"error": "invalid_path"}), 403


@app.errorhandler(ArchiveError)
def archive_error(error):
    return jsonify({"error": error.code}), error.status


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


@app.route("/api/shares", methods=["GET", "POST"])
@require_auth
def api_shares():
    if request.method == "GET":
        items = []
        with _share_lock:
            if SHARE_DIR.is_dir():
                for entry in SHARE_DIR.glob("*.json"):
                    try:
                        with entry.open(encoding="utf-8") as file_obj:
                            metadata = json.load(file_obj)
                        items.append(share_to_dict(metadata))
                    except (OSError, ValueError, KeyError, json.JSONDecodeError):
                        continue
        items.sort(key=lambda item: item["created"], reverse=True)
        return jsonify({"items": items})
    try:
        data = json_body()
        mode = data.get("mode", "download")
        if mode not in {"download", "upload"}:
            raise ArchiveError("invalid_share", 400)
        target = safe_path(data.get("path", ""))
        if mode == "upload" and not target.is_dir():
            raise ArchiveError("invalid_share", 400)
        expires_hours = data.get("expiresHours", 168)
        if isinstance(expires_hours, bool) or not isinstance(expires_hours, (int, float)) or not 0 <= expires_hours <= 8760:
            raise ArchiveError("invalid_share", 400)
        max_downloads = data.get("maxDownloads", 0)
        if isinstance(max_downloads, bool) or not isinstance(max_downloads, int) or not 0 <= max_downloads <= 1000000:
            raise ArchiveError("invalid_share", 400)
        password = data.get("password", "")
        if not isinstance(password, str) or len(password) > 256:
            raise ArchiveError("invalid_share", 400)
        now = time.time()
        expires_ts = now + expires_hours * 3600 if expires_hours else None
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode()).hexdigest()
        metadata = {
            "id": secrets.token_hex(16), "path": relative_path(target), "mode": mode,
            "created": datetime.now().astimezone().isoformat(timespec="seconds"),
            "created_ts": now,
            "expires": datetime.fromtimestamp(expires_ts).astimezone().isoformat(timespec="seconds") if expires_ts else None,
            "expires_ts": expires_ts, "password_hash": generate_password_hash(password) if password else None,
            "max_downloads": max_downloads if mode == "download" else 0, "downloads": 0,
            "revoked": False, "user": session.get("user", AUTH_USER),
        }
        with _share_lock:
            save_share(metadata, token_hash)
        return jsonify({"share": share_to_dict(metadata), "url": f"/s/{token}"}), 201
    except ArchiveError:
        raise
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except ValueError:
        return jsonify({"error": "invalid_share"}), 400


@app.route("/api/shares/<share_id>", methods=["DELETE"])
@require_auth
def api_share_revoke(share_id):
    if not re.fullmatch(r"[a-f0-9]{32}", share_id):
        return jsonify({"error": "not_found"}), 404
    with _share_lock:
        if not SHARE_DIR.is_dir():
            return jsonify({"error": "not_found"}), 404
        for entry in SHARE_DIR.glob("*.json"):
            try:
                with entry.open(encoding="utf-8") as file_obj:
                    metadata = json.load(file_obj)
                if metadata.get("id") == share_id and metadata.get("user") == session.get("user", AUTH_USER):
                    metadata["revoked"] = True
                    save_share(metadata, entry.stem)
                    return jsonify({"ok": True, "share": share_to_dict(metadata)})
            except (OSError, ValueError, json.JSONDecodeError):
                continue
    return jsonify({"error": "not_found"}), 404


@app.route("/s/<token>")
def share_page(token):
    try:
        load_share(token)
        initial_error = ""
        status = 200
    except ArchiveError as error:
        initial_error = error.code
        status = error.status
    lang = request.args.get("lang", "ru")
    if lang not in {"ru", "en"}:
        lang = "ru"
    return render_template("share.html", initial_error=initial_error, lang=lang), status


def shared_target(metadata):
    try:
        return safe_path(metadata["path"])
    except FileNotFoundError:
        raise ArchiveError("share_not_found", 404) from None


@app.route("/s/<token>/info")
def share_info(token):
    metadata, _token_hash = load_share(token)
    if not share_password_allowed(metadata):
        return jsonify({"error": "password_required"}), 401
    target = shared_target(metadata)
    mime, _ = mimetypes.guess_type(target.name)
    limit = metadata.get("max_downloads", 0)
    return jsonify({
        "name": target.name or ROOT_NAME, "path": metadata["path"], "mode": metadata["mode"],
        "isDir": target.is_dir(), "size": None if target.is_dir() else target.stat().st_size,
        "mime": "inode/directory" if target.is_dir() else (mime or "application/octet-stream"),
        "expires": metadata.get("expires"), "downloads": metadata.get("downloads", 0),
        "maxDownloads": limit, "remaining": max(0, limit - metadata.get("downloads", 0)) if limit else None,
    })


@app.route("/s/<token>/unlock", methods=["POST"])
def share_unlock(token):
    metadata, _token_hash = load_share(token)
    if not metadata.get("password_hash"):
        return jsonify({"ok": True})
    key = f"share:{metadata['id']}:{request.remote_addr or 'unknown'}"
    retry_after = login_retry_after(key)
    if retry_after:
        response = jsonify({"error": "too_many_attempts", "retryAfter": retry_after})
        response.status_code = 429
        response.headers["Retry-After"] = str(retry_after)
        return response
    data = request.get_json(silent=True) or {}
    password = data.get("password")
    if not isinstance(password, str) or not check_password_hash(metadata["password_hash"], password):
        retry_after = register_login_failure(key)
        if retry_after:
            response = jsonify({"error": "too_many_attempts", "retryAfter": retry_after})
            response.status_code = 429
            response.headers["Retry-After"] = str(retry_after)
            return response
        return jsonify({"error": "invalid_credentials"}), 401
    clear_login_failures(key)
    access = set(session.get("share_access", []))
    access.add(metadata["id"])
    session["share_access"] = list(access)
    return jsonify({"ok": True})


def shared_file(token, attachment):
    metadata, _token_hash = load_share(token)
    if not share_password_allowed(metadata):
        return jsonify({"error": "password_required"}), 401
    if metadata["mode"] != "download":
        raise ArchiveError("share_not_found", 404)
    limit = metadata.get("max_downloads", 0)
    if limit and metadata.get("downloads", 0) >= limit:
        raise ArchiveError("download_limit", 410)
    target = shared_target(metadata)
    if target.is_dir() and not attachment:
        return jsonify({"error": "not_file"}), 400
    if not target.is_dir() and not target.is_file():
        return jsonify({"error": "not_found"}), 404
    if attachment:
        consume_share_access(token)
    if target.is_dir():
        return directory_zip_response(target, conditional=False)
    return file_response(target, attachment=attachment, conditional=False)


@app.route("/s/<token>/preview")
def share_preview(token):
    return shared_file(token, False)


@app.route("/s/<token>/download")
def share_download(token):
    return shared_file(token, True)


@app.route("/s/<token>/upload", methods=["POST"])
def share_upload(token):
    metadata, _token_hash = load_share(token)
    if not share_password_allowed(metadata):
        return jsonify({"error": "password_required"}), 401
    if metadata["mode"] != "upload":
        return jsonify({"error": "share_not_found"}), 404
    parent = shared_target(metadata)
    if not parent.is_dir():
        return jsonify({"error": "not_directory"}), 400
    files = request.files.getlist("file")
    if not files:
        return jsonify({"error": "empty_upload"}), 400
    if len(files) > 100:
        return jsonify({"error": "too_many_files"}), 400
    saved = []
    errors = []
    for file_obj in files:
        target = None
        created = False
        try:
            name = file_obj.filename.replace("\\", "/").rsplit("/", 1)[-1]
            validate_name(name)
            if name in RESERVED_DIR_NAMES:
                raise InvalidPath("Reserved name")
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


def delete_storage_items(paths, progress=None):
    if not isinstance(paths, list) or not paths or len(paths) > 1000:
        raise ArchiveError("invalid_selection", 400)
    targets = [safe_path(path, follow_final=False) for path in paths]
    if len(set(targets)) != len(targets):
        raise ArchiveError("invalid_selection", 400)
    for target in targets:
        if not path_exists(target):
            raise FileNotFoundError(str(target))
    for index, target in enumerate(targets, 1):
        move_to_trash(target)
        if progress:
            progress(index, len(targets), relative_path(target))
    purge_trash()
    return {"ok": True, "deleted": len(targets)}


def delete_trash_entries(entry_ids, progress=None):
    if not isinstance(entry_ids, list) or not entry_ids or len(entry_ids) > 1000:
        raise ArchiveError("invalid_selection", 400)
    if len(set(entry_ids)) != len(entry_ids) or any(not isinstance(entry_id, str) for entry_id in entry_ids):
        raise ArchiveError("invalid_selection", 400)
    entries = [trash_entry(entry_id) for entry_id in entry_ids]
    for index, entry in enumerate(entries, 1):
        remove_trash_entry(entry.name)
        if progress:
            progress(index, len(entries), entry.name)
    return {"ok": True, "deleted": len(entries)}


def empty_trash(progress=None):
    items = list_trash()
    for index, item in enumerate(items, 1):
        remove_trash_entry(item["id"])
        if progress:
            progress(index, len(items), item.get("path", item["id"]))
    return {"ok": True, "deleted": len(items)}


def task_to_dict(task):
    return {
        key: value for key, value in task.items()
        if key in {"id", "type", "label", "status", "processed", "total", "current", "result", "error", "created", "completed"}
    }


def update_task(task_id, **changes):
    with _tasks_lock:
        if task_id in _tasks:
            _tasks[task_id].update(changes)


def run_background_task(task_id):
    with _tasks_lock:
        task = _tasks.get(task_id)
        if not task:
            _task_queue.task_done()
            return
        task["status"] = "running"
        kind = task["type"]
        payload = task["payload"]
    progress = lambda processed, total, current: update_task(
        task_id, processed=processed, total=total, current=current,
    )
    try:
        if kind == "archive":
            result = create_archive(payload, progress=progress)
        elif kind == "extract":
            result = extract_archive(payload, progress=progress)
        elif kind == "delete":
            result = delete_storage_items(payload.get("paths"), progress=progress)
        elif kind == "trash_delete":
            result = delete_trash_entries(payload.get("ids"), progress=progress)
        elif kind == "trash_empty":
            result = empty_trash(progress=progress)
        else:
            raise ArchiveError("invalid_task", 400)
    except ArchiveError as error:
        update_task(task_id, status="error", error=error.code, completed=time.time())
    except (zipfile.BadZipFile, NotImplementedError):
        update_task(task_id, status="error", error="invalid_archive", completed=time.time())
    except FileExistsError:
        update_task(task_id, status="error", error="exists", completed=time.time())
    except FileNotFoundError:
        update_task(task_id, status="error", error="not_found", completed=time.time())
    except PermissionError:
        update_task(task_id, status="error", error="permission_denied", completed=time.time())
    except InvalidPath:
        update_task(task_id, status="error", error="invalid_path", completed=time.time())
    except ValueError:
        update_task(task_id, status="error", error="invalid_path", completed=time.time())
    except OSError:
        app.logger.exception("Background task operating system error")
        update_task(task_id, status="error", error="operation_failed", completed=time.time())
    except Exception:
        app.logger.exception("Unhandled background task error")
        update_task(task_id, status="error", error="operation_failed", completed=time.time())
    else:
        update_task(task_id, status="done", result=result, completed=time.time())
    finally:
        _task_queue.task_done()


def background_worker():
    while True:
        run_background_task(_task_queue.get())


def create_background_task(kind, payload):
    if kind not in {"archive", "extract", "delete", "trash_delete", "trash_empty"} or not isinstance(payload, dict):
        raise ArchiveError("invalid_task", 400)
    now = time.time()
    with _tasks_lock:
        for task_id, task in list(_tasks.items()):
            if task.get("completed", now) < now - 3600 or len(_tasks) >= 100 and task["status"] in {"done", "error"}:
                del _tasks[task_id]
        if sum(task["status"] in {"queued", "running"} for task in _tasks.values()) >= 20:
            raise ArchiveError("too_many_tasks", 429)
        task_id = secrets.token_hex(16)
        paths = payload.get("paths")
        entry_ids = payload.get("ids")
        labels = {
            "archive": payload.get("name", "archive.zip"),
            "extract": payload.get("path", "ZIP"),
            "delete": f"{len(paths) if isinstance(paths, list) else 0} items",
            "trash_delete": f"{len(entry_ids) if isinstance(entry_ids, list) else 0} items",
            "trash_empty": "Trash",
        }
        task = {
            "id": task_id, "type": kind, "label": str(labels[kind]), "payload": payload,
            "user": session.get("user", AUTH_USER), "status": "queued", "processed": 0,
            "total": None, "current": "", "result": None, "error": None,
            "created": now, "completed": None,
        }
        _tasks[task_id] = task
        _task_queue.put(task_id)
        return task_to_dict(task)


@app.route("/api/tasks", methods=["GET", "POST"])
@require_auth
def api_tasks():
    if request.method == "POST":
        try:
            data = json_body()
            kind = data.get("type")
            payload = {key: value for key, value in data.items() if key != "type"}
            task = create_background_task(kind, payload)
        except ArchiveError:
            raise
        except ValueError:
            return jsonify({"error": "invalid_task"}), 400
        return jsonify(task), 202
    user = session.get("user", AUTH_USER)
    with _tasks_lock:
        tasks = [task_to_dict(task) for task in _tasks.values() if task["user"] == user]
    tasks.sort(key=lambda task: task["created"], reverse=True)
    return jsonify({"items": tasks[:50]})


@app.route("/api/tasks/<task_id>", methods=["GET", "DELETE"])
@require_auth
def api_task(task_id):
    with _tasks_lock:
        task = _tasks.get(task_id)
        if not task or task["user"] != session.get("user", AUTH_USER):
            return jsonify({"error": "not_found"}), 404
        if request.method == "DELETE":
            if task["status"] in {"queued", "running"}:
                return jsonify({"error": "task_active"}), 409
            del _tasks[task_id]
            return jsonify({"ok": True})
        return jsonify(task_to_dict(task))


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


def breadcrumbs_for(directory):
    breadcrumbs = []
    current = ""
    if directory != ROOT_DIR:
        for part in directory.relative_to(ROOT_DIR).parts:
            current = f"{current}/{part}" if current else part
            breadcrumbs.append({"name": part, "path": current})
    return [{"name": ROOT_NAME, "path": ""}, *breadcrumbs]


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
                if directory == ROOT_DIR and entry.name in RESERVED_DIR_NAMES:
                    continue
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

    return jsonify({
        "items": items,
        "current_path": relative_path(directory),
        "breadcrumbs": breadcrumbs_for(directory),
    })


@app.route("/api/search")
@require_auth
def api_search():
    query = request.args.get("q", "").strip().casefold()
    if not query:
        return jsonify({"error": "invalid_query"}), 400
    try:
        directory = safe_path(request.args.get("path", ""))
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    if not directory.is_dir():
        return jsonify({"error": "not_directory"}), 400
    sort_field = request.args.get("sort", "name")
    reverse = request.args.get("order", "asc") == "desc"
    items = []
    stack = [directory]
    scanned = 0
    truncated = False
    deadline = time.monotonic() + SEARCH_MAX_SECONDS
    while stack and not truncated:
        current = stack.pop()
        try:
            with os.scandir(current) as entries:
                for entry in entries:
                    scanned += 1
                    if len(items) >= SEARCH_MAX_RESULTS or scanned > SEARCH_MAX_SCANNED or time.monotonic() > deadline:
                        truncated = True
                        break
                    if current == ROOT_DIR and entry.name in RESERVED_DIR_NAMES:
                        continue
                    try:
                        if query in entry.name.casefold():
                            items.append(entry_to_dict(entry))
                        if entry.is_dir(follow_symlinks=False) and not entry.is_symlink():
                            stack.append(Path(entry.path))
                    except OSError:
                        continue
        except PermissionError:
            continue
    sort_keys = {
        "name": lambda item: (item["name"].casefold(), item["path"]),
        "size": lambda item: item["size"] if item["size"] is not None else -1,
        "modified": lambda item: item["modified"],
    }
    items.sort(key=sort_keys.get(sort_field, sort_keys["name"]), reverse=reverse)
    return jsonify({
        "items": items,
        "current_path": relative_path(directory),
        "breadcrumbs": breadcrumbs_for(directory),
        "truncated": truncated,
        "scanned": scanned,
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
    if path.is_dir():
        return directory_zip_response(path)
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


def create_archive(data, progress=None):
    paths = data.get("paths")
    if not isinstance(paths, list) or not paths or len(paths) > 1000:
        raise ArchiveError("invalid_selection", 400)
    destination = safe_path(data.get("destination", ""))
    if not destination.is_dir():
        raise ArchiveError("not_directory", 400)
    sources = [safe_path(path, follow_final=False) for path in paths]
    if len(set(sources)) != len(sources) or len({source.name for source in sources}) != len(sources):
        raise ArchiveError("invalid_selection", 400)
    for source in sources:
        if not path_exists(source):
            raise FileNotFoundError(str(source))
        if source.is_dir() and not source.is_symlink() and (destination == source or source in destination.parents):
            raise ArchiveError("invalid_destination", 400)
    name = data.get("name", "archive.zip")
    if not isinstance(name, str):
        raise ArchiveError("invalid_name", 400)
    name = name.strip()
    if not name.lower().endswith(".zip"):
        name += ".zip"
    target = new_child(destination, name)
    if path_exists(target):
        raise FileExistsError(name)
    descriptor, temp_name = tempfile.mkstemp(prefix=".webfm-archive-", dir=destination)
    os.close(descriptor)
    try:
        write_zip(sources, temp_name, progress=progress)
        os.rename(temp_name, target)
    finally:
        unlink_missing(temp_name)
    return {"ok": True, "path": relative_path(target), "name": target.name}


def extract_archive(data, progress=None):
    stage = None
    try:
        archive_path = safe_path(data.get("path", ""))
        destination = safe_path(data.get("destination", ""))
        if not archive_path.is_file() or archive_path.suffix.lower() != ".zip":
            raise ArchiveError("invalid_archive", 415)
        if not destination.is_dir():
            raise ArchiveError("not_directory", 400)
        with zipfile.ZipFile(archive_path) as archive:
            members = []
            seen = set()
            total_size = 0
            total_files = 0
            for info in archive.infolist():
                relative = validated_archive_path(info)
                key = relative.as_posix()
                if key in seen or info.flag_bits & 0x1:
                    raise ArchiveError("invalid_archive", 415)
                seen.add(key)
                members.append((info, relative))
                if not info.is_dir():
                    total_size += info.file_size
                    total_files += 1
            if total_size > ARCHIVE_MAX_BYTES or total_files > ARCHIVE_MAX_FILES:
                raise ArchiveError("archive_too_large", 413)
            stage = Path(tempfile.mkdtemp(prefix=".webfm-extract-", dir=destination))
            processed = 0
            for info, relative in members:
                target = stage.joinpath(*relative.parts)
                if info.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(info) as source, target.open("xb") as output:
                    shutil.copyfileobj(source, output, length=1024 * 1024)
                processed += 1
                if progress:
                    progress(processed, total_files, relative.as_posix())
        top_level = list(stage.iterdir())
        for source in top_level:
            if path_exists(destination / source.name):
                raise FileExistsError(source.name)
        for source in top_level:
            os.rename(source, destination / source.name)
    finally:
        if stage:
            shutil.rmtree(stage, ignore_errors=True)
    return {"ok": True, "extracted": len(top_level)}


@app.route("/api/archive", methods=["POST"])
@require_auth
def api_archive():
    try:
        result = create_archive(json_body())
    except ArchiveError:
        raise
    except FileExistsError:
        return jsonify({"error": "exists"}), 409
    except ValueError:
        return jsonify({"error": "invalid_path"}), 400
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify(result), 201


@app.route("/api/extract", methods=["POST"])
@require_auth
def api_extract():
    try:
        result = extract_archive(json_body())
    except (zipfile.BadZipFile, NotImplementedError):
        return jsonify({"error": "invalid_archive"}), 415
    except ArchiveError:
        raise
    except FileExistsError:
        return jsonify({"error": "exists"}), 409
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except ValueError:
        return jsonify({"error": "invalid_path"}), 400
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify(result)


@app.route("/api/uploads", methods=["POST"])
@require_auth
def api_upload_create():
    try:
        data = json_body()
        parent = safe_path(data.get("path", ""))
        if not parent.is_dir():
            return jsonify({"error": "not_directory"}), 400
        directory = data.get("directory") is True
        with _upload_lock:
            purge_uploads()
            UPLOAD_DIR.mkdir(mode=0o700, exist_ok=True)
            target = prepare_upload_target(parent, data.get("name"), directory=directory)
            if directory:
                return jsonify({"ok": True, "target": relative_path(target), "directory": True}), 201

            size = data.get("size")
            if isinstance(size, bool) or not isinstance(size, int) or size < 0:
                return jsonify({"error": "invalid_upload"}), 400
            if size > MAX_UPLOAD_BYTES:
                return jsonify({"error": "upload_too_large"}), 413
            conflict = data.get("conflict", "error")
            if conflict not in {"error", "overwrite", "rename", "skip"}:
                return jsonify({"error": "invalid_upload"}), 400
            if path_exists(target):
                if conflict == "skip":
                    return jsonify({"ok": True, "skipped": True, "target": relative_path(target)})
                if conflict == "rename":
                    target = unique_upload_target(target)
                elif conflict == "error" or target.is_symlink() or not target.is_file():
                    return jsonify({"error": "exists", "name": target.name}), 409

            modified = data.get("modified")
            if modified is not None and (isinstance(modified, bool) or not isinstance(modified, (int, float)) or modified < 0):
                return jsonify({"error": "invalid_upload"}), 400
            upload_id = secrets.token_hex(16)
            entry = UPLOAD_DIR / upload_id
            entry.mkdir()
            (entry / "payload").touch()
            metadata = {
                "target": relative_path(target),
                "size": size,
                "modified": modified,
                "conflict": conflict,
                "created_ts": time.time(),
            }
            with (entry / "metadata.json").open("w", encoding="utf-8") as file_obj:
                json.dump(metadata, file_obj, ensure_ascii=False)
            return jsonify({"ok": True, **upload_status(upload_id, metadata)}), 201
    except InvalidPath:
        raise
    except NotADirectoryError:
        return jsonify({"error": "invalid_destination"}), 400
    except FileExistsError:
        return jsonify({"error": "exists"}), 409
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    except ValueError:
        return jsonify({"error": "invalid_upload"}), 400


@app.route("/api/uploads/<upload_id>", methods=["GET", "PUT", "DELETE"])
@require_auth
def api_upload_chunk(upload_id):
    try:
        with _upload_lock:
            entry, metadata = upload_session(upload_id)
            if request.method == "DELETE":
                shutil.rmtree(entry)
                return jsonify({"ok": True})
            if request.method == "GET":
                return jsonify({"ok": True, **upload_status(upload_id, metadata)})

            payload = entry / "payload"
            received = payload.stat(follow_symlinks=False).st_size
            try:
                offset = int(request.args.get("offset", ""))
            except ValueError:
                return jsonify({"error": "invalid_chunk"}), 400
            if offset != received:
                return jsonify({"error": "upload_offset", **upload_status(upload_id, metadata)}), 409
            length = request.content_length
            remaining = metadata["size"] - received
            if length is None:
                return jsonify({"error": "invalid_chunk"}), 411
            if length <= 0 or length > min(UPLOAD_CHUNK_BYTES, remaining):
                return jsonify({"error": "invalid_chunk", **upload_status(upload_id, metadata)}), 400
            content = request.stream.read(length)
            if len(content) != length:
                return jsonify({"error": "invalid_chunk"}), 400
            with payload.open("ab") as output:
                output.write(content)
                output.flush()
            return jsonify({"ok": True, **upload_status(upload_id, metadata)})
    except FileNotFoundError:
        return jsonify({"error": "upload_not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    except ValueError:
        return jsonify({"error": "invalid_upload"}), 400


@app.route("/api/uploads/<upload_id>/complete", methods=["POST"])
@require_auth
def api_upload_complete(upload_id):
    try:
        with _upload_lock:
            entry, metadata = upload_session(upload_id)
            payload = entry / "payload"
            received = payload.stat(follow_symlinks=False).st_size
            if received != metadata["size"]:
                return jsonify({"error": "upload_incomplete", **upload_status(upload_id, metadata)}), 409
            target = safe_path(metadata["target"], follow_final=False)
            conflict = metadata.get("conflict", "error")
            if path_exists(target):
                if conflict == "skip":
                    shutil.rmtree(entry)
                    return jsonify({"ok": True, "skipped": True, "target": relative_path(target)})
                if conflict == "rename":
                    target = unique_upload_target(target)
                elif conflict != "overwrite" or target.is_symlink() or not target.is_file():
                    return jsonify({"error": "exists", "name": target.name}), 409
            modified = metadata.get("modified")
            if modified is not None:
                os.utime(payload, (modified / 1000, modified / 1000))
            os.replace(payload, target)
            shutil.rmtree(entry)
            return jsonify({"ok": True, "saved": True, "target": relative_path(target)}), 201
    except InvalidPath:
        raise
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    except ValueError:
        return jsonify({"error": "invalid_upload"}), 400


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


@app.route("/api/trash")
@require_auth
def api_trash():
    return jsonify({"items": list_trash(), "retentionDays": TRASH_RETENTION_SECONDS // 86400})


@app.route("/api/trash/restore", methods=["POST"])
@require_auth
def api_trash_restore():
    try:
        data = json_body()
        entry_ids = data.get("ids")
        if not isinstance(entry_ids, list) or not entry_ids or len(entry_ids) > 1000 or any(not isinstance(entry_id, str) for entry_id in entry_ids):
            return jsonify({"error": "invalid_selection"}), 400
        if len(set(entry_ids)) != len(entry_ids):
            return jsonify({"error": "invalid_selection"}), 400
        restored = [relative_path(restore_trash_entry(entry_id)) for entry_id in entry_ids]
    except ValueError:
        return jsonify({"error": "invalid_path"}), 400
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except FileExistsError:
        return jsonify({"error": "exists"}), 409
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify({"ok": True, "restored": restored})


@app.route("/api/trash/delete", methods=["POST"])
@require_auth
def api_trash_delete():
    try:
        result = delete_trash_entries(json_body().get("ids"))
    except ArchiveError:
        raise
    except ValueError:
        return jsonify({"error": "invalid_path"}), 400
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify(result)


@app.route("/api/trash", methods=["DELETE"])
@require_auth
def api_trash_empty():
    return jsonify(empty_trash())


@app.route("/api/delete", methods=["DELETE"])
@require_auth
def api_delete():
    data = request.get_json(silent=True) or {}
    paths = data.get("paths") if isinstance(data, dict) else None
    if paths is None:
        paths = [request.args.get("path", "")]
    try:
        result = delete_storage_items(paths)
    except ArchiveError:
        raise
    except FileNotFoundError:
        return jsonify({"error": "not_found"}), 404
    except PermissionError:
        return jsonify({"error": "permission_denied"}), 403
    return jsonify(result)


for _worker_index in range(2):
    threading.Thread(target=background_worker, daemon=True, name=f"webfm-worker-{_worker_index + 1}").start()


if __name__ == "__main__":
    app.run(host=HOST, port=PORT, threaded=True)
