"""Segmentação HSV, centroides e desenho do marcador."""
from __future__ import annotations

import cv2
import numpy as np

from .params import Area

KERNEL_MEDIANA = 5


def clip_roi(roi, width: int, height: int) -> tuple[int, int, int, int]:
    x, y, w, h = roi
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(width, x + w), min(height, y + h)
    return x0, y0, max(0, x1 - x0), max(0, y1 - y0)


def hsv_mask(bgr: np.ndarray, area: Area) -> np.ndarray:
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    lo_sv = (area.s_min, area.v_min)
    hi_sv = (area.s_max, area.v_max)
    if area.h_min <= area.h_max:
        mask = cv2.inRange(hsv, np.array([area.h_min, *lo_sv], np.uint8),
                           np.array([area.h_max, *hi_sv], np.uint8))
    else:  # matiz dá a volta (ex.: vermelho)
        m1 = cv2.inRange(hsv, np.array([area.h_min, *lo_sv], np.uint8),
                         np.array([180, *hi_sv], np.uint8))
        m2 = cv2.inRange(hsv, np.array([0, *lo_sv], np.uint8),
                         np.array([area.h_max, *hi_sv], np.uint8))
        mask = cv2.bitwise_or(m1, m2)
    return cv2.medianBlur(mask, KERNEL_MEDIANA)


def detect_blobs(frame: np.ndarray, area: Area) -> tuple[list[tuple[float, float, float]], np.ndarray]:
    """Manchas da faixa HSV na ROI: (cx, cy, área em px²), em coordenadas do quadro inteiro, e a máscara."""
    x, y, w, h = clip_roi(area.roi, frame.shape[1], frame.shape[0])
    if w == 0 or h == 0:
        return [], np.zeros((0, 0), np.uint8)
    mask = hsv_mask(frame[y:y + h, x:x + w], area)
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    blobs = []
    for cnt in contours:
        a = cv2.contourArea(cnt)
        if a > area.min_area:
            m = cv2.moments(cnt)
            if m["m00"] != 0:
                blobs.append((m["m10"] / m["m00"] + x, m["m01"] / m["m00"] + y, a))
    return blobs, mask


def pick_one(blobs: list[tuple[float, float, float]], prev: tuple[float, float] | None):
    """Com várias manchas: a mais perto da posição anterior; sem posição anterior, a maior."""
    if not blobs:
        return None
    if prev is None:
        return max(blobs, key=lambda b: b[2])
    return min(blobs, key=lambda b: (b[0] - prev[0]) ** 2 + (b[1] - prev[1]) ** 2)


def detect_centers(frame: np.ndarray, area: Area, prev: tuple[float, float] | None = None,
                   ) -> tuple[list[tuple[float, float]], np.ndarray]:
    """Centroides (subpixel, coordenadas do quadro inteiro) e a máscara da ROI.

    Com area.single, devolve no máximo um centro (veja pick_one); prev é o centro do quadro anterior.
    """
    blobs, mask = detect_blobs(frame, area)
    if area.single and len(blobs) > 1:
        blobs = [pick_one(blobs, prev)]
    centers = sorted((bx, by) for bx, by, _ in blobs)
    return centers, mask


def draw_marker(frame: np.ndarray, center: tuple[float, float], area: Area) -> None:
    c = (int(round(center[0])), int(round(center[1])))
    thick = -1 if area.style == "fill" else max(1, area.thickness)
    cv2.circle(frame, c, area.radius, area.bgr, thick, lineType=cv2.LINE_AA)


def preview_area(frame: np.ndarray, area: Area) -> tuple[np.ndarray, int]:
    """Imagem lado a lado (resultado | máscara aplicada) recortada na ROI, e a contagem."""
    centers, mask = detect_centers(frame, area)  # com area.single: a maior mancha
    x, y, w, h = clip_roi(area.roi, frame.shape[1], frame.shape[0])
    if w == 0 or h == 0:
        return np.zeros((1, 2, 3), np.uint8), 0
    crop = frame[y:y + h, x:x + w]
    result = crop.copy()
    shifted = Area.from_dict({**area.to_dict(), "roi": [0, 0, w, h]})
    for cx, cy in centers:
        draw_marker(result, (cx - x, cy - y), shifted)
    masked = cv2.bitwise_and(crop, crop, mask=mask)
    return np.hstack((result, masked)), len(centers)
