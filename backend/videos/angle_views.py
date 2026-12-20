"""Ferramenta Ângulos: ângulos 2D (3 pontos, entre duas retas ou segmento × horizontal/vertical),
calculados a partir de um processamento concluído.

Cada análise fica na pasta do processamento, em angulos/<slug>.json (configuração e resumo),
<slug>.csv (ângulo quadro a quadro) e, se pedido, <slug>.mp4 (vídeo com o ângulo desenhado).
"Todos juntos" usa o nome reservado _todos (CSV com uma coluna por ângulo e vídeo com todos desenhados);
um slug de usuário nunca começa com "_".
"""
import json
import multiprocessing
import os
import re
import threading
import time
import unicodedata

from django.db import close_old_connections, connections
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view
from rest_framework.response import Response

from kinehue.angles import (KINDS, Layer, PointSpec, check, compute, kind_for, load_detections, render_angle_video,
                            write_combined_csv, write_csv)

from . import worker
from .models import Job

COMBINED = "_todos"
_renders: set[str] = set()     # vídeos de ângulo sendo gerados neste processo do servidor
_render_lock = threading.Lock()


def _slug(name):
    s = unicodedata.normalize("NFKD", str(name)).encode("ascii", "ignore").decode()
    s = re.sub(r"[^A-Za-z0-9]+", "-", s).strip("-").lower()[:60]
    return s or "angulo"


def _dir(job):
    return os.path.join(job.folder, "angulos")


def _paths(job, slug):
    d = _dir(job)
    return {k: os.path.join(d, f"{slug}{ext}") for k, ext in
            (("json", ".json"), ("csv", ".csv"), ("video", ".mp4"), ("render", ".render.json"))}


def _done_job(request, pk):
    job = get_object_or_404(Job, pk=pk, video__owner=request.user)
    if job.status != Job.Status.DONE or not os.path.exists(worker.output_paths(job)["csv"]):
        raise Http404("Este processamento não terminou ou não tem o CSV de detecção.")
    return job


def _render_state(job, slug):
    p = _paths(job, slug)
    state = {"status": "none", "progress": 0.0, "error": "", "warning": ""}
    try:
        with open(p["render"], encoding="utf-8") as fh:
            state.update(json.load(fh))
    except (OSError, ValueError):
        if os.path.exists(p["video"]):
            state["status"] = "done"
    key = f"{job.id}/{slug}"
    if state["status"] == "running" and key not in _renders:  # o servidor reiniciou no meio
        state.update(status="failed", error="Interrompido: o servidor reiniciou. Gere o vídeo de novo.")
    return state


def _names(job):
    d = _dir(job)
    return sorted(f[:-5] for f in os.listdir(d) if f.endswith(".json") and not f.endswith(".render.json")) \
        if os.path.isdir(d) else []


def _all(job, series=False):
    items = [_load(job, s, full=series) for s in _names(job)]
    if series:
        for a in items:
            a.pop("tracks", None)
    return sorted(items, key=lambda a: a.get("created", 0))


def _forget_combined(job):
    """Algum ângulo mudou: o vídeo com todos juntos não vale mais."""
    p = _paths(job, COMBINED)
    if f"{job.id}/{COMBINED}" in _renders:
        return
    for k in ("video", "render", "csv"):
        try:
            os.remove(p[k])
        except OSError:
            pass


def _load(job, slug, full=False):
    if slug == COMBINED:
        return {"slug": COMBINED, "count": len(_names(job)), "render": _render_state(job, COMBINED)}
    p = _paths(job, slug)
    try:
        with open(p["json"], encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        raise Http404("Análise não encontrada.") from None
    data.setdefault("kind", kind_for(len(data.get("points") or [])))
    if not full:
        data.pop("series", None)
        data.pop("tracks", None)
    data["render"] = _render_state(job, slug)
    return data


@api_view(["GET"])
def detections(request, pk):
    """Todos os centros detectados, por área e quadro, para o usuário clicar nos marcadores."""
    job = _done_job(request, pk)
    d = load_detections(worker.output_paths(job)["csv"])
    v = job.video
    return Response({"frames": d.frames, "fps": (job.result or {}).get("fps") or v.fps,
                     "width": v.width, "height": v.height, "times": d.times,
                     "areas": {a: [[[round(x, 2), round(y, 2)] for x, y in pts] for pts in fr]
                               for a, fr in d.areas.items()}})


@api_view(["GET", "POST"])
def angles(request, pk):
    job = _done_job(request, pk)
    if request.method == "GET":
        return Response(_all(job, series=request.GET.get("series") == "1"))
    body = request.data
    name = " ".join(str(body.get("name") or "").split())[:80]
    if not name:
        return Response({"error": "Dê um nome ao ângulo (ex.: Punho)."}, status=400)
    kind = str(body.get("kind") or "three")
    mode = str(body.get("mode") or (KINDS[kind][1][0] if kind in KINDS else ""))
    try:
        specs = [PointSpec.from_dict(p) for p in body.get("points") or []]
        check(kind, mode, len(specs))
        res = compute(worker.output_paths(job)["csv"], specs, mode, bool(body.get("invert")),
                      image_size=(job.video.width, job.video.height), kind=kind)
    except (KeyError, TypeError, ValueError) as exc:
        return Response({"error": str(exc)}, status=400)
    slug = _slug(name)
    if f"{job.id}/{slug}" in _renders:
        return Response({"error": "Espere o vídeo deste ângulo terminar de ser gerado."}, status=409)
    p = _paths(job, slug)
    os.makedirs(_dir(job), exist_ok=True)
    times = load_detections(worker.output_paths(job)["csv"]).times
    write_csv(p["csv"], times, res.series, res.tracks, kind)
    _forget_combined(job)
    for k in ("video", "render"):  # a configuração mudou: o vídeo antigo não vale mais
        try:
            os.remove(p[k])
        except OSError:
            pass
    color = str(body.get("color") or "#06b6d4")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        color = "#06b6d4"
    data = {"slug": slug, "name": name, "kind": kind, "mode": mode, "invert": bool(body.get("invert")), "color": color,
            "points": [s.to_dict() for s in specs], "summary": res.summary, "created": time.time(),
            "fps": (job.result or {}).get("fps") or job.video.fps,
            "series": [None if a is None else round(a, 3) for a in res.series],
            "tracks": [[None if q is None else [round(q[0], 2), round(q[1], 2)] for q in t] for t in res.tracks]}
    with open(p["json"], "w", encoding="utf-8") as fh:
        json.dump(data, fh)
    data["render"] = _render_state(job, slug)
    return Response(data, status=201)


@api_view(["GET", "DELETE"])
def angle_detail(request, pk, slug):
    job = _done_job(request, pk)
    if request.method == "DELETE":
        if f"{job.id}/{slug}" in _renders:
            return Response({"error": "Espere o vídeo deste ângulo terminar de ser gerado."}, status=409)
        p = _paths(job, slug)
        if slug != COMBINED and not os.path.exists(p["json"]):
            raise Http404("Análise não encontrada.")
        for path in p.values():
            try:
                os.remove(path)
            except FileNotFoundError:
                pass
            except OSError as exc:
                return Response({"error": f"Não foi possível apagar {os.path.basename(path)}: {exc}"}, status=500)
        if slug != COMBINED:
            _forget_combined(job)
        return Response(status=204)
    return Response(_load(job, slug, full=True))


@api_view(["GET"])
def angle_download(request, pk, slug, kind):
    job = _done_job(request, pk)
    data = _load(job, slug)
    p = _paths(job, slug)
    if slug == COMBINED and kind == "csv":
        items = _all(job, series=True)
        if not items:
            raise Http404("Nenhum ângulo salvo.")
        os.makedirs(_dir(job), exist_ok=True)
        write_combined_csv(p["csv"], load_detections(worker.output_paths(job)["csv"]).times,
                           [(a["name"], a["series"]) for a in items])
    if kind not in ("csv", "video") or not os.path.exists(p[kind]):
        raise Http404("Arquivo indisponível.")
    label = "angulos_todos" if slug == COMBINED else f"angulo_{data['name']}"
    base = worker.clean_output_name(f"{job.output_name}_{label}", job.output_name)
    return FileResponse(open(p[kind], "rb"), as_attachment=True,
                        filename=base + (".csv" if kind == "csv" else ".mp4"))


def _write_state(path, **state):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(state, fh)
    os.replace(tmp, path)


def render_angle(job_id, slug, low_memory=False):
    """Gera o vídeo com o ângulo desenhado (roda num processo filho)."""
    job = Job.objects.select_related("video").get(pk=job_id)
    p = _paths(job, slug)
    if slug == COMBINED:
        items = [_load(job, s, full=True) for s in _names(job)]
        items.sort(key=lambda a: a.get("created", 0))
    else:
        with open(p["json"], encoding="utf-8") as fh:
            items = [json.load(fh)]
    if not items:
        raise ValueError("Nenhum ângulo salvo.")
    layers = [Layer(a.get("kind") or kind_for(len(a["tracks"])), a["mode"],
                    [[None if q is None else tuple(q) for q in t] for t in a["tracks"]],
                    a["series"], a["color"], a["name"]) for a in items]
    last = [0.0]

    def progress(i, n):
        now = time.monotonic()
        if now - last[0] > 0.5 or i >= n:
            last[0] = now
            _write_state(p["render"], status="running", progress=min(1.0, i / n) if n else 0, error="", warning="")

    tmp = p["video"] + ".part.mp4"
    warning = render_angle_video(worker.output_paths(job)["video"], tmp, layers,
                                 progress=progress, low_memory=low_memory)
    os.replace(tmp, p["video"])
    _write_state(p["render"], status="done", progress=1.0, error="", warning=warning)


def _render_isolated(job_id, slug):
    key = f"{job_id}/{slug}"
    job = Job.objects.get(pk=job_id)
    p = _paths(job, slug)
    try:
        if connections["default"].is_in_memory_db():   # testes
            try:
                render_angle(job_id, slug)
            except Exception as exc:  # noqa: BLE001
                _write_state(p["render"], status="failed", progress=0, error=str(exc), warning="")
            return
        ctx = multiprocessing.get_context("spawn")
        code = None
        for low_memory in (False, True):
            proc = ctx.Process(target=worker.render_angle_child, args=(job_id, slug, low_memory), name=f"kinehue-angle-{slug}")
            proc.start()
            proc.join()
            code = proc.exitcode
            if code == 0 or code not in (-9, 137):
                break
        if code != 0:
            msg = ("Falta de memória ao gerar o vídeo. Pare os containers que não estiver usando ou aumente a "
                   "memória do Docker e tente de novo." if code in (-9, 137) else
                   f"A geração do vídeo foi interrompida (código {code}).")
            state = _render_state(job, slug)
            if state.get("status") != "failed" or not state.get("error"):
                _write_state(p["render"], status="failed", progress=0, error=msg, warning="")
    finally:
        _renders.discard(key)
        close_old_connections()


@api_view(["POST"])
def angle_render(request, pk, slug):
    job = _done_job(request, pk)
    if _load(job, slug).get("count") == 0:
        return Response({"error": "Salve pelo menos um ângulo antes."}, status=400)
    p = _paths(job, slug)
    os.makedirs(_dir(job), exist_ok=True)
    key = f"{job.id}/{slug}"
    with _render_lock:
        if key in _renders:
            return Response(_render_state(job, slug), status=202)
        _renders.add(key)
    _write_state(p["render"], status="running", progress=0, error="", warning="")
    if connections["default"].is_in_memory_db():
        _render_isolated(job.id, slug)
    else:
        threading.Thread(target=_render_isolated, args=(job.id, slug), daemon=True).start()
    return Response(_render_state(job, slug), status=202)
