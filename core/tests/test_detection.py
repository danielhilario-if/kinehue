import cv2
import numpy as np

from kinehue import Area, detect_centers, preview_area


def frame_with(color_bgr, centers, size=(200, 300)):
    f = np.full((*size, 3), 200, np.uint8)
    for c in centers:
        cv2.circle(f, c, 8, color_bgr, -1)
    return f


def test_blue_centroids_subpixel():
    f = frame_with((255, 0, 0), [(50, 60), (150, 100)])
    centers, _ = detect_centers(f, Area("A", (0, 0, 300, 200), h_min=99, h_max=121, s_min=80, v_min=100))
    assert len(centers) == 2
    assert abs(centers[0][0] - 50) < 0.5 and abs(centers[0][1] - 60) < 0.5


def test_roi_limits_search_and_offsets():
    f = frame_with((255, 0, 0), [(50, 60), (250, 150)])
    centers, _ = detect_centers(f, Area("A", (200, 100, 100, 100), h_min=99, h_max=121))
    assert len(centers) == 1 and abs(centers[0][0] - 250) < 0.5


def test_red_hue_wraparound():
    f = frame_with((0, 0, 255), [(100, 100)])
    assert len(detect_centers(f, Area("A", (0, 0, 300, 200), h_min=170, h_max=10))[0]) == 1
    assert len(detect_centers(f, Area("A", (0, 0, 300, 200), h_min=90, h_max=130))[0]) == 0


def test_min_area_filters_noise():
    f = frame_with((255, 0, 0), [])
    f[10:12, 10:12] = (255, 0, 0)
    assert detect_centers(f, Area("A", (0, 0, 300, 200), h_min=99, h_max=121))[0] == []


def test_roi_outside_frame_is_safe():
    f = frame_with((255, 0, 0), [(50, 60)])
    assert detect_centers(f, Area("A", (1000, 1000, 50, 50)))[0] == []


def test_preview_shape_and_count():
    f = frame_with((255, 0, 0), [(50, 60)])
    img, n = preview_area(f, Area("A", (0, 0, 120, 100), h_min=99, h_max=121))
    assert n == 1 and img.shape == (100, 240, 3)
