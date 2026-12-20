import cv2
import numpy as np

from kinehue import Area, calibrate, detect_centers
from kinehue.detection import pick_one

MARKER = (210, 90, 20)    # BGR: azul vivo (H~110, S~230, V~210)
STRAP = (75, 45, 30)      # BGR: azul-marinho escuro da tira (H~110, S~150, V~75)


def scene(t: int) -> np.ndarray:
    f = np.full((360, 640, 3), (200, 205, 210), np.uint8)
    cx, cy = 300 + 3 * t, 200 - t
    cv2.rectangle(f, (cx - 40, cy - 60), (cx + 40, cy - 35), STRAP, -1)   # tira escura logo acima
    cv2.circle(f, (cx, cy), 12, MARKER, -1)
    return f


AREA = Area("Mão", (200, 80, 260, 200))


def test_default_range_catches_strap_but_calibration_fixes_it():
    frames = [scene(t) for t in range(0, 30, 3)]
    loose = Area("Mão", (200, 80, 260, 200), s_min=50, v_min=50)
    assert len(detect_centers(frames[0], loose)[0]) == 2          # o problema do vídeo real
    res = calibrate(frames[0], (300, 200), loose, [f[80:280, 200:460] for f in frames])
    assert res.exact_one == res.frames and res.multi == 0
    assert res.area.v_min > 75                                     # deixa a tira escura de fora
    assert abs(res.seed_hsv[0] - 110) <= 4
    for f in frames:
        assert len(detect_centers(f, res.area)[0]) == 1


def test_single_keeps_nearest_to_previous():
    blobs = [(100.0, 100.0, 50.0), (160.0, 100.0, 80.0)]
    assert pick_one(blobs, None)[0] == 160.0           # sem anterior: a maior
    assert pick_one(blobs, (105.0, 98.0))[0] == 100.0  # com anterior: a mais próxima
    f = scene(0)
    one = Area("Mão", (200, 80, 260, 200), s_min=50, v_min=50, single=True)
    centers, _ = detect_centers(f, one, prev=(300.0, 200.0))
    assert len(centers) == 1 and abs(centers[0][0] - 300) < 1 and abs(centers[0][1] - 200) < 1


def test_process_video_single_has_no_jumps(tmp_path):
    import csv
    from kinehue import process_video
    src = str(tmp_path / "s.mp4")
    w = cv2.VideoWriter(src, cv2.VideoWriter_fourcc(*"mp4v"), 30, (640, 360))
    for t in range(30):
        w.write(scene(t))
    w.release()
    a = Area("Mão", (200, 80, 260, 200), s_min=50, v_min=50, single=True)
    out, data = str(tmp_path / "o.mp4"), str(tmp_path / "d.csv")
    process_video(src, out, [a], data, h264=False)
    rows = list(csv.DictReader(open(data, encoding="utf-8")))
    assert all(r["n_marcadores"] == "1" for r in rows)
    xs = [float(r["centroides_xy"].split(",")[0]) for r in rows]
    assert max(abs(b - a) for a, b in zip(xs, xs[1:])) < 8   # anda ~3 px por quadro, sem saltos
