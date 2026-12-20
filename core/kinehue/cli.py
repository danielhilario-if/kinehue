"""Linha de comando do KineHue.

  kinehue                      abre o aplicativo no navegador (o mesmo do Docker)
  kinehue app --port 9000      idem, com opções
  kinehue process VIDEO --params areas.json   processa um vídeo sem interface
"""
import argparse
import json
import os
import sys

from . import __version__


def _process(argv):
    from .params import Session
    from .video import process_video
    ap = argparse.ArgumentParser(prog="kinehue process", description="Processa um vídeo com um JSON de áreas (sem janelas).")
    ap.add_argument("video")
    ap.add_argument("--params", required=True, help="JSON com as áreas (formato do app ou do marcadores.py)")
    ap.add_argument("-o", "--output", help="vídeo de saída (padrão <video>_marcado.mp4)")
    ap.add_argument("--no-h264", action="store_true", help="não reencodar com ffmpeg")
    a = ap.parse_args(argv)
    session = Session.load(a.params)
    out = a.output or os.path.splitext(a.video)[0] + "_marcado.mp4"
    root = os.path.splitext(out)[0]
    session.video = os.path.basename(a.video)
    session.save(root + "_params.json")
    res = process_video(a.video, out, session.areas, root + "_deteccao.csv",
                        progress=lambda i, n: print(f"\r{i}/{n}", end="", flush=True), h264=not a.no_h264)
    print()
    print(json.dumps(res.to_dict(), indent=2, ensure_ascii=False))


def _app(argv):
    from .app import DEFAULT_PORT, run
    ap = argparse.ArgumentParser(prog="kinehue", description="Abre o KineHue no navegador.")
    ap.add_argument("--port", type=int, default=int(os.environ.get("KINEHUE_PORT", DEFAULT_PORT)))
    ap.add_argument("--host", default="127.0.0.1", help="use 0.0.0.0 só se outros computadores da rede precisarem acessar")
    ap.add_argument("--data-dir", help="pasta dos vídeos, resultados e banco (padrão ~/KineHue-data)")
    ap.add_argument("--no-browser", action="store_true", help="não abrir o navegador")
    a = ap.parse_args(argv)
    if a.host not in ("127.0.0.1", "localhost"):
        hosts = os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
        os.environ["DJANGO_ALLOWED_HOSTS"] = f"{hosts},*"
    run(a.host, a.port, a.data_dir, not a.no_browser)


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in ("-V", "--version", "version"):
        print(f"kinehue {__version__}")
        return
    if argv and argv[0] == "process":
        return _process(argv[1:])
    if argv and argv[0] == "app":
        return _app(argv[1:])
    if argv and not argv[0].startswith("-") and os.path.isfile(argv[0]):
        return _process(argv)   # forma antiga: kinehue video.mp4 --params areas.json
    return _app(argv)


if __name__ == "__main__":
    main()
