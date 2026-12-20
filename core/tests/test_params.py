import pytest

from kinehue import Area, Session


def test_legacy_format_from_marcadores_py():
    a = Area.from_dict({"nome": "Area 1", "roi": [1, 2, 3, 4], "h_min": 99, "h_max": 121,
                        "s_min": 80, "s_max": 255, "v_min": 100, "v_max": 255, "raio": 25, "cor": "Amarelo"})
    assert a.name == "Area 1" and a.radius == 25 and a.color == "#ffff00" and a.bgr == (0, 255, 255)


def test_roundtrip(tmp_path):
    s = Session(areas=[Area("A", (0, 0, 10, 10)), Area("B", (5, 5, 20, 20), color="#00ff00", style="ring")])
    p = tmp_path / "p.json"
    s.save(str(p))
    assert Session.load(str(p)).to_dict() == s.to_dict()


@pytest.mark.parametrize("kw", [{"roi": (0, 0, 0, 10)}, {"h_max": 200}, {"color": "red"}, {"style": "x"}])
def test_invalid(kw):
    base = {"name": "A", "roi": (0, 0, 10, 10)}
    with pytest.raises(ValueError):
        Area(**{**base, **kw})
