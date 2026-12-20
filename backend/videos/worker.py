"""Fila de processamento em segundo plano (uma thread, adequada ao uso local).

Para uso em servidor, a mesma função `run_job` pode ser chamada por Celery/RQ.
"""
import multiprocessing
import os
import re
import shutil
import threading
import traceback
from concurrent.futures import ThreadPoolExecutor

from django.db import close_old_connections, connections
from django.utils import timezone

from kinehue import Session, process_video
from kinehue.video import Cancelled

_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="kinehue")
_lock = threading.Lock()
_tracked: set[str] = set()   # jobs na fila ou rodando neste processo do servidor


def default_output_name(video_name):
    return f"{os.path.splitext(video_name)[0]}_marcado"


def clean_output_name(name, video_name):
    """Nome do arquivo de saída sem extensão, só com caracteres seguros."""
    name = os.path.splitext(os.path.basename(str(name or "").strip()))[0]
    name = re.sub(r"[^\w\-. ]+", "_", name, flags=re.UNICODE).strip(" ._")[:120]
    return name or default_output_name(video_name)


def output_paths(job):
    base = job.output_name or default_output_name(job.video.original_name)
    d = job.folder
    return {
        "video": os.path.join(d, f"{base}.mp4"),
        "csv": os.path.join(d, f"{base}_deteccao.csv"),
        "params": os.path.join(d, f"{base}_params.json"),
    }


def _run_in_child(job_id, low_memory=False):
    """Corpo do processo filho (novo interpretador, "spawn"): o vídeo é processado fora do servidor web.
    Não usamos "fork": o OpenCV e o ffmpeg do processo do servidor têm threads próprias, e um fork
    no meio delas pode travar o filho."""
    import django
    django.setup()
    try:
        run_job(job_id, low_memory)
    finally:
        connections.close_all()


def render_angle_child(job_id, slug, low_memory=False):
    """Processo filho que gera o vídeo com o ângulo desenhado (ferramenta Ângulos).
    Fica aqui, e não em angle_views, porque o filho só pode importar os models depois do django.setup()."""
    import django
    django.setup()
    from .angle_views import _paths, _write_state, render_angle
    from .models import Job
    try:
        render_angle(job_id, slug, low_memory)
    except Exception as exc:  # registra o erro para a página mostrar
        try:
            job = Job.objects.get(pk=job_id)
            _write_state(_paths(job, slug)["render"], status="failed", progress=0, error=str(exc), warning="")
        except Exception:  # noqa: BLE001
            pass
        raise
    finally:
        connections.close_all()


def run_job_isolated(job_id):
    """Roda o job num processo filho. Se o sistema matar o filho (falta de memória no Docker),
    o servidor continua de pé e o job é marcado como falha com uma mensagem clara."""
    from .models import Job
    if connections["default"].is_in_memory_db():  # testes: banco em memória não é visível no filho
        try:
            return run_job(job_id)
        finally:
            _tracked.discard(str(job_id))
    try:
        ctx = multiprocessing.get_context("spawn")
        code = None
        for low_memory in (False, True):
            p = ctx.Process(target=_run_in_child, args=(job_id, low_memory), name=f"kinehue-job-{job_id}")
            p.start()
            p.join()
            code = p.exitcode
            close_old_connections()
            job = Job.objects.filter(pk=job_id).first()
            if not job or job.status not in (Job.Status.RUNNING, Job.Status.QUEUED):
                return  # terminou (concluído, falha registrada ou cancelado) ou foi excluído
            if code not in (-9, 137) or low_memory:
                break
            # o sistema matou o processo por falta de memória: tenta de novo no modo econômico
            Job.objects.filter(pk=job_id).update(progress=0)
        if code in (-9, 137):
            msg = ("Falta de memória: o sistema encerrou o processamento duas vezes, a segunda já no modo "
                   "econômico. O Docker Desktop está com pouca memória livre (outros containers podem estar "
                   "usando quase tudo). Pare os containers que não estiver usando ou aumente a memória em "
                   "Docker Desktop > Settings > Resources > Memory e processe de novo.")
        else:
            msg = f"O processamento foi interrompido (código {code})."
        Job.objects.filter(pk=job_id).update(status=Job.Status.FAILED, error=msg, finished_at=timezone.now())
    finally:
        _tracked.discard(str(job_id))
        close_old_connections()


def run_job(job_id, low_memory=False):
    from .models import Job
    close_old_connections()
    try:
        job = Job.objects.select_related("video").get(pk=job_id)
        if job.cancel_requested:
            job.status = Job.Status.CANCELLED
            job.finished_at = timezone.now()
            job.save()
            return
        job.status = Job.Status.RUNNING
        job.save(update_fields=["status"])
        session = Session.from_dict(job.params)
        session.video = job.video.original_name
        os.makedirs(job.folder, exist_ok=True)
        paths = output_paths(job)
        session.save(paths["params"])

        def progress(i, n):
            Job.objects.filter(pk=job_id).update(progress=min(1.0, i / n) if n else 0)

        def should_cancel():
            # cancelado pelo usuário ou excluído
            return not Job.objects.filter(pk=job_id, cancel_requested=False).exists()

        res = process_video(job.video.file.path, paths["video"], session.areas, paths["csv"],
                            progress=progress, should_cancel=should_cancel, low_memory=low_memory)
        if not Job.objects.filter(pk=job_id).exists():
            return
        job.refresh_from_db()
        job.status = Job.Status.DONE
        job.progress = 1.0
        job.result = res.to_dict()
    except Cancelled:
        if not Job.objects.filter(pk=job_id).exists():
            shutil.rmtree(job.folder, ignore_errors=True)
            return
        job.refresh_from_db()
        job.status = Job.Status.CANCELLED
    except Exception as exc:  # registra o erro no job em vez de derrubar a thread
        if not Job.objects.filter(pk=job_id).exists():
            return
        job.refresh_from_db()
        job.status = Job.Status.FAILED
        job.error = f"{exc}\n\n{traceback.format_exc(limit=5)}"
    job.finished_at = timezone.now()
    job.save()
    close_old_connections()


def submit(job_id):
    _tracked.add(str(job_id))
    _executor.submit(run_job_isolated, job_id)


def fail_orphans(jobs):
    """Jobs "rodando" ou "na fila" que este processo não conhece (o servidor reiniciou no meio)."""
    from .models import Job
    stale = [j for j in jobs if j.status in (Job.Status.RUNNING, Job.Status.QUEUED) and str(j.id) not in _tracked]
    for j in stale:
        j.status = Job.Status.FAILED
        j.error = "Interrompido: o servidor reiniciou durante o processamento (provável falta de memória). Processe de novo."
        j.finished_at = timezone.now()
        j.save(update_fields=["status", "error", "finished_at"])
    return stale


def recover_interrupted():
    """Jobs que estavam rodando quando o servidor caiu ficam marcados como falha."""
    from .models import Job
    Job.objects.filter(status__in=[Job.Status.RUNNING, Job.Status.QUEUED]).update(
        status=Job.Status.FAILED, error="Interrompido: o servidor foi reiniciado.", finished_at=timezone.now())
