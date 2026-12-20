import csv
import shutil
import subprocess

import cv2
import pytest

from kinehue import Area, probe, process_video, read_frame
from kinehue.video import Cancelled

AREAS = [
    Area("Punho", (50, 50, 250, 260), h_min=99, h_max=121, s_min=80, v_min=100, radius=13, color="#ff0000"),
    Area("Cotovelo", (400, 50, 200, 300), h_min=45, h_max=75, s_min=80, v_min=80, radius=20, color="#ffff00"),
]


@pytest.mark.parametrize("h264", [False, True])
def test_process_two_areas(synthetic_video, tmp_path, h264):
    out, csv_path = str(tmp_path / "o.mp4"), str(tmp_path / "d.csv")
    calls = []
    res = process_video(synthetic_video, out, AREAS, csv_path, progress=lambda i, n: calls.append(i), h264=h264)
    assert res.frames == 120
    assert res.detected == {"Punho": 120, "Cotovelo": 120}
    assert calls and calls[-1] == 120
    info = probe(out)
    assert (info.width, info.height) == (640, 360) and info.frame_count >= 119
    f = read_frame(out, 0)
    b, g, r = (int(v) for v in f[180, 150])
    assert r > 200 and g < 60 and b < 60                     # vermelho no punho
    b, g, r = (int(v) for v in f[100, 500])
    assert r > 200 and g > 200 and b < 60                    # amarelo no cotovelo
    rows = list(csv.DictReader(open(csv_path, encoding="utf-8")))
    assert len(rows) == 240 and {r["area"] for r in rows} == {"Punho", "Cotovelo"}


def test_cancel(synthetic_video, tmp_path):
    with pytest.raises(Cancelled):
        process_video(synthetic_video, str(tmp_path / "o.mp4"), AREAS, should_cancel=lambda: True, h264=False)


def test_requires_areas(synthetic_video, tmp_path):
    with pytest.raises(ValueError):
        process_video(synthetic_video, str(tmp_path / "o.mp4"), [])


def test_audio_kept_and_odd_size(tmp_path):
    import shutil
    import subprocess
    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg ausente")
    src = str(tmp_path / "som.mp4")
    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=321x241:rate=30",
                    "-f", "lavfi", "-i", "sine=frequency=440", "-t", "2", "-c:v", "mpeg4",
                    "-c:a", "aac", src], check=True)
    out = str(tmp_path / "o.mp4")
    res = process_video(src, out, [Area("A", (0, 0, 100, 100))])
    assert res.encoder == "h264" and res.frames == 60
    streams = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", out],
                             capture_output=True, text=True).stdout.split()
    assert streams.count("video") == 1 and streams.count("audio") == 1


def test_cancel_kills_ffmpeg(synthetic_video, tmp_path):
    out = tmp_path / "o.mp4"
    with pytest.raises(Cancelled):
        process_video(synthetic_video, str(out), AREAS, should_cancel=lambda: True, h264=True)


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg ausente")
def test_audio_shorter_than_video_keeps_all_frames(tmp_path):
    """Vídeos de celular costumam ter áudio um pouco mais curto que o vídeo (falhava com -shortest)."""
    src = tmp_path / "curto.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=59.94",
                    "-f", "lavfi", "-i", "sine=frequency=440:duration=1.5", "-t", "3", "-c:v", "libx264",
                    "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", str(src)], check=True)
    out = tmp_path / "out.mp4"
    r = process_video(str(src), str(out), [Area(name="A", roi=(0, 0, 100, 100))])
    assert r.frames == 180 and r.warning == ""
    info = probe(str(out))
    assert info.frame_count == 180
    streams = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(out)],
                             capture_output=True, text=True).stdout.split()
    assert streams == ["video", "audio"]
    assert not list(tmp_path.glob("*.video-only*"))


@pytest.mark.skipif(not hasattr(__import__("signal"), "SIGKILL"),
                    reason="a falta de memória que mata o ffmpeg (SIGKILL) é um caso do Docker/Linux; o Windows não tem SIGKILL")
def test_out_of_memory_retries_in_economy_mode(synthetic_video, tmp_path, monkeypatch):
    """Simula o Docker matando o ffmpeg (código -9): o vídeo é refeito no modo econômico."""
    import signal
    from kinehue import video as vmod

    original_write = vmod._FFmpegWriter.write
    modes = []

    def write(self, frame):
        if not modes or modes[-1] is not self:
            modes.append(self)
        if "ultrafast" not in self.proc.args and self.frames == 5:
            self.proc.send_signal(signal.SIGKILL)
            self.proc.wait()
        return original_write(self, frame)

    monkeypatch.setattr(vmod._FFmpegWriter, "write", write)
    out = str(tmp_path / "o.mp4")
    res = process_video(synthetic_video, out, AREAS)
    assert len(modes) == 2 and "ultrafast" in modes[1].proc.args
    assert res.frames == 120 and "econômico" in res.warning
    assert probe(out).frame_count >= 119
