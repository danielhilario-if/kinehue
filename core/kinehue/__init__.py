"""kinehue: detecção HSV de marcadores coloridos em vídeo e recoloração."""
from .params import Area, Session, COLOR_NAMES
from .detection import detect_centers, hsv_mask, draw_marker, preview_area
from .calibrate import calibrate, sample_crops, CalibrationResult
from .video import VideoInfo, probe, read_frame, process_video, ProcessResult

__all__ = [
    "Area", "Session", "COLOR_NAMES", "detect_centers", "hsv_mask", "draw_marker",
    "preview_area", "calibrate", "sample_crops", "CalibrationResult", "VideoInfo", "probe", "read_frame", "process_video", "ProcessResult",
]
__version__ = "0.5.7"
