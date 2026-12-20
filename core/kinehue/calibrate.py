"""Calibração automática da faixa HSV a partir de um clique sobre o marcador.

1. No quadro do clique, a mancha do marcador é isolada a partir do ponto clicado (cor parecida e
   conectada ao ponto) e as faixas de H, S e V são medidas nela.
2. Várias faixas candidatas (mais justas ou mais folgadas) são testadas em quadros espalhados pelo
   vídeo. Fica a que encontra exatamente 1 marcador na área no maior número de quadros.
"""
from __future__ import annotations

from dataclasses import dataclass, replace

import cv2
import numpy as np

from .detection import KERNEL_MEDIANA, clip_roi
from .params import Area


@dataclass
class CalibrationResult:
    area: Area
    frames: int          # quadros testados
    exact_one: int       # quadros com exatamente 1 marcador
    none: int            # quadros sem marcador
    multi: int           # quadros com 2 ou mais
    seed_hsv: tuple[int, int, int]

    def to_dict(self) -> dict:
        return {"area": self.area.to_dict(), "frames": self.frames, "exact_one": self.exact_one,
                "none": self.none, "multi": self.multi, "seed_hsv": list(self.seed_hsv)}


def _hue_dist(h: np.ndarray, h0: float) -> np.ndarray:
    d = np.abs(h.astype(np.int16) - int(round(h0)))
    return np.minimum(d, 180 - d)


def _seed_stats(hsv: np.ndarray, px: int, py: int):
    """Pixels do marcador em volta do ponto clicado: H (centro e meia-largura), S e V mínimos."""
    hgt, wid = hsv.shape[:2]
    px, py = min(max(px, 0), wid - 1), min(max(py, 0), hgt - 1)
    win = hsv[max(0, py - 2):py + 3, max(0, px - 2):px + 3].reshape(-1, 3).astype(np.float32)
    # matiz médio circular (H do OpenCV vai de 0 a 180)
    ang = win[:, 0] * (2 * np.pi / 180)
    h0 = (np.degrees(np.arctan2(np.sin(ang).mean(), np.cos(ang).mean())) / 2) % 180
    s0, v0 = float(np.median(win[:, 1])), float(np.median(win[:, 2]))
    cand = ((_hue_dist(hsv[..., 0], h0) <= 12) & (hsv[..., 1] >= max(25, s0 * 0.45))
            & (hsv[..., 2] >= max(25, v0 * 0.45))).astype(np.uint8)
    n, lab = cv2.connectedComponents(cand)
    sel = lab == lab[py, px] if cand[py, px] else np.zeros_like(cand, bool)
    if sel.sum() < 9:  # clique fora da mancha ou mancha muito pequena: usa a vizinhança do clique
        sel = np.zeros_like(cand, bool)
        sel[max(0, py - 4):py + 5, max(0, px - 4):px + 5] = True
    pix = hsv[sel]
    hd = _hue_dist(pix[:, 0], h0)
    half = float(np.percentile(hd, 95))
    s_lo, v_lo = float(np.percentile(pix[:, 1], 5)), float(np.percentile(pix[:, 2], 5))
    return h0, half, s_lo, v_lo, int(sel.sum()), (int(round(h0)), int(round(s0)), int(round(v0)))


def _count(hsv_roi: np.ndarray, a: Area) -> int:
    if a.h_min <= a.h_max:
        m = cv2.inRange(hsv_roi, np.array([a.h_min, a.s_min, a.v_min], np.uint8),
                        np.array([a.h_max, a.s_max, a.v_max], np.uint8))
    else:
        m = cv2.bitwise_or(
            cv2.inRange(hsv_roi, np.array([a.h_min, a.s_min, a.v_min], np.uint8), np.array([180, a.s_max, a.v_max], np.uint8)),
            cv2.inRange(hsv_roi, np.array([0, a.s_min, a.v_min], np.uint8), np.array([a.h_max, a.s_max, a.v_max], np.uint8)))
    m = cv2.medianBlur(m, KERNEL_MEDIANA)
    contours, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return sum(1 for c in contours if cv2.contourArea(c) > a.min_area)


def calibrate(seed_frame: np.ndarray, point: tuple[float, float], area: Area,
              sample_crops: list[np.ndarray]) -> CalibrationResult:
    """point: clique em pixels do quadro inteiro.
    sample_crops: recortes BGR da área (mesmo tamanho da ROI) em quadros espalhados pelo vídeo."""
    hsv_full = cv2.cvtColor(seed_frame, cv2.COLOR_BGR2HSV)
    x, y, w, h = clip_roi(area.roi, seed_frame.shape[1], seed_frame.shape[0])
    if w == 0 or h == 0:
        raise ValueError("A área está fora do quadro.")
    # a mancha pode passar da borda da área: mede num recorte com folga em volta do clique
    pad = max(40, min(w, h) // 2)
    cx, cy = int(round(point[0])), int(round(point[1]))
    x0, y0 = max(0, cx - pad), max(0, cy - pad)
    crop = hsv_full[y0:cy + pad + 1, x0:cx + pad + 1]
    h0, half, s_lo, v_lo, blob_px, seed = _seed_stats(crop, cx - x0, cy - y0)

    rois = [cv2.cvtColor(c, cv2.COLOR_BGR2HSV) for c in sample_crops if c.shape[:2] == (h, w)]
    rois.append(hsv_full[y:y + h, x:x + w])
    min_area = max(area.min_area, min(blob_px * 0.15, 200.0))

    scored = []
    for hpad in (3, 6, 10, 15):
        hw = min(half + hpad, 45)
        lo, hi = int(np.floor(h0 - hw)) % 180, int(np.ceil(h0 + hw)) % 180
        for s_drop in (0, 25, 50, 80):
            for v_drop in (0, 25, 50, 80):
                cand = replace(area, h_min=lo, h_max=hi,
                               s_min=int(max(20, min(240, s_lo - s_drop))), s_max=255,
                               v_min=int(max(20, min(240, v_lo - v_drop))), v_max=255, min_area=round(min_area, 1))
                counts = [_count(r, cand) for r in rois]
                one = sum(c == 1 for c in counts)
                none = sum(c == 0 for c in counts)
                scored.append(((one, -(len(counts) - one - none)), hpad + s_drop + v_drop, cand, one, none,
                               len(counts) - one - none))
    # mais quadros com 1 marcador e menos com vários; entre as empatadas, a de folga intermediária
    # (nem justa demais, que perde o marcador com mudança de luz, nem larga demais, que pega reflexos)
    top = max(t[0] for t in scored)
    ties = sorted((t for t in scored if t[0] == top), key=lambda t: t[1])
    _, _, cand, one, none, multi = ties[len(ties) // 2]
    return CalibrationResult(area=cand, frames=len(rois), exact_one=one, none=none, multi=multi, seed_hsv=seed)


def sample_crops(path: str, area: Area, n: int = 30) -> list[np.ndarray]:
    """Recortes da área em n quadros espalhados pelo vídeo (só o recorte fica na memória)."""
    cap = cv2.VideoCapture(path)
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    out = []
    for idx in np.linspace(0, total - 1, num=min(n, total)).round().astype(int):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ok, frame = cap.read()
        if not ok:
            continue
        x, y, w, h = clip_roi(area.roi, frame.shape[1], frame.shape[0])
        if w and h:
            out.append(frame[y:y + h, x:x + w].copy())
    cap.release()
    return out
