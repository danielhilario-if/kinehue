"""Localiza o ffmpeg: variável KINEHUE_FFMPEG, depois o PATH do sistema e, por fim, o binário que vem com
o pacote imageio-ffmpeg (instalado junto com o KineHue pelo pip, para quem não tem ffmpeg no computador)."""
from __future__ import annotations

import functools
import os
import shutil


@functools.lru_cache(maxsize=1)
def ffmpeg_exe() -> str | None:
    env = os.environ.get("KINEHUE_FFMPEG")
    if env and os.path.exists(env):
        return env
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:  # noqa: BLE001 - pacote ausente ou sem binário para esta plataforma
        return None
