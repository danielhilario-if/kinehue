"""Parâmetros de cada área (ROI) e da sessão, com leitura/gravação em JSON."""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from typing import Any

# Nomes usados no marcadores.py / circulos.py -> cor em hexadecimal (RGB)
COLOR_NAMES = {
    "Vermelho": "#ff0000", "Verde": "#00ff00", "Azul": "#0000ff", "Amarelo": "#ffff00",
    "Laranja": "#ff8c00", "Magenta": "#ff00ff", "Ciano": "#00ffff", "Branco": "#ffffff",
    "Preto": "#000000",
}


def hex_to_bgr(color: str) -> tuple[int, int, int]:
    c = color.lstrip("#")
    if len(c) != 6:
        raise ValueError(f"Cor inválida: {color!r} (use #rrggbb)")
    r, g, b = (int(c[i:i + 2], 16) for i in (0, 2, 4))
    return (b, g, r)


@dataclass
class Area:
    """Uma região de busca com sua faixa HSV e o marcador a desenhar.

    Faixas no padrão do OpenCV: H 0-180, S e V 0-255. Se h_min > h_max a faixa de
    matiz "dá a volta" (ex.: vermelho, 170-10).
    """
    name: str
    roi: tuple[int, int, int, int]          # x, y, largura, altura (px do vídeo original)
    h_min: int = 90
    h_max: int = 130
    s_min: int = 50
    s_max: int = 255
    v_min: int = 50
    v_max: int = 255
    radius: int = 13
    color: str = "#ff0000"                  # cor do marcador desenhado (RGB hex)
    min_area: float = 5.0                   # px², contornos menores são descartados
    style: str = "fill"                     # "fill" (bolinha cheia) ou "ring" (anel)
    thickness: int = 3                      # espessura do anel
    single: bool = False                    # um marcador por área: com várias manchas, fica com uma só

    def __post_init__(self) -> None:
        self.roi = tuple(int(v) for v in self.roi)  # type: ignore[assignment]
        if len(self.roi) != 4 or self.roi[2] <= 0 or self.roi[3] <= 0:
            raise ValueError(f"ROI inválida em {self.name!r}: {self.roi}")
        for k, hi in (("h_min", 180), ("h_max", 180), ("s_min", 255), ("s_max", 255),
                      ("v_min", 255), ("v_max", 255)):
            v = int(getattr(self, k))
            if not 0 <= v <= hi:
                raise ValueError(f"{k}={v} fora de 0-{hi} em {self.name!r}")
            setattr(self, k, v)
        if self.style not in ("fill", "ring"):
            raise ValueError(f"style deve ser 'fill' ou 'ring', não {self.style!r}")
        self.radius = max(1, int(self.radius))
        self.single = bool(self.single)
        hex_to_bgr(self.color)

    @property
    def bgr(self) -> tuple[int, int, int]:
        return hex_to_bgr(self.color)

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["roi"] = list(self.roi)
        return d

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "Area":
        """Aceita o formato novo e o do marcadores.py (nome, raio, cor por nome)."""
        d = dict(d)
        if "nome" in d:
            d.setdefault("name", d.pop("nome"))
        if "raio" in d:
            d.setdefault("radius", d.pop("raio"))
        if "cor" in d:
            cor = d.pop("cor")
            d.setdefault("color", COLOR_NAMES.get(cor, cor))
        known = {f for f in cls.__dataclass_fields__}
        return cls(**{k: v for k, v in d.items() if k in known})


@dataclass
class Session:
    areas: list[Area] = field(default_factory=list)
    video: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {"video": self.video, "areas": [a.to_dict() for a in self.areas]}

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "Session":
        return cls(areas=[Area.from_dict(a) for a in d.get("areas", [])], video=d.get("video"))

    def save(self, path: str) -> None:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(self.to_dict(), f, indent=2, ensure_ascii=False)

    @classmethod
    def load(cls, path: str) -> "Session":
        with open(path, encoding="utf-8") as f:
            return cls.from_dict(json.load(f))
