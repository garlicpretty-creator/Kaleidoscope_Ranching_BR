"""Hand-made models for the 1.2 textile mill (M20, packs/BP/scripts/systems/textileMill.js and
machines.js): the powered spinning wheel, powered loom, tanning vat and shearing station.
tools/gen_m3_art.py installs art/blocks/<id>.geo.json and .png.

Moving parts are flip-books (blocks_m16.py): bones m_0..3 shown by the `turn` state; `busy` what
shows while a batch is in a machine. Fronts face north, toward the player who places the block.

Run with: python art_src/m4_scripts/blocks_m20.py
(then python art_src/m4_scripts/bbmodel.py <id> to refresh the Blockbench files)
"""
import json

from boxuv import Painter
from blocks_m4 import WOOD, WOOD_DK, WOOD_LT, mix, wood
from blocks_m16 import BRASS, ROOT, STEEL, STEEL_DK, STEEL_LT, autouv, brass, frames, gear, geo, hub, rnd, rot, steel, tooth
from blocks_m17 import base_plate

YARN, YARN_DK = (236, 228, 210), (204, 192, 170)
CLOTH, CLOTH_DK = (196, 66, 60), (150, 46, 44)
TAN, TAN_DK = (120, 74, 40), (90, 54, 30)
HIDE, HIDE_DK = (176, 128, 90), (140, 98, 66)
WOOL = (240, 238, 232)


def yarn(f, i, j, w, h, fi):
    return YARN if (i + j) % 2 else YARN_DK


def cloth(f, i, j, w, h, fi):
    return CLOTH if (i // 2 + j) % 2 else CLOTH_DK


def threads(f, i, j, w, h, fi):
    return YARN if i % 2 else YARN_DK


def liquor(f, i, j, w, h, fi):
    return TAN if rnd(f, i, j) > 40 else TAN_DK


def hide(f, i, j, w, h, fi):
    return HIDE if (i + j) % 4 else HIDE_DK


def staves(f, i, j, w, h, fi):
    """A wooden vat: staves, iron hoops."""
    if f in ("top", "bottom"):
        return WOOD_DK
    if j in (1, h - 2):
        return STEEL_DK
    return WOOD if i % 3 else WOOD_DK


def deck(f, i, j, w, h, fi):
    if f == "top":
        return mix(WOOD_LT, WOOD, 0.5) if i % 3 else WOOD_DK
    return WOOD_DK


def wool(f, i, j, w, h, fi):
    return WOOL if (i + j) % 3 else YARN_DK


# --- 動力紡紗機 powered spinning wheel: the wheel turned by a belt, a bobbin of yarn ---------------

POWERED_SPINNING_WHEEL = [
    ("frame", None, [0, 0, 0], [
        ("base", [-7, 0, -6], [14, 2, 12]),
        ("post", [-1, 2, 2], [2, 12, 2]),
        ("post", [-6, 2, -1], [2, 6, 2]),
        ("spindle", [-6, 8, -4], [2, 2, 6]),
    ]),
    ("busy", "frame", [0, 0, 0], [("yarn", [-6.5, 8, -2], [3, 3, 3])]),
    *frames("m", "frame", [1.5, 9, 3], "x", 22.5, [
        ("spoke", [1, 3, 2.5], [1, 12, 1]),
        ("spoke", [1.05, 3, 2.5], [1, 12, 1], rot("x", 90, [1.5, 9, 3])),
        # Eight boards end to end, a round rim that clears the base; every other one a hair wider, so
        # their ends do not flicker where they meet.
        *[("rim", [0.9 - k % 2 * 0.05, 14.3, 0.4], [1.2 + k % 2 * 0.1, 1, 5.2], rot("x", 45 * k, [1.5, 9, 3]))
          for k in range(8)],
    ]),
]

# --- 動力織布機 powered loom: a wooden frame, warp threads, the beater swinging ----------------------

POWERED_LOOM = [
    ("loom", None, [0, 0, 0], [
        ("post", [-8, 0, -6], [2, 14, 2]),
        ("post", [6, 0, -6], [2, 14, 2]),
        ("post", [-8, 0, 4], [2, 10, 2]),
        ("post", [6, 0, 4], [2, 10, 2]),
        ("beam", [-8, 12, -6], [16, 2, 2]),
        ("beam", [-8, 8, 4], [16, 2, 2]),
        ("threads", [-6, 9, -5], [12, 0.5, 10]),
        ("hub", [7.5, 6, -1], [1, 2, 2]),
    ]),
    ("busy", "loom", [0, 0, 0], [("cloth", [-5, 9.5, 1], [10, 0.5, 3])]),
    *[(f"m_{n}", "loom", [0, 0, 0], [("beater", [-6, 9, -3 + (3 - abs(2 - n) * 1.5)], [12, 4, 1])]) for n in range(4)],
]

# --- 鞣製槽 tanning vat: an iron-hooped wooden vat of tanning liquor, a paddle turning in it ---------

TANNING_VAT = [
    ("vat", None, [0, 0, 0], [
        ("staves", [-7, 0, -7], [14, 12, 1]),
        ("staves", [-7, 0, 6], [14, 12, 1]),
        ("staves", [-7, 0, -6], [1, 12, 12]),
        ("staves", [6, 0, -6], [1, 12, 12]),
        ("liquor", [-6, 1, -6], [12, 9, 12]),
        ("beam", [-8, 13, -1], [16, 2, 2]),
    ]),
    ("busy", "vat", [0, 0, 0], [("hide", [-5, 10, -5], [4, 0.5, 6]), ("hide", [1, 10, -1], [4, 0.5, 5])]),
    # The board looks the same every half turn; its top stands just clear of the liquor.
    *frames("m", "vat", [0, 12, 0], "y", 45, [
        ("paddle", [-0.5, 7, -0.5], [1, 7, 1]),
        ("paddle", [-4, 8.2, -0.5], [8, 2, 1]),
    ]),
]

# --- 剪毛站 shearing station: a low deck with rails, the clipper arm sweeping over it --------------

SHEARING_STATION = [
    ("deck", None, [0, 0, 0], [
        ("deck", [-8, 0, -8], [16, 3, 16]),
        ("rail", [-8, 3, -8], [1, 8, 1]),
        ("rail", [7, 3, -8], [1, 8, 1]),
        ("rail", [-8, 3, 7], [1, 8, 1]),
        ("rail", [7, 3, 7], [1, 8, 1]),
        ("bar", [-8, 10, -8], [16, 1, 1]),
        ("bar", [-8, 10, 7], [16, 1, 1]),
        ("hub", [-1, 11, -8], [2, 2, 2]),
    ]),
    # The arm sweeps to one side, back, and to the other.
    *[(f"m_{n}", "deck", [0, 11, -7], [
        ("arm", [-0.5, 5, -7.5], [1, 6, 1], rot("z", a, [0, 11, -7])),
        ("clipper", [-1.5, 4, -8], [3, 1, 2], rot("z", a, [0, 11, -7])),
    ]) for n, a in enumerate((0, 25, 0, -25))],
]

PAINT = {
    "powered_spinning_wheel": {"base": base_plate, "post": wood(WOOD_DK), "spindle": steel, "yarn": yarn,
                               "spoke": wood(WOOD), "rim": wood(WOOD_DK)},
    "powered_loom": {"post": wood(WOOD_DK), "beam": wood(WOOD), "threads": threads, "hub": hub, "cloth": cloth,
                     "beater": wood(WOOD_LT)},
    "tanning_vat": {"staves": staves, "liquor": liquor, "beam": wood(WOOD_DK), "hide": hide, "paddle": wood(WOOD)},
    "shearing_station": {"deck": deck, "rail": wood(WOOD_DK), "bar": wood(WOOD), "hub": hub, "arm": steel,
                         "clipper": brass},
}

BLOCKS = {
    "powered_spinning_wheel": POWERED_SPINNING_WHEEL,
    "powered_loom": POWERED_LOOM,
    "tanning_vat": TANNING_VAT,
    "shearing_station": SHEARING_STATION,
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
