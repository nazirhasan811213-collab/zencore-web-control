"""Install and run the quote publisher in the current Windows user's session."""
import base64
import ctypes
from ctypes import wintypes
import getpass
import json
import logging
from logging.handlers import RotatingFileHandler
import msvcrt
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request
import winreg

import publisher

ORIGIN = "https://zencore-precision-entry.onrender.com"
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
APP_NAME = "ZenCoreChartFeed"
ROOT = Path(os.environ["LOCALAPPDATA"]) / "ZenCore" / "ChartFeed"
SETTINGS = ROOT / "settings.json"
SECRET = ROOT / "token.dpapi"
LOCK = ROOT / "publisher.lock"
STOP = ROOT / "publisher.stop"
LOG = ROOT / "publisher.log"
VENV = ROOT / ".venv" / "Scripts"


class Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_ubyte))]


def protect(value, decrypt=False):
    buffer = (ctypes.c_ubyte * len(value)).from_buffer_copy(value)
    source = Blob(len(value), buffer)
    result = Blob()
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    make_blob = ctypes.POINTER(Blob)
    function = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    function.argtypes = [make_blob, ctypes.c_void_p, make_blob, ctypes.c_void_p,
                         ctypes.c_void_p, wintypes.DWORD, make_blob]
    function.restype = wintypes.BOOL
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    kernel.LocalFree.restype = ctypes.c_void_p
    if not function(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        kernel.LocalFree(result.data)


def settings():
    cfg = json.loads(SETTINGS.read_text(encoding="utf-8"))
    token = protect(base64.b64decode(SECRET.read_text(encoding="ascii")), decrypt=True).decode()
    return cfg, token


def save(path, content, encoding="utf-8"):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(content, encoding=encoding)
    os.replace(tmp, path)


def check_endpoint(cfg, token):
    endpoint = cfg["url"] + "/api/analysis/chart-quotes"
    request = Request(endpoint, headers={"Authorization": f"Bearer {token}"})
    with publisher.HTTP.open(request, timeout=5) as response:
        result = json.loads(response.read(4096))
    if result.get("ok") is not True or not isinstance(result.get("feeds"), dict):
        raise ValueError("Respons server tidak sepadan dengan ZenCore Chart Feed.")
    return result["feeds"]


def valid_origin(value):
    p = urlsplit(value)
    return p.scheme == "https" and bool(p.hostname) and not any((p.username, p.query, p.fragment, p.path))


def acquire():
    try:
        file = LOCK.open("a+b")
    except FileNotFoundError:
        return None
    try:
        file.seek(0)
        msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
        return file
    except OSError:
        file.close()
        return None


def running():
    if not ROOT.exists():
        return False
    file = acquire()
    if file is None:
        return True
    file.close()
    return False


def task(command, enabled):
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
        if enabled:
            winreg.SetValueEx(key, APP_NAME, 0, winreg.REG_SZ, subprocess.list2cmdline(command))
        else:
            try:
                winreg.DeleteValue(key, APP_NAME)
            except FileNotFoundError:
                pass


def run_command():
    return [str(VENV / "pythonw.exe"), str(ROOT / "windows_setup.py"), "run"]


def stop():
    if ROOT.exists():
        STOP.touch()
    for _ in range(100):
        if not running():
            return True
        time.sleep(0.2)
    return False


def start():
    settings()
    if running():
        print("Publisher sedang berjalan.")
        return
    STOP.unlink(missing_ok=True)
    subprocess.Popen(run_command(), cwd=ROOT, creationflags=subprocess.CREATE_NO_WINDOW)
    for _ in range(20):
        if running():
            print(f"Publisher bermula. Log: {LOG}")
            return
        time.sleep(0.25)
    print(f"Publisher belum dapat disahkan. Semak log: {LOG}")


def install():
    if not 11 <= sys.version_info.minor <= 14 or sys.version_info.major != 3 or platform.machine().lower() not in {"amd64", "x86_64"}:
        raise SystemExit("Gunakan Python 64-bit untuk Windows x64 (3.11 hingga 3.14).")
    existing = SETTINGS.exists() and SECRET.exists()
    previous, old_token = settings() if existing else ({}, "")
    url = input(f"URL ZenCore [{previous.get('url', ORIGIN)}]: ").strip().rstrip("/") or previous.get("url", ORIGIN)
    if not valid_origin(url):
        raise SystemExit("Masukkan origin HTTPS ZenCore.")
    prompt = "Token chart (Enter untuk kekal): " if existing else "Token chart dari tetapan server: "
    token = getpass.getpass(prompt).strip() or old_token
    if len(token) < 32:
        raise SystemExit("Token chart mesti sekurang-kurangnya 32 aksara.")
    path = input(f"Laluan terminal64.exe [{previous.get('terminal', 'auto')}]: ").strip().strip('"') or previous.get("terminal", "")
    if path and not Path(path).is_file():
        raise SystemExit("Fail terminal64.exe tidak dijumpai.")
    symbols = {}
    for name in ("XAUUSD", "BTCUSD"):
        default = previous.get("symbols", {}).get(name, name)
        symbols[name] = input(f"Simbol broker untuk {name} [{default}]: ").strip() or default
    autostart = input("Mula automatik apabila masuk Windows? [Y/n]: ").strip().lower() not in {"n", "no", "tidak"}
    ROOT.mkdir(parents=True, exist_ok=True)
    if not stop():
        raise SystemExit("Publisher terdahulu masih berjalan. Cuba semula selepas ia berhenti.")
    source = Path(__file__).resolve().parent
    for name in ("windows_setup.py", "publisher.py", "requirements.txt"):
        if (source / name).resolve() != (ROOT / name).resolve():
            shutil.copy2(source / name, ROOT / name)
    if not (VENV / "python.exe").exists():
        subprocess.run([sys.executable, "-m", "venv", str(ROOT / ".venv")], check=True)
    subprocess.run([str(VENV / "python.exe"), "-m", "pip", "install", "-r", str(ROOT / "requirements.txt")], check=True)
    config = {"url": url, "terminal": path, "symbols": symbols}
    save(SECRET, base64.b64encode(protect(token.encode())).decode(), encoding="ascii")
    save(SETTINGS, json.dumps(config))
    task(run_command(), autostart)
    try:
        check_endpoint(config, token)
        print("Sambungan publisher ke ZenCore disahkan.")
    except HTTPError as error:
        print(f"Server belum menerima sambungan (HTTP {error.code}). Semak deploy dan token.")
        return
    except (OSError, ValueError):
        print("Server belum dapat disahkan. Gunakan tindakan Semak sebelum mula.")
        return
    start()


def run():
    if STOP.exists():
        return
    file = acquire()
    if file is None:
        return
    with file:
        if STOP.exists():
            return
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                            handlers=[RotatingFileHandler(LOG, maxBytes=1_000_000, backupCount=2, encoding="utf-8")])
        logger = logging.getLogger(APP_NAME)
        try:
            cfg, token = settings()
            os.environ.update({
                "ZENCORE_CHART_URL": cfg["url"], "ZENCORE_CHART_QUOTE_TOKEN": token,
                "ZENCORE_MT5_TERMINAL": cfg["terminal"], "ZENCORE_CHART_STOP_FILE": str(STOP),
                **{f"ZENCORE_MT5_{key}": value for key, value in cfg["symbols"].items()},
            })
            while not STOP.exists():
                try:
                    publisher.main()
                    break
                except SystemExit as error:
                    logger.warning("%s", error)
                    if "refused access" in str(error):
                        break
                    for _ in range(10):
                        if STOP.exists():
                            return
                        time.sleep(1)
        except (ImportError, OSError, ValueError):
            logger.error("Publisher tidak dapat dimulakan. Semak pemasangan, konfigurasi dan akaun Windows.")


def status():
    print("Publisher tempatan:", "BERJALAN" if running() else "BERHENTI")
    cfg, token = settings()
    result = check_endpoint(cfg, token)
    for pair in ("XAUUSD", "BTCUSD"):
        print(pair + ":", "TICK SEGAR" if result.get(pair) is True else "MENUNGGU TICK")
    print(f"Log: {LOG}")


def menu():
    print("ZENCORE AURORA | MT5 CHART FEED")
    print("1  Pasang / kemas kini\n2  Mula\n3  Berhenti\n4  Semak")
    action = input("Pilih tindakan [1-4]: ").strip()
    if action == "1":
        install()
    elif action == "2":
        start()
    elif action == "3":
        print("Publisher dihentikan." if stop() else "Publisher masih berhenti secara berperingkat.")
    elif action == "4":
        status()


if __name__ == "__main__":
    try:
        run() if sys.argv[1:] == ["run"] else menu()
    except HTTPError as error:
        raise SystemExit(f"Semakan gagal (HTTP {error.code}). Semak URL, status deployment dan token.") from None
    except (OSError, ValueError, subprocess.CalledProcessError):
        raise SystemExit("Tindakan gagal. Semak Python, sambungan, konfigurasi atau log publisher.") from None
