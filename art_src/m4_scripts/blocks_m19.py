"""Hand-made models for the 1.2 feed plant and the circle of manure, gas and fertilizer (M19,
packs/BP/scripts/systems/biogas.js, feedPipe.js, data/machines.js): the powered chaff cutter, pellet
mill, feed pipe, manure scraper, biogas digester, biogas engine and sprinkler.
tools/gen_m3_art.py installs art/blocks/<id>.geo.json and .png.

Moving parts are flip-books (blocks_m16.py): bones m_0..3 (the engine's flywheel f_0..3) shown by
the `turn` state; `busy` what shows while a batch is in a machine. The digester's dome rises with
its gas (dome_0..4); the engine's flame is bone `fire`; the pipe's arms arm_<face>.

Fronts face north, the side the block turns toward the player who places it; the scraper pushes
south, away from them.

Run with: python art_src/m4_scripts/blocks_m19.py
(then python art_src/m4_scripts/bbmodel.py <id> to refresh the Blockbench files)
"""
import json

from boxuv import Painter
from blocks_m4 import WOOD_DK, mix, wood
from blocks_m16 import BRASS, ROOT, STEEL, STEEL_DK, STEEL_LT, autouv, brass, frames, gear, geo, hub, rnd, steel, tooth
from blocks_m17 import base_plate, pipe, tank

FORAGE, FORAGE_DK = (150, 176, 72), (112, 138, 52)
PELLET, PELLET_DK = (186, 150, 92), (142, 108, 62)
COPPER, COPPER_DK, COPPER_LT = (184, 115, 51), (140, 82, 36), (214, 148, 86)
BRICK, BRICK_DK = (150, 80, 62), (110, 56, 44)
DOME, DOME_DK = (92, 112, 84), (70, 88, 64)
FIRE, FIRE_LT = (90, 150, 240), (170, 210, 255)  # gas burns blue
PAINT_G, PAINT_GD = (88, 108, 80), (66, 84, 60)
WATER, WATER_LT = (64, 120, 210), (140, 190, 240)
SOOT = (46, 44, 46)


def forage(f, i, j, w, h, fi):
    return FORAGE if rnd(f, i, j) > 35 else FORAGE_DK


def pellets(f, i, j, w, h, fi):
    return PELLET if (i + 2 * j) % 3 else PELLET_DK


def hopper(f, i, j, w, h, fi):
    if f == "top":
        return SOOT if 0 < i < w - 1 and 0 < j < h - 1 else STEEL_LT
    return STEEL if j % 3 else STEEL_DK


def press(f, i, j, w, h, fi):
    """The pellet mill's drum: green paint, a rivet row."""
    if f in ("north", "south", "east", "west") and j == 1 and i % 3 == 1:
        return STEEL_LT
    return PAINT_G if (i + j) % 6 else PAINT_GD


def copper(f, i, j, w, h, fi):
    if f in ("top", "bottom"):
        return COPPER_LT if (i + j) % 4 else COPPER
    return COPPER if j % 4 else COPPER_DK


def flange(f, i, j, w, h, fi):
    """The pipe's node: a copper plate with a dark edge and a rivet in each corner."""
    if i in (0, w - 1) or j in (0, h - 1):
        return COPPER_DK
    return COPPER_LT if i in (1, w - 2) and j in (1, h - 2) else COPPER


def blade(f, i, j, w, h, fi):
    if f == "north":
        return STEEL_LT if j < h - 1 else STEEL_DK
    return STEEL


def rail(f, i, j, w, h, fi):
    return STEEL_DK if f != "top" else (STEEL if i % 4 else STEEL_LT)


def brick(f, i, j, w, h, fi):
    if f in ("top", "bottom"):
        return BRICK_DK
    return BRICK_DK if (i + 2 * (j % 2)) % 4 == 0 else BRICK


def dome(f, i, j, w, h, fi):
    if f == "top":
        return DOME if (i + j) % 5 else DOME_DK
    return DOME_DK if j == h - 1 else DOME


def hatch(f, i, j, w, h, fi):
    """A steel cover with vent slits across it."""
    if f in ("top", "bottom"):
        return STEEL
    return STEEL_DK if j % 2 and 0 < i < w - 1 else STEEL


def engine(f, i, j, w, h, fi):
    if f == "north" and 2 <= i <= w - 3 and 2 <= j <= 4:
        return SOOT  # the firebox window
    return PAINT_G if (i + j) % 7 else PAINT_GD


def flame(f, i, j, w, h, fi):
    return FIRE_LT if (i + j) % 3 == 0 else FIRE


def nozzle(f, i, j, w, h, fi):
    return BRASS if f != "top" else STEEL_LT


def spray(f, i, j, w, h, fi):
    return WATER_LT if (i + j) % 2 else WATER


# --- 動力鍘草機 powered chaff cutter: a wooden trough, the blade wheel turned by the shaft ----

POWERED_CHAFF_CUTTER = [
    ("cutter", None, [0, 0, 0], [
        ("base", [-7, 0, -7], [14, 2, 14]),
        ("trough", [-6, 2, -4], [12, 6, 8]),
        ("hopper", [-5, 8, -3], [10, 4, 6]),
        ("chute", [-3, 2, -7], [6, 2, 3]),
    ]),
    ("busy", "cutter", [0, 0, 0], [("forage", [-2.5, 4, -6.5], [5, 1, 2])]),
    *frames("m", "cutter", [6.5, 7, 0], "x", 22.5, [
        ("gear", [6.1, 2, -5], [1, 10, 10]),
        ("tooth", [6.1, 1, -1], [1, 2, 2]),
        ("tooth", [6.1, 11, -1], [1, 2, 2]),
        ("tooth", [6.1, 6, -6], [1, 2, 2]),
        ("tooth", [6.1, 6, 4], [1, 2, 2]),
    ]),
]

# --- 製粒機 pellet mill: a green drum on a stone plinth, a hopper on top, pellets out the front ---

PELLET_MILL = [
    ("mill", None, [0, 0, 0], [
        ("base", [-7, 0, -7], [14, 3, 14]),
        ("press", [-5, 3, -5], [10, 8, 10]),
        ("hopper", [-4, 11, -4], [8, 4, 8]),
        ("pipe", [-1.5, 3, -8], [3, 3, 3]),
    ]),
    ("busy", "mill", [0, 0, 0], [("pellets", [-2, 3, -8], [4, 1, 2])]),
    *frames("m", "mill", [5.5, 7, 0], "x", 22.5, [
        ("gear", [5, 3, -4], [1, 8, 8]),
        ("tooth", [5, 2, -1], [1, 2, 2]),
        ("tooth", [5, 10, -1], [1, 2, 2]),
        ("tooth", [5, 6, -5], [1, 2, 2]),
        ("tooth", [5, 6, 3], [1, 2, 2]),
    ]),
]

# --- 輸料管 feed pipe: a copper node, an arm toward each thing it joins ----------------------
# In a model file +x is west, so the east arm lies at -x.

FEED_PIPE = [
    ("pipe", None, [0, 0, 0], [("flange", [-3, 5, -3], [6, 6, 6])]),
    ("arm_n", "pipe", [0, 0, 0], [("copper", [-2, 6, -8], [4, 4, 5])]),
    ("arm_s", "pipe", [0, 0, 0], [("copper", [-2, 6, 3], [4, 4, 5])]),
    ("arm_e", "pipe", [0, 0, 0], [("copper", [-8, 6, -2], [5, 4, 4])]),
    ("arm_w", "pipe", [0, 0, 0], [("copper", [3, 6, -2], [5, 4, 4])]),
    ("arm_u", "pipe", [0, 0, 0], [("copper", [-2, 11, -2], [4, 5, 4])]),
    ("arm_d", "pipe", [0, 0, 0], [("copper", [-2, 0, -2], [4, 5, 4])]),
]

# --- 刮糞板 manure scraper: a drive box at the front, a blade that slides back and forth --------

MANURE_SCRAPER = [
    ("scraper", None, [0, 0, 0], [
        ("rail", [-8, 0, -8], [2, 1, 16]),
        ("rail", [6, 0, -8], [2, 1, 16]),
        ("hatch", [-6, 0, -8], [12, 5, 4]),
        ("hub", [-1, 5, -7], [2, 2, 2]),
    ]),
    *[(f"m_{n}", "scraper", [0, 0, 0], [("blade", [-7, 0, -4 + (3 - abs(2 - n) * 1.5) * 2], [14, 4, 1])])
      for n in range(4)],
]

# --- 沼氣池 biogas digester: a brick tank, a green dome that rises with the gas ----------------

BIOGAS_DIGESTER = [
    ("tank", None, [0, 0, 0], [
        ("brick", [-8, 0, -8], [16, 10, 16]),
        ("hatch", [-3, 10, -8.25], [6, 3, 0.25]),
        ("pipe", [5, 10, 5], [2, 6, 2]),
    ]),
    *[(f"dome_{n}", "tank", [0, 0, 0], [("dome", [-6, 10, -6], [12, 1 + n, 12])]) for n in range(5)],
]

# --- 沼氣機 biogas engine: a green engine block, a blue gas flame, a flywheel turning --------------

BIOGAS_ENGINE = [
    ("engine", None, [0, 0, 0], [
        ("base", [-7, 0, -7], [14, 2, 14]),
        ("engine", [-5, 2, -6], [10, 9, 12]),
        ("pipe", [-1, 11, 2], [2, 5, 2]),
    ]),
    ("fire", "engine", [0, 0, 0], [("flame", [-2, 4, -6.25], [4, 2, 0.25])]),
    *frames("f", "engine", [6, 7, 0], "x", 22.5, [
        ("gear", [5.5, 2, -5], [1, 10, 10]),
        ("tooth", [5.5, 1, -1], [1, 2, 2]),
        ("tooth", [5.5, 11, -1], [1, 2, 2]),
        ("tooth", [5.5, 6, -6], [1, 2, 2]),
        ("tooth", [5.5, 6, 4], [1, 2, 2]),
    ]),
]

# --- 灑水器 sprinkler: a brass post, a head with two nozzles spinning on it --------------------------

SPRINKLER = [
    ("post", None, [0, 0, 0], [
        ("base", [-4, 0, -4], [8, 2, 8]),
        ("pipe", [-1, 2, -1], [2, 9, 2]),
    ]),
    # The bar looks the same every half turn, so a frame is an eighth of a turn.
    *frames("m", "post", [0, 12, 0], "y", 45, [
        ("nozzle", [-1.5, 11, -1.5], [3, 2, 3]),
        ("nozzle", [-5, 11.5, -0.5], [10, 1, 1]),
        ("spray", [-6, 12, -0.5], [1, 1, 1]),
        ("spray", [5, 12, -0.5], [1, 1, 1]),
    ]),
]

PAINT = {
    "powered_chaff_cutter": {"base": base_plate, "trough": wood(WOOD_DK), "hopper": hopper, "chute": steel,
                             "forage": forage, "gear": gear, "tooth": tooth},
    "pellet_mill": {"base": base_plate, "press": press, "hopper": hopper, "pipe": pipe, "pellets": pellets,
                    "gear": gear, "tooth": tooth},
    "feed_pipe": {"flange": flange, "copper": copper},
    "manure_scraper": {"rail": rail, "hatch": hatch, "hub": hub, "blade": blade},
    "biogas_digester": {"brick": brick, "hatch": hatch, "pipe": pipe, "dome": dome},
    "biogas_engine": {"base": base_plate, "engine": engine, "pipe": pipe, "flame": flame, "gear": gear, "tooth": tooth},
    "sprinkler": {"base": base_plate, "pipe": brass, "nozzle": nozzle, "spray": spray},
}

BLOCKS = {
    "powered_chaff_cutter": POWERED_CHAFF_CUTTER,
    "pellet_mill": PELLET_MILL,
    "feed_pipe": FEED_PIPE,
    "manure_scraper": MANURE_SCRAPER,
    "biogas_digester": BIOGAS_DIGESTER,
    "biogas_engine": BIOGAS_ENGINE,
    "sprinkler": SPRINKLER,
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
