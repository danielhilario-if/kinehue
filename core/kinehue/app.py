"""Abre o KineHue completo (interface no navegador) sem Docker: `kinehue` no Terminal.

Usa o servidor Django que vem dentro do pacote (kinehue/_server) ou, numa cópia do repositório, a pasta
backend/. Os dados ficam em ~/KineHue-data, a mesma pasta usada pelo Docker.
"""
from __future__ import annotations

import os
import socket
import sys
import threading
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_PORT = 8765


def _server_dir() -> Path:
    packaged = HERE / "_server"
    if (packaged / "config" / "settings.py").exists():
        return packaged
    repo = HERE.parent.parent / "backend"   # cópia do repositório: app/core/kinehue -> app/backend
    if (repo / "config" / "settings.py").exists():
        return repo
    raise SystemExit("Não encontrei o servidor do KineHue (pasta _server). Reinstale com: pip install --force-reinstall kinehue")


def _frontend_dir(server: Path) -> Path | None:
    for d in (server / "webui",):
        if (d / "index.html").exists():
            return d
    return None


def _port_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if os.name != "nt":  # como o waitress: uma porta recém-liberada (TIME_WAIT) pode ser usada
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False


def _is_kinehue(host: str, port: int) -> bool:
    """Já existe um KineHue respondendo nesta porta? (então só abrimos o navegador)"""
    import urllib.request
    try:
        with urllib.request.urlopen(f"http://{host}:{port}/api/auth/me/", timeout=1.5) as r:
            return r.status == 200 and b"authenticated" in r.read(200)
    except Exception:  # noqa: BLE001
        return False


def setup(data_dir: str | None = None) -> Path:
    """Prepara o Django (pasta de dados, frontend, banco). Devolve a pasta de dados."""
    server = _server_dir()
    if str(server) not in sys.path:
        sys.path.insert(0, str(server))
    data = Path(data_dir or os.environ.get("KINEHUE_DATA_DIR") or Path.home() / "KineHue-data").expanduser()
    data.mkdir(parents=True, exist_ok=True)
    os.environ["KINEHUE_DATA_DIR"] = str(data)
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    front = _frontend_dir(server)
    if front:
        os.environ.setdefault("KINEHUE_FRONTEND_DIST", str(front))
    import django
    django.setup()
    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)
    call_command("recover_jobs")
    return data


def run(host: str = "127.0.0.1", port: int = DEFAULT_PORT, data_dir: str | None = None,
        open_browser: bool = True) -> None:
    if not _port_free(host, port):
        if _is_kinehue(host, port):
            url = f"http://{host}:{port}/"
            print(f"O KineHue já está aberto em {url}")
            if open_browser:
                webbrowser.open(url)
            return
        start = port
        while not _port_free(host, port) and port < start + 50:
            port += 1
        print(f"A porta {start} está ocupada por outro programa; usando a {port}.", flush=True)
    data = setup(data_dir)
    from waitress import serve
    from config.wsgi import application
    from kinehue import __version__
    url = f"http://{'127.0.0.1' if host in ('0.0.0.0', '') else host}:{port}/"
    print(f"KineHue {__version__}")
    print(f"  Endereço: {url}")
    print(f"  Dados:    {data}")
    print("  Para encerrar: Ctrl+C nesta janela.", flush=True)
    if open_browser:
        threading.Timer(1.2, webbrowser.open, args=(url,)).start()
    # vídeos 4K podem passar de 1 GB; processamentos longos não derrubam a conexão
    serve(application, host=host, port=port, threads=8, channel_timeout=900,
          max_request_body_size=32 * 1024 ** 3, ident="KineHue", _quiet=True)
