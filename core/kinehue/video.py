"""Leitura de quadros e processamento do vídeo inteiro."""
from __future__ import annotations

import csv
import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass, field
from typing import Callable, Sequence

import cv2
import numpy as np

from .detection import detect_centers, draw_marker
from .ffmpeg import ffmpeg_exe
from .params import Area


@dataclass
class VideoInfo:
    width: int
    height: int
    fps: float
    frame_count: int

    @property
    def duration(self) -> float:
        return self.frame_count / self.fps if self.fps else 0.0


def probe(path: str) -> VideoInfo:
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise ValueError(f"Não foi possível abrir o vídeo: {path}")
    info = VideoInfo(int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)),
                     float(cap.get(cv2.CAP_PROP_FPS) or 0.0), int(cap.get(cv2.CAP_PROP_FRAME_COUNT)))
    cap.release()
    return info


def _open_capture(path: str, threads: int | None = None) -> cv2.VideoCapture:
    """Abre o vídeo com poucas threads de decodificação (menos memória em vídeos 4K/HEVC)."""
    try:
        cap = cv2.VideoCapture(path, cv2.CAP_FFMPEG, [cv2.CAP_PROP_N_THREADS, threads or DECODE_THREADS])
        if cap.isOpened():
            return cap
    except (cv2.error, AttributeError, TypeError):
        pass
    return cv2.VideoCapture(path)


def read_frame(path: str, index: int = 0) -> np.ndarray:
    cap = cv2.VideoCapture(path)
    if index > 0:
        cap.set(cv2.CAP_PROP_POS_FRAMES, index)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise ValueError(f"Não foi possível ler o quadro {index} de {path}")
    return frame


@dataclass
class ProcessResult:
    frames: int
    fps: float
    detected: dict[str, int] = field(default_factory=dict)   # quadros com >=1 marcador, por área
    encoder: str = "mp4v"
    warning: str = ""

    def detection_rate(self) -> dict[str, float]:
        return {k: (v / self.frames if self.frames else 0.0) for k, v in self.detected.items()}

    def to_dict(self) -> dict:
        return {"frames": self.frames, "fps": self.fps, "detected": self.detected,
                "detection_rate": self.detection_rate(), "encoder": self.encoder,
                "warning": self.warning}


class Cancelled(Exception):
    pass


class FFmpegError(RuntimeError):
    def __init__(self, message: str, code=None):
        super().__init__(message)
        self.code = code

    @property
    def out_of_memory(self) -> bool:
        return self.code in (-9, 137)


def _ffmpeg_failure(what: str, code, log: str) -> str:
    if code in (-9, 137):  # SIGKILL: quase sempre falta de memória no Docker
        return (f"{what} (código {code}): o sistema encerrou o ffmpeg por falta de memória. "
                "Aumente a memória do Docker Desktop (Settings > Resources > Memory, 4 GB ou mais) "
                "ou rode o KineHue sem Docker (veja o README).")
    return f"{what} (código {code}): {log}"


FFMPEG_THREADS = max(1, int(os.environ.get("KINEHUE_FFMPEG_THREADS", "2")))
# Threads para decodificar o vídeo de entrada (cada uma guarda quadros em memória)
DECODE_THREADS = max(1, int(os.environ.get("KINEHUE_DECODE_THREADS", "2")))


class _FFmpegWriter:
    """Envia os quadros direto ao ffmpeg (H.264) e depois junta o áudio do original.

    Etapa 1: os quadros vão por pipe para um MP4 só de vídeo. O ffmpeg nunca para de ler antes
    do último quadro (com "-shortest" e áudio mais curto que o vídeo, como em vídeos de celular,
    ele encerrava no meio e o processamento falhava com "parou de aceitar quadros").
    Etapa 2: o áudio do original é copiado para o vídeo final (o vídeo não é recodificado), cortado
    na duração do vídeo. Se essa etapa falhar, o vídeo é entregue sem áudio em vez de falhar.
    """

    def __init__(self, ffmpeg: str, original: str, output: str, width: int, height: int, fps: float,
                 low_memory: bool = False):
        self.ffmpeg, self.original, self.output, self.fps = ffmpeg, original, output, fps or 30.0
        self.frames = 0
        self.warning = ""
        base, ext = os.path.splitext(output)
        self.video_only = f"{base}.video-only{ext or '.mp4'}"
        self._log = tempfile.TemporaryFile()
        cmd = [ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
               "-thread_queue_size", "2", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{width}x{height}", "-r", f"{self.fps}",
               "-i", "pipe:0", "-an",
               "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
               "-c:v", "libx264", "-preset", "ultrafast" if low_memory else "veryfast",
               "-crf", "18", "-pix_fmt", "yuv420p",
               # Pouca memória: sem fila de quadros à frente (zerolatency) e poucas threads.
               # Com as opções padrão, um vídeo 4K chegava a 1-2 GB só no ffmpeg e o Docker o
               # encerrava (código -9). Assim fica perto de 300 MB, com a mesma qualidade (crf 18).
               "-tune", "zerolatency", "-threads", "1" if low_memory else str(FFMPEG_THREADS),
               self.video_only]
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=self._log)

    def write(self, frame: np.ndarray) -> None:
        try:
            self.proc.stdin.write(np.ascontiguousarray(frame).tobytes())
            self.frames += 1
        except BrokenPipeError:
            code = self.proc.wait()
            raise FFmpegError(_ffmpeg_failure("ffmpeg parou de aceitar quadros", code, self._error()), code) from None

    def _error(self) -> str:
        self._log.seek(0)
        return self._log.read().decode(errors="replace").strip()[-800:] or "sem mensagem"

    def close(self, timeout: float = 600) -> None:
        try:
            self.proc.stdin.close()
        except BrokenPipeError:
            pass
        try:
            code = self.proc.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            raise RuntimeError("ffmpeg não terminou de gravar o vídeo a tempo.") from None
        if code != 0:
            raise FFmpegError(_ffmpeg_failure("ffmpeg falhou", code, self._error()), code)
        self._mux_audio(timeout)

    def _mux_audio(self, timeout: float) -> None:
        duration = self.frames / self.fps
        cmd = [self.ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
               "-i", self.video_only, "-i", self.original,
               "-map", "0:v:0", "-map", "1:a:0?", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
               "-t", f"{duration:.6f}", "-movflags", "+faststart", self.output]
        try:
            r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=timeout)
            ok = r.returncode == 0 and os.path.getsize(self.output) > 0
            err = r.stderr.decode(errors="replace").strip()[-300:]
        except (subprocess.TimeoutExpired, OSError) as exc:
            ok, err = False, str(exc)
        if ok:
            os.remove(self.video_only)
        else:  # entrega o vídeo marcado mesmo sem áudio
            os.replace(self.video_only, self.output)
            self.warning = f"Vídeo gerado sem áudio ({err or 'falha ao copiar o áudio'})."

    def abort(self) -> None:
        self.proc.kill()
        self.proc.wait()
        try:
            os.remove(self.video_only)
        except OSError:
            pass


def process_video(input_path: str, output_path: str, areas: Sequence[Area], csv_path: str | None = None,
                  progress: Callable[[int, int], None] | None = None,
                  should_cancel: Callable[[], bool] | None = None, h264: bool = True,
                  low_memory: bool = False) -> ProcessResult:
    """Desenha os marcadores em todos os quadros (veja _process_once).

    Se o sistema encerrar o ffmpeg por falta de memória (código -9, comum no Docker do Mac),
    o vídeo é refeito automaticamente no modo econômico (1 thread, preset ultrafast, ~270 MB em 4K).
    low_memory=True começa direto no modo econômico.
    """
    if low_memory:
        result = _process_once(input_path, output_path, areas, csv_path, progress, should_cancel, h264,
                               low_memory=True)
        result.warning = f"Gerado no modo econômico de memória. {result.warning}".strip()
        return result
    try:
        return _process_once(input_path, output_path, areas, csv_path, progress, should_cancel, h264)
    except FFmpegError as exc:
        if not exc.out_of_memory:
            raise
    result = _process_once(input_path, output_path, areas, csv_path, progress, should_cancel, h264,
                           low_memory=True)
    note = "Gerado no modo econômico de memória (o sistema tinha pouca memória livre)."
    result.warning = f"{note} {result.warning}".strip()
    return result


def _process_once(input_path: str, output_path: str, areas: Sequence[Area], csv_path: str | None = None,
                  progress: Callable[[int, int], None] | None = None,
                  should_cancel: Callable[[], bool] | None = None, h264: bool = True,
                  low_memory: bool = False) -> ProcessResult:
    """Desenha os marcadores em todos os quadros.

    csv_path: uma linha por quadro e área (frame, tempo_s, area, n, centroides "x,y;x,y").
    progress(i, total) é chamado periodicamente; should_cancel() interrompe com Cancelled.
    """
    if not areas:
        raise ValueError("Nenhuma área definida.")
    info = probe(input_path)
    cap = _open_capture(input_path, 1 if low_memory else None)
    ffmpeg = ffmpeg_exe() if h264 else None
    encoder = "h264" if ffmpeg else "mp4v"
    writer = None  # criado no 1º quadro, com o tamanho real (vídeos de celular podem vir girados)

    def open_writer(w: int, h: int):
        if ffmpeg:
            return _FFmpegWriter(ffmpeg, input_path, output_path, w, h, info.fps, low_memory)
        # sem ffmpeg: OpenCV (mp4v, sem áudio)
        return cv2.VideoWriter(output_path, cv2.VideoWriter_fourcc(*"mp4v"), info.fps or 30.0, (w, h))

    detected = {a.name: 0 for a in areas}
    last: dict[str, tuple[float, float]] = {}  # último centro de cada área (modo "um marcador por área")
    f_csv = open(csv_path, "w", newline="", encoding="utf-8") if csv_path else None
    wr = csv.writer(f_csv) if f_csv else None
    if wr:
        wr.writerow(["frame", "tempo_s", "area", "n_marcadores", "centroides_xy"])
    i = 0
    ok_end = False
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            # detecta em todas as áreas antes de desenhar (sem cópia do quadro: menos memória em 4K)
            found = []
            for a in areas:
                centers, _ = detect_centers(frame, a, last.get(a.name))
                if centers:
                    last[a.name] = centers[0]
                found.append(centers)
            for a, centers in zip(areas, found):
                for c in centers:
                    draw_marker(frame, c, a)
                if centers:
                    detected[a.name] += 1
                if wr:
                    t = i / info.fps if info.fps else 0.0
                    wr.writerow([i, f"{t:.5f}", a.name, len(centers),
                                 ";".join(f"{cx:.2f},{cy:.2f}" for cx, cy in centers)])
            if writer is None:
                writer = open_writer(frame.shape[1], frame.shape[0])
            writer.write(frame)
            i += 1
            if progress and (i % 10 == 0):
                # 99% no máximo até o arquivo ser fechado
                progress(min(i, max(info.frame_count - 1, 1)), info.frame_count)
            if should_cancel and should_cancel():
                raise Cancelled()
        ok_end = True
    finally:
        cap.release()
        if f_csv:
            f_csv.close()
        if isinstance(writer, _FFmpegWriter):
            if ok_end:
                writer.close()
            else:
                writer.abort()
        elif writer is not None:
            writer.release()
    if writer is None:
        raise RuntimeError("Não foi possível ler nenhum quadro do vídeo.")
    if progress:
        progress(i, i)
    warning = writer.warning if isinstance(writer, _FFmpegWriter) else ""
    return ProcessResult(frames=i, fps=info.fps, detected=detected, encoder=encoder, warning=warning)
