import math

import cv2
import numpy as np
import pytest


@pytest.fixture
def synthetic_video(tmp_path):
    """120 quadros 640x360: dois marcadores azuis (área esquerda) e um verde descendo (direita)."""
    path = str(tmp_path / "sint.mp4")
    out = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), 60, (640, 360))
    for i in range(120):
        f = np.full((360, 640, 3), 200, np.uint8)
        a = math.radians(30 * math.sin(i / 10))
        cv2.circle(f, (150, 180), 8, (255, 0, 0), -1)
        cv2.circle(f, (int(150 + 80 * math.cos(a)), int(180 - 80 * math.sin(a))), 8, (255, 0, 0), -1)
        cv2.circle(f, (500, 100 + i), 8, (0, 180, 0), -1)
        out.write(f)
    out.release()
    return path
