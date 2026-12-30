"""Hand-made models for the 1.2 dairy plant (M17, packs/BP/scripts/systems/machines.js): the powered
churn, powered separator, pasteurizer, bottler, spray dryer, freezer and aging cellar, and the
crate of 鮮乳 the bottler fills. tools/gen_m3_art.py installs art/blocks/<id>.geo.json and .png.

Each machine has one moving part as a flip-book (blocks_m16.py): bones m_0..3, shown by the
`turn` state while the machine works with power. Bone `busy` holds what shows while a batch is in
it. The cellar shows its wheels (wheel_1..8, the `wheels` state) on two shelves.

Fronts face north, the side the block turns toward the player who places it.

Run with: python art_src/m4_scripts/blocks_m17.py
(then python art_src/m4_scripts/bbmodel.py <id> to refresh the Blockbench files)
"""
import json

from boxuv import Painter
from blocks_m4 import IRON, IRON_DK, WOOD, WOOD_DK, WOOD_LT, mix, wood
from blocks_m16 import (BRASS, BRASS_DK, BRASS_LT, ROOT, STEEL, STEEL_DK, STEEL_LT, autouv, brass, dial, frames, gear, geo,
                        hub, rnd, rot, steel, tooth)

MILK, MILK_DK = (246, 246, 240), (222, 220, 210)
CREAM = (250, 238, 196)
POWDER = (244, 236, 214)
GLASS, GLASS_DK = (200, 226, 232), (150, 182, 192)
CAP = (60, 120, 200)
ENAMEL, ENAMEL_DK = (236, 238, 240), (196, 202, 208)
FROST = (214, 236, 246)
CHEESE, CHEESE_RIND = (240, 200, 92), (200, 140, 56)
BRICK = (150, 84, 60)


def tank(f, i, j, w, h, fi):
    """Polished steel with a weld seam round the middle and rivets at the top band."""
    if f == "top":
        return STEEL_LT if (i + j) % 7 else STEEL
    if j == h // 2:
        return STEEL_DK
    if j == 1 and i % 3 == 1:
        return STEEL_LT
    return STEEL if (i % 5) else mix(STEEL, STEEL_LT, 0.4)


def barrel(f, i, j, w, h, fi):
    """Oak staves with two iron hoops."""
    if f in ("top", "bottom"):
        return WOOD_LT if (i + j) % 4 else WOOD_DK
    if j in (1, h - 2):
        return IRON_DK
    return WOOD_DK if i % 3 == 0 else WOOD


def base_plate(f, i, j, w, h, fi):
    if f == "top":
        return IRON if (i + j) % 6 else IRON_DK
    return IRON_DK


def leg(f, i, j, w, h, fi):
    return IRON_DK if f != "top" else IRON


def milk(f, i, j, w, h, fi):
    return MILK_DK if rnd(f, i, j) < 15 else MILK


def cream(f, i, j, w, h, fi):
    return CREAM if rnd(f, i, j) > 12 else MILK


def powder(f, i, j, w, h, fi):
    return POWDER if rnd(f, i, j) > 20 else (226, 216, 190)


def pipe(f, i, j, w, h, fi):
    return STEEL_LT if (i + j) % 4 == 0 else STEEL


def window(f, i, j, w, h, fi):
    """A sight glass: a brass frame round a pane."""
    if i in (0, w - 1) or j in (0, h - 1):
        return BRASS_DK
    return GLASS if (i + j) % 3 else GLASS_DK


def belt(f, i, j, w, h, fi):
    if f == "top":
        return (60, 58, 60) if i % 2 else (84, 80, 82)
    return STEEL_DK


def bottle(f, i, j, w, h, fi):
    if f == "top":
        return CAP
    return MILK if j > 0 else GLASS


def enamel(f, i, j, w, h, fi):
    """White enamel with frost at the edges."""
    if i in (0, w - 1) or j in (0, h - 1):
        return FROST
    return ENAMEL if (i * 3 + j) % 11 else ENAMEL_DK


def frost(f, i, j, w, h, fi):
    return FROST if rnd(f, i, j) > 20 else (240, 250, 255)


def ice_cream(f, i, j, w, h, fi):
    if f == "top":
        return [(250, 240, 220), (220, 110, 140), (120, 76, 50)][(i // 2) % 3]
    return ENAMEL_DK


def vent(f, i, j, w, h, fi):
    if f == "north" and 0 < j < h - 1:
        return STEEL_DK if j % 2 else STEEL
    return STEEL


def blade(f, i, j, w, h, fi):
    return STEEL_LT if f in ("north", "south") else STEEL_DK


def cabinet(f, i, j, w, h, fi):
    """Oak cabinet planks; the front (north) is open between the posts, painted dark inside."""
    if f in ("top", "bottom"):
        return WOOD_LT if j % 4 else WOOD_DK
    return wood(WOOD)(f, i, j, w, h, fi)


def shelf(f, i, j, w, h, fi):
    return WOOD_LT if f == "top" else WOOD_DK


def back(f, i, j, w, h, fi):
    if f == "north":
        return (70, 48, 32) if (i + j) % 5 else (60, 40, 26)
    return wood(WOOD_DK)(f, i, j, w, h, fi)


def wheel(f, i, j, w, h, fi):
    """A cheese wheel: golden top with a darker rind round its side."""
    if f in ("top", "bottom"):
        return CHEESE if 0 < i < w - 1 and 0 < j < h - 1 else CHEESE_RIND
    return CHEESE_RIND if j in (0, h - 1) else mix(CHEESE, CHEESE_RIND, 0.4)


def crate(f, i, j, w, h, fi):
    """A slatted crate: boards with gaps, the dairy's blue band painted on the front."""
    if f == "top":
        return WOOD_DK
    if f in ("north", "south") and j in (3, 4):
        return CAP
    return WOOD_DK if j % 3 == 2 else wood(WOOD_LT)(f, i, j, w, h, fi)


def brick(f, i, j, w, h, fi):
    return mix(BRICK, (90, 50, 40), 0.4) if (i + 2 * (j % 2)) % 4 == 0 or f == "top" else BRICK


# --- 動力攪乳機 powered churn: a barrel churn on an iron frame, a gear driving its paddle ----------

POWERED_CHURN = [
    ("churn", None, [0, 0, 0], [
        ("base", [-7, 0, -7], [14, 2, 14]),
        ("barrel", [-5, 2, -5], [10, 11, 10]),
        ("lid", [-4, 13, -4], [8, 1, 8]),
        ("hub", [5, 6, -1], [2, 2, 2]),
    ]),
    ("busy", "churn", [0, 0, 0], [("cream", [-3, 14, -3], [6, 0.5, 6])]),
    *frames("m", "churn", [7, 7, 0], "x", 22.5, [
        ("gear", [7, 3, -4], [1, 8, 8]),
        ("tooth", [7, 2, -1], [1, 2, 2]),
        ("tooth", [7, 10, -1], [1, 2, 2]),
        ("tooth", [7, 6, -5], [1, 2, 2]),
        ("tooth", [7, 6, 3], [1, 2, 2]),
    ]),
]

# --- 動力分離機 powered separator: a steel bowl on a column, spouts, a spinning cap -------------

POWERED_SEPARATOR = [
    ("sep", None, [0, 0, 0], [
        ("base", [-6, 0, -6], [12, 2, 12]),
        ("column", [-3, 2, -3], [6, 6, 6]),
        ("bowl", [-5, 8, -5], [10, 5, 10]),
        ("spout", [-1, 10, -8], [2, 1, 3]),
        ("spout", [-1, 8, -8], [2, 1, 3]),
    ]),
    ("busy", "sep", [0, 0, 0], [("cream", [-1, 9, -8.5], [2, 1, 0.5]), ("milk", [-1, 7, -8.5], [2, 1, 0.5])]),
    *frames("m", "sep", [0, 14, 0], "y", 22.5, [
        ("gear", [-3, 13, -3], [6, 1, 6]),
        ("tooth", [-1, 13, -4], [2, 1, 1]),
        ("tooth", [-1, 13, 3], [2, 1, 1]),
        ("tooth", [-4, 13, -1], [1, 1, 2]),
        ("tooth", [3, 13, -1], [1, 1, 2]),
        ("hub", [-1, 14, -1], [2, 2, 2]),
    ]),
]

# --- 巴氏殺菌槽 pasteurizer: a steel vat on legs, a sight glass, a stirrer on top ------------------

PASTEURIZER = [
    ("vat", None, [0, 0, 0], [
        *[("leg", [x, 0, z], [2, 3, 2]) for x in (-6, 4) for z in (-6, 4)],
        ("tank", [-7, 3, -7], [14, 10, 14]),
        ("window", [-2, 5, -7.5], [4, 5, 0.5]),
        ("dial", [3, 9, -7.5], [3, 3, 0.5]),
        ("pipe", [5, 3, -8], [2, 2, 2]),
    ]),
    ("busy", "vat", [0, 0, 0], [("milk", [-1.5, 6, -7.75], [3, 3, 0.25])]),
    *frames("m", "vat", [0, 14, 0], "y", 22.5, [
        ("blade", [-5, 13, -0.5], [10, 1, 1]),
        ("blade", [-0.5, 13, -5], [1, 1, 10]),
        ("hub", [-1, 14, -1], [2, 3, 2]),
    ]),
]

# --- 裝瓶機 bottler: a belt between two posts, a filler head over it; the bottles move along ------

BOTTLER = [
    ("line", None, [0, 0, 0], [
        ("base", [-8, 0, -4], [16, 4, 8]),
        ("belt", [-8, 4, -3], [16, 1, 6]),
        ("post", [-1, 5, 3], [2, 9, 2]),
        ("head", [-2, 11, -2], [4, 3, 5]),
        ("pipe", [-0.5, 9, -0.5], [1, 2, 1]),
    ]),
    *[(f"m_{n}", "line", [0, 0, 0], [("bottle", [x + n, 5, -1], [2, 4, 2]) for x in (-7, -3, 1, 5) if x + n <= 6])
      for n in range(4)],
    ("busy", "line", [0, 0, 0], [("milk", [-1, 9, -1], [2, 0.5, 2])]),
]

# --- 噴霧乾燥塔 spray dryer: a tall steel tower narrowing to a cone, a fan blowing in at the side --

SPRAY_DRYER = [
    ("tower", None, [0, 0, 0], [
        *[("leg", [x, 0, z], [2, 6, 2]) for x in (-6, 4) for z in (-6, 4)],
        ("cone", [-3, 3, -3], [6, 3, 6]),
        ("tank", [-6, 6, -6], [12, 14, 12]),
        ("cap", [-4, 20, -4], [8, 2, 8]),
        ("pipe", [-1, 22, -1], [2, 4, 2]),
        ("vent", [6, 10, -3], [2, 6, 6]),
    ]),
    ("busy", "tower", [0, 0, 0], [("powder", [-3, 0, -3], [6, 1, 6])]),
    *frames("m", "tower", [8.5, 13, 0], "x", 22.5, [
        ("blade", [8.25, 10, -0.5], [0.5, 6, 1]),
        ("blade", [8.25, 12.5, -3], [0.5, 1, 6]),
    ]),
]

# --- 冷凍機 freezer: a white enamel chest with a frosted lid, a fan in the compressor -----------

FREEZER = [
    ("chest", None, [0, 0, 0], [
        ("enamel", [-7, 0, -6], [14, 10, 12]),
        ("frost", [-6, 10, -5], [12, 1, 10]),
        ("vent", [-4, 2, -6.5], [8, 5, 0.5]),
    ]),
    ("busy", "chest", [0, 0, 0], [("ice_cream", [-4, 11, -2], [8, 1, 4])]),
    *frames("m", "chest", [0, 4.5, -6.75], "z", 22.5, [
        ("blade", [-2, 4, -6.75], [4, 1, 0.25]),
        ("blade", [-0.5, 2.5, -6.75], [1, 4, 0.25]),
    ]),
]

# --- 自動熟成庫 aging cellar: an open-fronted oak cabinet, two shelves of four wheels, a vent fan --

AGING_CELLAR = [
    ("cabinet", None, [0, 0, 0], [
        ("side", [-8, 0, -7], [1, 16, 14]),
        ("side", [7, 0, -7], [1, 16, 14]),
        ("back", [-7, 0, 6], [14, 16, 1]),
        ("shelf", [-7, 0, -7], [14, 1, 13]),
        ("shelf", [-7, 7, -7], [14, 1, 13]),
        ("shelf", [-7, 15, -7], [14, 1, 13]),
        ("vent", [-2, 16, -2], [4, 1, 4]),
    ]),
    *[(f"wheel_{n + 1}", "cabinet", [0, 0, 0], [("wheel", [-6.5 + (n % 4) * 3.4, 1 + 7 * (n // 4), -3], [3, 2, 5])])
      for n in range(8)],
    *frames("m", "cabinet", [0, 17, 0], "y", 22.5, [("blade", [-1.5, 17, -0.25], [3, 0.5, 0.5]),
                                                    ("blade", [-0.25, 17, -1.5], [0.5, 0.5, 3])]),
]

# --- 整箱鮮乳 milk crate: eight bottles of 鮮乳 standing in a slatted crate -----------------------

MILK_CRATE = [
    ("crate", None, [0, 0, 0], [
        ("crate", [-7, 0, -6], [14, 8, 12]),
        *[("bottle", [-6 + 3.5 * (n % 4), 8, -4.5 + 5 * (n // 4)], [2, 2, 2]) for n in range(8)],
    ]),
]

PAINT = {
    "powered_churn": {"base": base_plate, "barrel": barrel, "lid": wood(WOOD_LT), "hub": hub, "cream": cream,
                      "gear": gear, "tooth": tooth},
    "powered_separator": {"base": base_plate, "column": steel, "bowl": tank, "spout": pipe, "cream": cream, "milk": milk,
                          "gear": gear, "tooth": tooth, "hub": hub},
    "pasteurizer": {"leg": leg, "tank": tank, "window": window, "dial": dial, "pipe": pipe, "milk": milk,
                    "blade": blade, "hub": hub},
    "bottler": {"base": base_plate, "belt": belt, "post": steel, "head": tank, "pipe": pipe, "bottle": bottle, "milk": milk},
    "spray_dryer": {"leg": leg, "cone": steel, "tank": tank, "cap": steel, "pipe": pipe, "vent": vent, "powder": powder,
                    "blade": blade},
    "freezer": {"enamel": enamel, "frost": frost, "vent": vent, "ice_cream": ice_cream, "blade": blade},
    "aging_cellar": {"side": cabinet, "back": back, "shelf": shelf, "vent": vent, "wheel": wheel, "blade": blade},
    "milk_crate": {"crate": crate, "bottle": bottle},
}

BLOCKS = {
    "powered_churn": POWERED_CHURN,
    "powered_separator": POWERED_SEPARATOR,
    "pasteurizer": PASTEURIZER,
    "bottler": BOTTLER,
    "spray_dryer": SPRAY_DRYER,
    "freezer": FREEZER,
    "aging_cellar": AGING_CELLAR,
    "milk_crate": MILK_CRATE,
}


def main():
    out = ROOT / "art" / "blocks"
    out.mkdir(parents=True, exist_ok=True)
    for bid, raw in BLOCKS.items():
        bones, tw, th = autouv(raw)
        if th > tw:
            bones, tw, th = autouv(raw, tw=th)
        th = tw
        p = Painter(tw, th, bones, bid)
        missing = {c[0] for b in bones for c in b[3]} - set(PAINT[bid])
        assert not missing, (bid, missing)
        for cube, fn in PAINT[bid].items():
            p.paint(cube, fn)
        (out / f"{bid}.geo.json").write_text(json.dumps(geo(bid, bones, tw, th), indent=2) + "\n", encoding="utf8")
        p.save(out / f"{bid}.png")
        print(f"{bid}: {sum(len(b[3]) for b in bones)} cubes, {tw}x{th}")


if __name__ == "__main__":
    main()
