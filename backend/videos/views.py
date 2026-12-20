import json
import base64
import os
import re
import shutil
import subprocess
import threading
from functools import lru_cache

import cv2
from django.core.files import File
from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.response import Response

from kinehue.ffmpeg import ffmpeg_exe
from kinehue import Area, Session, calibrate, preview_area, probe, read_frame, sample_crops

from . import worker
from .models import Job, Video

ALLOWED_EXT = {".mp4", ".mov", ".m4v", ".avi", ".mkv"}


@lru_cache(maxsize=4)
def _frame(path, index):
    """Quadros recentes em memória: a prévia muda a cada ajuste de controle."""
    return read_frame(path, index)


def _get_frame(video, index):
    index = max(0, min(int(index), max(0, video.frame_count - 1)))
    return _frame(video.file.path, index)


@api_view(["GET", "POST"])
@parser_classes([MultiPartParser, JSONParser])
def videos(request):
    if request.method == "GET":
        return Response([v.to_dict() for v in Video.objects.filter(owner=request.user)])
    f = request.FILES.get("file")
    if not f:
        return Response({"error": "Envie o arquivo no campo 'file'."}, status=400)
    if os.path.splitext(f.name)[1].lower() not in ALLOWED_EXT:
        return Response({"error": f"Formato não suportado. Use: {', '.join(sorted(ALLOWED_EXT))}"}, status=400)
    project = " ".join(str(request.data.get("project", "")).split())[:200]
    v = Video(original_name=os.path.basename(f.name), project_name=project, owner=request.user)
    v.file.save(v.original_name, f, save=False)
    try:
        info = probe(v.file.path)
        if info.frame_count <= 0:
            raise ValueError("vídeo sem quadros")
    except Exception as exc:
        shutil.rmtree(os.path.dirname(v.file.path), ignore_errors=True)
        return Response({"error": f"Não foi possível ler o vídeo: {exc}"}, status=400)
    v.width, v.height, v.fps, v.frame_count = info.width, info.height, info.fps, info.frame_count
    v.save()
    return Response(v.to_dict(), status=201)


@api_view(["GET", "PATCH", "DELETE"])
def video_detail(request, pk):
    v = get_object_or_404(Video, pk=pk, owner=request.user)
    if request.method == "PATCH":
        if "project" in request.data:
            v.project_name = " ".join(str(request.data["project"]).split())[:200]
            v.save(update_fields=["project_name"])
        return Response(v.to_dict())
    if request.method == "DELETE":
        folder = os.path.join(settings.MEDIA_ROOT, "videos", str(v.id))
        jobs_dir = os.path.join(settings.MEDIA_ROOT, "jobs")
        for j in v.jobs.all():
            shutil.rmtree(os.path.join(jobs_dir, str(j.id)), ignore_errors=True)
        v.delete()
        shutil.rmtree(folder, ignore_errors=True)
        _frame.cache_clear()
        return Response(status=204)
    return Response(v.to_dict())


@api_view(["GET"])
def video_frame(request, pk, index):
    v = get_object_or_404(Video, pk=pk, owner=request.user)
    ok, buf = cv2.imencode(".jpg", _get_frame(v, index), [cv2.IMWRITE_JPEG_QUALITY, 90])
    return HttpResponse(buf.tobytes(), content_type="image/jpeg")


def _ranged_file(request, path, content_type):
    """Arquivo com suporte a Range (o <video> do navegador precisa disso para avançar e voltar)."""
    size = os.path.getsize(path)
    m = re.match(r"bytes=(\d*)-(\d*)", request.META.get("HTTP_RANGE", ""))
    if not m or (not m.group(1) and not m.group(2)):
        resp = FileResponse(open(path, "rb"), content_type=content_type)
        resp["Accept-Ranges"] = "bytes"
        resp["Content-Length"] = str(size)
        return resp
    if m.group(1):
        start = int(m.group(1))
        end = min(int(m.group(2)) if m.group(2) else size - 1, size - 1)
    else:  # últimos N bytes
        start, end = max(0, size - int(m.group(2))), size - 1
    if start >= size or start > end:
        resp = HttpResponse(status=416)
        resp["Content-Range"] = f"bytes */{size}"
        return resp
    length = end - start + 1

    def chunks(chunk=1 << 20):
        with open(path, "rb") as fh:
            fh.seek(start)
            left = length
            while left > 0:
                data = fh.read(min(chunk, left))
                if not data:
                    break
                left -= len(data)
                yield data

    resp = StreamingHttpResponse(chunks(), status=206, content_type=content_type)
    resp["Content-Range"] = f"bytes {start}-{end}/{size}"
    resp["Content-Length"] = str(length)
    resp["Accept-Ranges"] = "bytes"
    return resp


_MIME = {".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".avi": "video/x-msvideo",
         ".mkv": "video/x-matroska"}
_proxy_lock = threading.Lock()


@api_view(["GET"])
def video_file(request, pk):
    """O vídeo original, para tocar no editor."""
    v = get_object_or_404(Video, pk=pk, owner=request.user)
    path = v.file.path
    return _ranged_file(request, path, _MIME.get(os.path.splitext(path)[1].lower(), "application/octet-stream"))


@api_view(["GET"])
def video_playback(request, pk):
    """Cópia leve (H.264, até 720p, sem áudio) para navegadores que não tocam o original (ex.: HEVC).

    Gerada uma vez, na primeira vez que for pedida, e guardada ao lado do original.
    """
    v = get_object_or_404(Video, pk=pk, owner=request.user)
    return _light_copy_response(request, v.file.path, os.path.splitext(v.file.path)[0] + ".playback.mp4")


def _light_copy_response(request, src, out):
    """Gera (uma vez) e serve uma cópia leve H.264 até 720p, sem áudio."""
    with _proxy_lock:
        if not os.path.exists(out):
            ffmpeg = ffmpeg_exe()
            if not ffmpeg:
                return Response({"error": "ffmpeg não encontrado"}, status=500)
            tmp = out + ".tmp.mp4"
            cmd = [ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-threads", "2",
                   "-i", src, "-an", "-vf", "scale=-2:'min(720,ih)'",
                   "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-tune", "zerolatency",
                   "-threads", "2", "-pix_fmt", "yuv420p", "-movflags", "+faststart", tmp]
            r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            if r.returncode != 0:
                return Response({"error": r.stderr.decode(errors="replace")[-300:]}, status=500)
            os.replace(tmp, out)
    return _ranged_file(request, out, "video/mp4")


@api_view(["POST"])
def video_calibrate(request, pk):
    """Calibra a faixa HSV: {frame, area, point: [x, y]} -> {area, frames, exact_one, none, multi, seed_hsv}."""
    v = get_object_or_404(Video, pk=pk, owner=request.user)
    try:
        area = Area.from_dict(request.data["area"])
        px, py = (float(c) for c in request.data["point"])
    except (KeyError, TypeError, ValueError) as exc:
        return Response({"error": f"Pedido inválido: {exc}"}, status=400)
    try:
        res = calibrate(_get_frame(v, request.data.get("frame", 0)), (px, py), area,
                        sample_crops(v.file.path, area, n=30))
    except ValueError as exc:
        return Response({"error": str(exc)}, status=400)
    return Response(res.to_dict())


@api_view(["POST"])
def video_preview(request, pk):
    """Prévia de uma área: {frame, area} -> {count, image (JPEG base64: resultado | máscara)}."""
    v = get_object_or_404(Video, pk=pk, owner=request.user)
    try:
        area = Area.from_dict(request.data["area"])
    except (KeyError, TypeError, ValueError) as exc:
        return Response({"error": f"Área inválida: {exc}"}, status=400)
    img, count = preview_area(_get_frame(v, request.data.get("frame", 0)), area)
    max_w = int(request.data.get("max_width", 1200))
    if img.shape[1] > max_w:
        s = max_w / img.shape[1]
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return Response({"count": count, "image": "data:image/jpeg;base64," + base64.b64encode(buf).decode()})


@api_view(["GET", "POST"])
def jobs(request):
    if request.method == "GET":
        qs = Job.objects.filter(video__owner=request.user).select_related("video")
        if request.query_params.get("video"):
            qs = qs.filter(video_id=request.query_params["video"])
        items = list(qs[:100])
        worker.fail_orphans(items)
        return Response([j.to_dict() for j in items])
    v = get_object_or_404(Video, pk=request.data.get("video"), owner=request.user)
    try:
        session = Session.from_dict({"areas": request.data.get("areas", [])})
    except (TypeError, ValueError) as exc:
        return Response({"error": f"Parâmetros inválidos: {exc}"}, status=400)
    if not session.areas:
        return Response({"error": "Defina pelo menos uma área."}, status=400)
    names = [a.name for a in session.areas]
    if len(set(names)) != len(names):
        return Response({"error": "Os nomes das áreas precisam ser diferentes."}, status=400)
    output_name = worker.clean_output_name(request.data.get("output_name") or f"{v.project}_marcado", v.original_name)
    job = Job.objects.create(video=v, params=session.to_dict(), output_name=output_name)
    job.output_dir = os.path.join(settings.MEDIA_ROOT, "jobs", str(job.id))
    job.save(update_fields=["output_dir"])
    worker.submit(job.id)
    return Response(job.to_dict(), status=201)


@api_view(["GET", "DELETE"])
def job_detail(request, pk):
    job = get_object_or_404(Job, pk=pk, video__owner=request.user)
    if request.method == "DELETE":
        # Se ainda estiver rodando, pede o cancelamento; a thread para no próximo quadro
        if job.status in (Job.Status.QUEUED, Job.Status.RUNNING):
            Job.objects.filter(pk=job.pk).update(cancel_requested=True)
        shutil.rmtree(job.folder, ignore_errors=True)
        job.delete()
        return Response(status=204)
    return Response(job.to_dict())


@api_view(["POST"])
def job_cancel(request, pk):
    job = get_object_or_404(Job, pk=pk, video__owner=request.user)
    if job.status in (Job.Status.QUEUED, Job.Status.RUNNING):
        job.cancel_requested = True
        job.save(update_fields=["cancel_requested"])
    return Response(job.to_dict(), status=status.HTTP_202_ACCEPTED)


@api_view(["GET"])
def job_download(request, pk, kind):
    job = get_object_or_404(Job, pk=pk, video__owner=request.user)
    paths = worker.output_paths(job)
    if kind not in paths or job.status != Job.Status.DONE or not os.path.exists(paths[kind]):
        raise Http404("Arquivo indisponível.")
    filename = os.path.basename(paths[kind])
    wanted = request.GET.get("name", "").strip()
    if wanted:  # nome escolhido na hora de salvar (pode ser diferente do nome do processamento)
        filename = worker.clean_output_name(wanted, job.output_name) + os.path.splitext(filename)[1]
    return FileResponse(open(paths[kind], "rb"), as_attachment=True, filename=filename)


@api_view(["GET"])
def job_play(request, pk):
    """Vídeo processado para assistir no navegador (com Range). ?light=1 serve uma cópia leve 720p,
    usada quando o navegador não consegue tocar o original (ex.: 4K em máquinas mais fracas)."""
    job = get_object_or_404(Job, pk=pk, video__owner=request.user)
    path = worker.output_paths(job)["video"]
    if job.status != Job.Status.DONE or not os.path.exists(path):
        raise Http404("Vídeo indisponível.")
    if request.GET.get("light"):
        return _light_copy_response(request, path, os.path.join(job.folder, ".playback.mp4"))
    return _ranged_file(request, path, "video/mp4")


# ---------------------------------------------------------------- exemplos
EXAMPLES_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "examples")


def _examples():
    try:
        with open(os.path.join(EXAMPLES_DIR, "examples.json"), encoding="utf-8") as fh:
            items = json.load(fh)
    except (OSError, ValueError):
        return []
    return [e for e in items if os.path.exists(os.path.join(EXAMPLES_DIR, e["file"]))]


@api_view(["GET"])
def examples(request):
    """Vídeos de exemplo que vêm com o app (licença aberta), com as áreas já configuradas."""
    return Response([{k: e.get(k, "") for k in ("id", "project", "credit", "license", "license_url", "source_url")}
                     | {"areas": e["areas"], "thumb": f"/api/examples/{e['id']}/thumb.jpg",
                        "file": f"/api/examples/{e['id']}/video.mp4",
                        "start_frame": int(e.get("start_frame", 0))} for e in _examples()])


def _example(pk):
    for e in _examples():
        if e["id"] == pk:
            return e
    raise Http404("Exemplo não encontrado.")


@api_view(["GET"])
def example_thumb(request, pk):
    return FileResponse(open(os.path.join(EXAMPLES_DIR, _example(pk)["thumb"]), "rb"), content_type="image/jpeg")


@api_view(["GET"])
def example_video(request, pk):
    e = _example(pk)
    return FileResponse(open(os.path.join(EXAMPLES_DIR, e["file"]), "rb"), as_attachment=True, filename=e["file"])


@api_view(["POST"])
def example_open(request, pk):
    """Cria um projeto do usuário com uma cópia do vídeo de exemplo e devolve as áreas sugeridas."""
    e = _example(pk)
    project = " ".join(str(request.data.get("project") or e["project"]).split())[:200]
    v = Video(original_name=e["file"], project_name=project, owner=request.user)
    with open(os.path.join(EXAMPLES_DIR, e["file"]), "rb") as fh:
        v.file.save(e["file"], File(fh), save=False)
    info = probe(v.file.path)
    v.width, v.height, v.fps, v.frame_count = info.width, info.height, info.fps, info.frame_count
    v.save()
    return Response({"video": v.to_dict(), "areas": e["areas"]}, status=201)
