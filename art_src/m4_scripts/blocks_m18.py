"""Hand-made models for the 1.2 meat and egg plant (M18, packs/BP/scripts/systems/meatPlant.js and
machines.js): the carcass cutter, powered grinder, sausage filler, smokehouse, egg conveyor and egg
sorter. tools/gen_m3_art.py installs art/blocks/<id>.geo.json and .png.

The powered ones have one moving part as a flip-book (blocks_m16.py): bones m_0..3, shown by the
`turn` state while they work, and bone `busy` for what shows while a batch is in them. The carcass
cutter is closed: nothing of the carcass is ever shown, only a lamp while it works.
The smokehouse burns wood: bone `fire` by the `lit` state, pieces p_1..8 by the `pieces` state.

Fronts face north, the side the block turns toward the player who places it.

Run with: python art_src/m4_scripts/blocks_m18.py
(then python art_src/m4_scripts/bbmodel.py <id> to refresh the Blockbench files)
"""
import json

from boxuv import Painter
from blocks_m4 import IRON, IRON_DK, WOOD, WOOD_DK, WOOD_LT, mix, wood
from blocks_m16 import (BRASS, ROOT, STEEL, STEEL_DK, STEEL_LT, autouv, brass, frames, gear, geo, hub, rnd, steel,
                        tooth)
from blocks_m17 import base_plate, belt, leg, pipe, tank, vent

MINCE, MINCE_DK = (196, 92, 96), (150, 60, 66)
SAUSAGE, SAUSAGE_DK = (176, 82, 62), (120, 52, 40)
EGG, EGG_DK = (240, 228, 204), (214, 196, 166)
LAMP, LAMP_DK = (255, 196, 80), (200, 120, 40)
STRIPE_Y, STRIPE_K = (232, 190, 40), (40, 40, 44)
BRICK, BRICK_DK = (156, 78, 58), (112, 52, 40)
SOOT = (46, 44, 46)
FIRE, FIRE_LT = (236, 120, 40), (252, 214, 96)
SHINGLE, SHINGLE_DK = (96, 70, 52), (70, 50, 38)


def cabinet(f, i, j, w, h, fi):
    """A closed steel cabinet: panels, a hazard stripe along the foot, a door seam on the front."""
    if f == "top":
        return STEEL_LT if (i + j) % 6 else STEEL
    if j >= h - 2:
        return STRIPE_Y if (i + j) % 4 < 2 else STRIPE_K
    if f == "north" and i == w // 2:
        return STEEL_DK
    if f == "north" and i == w // 2 + 2 and h // 3 <= j <= h // 3 + 2:
        return BRASS  # the door handle
    return STEEL if i % 6 else mix(STEEL, STEEL_DK, 0.5)


def saw(f, i, j, w, h, fi):
    """A round saw blade on the side: teeth round the rim."""
    if f in ("east", "west"):
        cx, cy = (w - 1) / 2, (h - 1) / 2
        d = max(abs(i - cx), abs(j - cy))
        if d >= cx - 0.5:
            return STEEL_LT if (i + j) % 2 else STEEL_DK
        return STEEL_DK if d < 1 else STEEL_LT
    return STEEL_DK


def lamp(f, i, j, w, h, fi):
    return LAMP if (i + j) % 2 else LAMP_DK


def funnel(f, i, j, w, h, fi):
    if f == "top":
        return SOOT if 0 < i < w - 1 and 0 < j < h - 1 else STEEL_LT
    return STEEL if j else STEEL_LT


def mince(f, i, j, w, h, fi):
    return MINCE if rnd(f, i, j) > 30 else MINCE_DK


def sausage(f, i, j, w, h, fi):
    if j in (0, h - 1) and f not in ("top", "bottom"):
        return SAUSAGE_DK
    return SAUSAGE if (i + j) % 5 else SAUSAGE_DK


def tray(f, i, j, w, h, fi):
    return STEEL_LT if f == "top" else STEEL_DK


def plunger(f, i, j, w, h, fi):
    return STEEL_LT if f == "top" else STEEL


def brick(f, i, j, w, h, fi):
    if f in ("top", "bottom"):
        return BRICK_DK
    return BRICK_DK if (i + 2 * (j % 2)) % 4 == 0 else BRICK


def wall(f, i, j, w, h, fi):
    """Smoke-darkened boards, the gaps between them dark."""
    if f in ("north", "south", "east", "west") and (i % 3 == 2 if w > h else False):
        return SOOT
    return mix(wood(WOOD_DK)(f, i, j, w, h, fi), SOOT, 0.25)


def roof(f, i, j, w, h, fi):
    if f == "top":
        return SHINGLE if (j + (i // 3) % 2) % 2 else SHINGLE_DK
    return SHINGLE_DK


def chimney(f, i, j, w, h, fi):
    if f == "top":
        return SOOT
    return brick(f, i, j, w, h, fi)


def flame(f, i, j, w, h, fi):
    return FIRE_LT if (i + j) % 3 == 0 else FIRE


def egg(f, i, j, w, h, fi):
    return EGG if (i + j) % 3 else EGG_DK


def frame(f, i, j, w, h, fi):
    return wood(WOOD_DK)(f, i, j, w, h, fi)


def slat(f, i, j, w, h, fi):
    return (84, 80, 82) if f == "top" else (60, 58, 60)


def sorter(f, i, j, w, h, fi):
    """Painted green sheet steel, a small window with the candling lamp behind it."""
    if f == "north" and 2 <= i <= w - 3 and 3 <= j <= h - 5:
        return LAMP if (i + j) % 2 else LAMP_DK
    if f == "top":
        return (96, 138, 96)
    return (82, 120, 84) if (i + j) % 7 else (70, 104, 72)


def chute(f, i, j, w, h, fi):
    return STEEL_LT if f == "top" else STEEL


# --- 屠體分切機 carcass cutter: a closed steel cabinet, a saw wheel turning on its side ----------

CARCASS_CUTTER = [
    ("cutter", None, [0, 0, 0], [
        ("cabinet", [-7, 0, -7], [14, 14, 14]),
        ("hub", [7, 6, -1], [1, 2, 2]),
        ("pipe", [-2, 14, 3], [4, 2, 2]),
    ]),
    ("busy", "cutter", [0, 0, 0], [("lamp", [-6, 14, -6], [2, 2, 2])]),
    *frames("m", "cutter", [8, 7, 0], "x", 22.5, [
        ("saw", [7.5, 2, -5], [0.5, 10, 10]),
    ]),
]

# --- 動力絞肉機 powered grinder: a funnel over a steel body, a hand-wheel turned by the shaft ------

POWERED_GRINDER = [
    ("grinder", None, [0, 0, 0], [
        ("base", [-6, 0, -6], [12, 2, 12]),
        ("tank", [-4, 2, -4], [8, 8, 8]),
        ("funnel", [-5, 10, -5], [10, 4, 10]),
        ("pipe", [-1.5, 4, -7], [3, 3, 3]),
        ("tray", [-3, 2, -9], [6, 1, 3]),
    ]),
    ("busy", "grinder", [0, 0, 0], [("mince", [-2, 3, -8.5], [4, 1, 2])]),
    *frames("m", "grinder", [5, 6, 0], "x", 22.5, [
        ("gear", [4.5, 2, -4], [1, 8, 8]),
        ("tooth", [4.5, 1, -1], [1, 2, 2]),
        ("tooth", [4.5, 9, -1], [1, 2, 2]),
        ("tooth", [4.5, 5, -5], [1, 2, 2]),
        ("tooth", [4.5, 5, 3], [1, 2, 2]),
    ]),
]

# --- 灌腸機 sausage filler: an upright cylinder, the plunger pressing down, a tray of sausages -----

SAUSAGE_FILLER = [
    ("filler", None, [0, 0, 0], [
        ("base", [-7, 0, -7], [14, 2, 14]),
        ("tank", [-3, 2, -1], [6, 9, 6]),
        ("pipe", [-0.5, 4, -5], [1, 1, 4]),
        ("tray", [-6, 2, -7], [12, 1, 5]),
        ("post", [-4, 11, 1], [1, 5, 2]),
        ("post", [3, 11, 1], [1, 5, 2]),
    ]),
    ("busy", "filler", [0, 0, 0], [
        ("sausage", [-5, 3, -6], [10, 1, 1]),
        ("sausage", [-5, 3, -4.5], [10, 1, 1]),
    ]),
    *[(f"m_{n}", "filler", [0, 0, 0], [("plunger", [-2, 11 + (3 - abs(2 - n) * 1.5), 0], [4, 1, 4]),
                                        ("rod", [-0.5, 12 + (3 - abs(2 - n) * 1.5), 1.5], [1, 3, 1])])
      for n in range(4)],
]

# --- 煙燻房 smokehouse: a soot-dark plank shed on a brick firebox, a chimney, pieces hanging -----

SMOKEHOUSE = [
    ("house", None, [0, 0, 0], [
        ("brick", [-7, 0, -7], [14, 3, 14]),
        ("wall", [-7, 3, 5], [14, 10, 2]),
        ("wall", [-7, 3, -7], [2, 10, 12]),
        ("wall", [5, 3, -7], [2, 10, 12]),
        ("beam", [-5, 11, -6], [10, 1, 1]),
        ("roof", [-8, 13, -8], [16, 2, 16]),
        ("chimney", [3, 15, 2], [3, 5, 3]),
    ]),
    ("fire", "house", [0, 0, 0], [("flame", [-3, 0.5, -7.25], [6, 2, 0.25])]),
    *[(f"p_{n + 1}", "house", [0, 0, 0], [("piece", [-4.5 + (n % 4) * 2.5, 6 + (n // 4) * 0, -5 + (n // 4) * 4], [1, 5, 1])])
      for n in range(8)],
]

# --- 集蛋輸送帶 egg conveyor: a low belt on a frame; its slats slide along x -------------------------

EGG_CONVEYOR = [
    ("belt", None, [0, 0, 0], [
        ("frame", [-8, 0, -6], [16, 2, 2]),
        ("frame", [-8, 0, 4], [16, 2, 2]),
        ("belt", [-8, 2, -5], [16, 1, 10]),
        ("rail", [-8, 3, -6], [16, 1, 1]),
        ("rail", [-8, 3, 5], [16, 1, 1]),
    ]),
    *[(f"m_{n}", "belt", [0, 0, 0], [("slat", [x + n, 3, -5], [1, 0.25, 10]) for x in range(-8, 8, 4) if x + n < 8])
      for n in range(4)],
    ("busy", "belt", [0, 0, 0], [("egg", [-5, 3, -1], [2, 2, 2]), ("egg", [2, 3, 1], [2, 2, 2])]),
]

# --- 照蛋機 egg sorter: a green steel box with the lamp behind a window, two chutes, a paddle ------

EGG_SORTER = [
    ("sorter", None, [0, 0, 0], [
        ("base", [-7, 0, -7], [14, 2, 14]),
        ("sorter", [-5, 2, -5], [10, 10, 10]),
        ("chute", [-3, 12, -3], [6, 2, 6]),
        ("chute", [5, 4, -2], [3, 2, 4]),
    ]),
    ("busy", "sorter", [0, 0, 0], [("egg", [-1, 14, -1], [2, 2, 2])]),
    *frames("m", "sorter", [0, 7, -5.5], "z", 22.5, [
        ("paddle", [-3, 6.5, -5.75], [6, 1, 0.25]),
        ("paddle", [-0.5, 4, -5.75], [1, 6, 0.25]),
    ]),
]

PAINT = {
    "carcass_cutter": {"cabinet": cabinet, "hub": hub, "pipe": pipe, "lamp": lamp, "saw": saw},
    "powered_grinder": {"base": base_plate, "tank": tank, "funnel": funnel, "pipe": pipe, "tray": tray, "mince": mince,
                        "gear": gear, "tooth": tooth},
    "sausage_filler": {"base": base_plate, "tank": tank, "pipe": pipe, "tray": tray, "post": steel, "sausage": sausage,
                       "plunger": plunger, "rod": steel},
    "smokehouse": {"brick": brick, "wall": wall, "beam": wood(WOOD_DK), "roof": roof, "chimney": chimney,
                   "flame": flame, "piece": sausage},
    "egg_conveyor": {"frame": frame, "belt": belt, "rail": steel, "slat": slat, "egg": egg},
    "egg_sorter": {"base": base_plate, "sorter": sorter, "chute": chute, "egg": egg, "paddle": brass},
}

BLOCKS = {
    "carcass_cutter": CARCASS_CUTTER,
    "powered_grinder": POWERED_GRINDER,
    "sausage_filler": SAUSAGE_FILLER,
    "smokehouse": SMOKEHOUSE,
    "egg_conveyor": EGG_CONVEYOR,
    "egg_sorter": EGG_SORTER,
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
