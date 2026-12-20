"""Ângulos 2D a partir dos marcadores detectados.

Generaliza o script original `angulo.py` (cotovelo fixo + punho + mão). Três tipos de medida:

- "three": ângulo articular com 3 pontos, proximal, vértice (a articulação) e distal;
- "lines": ângulo entre duas retas, A–B e C–D (4 pontos; os segmentos não precisam se tocar);
- "segment": inclinação do segmento A–B em relação à horizontal ou à vertical da imagem.

Cada ponto é um marcador detectado (seguido quadro a quadro) ou um ponto fixo na imagem. Os ângulos são
medidos no plano da imagem, então só valem com a câmera perpendicular ao plano do movimento. Nos ângulos
com sinal, o positivo é o sentido anti-horário como se vê na tela.
"""
from __future__ import annotations

import csv
import math
import os
from dataclasses import dataclass, field
from typing import Callable, Optional, Sequence

import cv2
import numpy as np

Point = tuple[float, float]
ROLES = ("proximal", "vertex", "distal")
MODES = ("internal", "deviation")
# tipo de medida -> (papéis dos pontos, medidas possíveis; a primeira é a padrão)
KINDS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "three": (ROLES, MODES),
    "lines": (("a", "b", "c", "d"), ("internal", "signed")),
    "segment": (("a", "b"), ("horizontal", "vertical")),
}
# rótulos curtos desenhados nos pontos e nomes das colunas do CSV
BADGES = {"three": ("P", "V", "D"), "lines": ("A", "B", "C", "D"), "segment": ("A", "B")}
CSV_ROLES = {"three": ("proximal", "vertice", "distal"), "lines": ("a", "b", "c", "d"), "segment": ("a", "b")}


def kind_for(n_points: int) -> str:
    return {3: "three", 4: "lines", 2: "segment"}.get(n_points, "three")


def check(kind: str, mode: str, n_points: int | None = None) -> None:
    """Valida tipo, medida e número de pontos (ValueError com mensagem para o usuário)."""
    if kind not in KINDS:
        raise ValueError(f"Tipo de ângulo inválido: {kind}")
    roles, modes = KINDS[kind]
    if mode not in modes:
        raise ValueError(f"Medida inválida para este tipo de ângulo: {mode}")
    if n_points is not None and n_points != len(roles):
        raise ValueError({"three": "Escolha os 3 pontos: proximal, vértice e distal.",
                          "lines": "Escolha os 4 pontos: A e B (reta 1), C e D (reta 2).",
                          "segment": "Escolha os 2 pontos do segmento: A e B."}[kind])


@dataclass
class Detections:
    """Centros detectados por quadro e área, lidos do CSV de detecção do KineHue."""
    frames: int
    times: list[float]
    areas: dict[str, list[list[Point]]] = field(default_factory=dict)


def load_detections(csv_path: str) -> Detections:
    rows: dict[int, dict[str, list[Point]]] = {}
    times: dict[int, float] = {}
    names: list[str] = []
    with open(csv_path, newline="", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            i = int(r["frame"])
            times[i] = float(r["tempo_s"])
            a = r["area"]
            if a not in names:
                names.append(a)
            pts = []
            for xy in filter(None, (r.get("centroides_xy") or "").split(";")):
                x, y = xy.split(",")
                pts.append((float(x), float(y)))
            rows.setdefault(i, {})[a] = pts
    n = (max(rows) + 1) if rows else 0
    return Detections(frames=n, times=[times.get(i, 0.0) for i in range(n)],
                      areas={a: [rows.get(i, {}).get(a, []) for i in range(n)] for a in names})


@dataclass
class PointSpec:
    """Um dos três pontos. kind="marker": segue o marcador da área `area` mais próximo de (x, y) no
    quadro `frame` (onde o usuário clicou). kind="fixed": (x, y) fixo em todos os quadros."""
    kind: str
    x: float
    y: float
    area: str = ""
    frame: int = 0

    @classmethod
    def from_dict(cls, d: dict) -> "PointSpec":
        kind = str(d.get("kind", "marker"))
        if kind not in ("marker", "fixed"):
            raise ValueError(f"Tipo de ponto inválido: {kind}")
        p = cls(kind=kind, x=float(d["x"]), y=float(d["y"]), area=str(d.get("area") or ""),
                frame=max(0, int(d.get("frame") or 0)))
        if kind == "marker" and not p.area:
            raise ValueError("Ponto de marcador sem área.")
        return p

    def to_dict(self) -> dict:
        return {"kind": self.kind, "x": self.x, "y": self.y, "area": self.area, "frame": self.frame}


def track(dets: Detections, specs: Sequence[PointSpec], max_jump: float) -> list[list[Optional[Point]]]:
    """Posição de cada ponto em cada quadro (None quando o marcador não foi encontrado).

    Marcadores são seguidos a partir do quadro do clique, para a frente e para trás, sempre pelo centro
    mais próximo da última posição conhecida (até `max_jump` pixels). Dois pontos da mesma área nunca
    ficam com o mesmo marcador: a escolha é feita em conjunto, pelos pares mais próximos primeiro.
    """
    n = dets.frames
    out: list[list[Optional[Point]]] = [[None] * n for _ in specs]
    for k, s in enumerate(specs):
        if s.kind == "fixed":
            out[k] = [(s.x, s.y)] * n
        elif s.area not in dets.areas:
            raise ValueError(f"A área \"{s.area}\" não existe neste processamento.")
    by_area: dict[str, list[int]] = {}
    for k, s in enumerate(specs):
        if s.kind == "marker":
            by_area.setdefault(s.area, []).append(k)
    for area, ks in by_area.items():
        frames = dets.areas[area]
        # cada ponto começa no seu clique; os pontos de uma área andam juntos no tempo
        start = min(max(0, min(specs[k].frame, n - 1)) for k in ks) if n else 0
        for direction in (1, -1):
            last = {k: (specs[k].x, specs[k].y) for k in ks}
            rng = range(start, n) if direction == 1 else range(start - 1, -1, -1)
            for i in rng:
                cands = frames[i]
                pairs = sorted((math.dist(last[k], c), k, j) for k in ks for j, c in enumerate(cands))
                used_k, used_j = set(), set()
                for dist, k, j in pairs:
                    if k in used_k or j in used_j or dist > max_jump:
                        continue
                    used_k.add(k)
                    used_j.add(j)
                    out[k][i] = cands[j]
                    last[k] = cands[j]
    return out


def angle_at(p: Point, v: Point, d: Point, mode: str = "internal", invert: bool = False) -> Optional[float]:
    """internal: ângulo entre os segmentos vértice→proximal e vértice→distal (0 a 180°; 180° = alinhados).
    deviation: quanto o segmento distal se desvia do prolongamento do proximal (0° = alinhados), com sinal
    pelo sentido da rotação na imagem; é a medida do script original (punho: flexão/extensão)."""
    ax, ay = p[0] - v[0], p[1] - v[1]
    bx, by = d[0] - v[0], d[1] - v[1]
    na, nb = math.hypot(ax, ay), math.hypot(bx, by)
    if na < 1e-6 or nb < 1e-6:
        return None
    internal = math.degrees(math.acos(max(-1.0, min(1.0, (ax * bx + ay * by) / (na * nb)))))
    if mode == "internal":
        return internal
    # prolongamento do proximal = (v - p); sinal pelo produto vetorial com (d - v)
    cross = (-ax) * by - (-ay) * bx
    dev = 180.0 - internal
    if cross < 0:
        dev = -dev
    return -dev if invert else dev


def _signed(ux: float, uy: float, vx: float, vy: float) -> Optional[float]:
    """Ângulo de u para v em graus (-180 a 180], positivo no sentido anti-horário da tela (y para baixo)."""
    if math.hypot(ux, uy) < 1e-6 or math.hypot(vx, vy) < 1e-6:
        return None
    return math.degrees(math.atan2(-(ux * vy - uy * vx), ux * vx + uy * vy))


def lines_angle(a: Point, b: Point, c: Point, d: Point, mode: str = "internal",
                invert: bool = False) -> Optional[float]:
    """Ângulo entre as retas A→B e C→D. internal: 0 a 180° entre as direções (0° = paralelas, mesmo
    sentido); signed: quanto C→D está girada em relação a A→B (-180 a 180°, anti-horário positivo)."""
    sg = _signed(b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1])
    if sg is None:
        return None
    if mode == "internal":
        return abs(sg)
    return -sg if invert else sg


def segment_angle(a: Point, b: Point, mode: str = "horizontal", invert: bool = False) -> Optional[float]:
    """Inclinação de A→B em relação à horizontal (0° = apontando para a direita) ou à vertical
    (0° = apontando para cima), de -180 a 180°, anti-horário positivo como se vê na tela."""
    ref = (1.0, 0.0) if mode == "horizontal" else (0.0, -1.0)
    sg = _signed(ref[0], ref[1], b[0] - a[0], b[1] - a[1])
    if sg is None:
        return None
    return -sg if invert else sg


def measure(kind: str, pts: Sequence[Point], mode: str, invert: bool = False) -> Optional[float]:
    if kind == "three":
        return angle_at(pts[0], pts[1], pts[2], mode, invert)
    if kind == "lines":
        return lines_angle(pts[0], pts[1], pts[2], pts[3], mode, invert)
    return segment_angle(pts[0], pts[1], mode, invert)


def angle_series(tracks: Sequence[Sequence[Optional[Point]]], mode: str = "internal",
                 invert: bool = False, kind: str | None = None) -> list[Optional[float]]:
    kind = kind or kind_for(len(tracks))
    check(kind, mode, len(tracks))
    n = len(tracks[0]) if tracks else 0
    out: list[Optional[float]] = []
    for i in range(n):
        pts = [t[i] for t in tracks]
        out.append(measure(kind, pts, mode, invert) if all(pts) else None)
    return out


def summarize(series: Sequence[Optional[float]], times: Sequence[float]) -> dict:
    vals = [(a, i) for i, a in enumerate(series) if a is not None]
    if not vals:
        return {"valid": 0, "frames": len(series), "coverage": 0.0}
    arr = np.array([a for a, _ in vals])
    imin, imax = int(arr.argmin()), int(arr.argmax())
    fmin, fmax = vals[imin][1], vals[imax][1]
    return {
        "valid": len(vals), "frames": len(series), "coverage": len(vals) / len(series),
        "min": float(arr.min()), "max": float(arr.max()), "range": float(arr.max() - arr.min()),
        "mean": float(arr.mean()), "sd": float(arr.std(ddof=1)) if len(arr) > 1 else 0.0,
        "min_frame": fmin, "max_frame": fmax,
        "min_time": times[fmin] if fmin < len(times) else 0.0,
        "max_time": times[fmax] if fmax < len(times) else 0.0,
    }


def write_csv(path: str, times: Sequence[float], series: Sequence[Optional[float]],
              tracks: Sequence[Sequence[Optional[Point]]], kind: str | None = None) -> None:
    """Uma linha por quadro: tempo, ângulo (vazio se faltou algum ponto) e as coordenadas dos pontos."""
    kind = kind or kind_for(len(tracks))
    with open(path, "w", newline="", encoding="utf-8") as fh:
        wr = csv.writer(fh)
        head = ["frame", "tempo_s", "angulo_graus"]
        for r in CSV_ROLES[kind]:
            head += [f"{r}_x", f"{r}_y"]
        wr.writerow(head)
        for i, a in enumerate(series):
            row = [i, f"{times[i]:.5f}" if i < len(times) else "", "" if a is None else f"{a:.2f}"]
            for t in tracks:
                pt = t[i]
                row += ["", ""] if pt is None else [f"{pt[0]:.2f}", f"{pt[1]:.2f}"]
            wr.writerow(row)


def write_combined_csv(path: str, times: Sequence[float], named: Sequence[tuple[str, Sequence[Optional[float]]]]) -> None:
    """Todos os ângulos de um processamento lado a lado: frame, tempo_s e uma coluna por ângulo."""
    n = max((len(s) for _, s in named), default=len(times))
    with open(path, "w", newline="", encoding="utf-8") as fh:
        wr = csv.writer(fh)
        wr.writerow(["frame", "tempo_s"] + [f"{name} (graus)" for name, _ in named])
        for i in range(n):
            row = [i, f"{times[i]:.5f}" if i < len(times) else ""]
            for _, s in named:
                a = s[i] if i < len(s) else None
                row.append("" if a is None else f"{a:.2f}")
            wr.writerow(row)


def _hex_bgr(color: str) -> tuple[int, int, int]:
    c = color.lstrip("#")
    if len(c) != 6:
        return (0, 255, 255)
    return (int(c[4:6], 16), int(c[2:4], 16), int(c[0:2], 16))


def _value_box(frame: np.ndarray, anchor: tuple[float, float], text: Optional[str], scale: float) -> None:
    """Caixa preta com o valor (e o símbolo de grau) centrada em `anchor`, sem sair da imagem.
    Sem texto (vários ângulos no mesmo vídeo), não desenha: os valores vão para o quadro de legenda."""
    if text is None:
        return
    fs = 0.9 * scale
    th = max(1, int(round(2 * scale)))
    (tw, tht), base = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, fs, th)
    tx = int(anchor[0] - tw / 2)
    ty = int(anchor[1] + tht / 2)
    tx = min(max(8, tx), frame.shape[1] - tw - 18)
    ty = min(max(tht + 8, ty), frame.shape[0] - base - 6)
    cv2.rectangle(frame, (tx - 6, ty - tht - 6), (tx + tw + 14, ty + base + 4), (0, 0, 0), -1)
    cv2.putText(frame, text, (tx, ty), cv2.FONT_HERSHEY_SIMPLEX, fs, (255, 255, 255), th, cv2.LINE_AA)
    cv2.circle(frame, (tx + tw + 5, ty - tht + 2), max(2, th + 1), (255, 255, 255), max(1, th - 1), cv2.LINE_AA)


def _dots(frame, pts, bgr, lw):
    for q in pts:
        cv2.circle(frame, q, lw + 3, (255, 255, 255), -1, cv2.LINE_AA)
        cv2.circle(frame, q, lw + 3, bgr, max(1, lw - 1), cv2.LINE_AA)


def _ascii(name: str) -> str:
    # o OpenCV só desenha ASCII: tira acentos do nome
    import unicodedata
    return unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().strip()


def _label(name: Optional[str], angle: float) -> Optional[str]:
    if name is None:
        return None
    plain = _ascii(name)
    return f"{plain}: {angle:.1f}" if plain else f"{angle:.1f}"


def draw_legend(frame: np.ndarray, rows: Sequence[tuple[str, str, Optional[float]]], scale: float = 1.0) -> None:
    """Quadro no canto superior esquerdo com um ângulo por linha: traço na cor, nome e valor."""
    if not rows:
        return
    fs = 0.75 * scale
    th = max(1, int(round(2 * scale)))
    pad, sw = int(10 * scale), int(22 * scale)
    texts = [f"{_ascii(n) or '-'}: " + ("--" if a is None else f"{a:.1f}") for n, _, a in rows]
    sizes = [cv2.getTextSize(t, cv2.FONT_HERSHEY_SIMPLEX, fs, th) for t in texts]
    lh = max(h + b for (_, h), b in sizes) + int(8 * scale)
    w = max(tw for (tw, _), _ in sizes) + sw + 3 * pad + int(10 * scale)
    h = lh * len(rows) + pad
    x0 = y0 = int(12 * scale)
    roi = frame[y0:y0 + h, x0:x0 + w]
    if roi.size:
        roi[:] = (roi * 0.35).astype(np.uint8)   # fundo escuro translúcido
    for k, ((n, color, a), t, ((tw, tht), base)) in enumerate(zip(rows, texts, sizes)):
        cy = y0 + pad + k * lh + tht
        cv2.line(frame, (x0 + pad, cy - tht // 2), (x0 + pad + sw, cy - tht // 2), _hex_bgr(color),
                 max(3, int(4 * scale)), cv2.LINE_AA)
        tx = x0 + 2 * pad + sw
        cv2.putText(frame, t, (tx, cy), cv2.FONT_HERSHEY_SIMPLEX, fs, (255, 255, 255), th, cv2.LINE_AA)
        if a is not None:
            cv2.circle(frame, (tx + tw + int(6 * scale), cy - tht + 2), max(2, th + 1), (255, 255, 255),
                       max(1, th - 1), cv2.LINE_AA)


def draw_angle(frame: np.ndarray, p: Point, v: Point, d: Point, angle: float, color: str = "#06b6d4",
               scale: float = 1.0, name: Optional[str] = "") -> None:
    """3 pontos: os dois segmentos, o arco no vértice e o valor do ângulo."""
    bgr = _hex_bgr(color)
    lw = max(2, int(round(3 * scale)))
    P, V, D = (tuple(int(round(c)) for c in q) for q in (p, v, d))
    cv2.line(frame, V, P, bgr, lw, cv2.LINE_AA)
    cv2.line(frame, V, D, bgr, lw, cv2.LINE_AA)
    a1 = math.degrees(math.atan2(p[1] - v[1], p[0] - v[0]))
    a2 = math.degrees(math.atan2(d[1] - v[1], d[0] - v[0]))
    span = (a2 - a1) % 360
    if span > 180:
        a1, span = a2, 360 - span
    r = int(max(18, 0.35 * min(math.dist(p, v), math.dist(d, v))))
    cv2.ellipse(frame, V, (r, r), 0, a1, a1 + span, bgr, max(1, lw - 1), cv2.LINE_AA)
    _dots(frame, (P, V, D), bgr, lw)
    mid = math.radians(a1 + span / 2)
    _value_box(frame, (V[0] + (r + 14 * scale) * math.cos(mid), V[1] + (r + 14 * scale) * math.sin(mid)),
               _label(name, angle), scale)


def draw_lines(frame: np.ndarray, a: Point, b: Point, c: Point, d: Point, angle: float,
               color: str = "#06b6d4", scale: float = 1.0, name: Optional[str] = "") -> None:
    """4 pontos: as retas A–B e C–D e o valor entre elas."""
    bgr = _hex_bgr(color)
    lw = max(2, int(round(3 * scale)))
    A, B, C, D = (tuple(int(round(q)) for q in pt) for pt in (a, b, c, d))
    cv2.line(frame, A, B, bgr, lw, cv2.LINE_AA)
    cv2.line(frame, C, D, bgr, lw, cv2.LINE_AA)
    _dots(frame, (A, B, C, D), bgr, lw)
    mx = (a[0] + b[0] + c[0] + d[0]) / 4
    my = (a[1] + b[1] + c[1] + d[1]) / 4
    _value_box(frame, (mx, my), _label(name, angle), scale)


def draw_segment(frame: np.ndarray, a: Point, b: Point, angle: float, mode: str = "horizontal",
                 color: str = "#06b6d4", scale: float = 1.0, name: Optional[str] = "") -> None:
    """Segmento A–B, a referência (horizontal ou vertical, tracejada) a partir de A e o arco entre elas."""
    bgr = _hex_bgr(color)
    lw = max(2, int(round(3 * scale)))
    A, B = (tuple(int(round(q)) for q in pt) for pt in (a, b))
    length = max(30.0, math.dist(a, b))
    ref = (1.0, 0.0) if mode == "horizontal" else (0.0, -1.0)
    end = (a[0] + ref[0] * length, a[1] + ref[1] * length)
    steps = max(4, int(length / (10 * scale)))
    for k in range(0, steps, 2):  # tracejado
        p0 = (a[0] + (end[0] - a[0]) * k / steps, a[1] + (end[1] - a[1]) * k / steps)
        p1 = (a[0] + (end[0] - a[0]) * (k + 1) / steps, a[1] + (end[1] - a[1]) * (k + 1) / steps)
        cv2.line(frame, tuple(int(round(q)) for q in p0), tuple(int(round(q)) for q in p1),
                 (255, 255, 255), max(1, lw - 1), cv2.LINE_AA)
    cv2.line(frame, A, B, bgr, lw, cv2.LINE_AA)
    a_ref = math.degrees(math.atan2(ref[1], ref[0]))
    a_seg = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
    span = (a_seg - a_ref) % 360
    start = a_ref
    if span > 180:
        start, span = a_seg, 360 - span
    r = int(max(18, 0.3 * length))
    cv2.ellipse(frame, A, (r, r), 0, start, start + span, bgr, max(1, lw - 1), cv2.LINE_AA)
    _dots(frame, (A, B), bgr, lw)
    mid = math.radians(start + span / 2)
    _value_box(frame, (A[0] + (r + 14 * scale) * math.cos(mid), A[1] + (r + 14 * scale) * math.sin(mid)),
               _label(name, angle), scale)


def draw_measure(frame: np.ndarray, kind: str, mode: str, pts: Sequence[Point], angle: float,
                 color: str = "#06b6d4", scale: float = 1.0, name: Optional[str] = "") -> None:
    if kind == "three":
        draw_angle(frame, pts[0], pts[1], pts[2], angle, color, scale, name)
    elif kind == "lines":
        draw_lines(frame, pts[0], pts[1], pts[2], pts[3], angle, color, scale, name)
    else:
        draw_segment(frame, pts[0], pts[1], angle, mode, color, scale, name)


@dataclass
class Layer:
    """Um ângulo a desenhar no vídeo."""
    kind: str
    mode: str
    tracks: Sequence[Sequence[Optional[Point]]]
    series: Sequence[Optional[float]]
    color: str = "#06b6d4"
    name: str = ""


def render_angle_video(input_path: str, output_path: str, layers, series=None, color: str = "#06b6d4",
                       progress: Callable[[int, int], None] | None = None,
                       should_cancel: Callable[[], bool] | None = None, low_memory: bool = False) -> str:
    """Grava uma cópia do vídeo (normalmente o já marcado) com os ângulos desenhados em cada quadro.
    `layers` é uma lista de `Layer` (forma antiga também aceita: tracks, series, color). Com mais de um
    ângulo, cada valor leva o nome do ângulo. Devolve um aviso (texto vazio se não houver)."""
    if series is not None:   # forma antiga: um ângulo de 3 pontos
        layers = [Layer(kind_for(len(layers)), "internal", layers, series, color)]
    named = len(layers) > 1
    from .ffmpeg import ffmpeg_exe
    from .video import Cancelled, _FFmpegWriter, _open_capture, probe
    info = probe(input_path)
    cap = _open_capture(input_path, 1 if low_memory else None)
    ffmpeg = ffmpeg_exe()
    writer = None
    i, ok_end = 0, False
    scale = max(0.6, min(3.0, max(info.width, info.height) / 1280))
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            for ly in layers:
                if i < len(ly.series) and ly.series[i] is not None:
                    draw_measure(frame, ly.kind, ly.mode, [t[i] for t in ly.tracks], ly.series[i], ly.color,
                                 scale, None if named else "")
            if named:
                draw_legend(frame, [(ly.name, ly.color, ly.series[i] if i < len(ly.series) else None)
                                    for ly in layers], scale)
            if writer is None:
                h, w = frame.shape[:2]
                writer = (_FFmpegWriter(ffmpeg, input_path, output_path, w, h, info.fps, low_memory) if ffmpeg
                          else cv2.VideoWriter(output_path, cv2.VideoWriter_fourcc(*"mp4v"), info.fps or 30.0, (w, h)))
            writer.write(frame)
            i += 1
            if progress and i % 10 == 0:
                progress(min(i, max(info.frame_count - 1, 1)), info.frame_count)
            if should_cancel and should_cancel():
                raise Cancelled()
        ok_end = True
    finally:
        cap.release()
        if isinstance(writer, _FFmpegWriter):
            writer.close() if ok_end else writer.abort()
        elif writer is not None:
            writer.release()
    if writer is None:
        raise RuntimeError("Não foi possível ler nenhum quadro do vídeo.")
    if progress:
        progress(i, i)
    return writer.warning if isinstance(writer, _FFmpegWriter) else ""


@dataclass
class AngleResult:
    series: list[Optional[float]]
    tracks: list[list[Optional[Point]]]
    summary: dict


def compute(csv_path: str, specs: Sequence[PointSpec], mode: str = "internal", invert: bool = False,
            max_jump: float | None = None, image_size: tuple[int, int] | None = None,
            kind: str = "three") -> AngleResult:
    """Lê o CSV de detecção e calcula o ângulo em todos os quadros."""
    check(kind, mode, len(specs))
    dets = load_detections(csv_path)
    if max_jump is None:
        w, h = image_size or (1920, 1080)
        max_jump = 0.08 * math.hypot(w, h)
    tracks = track(dets, specs, max_jump)
    series = angle_series(tracks, mode, invert, kind)
    return AngleResult(series=series, tracks=tracks, summary=summarize(series, dets.times))


if __name__ == "__main__":  # pragma: no cover
    import json
    import sys
    cfg = json.load(open(sys.argv[2]))
    pts = [PointSpec.from_dict(p) for p in cfg["points"]]
    kind = cfg.get("kind") or kind_for(len(pts))
    r = compute(sys.argv[1], pts, cfg.get("mode", KINDS[kind][1][0]), cfg.get("invert", False), kind=kind)
    print(json.dumps(r.summary, indent=2))
    if len(sys.argv) > 3:
        write_csv(sys.argv[3], load_detections(sys.argv[1]).times, r.series, r.tracks, kind)
        print("CSV:", os.path.abspath(sys.argv[3]))
