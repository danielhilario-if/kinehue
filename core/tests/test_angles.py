import math

import cv2
import numpy as np
import pytest

from kinehue.angles import (PointSpec, angle_at, angle_series, compute, draw_angle, load_detections,
                            render_angle_video, summarize, track, write_csv)


def _csv(tmp_path, rows):
    p = tmp_path / "det.csv"
    lines = ["frame,tempo_s,area,n_marcadores,centroides_xy"]
    for i, area, pts in rows:
        lines.append(f"{i},{i / 60:.5f},{area},{len(pts)},\"{';'.join(f'{x},{y}' for x, y in pts)}\"")
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return str(p)


def test_angle_internal_and_deviation():
    assert angle_at((0, 0), (10, 0), (20, 0)) == pytest.approx(180)
    assert angle_at((0, 0), (10, 0), (10, 10)) == pytest.approx(90)
    assert angle_at((0, 0), (10, 0), (20, 0), "deviation") == pytest.approx(0)
    up = angle_at((0, 0), (10, 0), (20, -10), "deviation")      # y da imagem cresce para baixo
    down = angle_at((0, 0), (10, 0), (20, 10), "deviation")
    assert up == pytest.approx(-down) and abs(up) == pytest.approx(45)
    assert angle_at((0, 0), (10, 0), (20, 10), "deviation", invert=True) == pytest.approx(-down)
    assert angle_at((0, 0), (0, 0), (1, 1)) is None


def test_load_and_track_follows_markers_without_swapping(tmp_path):
    rows = []
    for i in range(30):
        # dois marcadores na mesma área se aproximam; a ordem no CSV troca no meio
        a, b = (100 + i, 50), (160 - i, 52)
        rows.append((i, "Mao", [a, b] if i < 15 else [b, a]))
        rows.append((i, "Antebraco", [(20, 50)] if i != 7 else []))
    path = _csv(tmp_path, rows)
    d = load_detections(path)
    assert d.frames == 30 and set(d.areas) == {"Mao", "Antebraco"}
    specs = [PointSpec("marker", 20, 50, "Antebraco", 10), PointSpec("marker", 110, 50, "Mao", 10),
             PointSpec("marker", 150, 52, "Mao", 10)]
    tr = track(d, specs, max_jump=20)
    assert tr[1][0] == (100, 50) and tr[1][29] == (129, 50)
    assert tr[2][0] == (160, 52) and tr[2][29] == (131, 52)
    assert tr[0][7] is None and tr[0][8] == (20, 50)
    s = angle_series(tr)
    assert s[7] is None and all(a is not None for i, a in enumerate(s) if i != 7)


def test_fixed_point_and_summary(tmp_path):
    path = _csv(tmp_path, [(i, "A", [(10 + i, 0), (20 + i, 10 * (i % 2))]) for i in range(10)])
    specs = [PointSpec("fixed", 0, 0), PointSpec("marker", 10, 0, "A", 0), PointSpec("marker", 20, 0, "A", 0)]
    r = compute(path, specs, "deviation", max_jump=15)
    assert r.summary["valid"] == 10 and r.summary["coverage"] == 1.0
    assert r.series[0] == pytest.approx(0)
    assert r.summary["max"] > 30
    out = tmp_path / "ang.csv"
    write_csv(str(out), load_detections(path).times, r.series, r.tracks)
    lines = out.read_text().splitlines()
    assert lines[0].startswith("frame,tempo_s,angulo_graus") and len(lines) == 11


def test_errors(tmp_path):
    path = _csv(tmp_path, [(0, "A", [(1, 1)])])
    with pytest.raises(ValueError):
        compute(path, [PointSpec("fixed", 0, 0)] * 2)
    with pytest.raises(ValueError):
        compute(path, [PointSpec("fixed", 0, 0), PointSpec("marker", 1, 1, "B"), PointSpec("fixed", 2, 2)])
    with pytest.raises(ValueError):
        PointSpec.from_dict({"kind": "other", "x": 0, "y": 0})
    assert summarize([None, None], [0, 1])["coverage"] == 0


def test_draw_and_render(tmp_path):
    img = np.zeros((240, 320, 3), np.uint8)
    draw_angle(img, (40, 120), (160, 120), (260, 60), 31.0)
    assert img.any()
    src = str(tmp_path / "in.mp4")
    w = cv2.VideoWriter(src, cv2.VideoWriter_fourcc(*"mp4v"), 30, (320, 240))
    for _ in range(12):
        w.write(np.full((240, 320, 3), 40, np.uint8))
    w.release()
    tracks = [[(40, 120)] * 12, [(160, 120)] * 12, [(260, 60)] * 12]
    series = [31.0] * 6 + [None] * 6
    out = str(tmp_path / "out.mp4")
    render_angle_video(src, out, tracks, series)
    cap = cv2.VideoCapture(out)
    ok, f0 = cap.read()
    frames = [f0]
    while True:
        ok, f = cap.read()
        if not ok:
            break
        frames.append(f)
    assert len(frames) == 12
    assert np.abs(frames[0].astype(int) - 40).max() > 100     # desenhado
    assert np.abs(frames[-1].astype(int) - 40).max() < 30     # sem ângulo


def test_lines_and_segment_measures():
    from kinehue.angles import lines_angle, segment_angle
    # retas paralelas, perpendiculares e o sinal (anti-horário na tela é positivo)
    assert lines_angle((0, 0), (10, 0), (0, 5), (10, 5)) == pytest.approx(0)
    assert lines_angle((0, 0), (10, 0), (0, 0), (0, -10)) == pytest.approx(90)
    assert lines_angle((0, 0), (10, 0), (0, 0), (0, -10), "signed") == pytest.approx(90)
    assert lines_angle((0, 0), (10, 0), (0, 0), (0, 10), "signed") == pytest.approx(-90)
    assert lines_angle((0, 0), (10, 0), (0, 0), (0, 10), "signed", invert=True) == pytest.approx(90)
    assert lines_angle((0, 0), (10, 0), (5, 5), (-5, 5)) == pytest.approx(180)
    assert segment_angle((0, 0), (10, -10)) == pytest.approx(45)          # subindo para a direita
    assert segment_angle((0, 0), (10, 10)) == pytest.approx(-45)
    assert segment_angle((0, 0), (0, -10), "vertical") == pytest.approx(0)
    assert segment_angle((0, 0), (-10, -10), "vertical") == pytest.approx(45)  # inclinado para a esquerda
    assert segment_angle((0, 0), (10, -10), "vertical") == pytest.approx(-45)
    assert segment_angle((0, 0), (0, 0)) is None


def test_compute_kinds_csv_and_combined_render(tmp_path):
    from kinehue.angles import Layer, write_combined_csv
    rows = [(i, "A", [(10, 10), (60, 10 - i), (10, 50), (60, 50 + i)]) for i in range(12)]
    path = _csv(tmp_path, rows)
    sp = lambda x, y: PointSpec("marker", x, y, "A", 0)  # noqa: E731
    lines = compute(path, [sp(10, 10), sp(60, 10), sp(10, 50), sp(60, 50)], "signed", kind="lines", max_jump=8)
    seg = compute(path, [sp(10, 10), sp(60, 10)], "horizontal", kind="segment", max_jump=8)
    assert lines.series[0] == pytest.approx(0) and lines.series[11] < -20
    assert seg.series[11] == pytest.approx(math.degrees(math.atan2(11, 50)))
    with pytest.raises(ValueError):
        compute(path, [sp(10, 10), sp(60, 10)], "internal", kind="lines")
    with pytest.raises(ValueError):
        compute(path, [sp(10, 10), sp(60, 10)], "deviation", kind="segment")
    times = load_detections(path).times
    out = tmp_path / "l.csv"
    write_csv(str(out), times, lines.series, lines.tracks, "lines")
    assert out.read_text().splitlines()[0] == "frame,tempo_s,angulo_graus,a_x,a_y,b_x,b_y,c_x,c_y,d_x,d_y"
    comb = tmp_path / "todos.csv"
    write_combined_csv(str(comb), times, [("Retas", lines.series), ("Segmento", seg.series)])
    rows_out = comb.read_text(encoding="utf-8").splitlines()
    assert rows_out[0] == "frame,tempo_s,Retas (graus),Segmento (graus)" and len(rows_out) == 13
    # vídeo com os dois ângulos
    vid = tmp_path / "in.mp4"
    wr = cv2.VideoWriter(str(vid), cv2.VideoWriter_fourcc(*"mp4v"), 12, (80, 64))
    for _ in range(12):
        wr.write(np.zeros((64, 80, 3), np.uint8))
    wr.release()
    res = tmp_path / "out.mp4"
    render_angle_video(str(vid), str(res), [Layer("lines", "signed", lines.tracks, lines.series, "#ff0000", "Retas"),
                                            Layer("segment", "horizontal", seg.tracks, seg.series, "#00ff00", "Ângulo")])
    cap = cv2.VideoCapture(str(res))
    ok, fr = cap.read()
    cap.release()
    assert ok and fr.sum() > 0
