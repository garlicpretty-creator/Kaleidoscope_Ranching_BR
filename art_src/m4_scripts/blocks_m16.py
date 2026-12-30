"""Hand-made models for the 1.2 power blocks (M16, packs/BP/scripts/systems/power.js): the shaft,
gearbox, belt pulley, clutch, water wheel, windmill, steam boiler and treadmill.
tools/gen_m3_art.py installs art/blocks/<id>.geo.json and .png; tools/gen_pbr.py gives each
texture its PBR set.

Turning parts are flip-books like the stations' (station_frames.py): custom blocks cannot play
animations, so each turning part is modelled in TURN_FRAMES positions, bones <part>_0..3, turned
by a quarter of its symmetry each frame, and the block's `turn` state shows one of them
(tools/gen_blocks.mjs). A square shaft turns 22.5 degrees a frame (90 degrees a cycle looks the
same), the eight-paddled water wheel and the eight-sided pulley and flywheel 11.25.

Bones the block files need (tools/gen_blocks.mjs):
  shaft         h_0..3 (lying along z), v_0..3 (standing: the `vertical` state)
  gearbox       g_0..3 (the crown gear on top)
  belt_pulley   p_0..3 (the wheel)
  clutch        c_0..3 (the coupling), lever_on / lever_off (the `engaged` state)
  water_wheel   w_0..3
  windmill      s_0..3 (the sails)
  steam_boiler  f_0..3 (the flywheel), fire (the `lit` state), gauge_0..4 (the needle)
  treadmill     t_0..3 (the slats sliding back, the rollers)

Fronts face north, the side the block turns toward the player who places it.

Run with: python art_src/m4_scripts/blocks_m16.py
(then python art_src/m4_scripts/bbmodel.py <id> to refresh the Blockbench files)
"""
import json
from pathlib import Path

from boxuv import Painter
from blocks_m4 import IRON, IRON_DK, WOOD, WOOD_DK, WOOD_LT, iron, mix, rope, wood

ROOT = Path(__file__).resolve().parents[2]
NS = "kaleidoscope_ranching"
FRAMES = 4

BRASS, BRASS_DK, BRASS_LT = (196, 150, 60), (140, 100, 36), (236, 200, 110)
STEEL, STEEL_DK, STEEL_LT = (112, 116, 124), (70, 72, 80), (168, 172, 180)
SOOT = (46, 44, 46)
FIRE, FIRE_LT = (236, 120, 40), (252, 214, 96)
SAIL, SAIL_DK = (232, 224, 204), (196, 184, 160)
LEATHER, LEATHER_DK = (124, 76, 44), (86, 52, 30)
BRICK, BRICK_DK = (156, 78, 58), (112, 52, 40)


def rnd(f, i, j, salt=0):
    return ((i * 73856093) ^ (j * 19349663) ^ ((sum(map(ord, f)) + salt) * 83492791)) % 100


def rot(axis, deg, pivot):
    """Extras for a cube turned `deg` degrees about `axis` through `pivot`."""
    r = [0, 0, 0]
    r["xyz".index(axis)] = deg
    return {"rotation": r, "pivot": pivot}


def frames(prefix, parent, pivot, axis, step, cubes):
    """TURN_FRAMES bones <prefix>_n, each holding `cubes` turned n*step degrees about `axis`."""
    bones = []
    for n in range(FRAMES):
        turned = []
        for c in cubes:
            name, o, s = c[:3]
            own = dict(c[3]) if len(c) > 3 else {}
            deg = n * step + (own.get("rotation", [0, 0, 0])["xyz".index(axis)])
            turned.append((name, o, s, rot(axis, deg, own.get("pivot", pivot))))
        bones.append((f"{prefix}_{n}", parent, pivot, turned))
    return bones


def spokes(name, count, axis, pivot, o, s):
    """`count` copies of one cube spaced evenly round `axis` (a wheel's paddles, a mill's sails)."""
    return [(name, o, s, rot(axis, k * 360 / count if k * 360 / count <= 180 else k * 360 / count - 360, pivot))
            for k in range(count)]


# --- geometry ------------------------------------------------------------------------

def autouv(bones, tw=64):
    """Box-UV places for every cube; cubes with the same name and size share one."""
    seen, x, y, row = {}, 0, 0, 0
    out = []
    for name, parent, pivot, cubes in bones:
        new = []
        for c in cubes:
            cname, o, s = c[:3]
            key = (cname, tuple(s))
            if key not in seen:
                w, h, d = [max(1, round(v)) for v in s]
                fw, fh = 2 * (w + d), d + h
                if x + fw > tw:
                    x, y, row = 0, y + row, 0
                seen[key] = [x, y]
                x += fw
                row = max(row, fh)
            new.append((cname, o, s, seen[key], *c[3:]))
        out.append((name, parent, pivot, new))
    th = 16
    while th < y + row:
        th *= 2
    return out, tw, th


def geo(bid, bones, tw, th):
    out = []
    for name, parent, pivot, cubes in bones:
        b = {"name": name, "pivot": pivot, "cubes": [
            {"origin": c[1], "size": c[2], "uv": c[3], **(dict(c[4]) if len(c) > 4 else {})} for c in cubes]}
        if parent:
            b["parent"] = parent
        out.append(b)
    return {"format_version": "1.12.0", "minecraft:geometry": [{
        "description": {"identifier": f"geometry.{NS}.{bid}", "texture_width": tw, "texture_height": th,
                        "visible_bounds_width": 3.0, "visible_bounds_height": 3.0, "visible_bounds_offset": [0, 1.0, 0]},
        "bones": out}]}


# --- paints --------------------------------------------------------------------------

def steel(f, i, j, w, h, fi):
    if f == "top":
        return STEEL_LT
    if f == "bottom":
        return STEEL_DK
    return STEEL_DK if (i == 0 or i == w - 1) else STEEL


def brass(f, i, j, w, h, fi):
    if f == "top" or (i + j) % 5 == 0:
        return BRASS_LT
    return BRASS_DK if j == h - 1 else BRASS


def axle(f, i, j, w, h, fi):
    """An oak shaft bound with iron hoops every few pixels, a line painted along it to show it turn."""
    if f in ("top", "bottom") and w <= 4 and h <= 4:
        return WOOD_LT if (i, j) != (1, 1) else WOOD_DK
    along = j if h > w else i
    if along % 5 == 0:
        return IRON_DK
    if (i == 1 and h > w) or (j == 1 and w > h):
        return mix(WOOD, (220, 60, 40), 0.55)  # the paint stripe
    return wood(WOOD)(f, i, j, w, h, fi)


def bearing(f, i, j, w, h, fi):
    """An iron-banded oak bearing block."""
    if f in ("top", "bottom"):
        return WOOD_LT
    if j in (0, h - 1):
        return IRON
    return wood(WOOD_DK)(f, i, j, w, h, fi)


def case(f, i, j, w, h, fi):
    """The gearbox case: oak panels in an iron frame, rivets at the corners."""
    edge = i in (0, w - 1) or j in (0, h - 1)
    if edge:
        return IRON_DK if (i in (0, w - 1) and j in (0, h - 1)) else IRON
    if (i in (1, w - 2)) and (j in (1, h - 2)):
        return (210, 210, 216)  # rivet
    return wood(WOOD)(f, i, j, w, h, fi)


def gear(f, i, j, w, h, fi):
    """A cast gear: brass teeth, a darker hub ring."""
    if f in ("top", "bottom"):
        cx, cy = (w - 1) / 2, (h - 1) / 2
        d = max(abs(i - cx), abs(j - cy))
        if d < 1.5:
            return STEEL_DK
        return BRASS_DK if d < 2.5 else BRASS_LT
    return BRASS


def tooth(f, i, j, w, h, fi):
    return BRASS_LT if f == "top" else BRASS_DK


def hub(f, i, j, w, h, fi):
    """A turned steel axle: lit along the top, dark below, one groove round the middle; its end is
    a rim round a dark socket."""
    if w == h and w >= 4:
        return STEEL_DK if 0 < i < w - 1 and 0 < j < h - 1 else STEEL_LT if j == 0 else STEEL
    if f in ("top", "bottom"):
        return STEEL_LT if f == "top" else STEEL_DK
    if j == h - 1 or (w > 2 and i == w // 2):
        return STEEL_DK
    return STEEL_LT if j == 0 else STEEL


def rim(f, i, j, w, h, fi):
    """The pulley's crowned rim: leather belt-worn face, iron sides."""
    if f in ("top", "bottom", "north", "south"):
        return LEATHER if (i + j) % 3 else LEATHER_DK
    return IRON_DK if j in (0, h - 1) else IRON


def flywheel(f, i, j, w, h, fi):
    """A cast flywheel: a bright worn rim, dark at the edge. No bars on its sides, which would jump
    as the turn starts over."""
    if f in ("east", "west"):
        return STEEL_DK if j in (0, h - 1) else STEEL
    return STEEL_LT


def stand(f, i, j, w, h, fi):
    if f == "top":
        return WOOD_LT
    return wood(WOOD_DK)(f, i, j, w, h, fi)


def lever(colour):
    def fn(f, i, j, w, h, fi):
        if f == "top" and (w, h) == (2, 2):
            return colour
        return IRON_DK if f in ("east", "west") else IRON
    return fn


def knob(colour):
    def fn(f, i, j, w, h, fi):
        return colour if (i + j) % 3 else mix(colour, (255, 255, 255), 0.35)
    return fn


def paddle(f, i, j, w, h, fi):
    """Weathered paddle boards, darker and mossy at the wet edge."""
    c = wood(WOOD)(f, i, j, w, h, fi)
    if rnd(f, i, j) < 12:
        return mix(c, (70, 110, 60), 0.5)
    return c


def sail(f, i, j, w, h, fi):
    """Canvas stretched on a lattice: the frame bars every few pixels."""
    if f in ("north", "south"):
        if i in (0, w - 1) or j % 4 == 0:
            return WOOD_DK
        return SAIL_DK if rnd(f, i, j) < 15 else SAIL
    return WOOD_DK


def boiler_shell(f, i, j, w, h, fi):
    """Riveted iron plates, soot toward the top."""
    if f == "top":
        return STEEL_DK if (i + j) % 4 else SOOT
    c = STEEL
    if j % 4 == 0:
        c = STEEL_DK  # the plate seams
    elif i % 3 == 1 and j % 4 == 1:
        c = STEEL_LT  # rivets
    if j < 2:
        c = mix(c, SOOT, 0.4)
    return c


def firebox(f, i, j, w, h, fi):
    """Brick firebox with an iron door on the front (north): its window dark until lit."""
    if f == "north" and 2 <= i <= w - 3 and 1 <= j <= h - 2:
        if 3 <= i <= w - 4 and 2 <= j <= h - 3:
            return SOOT
        return IRON_DK
    if f in ("top", "bottom"):
        return BRICK_DK
    # Brick courses: a mortar joint every other pixel along, offset on alternate rows.
    return BRICK_DK if (i + 2 * (j % 2)) % 4 == 0 else BRICK


def flame(f, i, j, w, h, fi):
    return FIRE_LT if (i + j) % 3 == 0 else FIRE


def chimney(f, i, j, w, h, fi):
    if f == "top":
        return SOOT
    return STEEL_DK if j < 2 else STEEL


def dial(f, i, j, w, h, fi):
    """The pressure gauge: a brass rim, a cream face, a red mark at the full end (the right)."""
    if f == "north":
        if (i, j) == (w - 1, h // 2):
            return (200, 40, 36)
        if i in (0, w - 1) or j in (0, h - 1):
            return BRASS
        return (240, 232, 210)
    return BRASS_DK


def needle(f, i, j, w, h, fi):
    return (30, 30, 34)


def frame(f, i, j, w, h, fi):
    return wood(WOOD_DK, rings=WOOD_LT)(f, i, j, w, h, fi)


def slat(f, i, j, w, h, fi):
    if f == "top":
        return WOOD_LT if j % 2 == 0 else WOOD
    return WOOD_DK


def roller(f, i, j, w, h, fi):
    if f in ("east", "west"):
        return IRON_DK if (i + j) % 2 else IRON
    return WOOD_DK if i % 3 == 0 else WOOD


def rail(f, i, j, w, h, fi):
    return wood(WOOD)(f, i, j, w, h, fi)


def bar(f, i, j, w, h, fi):
    return rope(f, i, j, w, h, fi) if i % 4 == 0 else wood(WOOD_LT)(f, i, j, w, h, fi)


# --- 傳動軸 shaft: a square oak axle lying along z, or standing --------------------------------

SHAFT = [
    ("shaft", None, [0, 0, 0], []),
    *frames("h", "shaft", [0, 8, 0], "z", 22.5, [("axle", [-2, 6, -8], [4, 4, 16])]),
    *frames("v", "shaft", [0, 8, 0], "y", 22.5, [("axle_v", [-2, 0, -2], [4, 16, 4])]),
]

# --- 齒輪箱 gearbox: an iron-framed oak case, hubs on every face, a crown gear turning on top ----

GEARBOX = [
    ("box", None, [0, 0, 0], [
        ("case", [-6, 2, -6], [12, 12, 12]),
        ("hub", [-2, 6, -8], [4, 4, 2]),
        ("hub", [-2, 6, 6], [4, 4, 2]),
        ("hub", [-8, 6, -2], [2, 4, 4]),
        ("hub", [6, 6, -2], [2, 4, 4]),
        ("hub_y", [-2, 0, -2], [4, 2, 4]),
    ]),
    *frames("g", "box", [0, 14, 0], "y", 22.5, [
        ("gear", [-4, 14, -4], [8, 1, 8]),
        ("tooth", [-1, 14, -6], [2, 1, 2]),
        ("tooth", [-1, 14, 4], [2, 1, 2]),
        ("tooth", [-6, 14, -1], [2, 1, 2]),
        ("tooth", [4, 14, -1], [2, 1, 2]),
        ("hub_y", [-2, 15, -2], [4, 1, 4]),
    ]),
]

# --- 皮帶輪 belt pulley: a wheel on an axle along x, in a two-cheeked stand -------------------

BELT_PULLEY = [
    ("stand", None, [0, 0, 0], [
        ("base", [-7, 0, -6], [14, 2, 12]),
        ("cheek", [-7, 2, -2], [2, 9, 4]),
        ("cheek", [5, 2, -2], [2, 9, 4]),
        ("hub", [-8, 7, -2], [16, 4, 4]),
    ]),
    # Four slabs make a round (eight-sided) wheel that clears the base and stays in its block; each
    # sits a hair further along the axle so their sides do not flicker. It looks the same every 45.
    *frames("p", "stand", [0, 9, 0], "x", 11.25, [
        ("rim", [-2 + k * 0.05, 2.5, -2.7], [4, 13, 5.4], rot("x", 45 * k, [0, 9, 0])) for k in range(4)
    ]),
]

# --- 離合器 clutch: two half shafts in a cast housing, a lever on top -------------------------

CLUTCH = [
    ("housing", None, [0, 0, 0], [
        ("bearing", [-6, 0, -6], [12, 3, 12]),
        ("bearing", [-5, 3, -3], [10, 8, 6]),
        ("hub", [-2, 6, -8], [4, 4, 3]),
        ("hub", [-2, 6, 5], [4, 4, 3]),
        ("hub", [-8, 6, -2], [3, 4, 4]),
        ("hub", [5, 6, -2], [3, 4, 4]),
    ]),
    *frames("c", "housing", [0, 8, 0], "z", 22.5, [("collar", [-3.5, 4.5, -4], [7, 7, 8])]),
    ("lever_on", "housing", [0, 11, 0], [("lever", [-0.5, 11, -0.5], [1, 5, 1], rot("x", 22.5, [0, 11, 0])),
                                         ("knob_on", [-1, 15.5, -2.5], [2, 2, 2])]),
    ("lever_off", "housing", [0, 11, 0], [("lever", [-0.5, 11, -0.5], [1, 5, 1], rot("x", -22.5, [0, 11, 0])),
                                          ("knob_off", [-1, 15.5, 0.5], [2, 2, 2])]),
]

# --- 水車 water wheel: eight paddles on a wheel turning about x, in a frame ---------------------

WHEEL_C = [0, 13, 0]
WATER_WHEEL = [
    ("frame", None, [0, 0, 0], [
        ("post", [-9, 0, -1.5], [2, 15, 3]),
        ("post", [7, 0, -1.5], [2, 15, 3]),
        ("hub", [-8, 11, -2], [16, 4, 4]),
    ]),
    *frames("w", "frame", WHEEL_C, "x", 11.25, [
        # Four beams right across, so all eight paddles hang on one (offset: they cross at the hub).
        *[("spoke", [-0.5 + k * 0.1, 1.5, -0.5], [1, 23, 1], rot("x", 45 * k, WHEEL_C)) for k in range(4)],
        *spokes("paddle", 8, "x", WHEEL_C, [-6, 1, -1], [12, 4, 2]),
    ]),
]

# --- 風車 windmill: four canvas sails on a hub at the front, a cap housing behind --------------

MILL_C = [0, 14, -5]
WINDMILL = [
    ("tower", None, [0, 0, 0], [
        ("frame", [-5, 0, -2], [2, 12, 2]),
        ("frame", [3, 0, -2], [2, 12, 2]),
        ("frame", [-5, 0, 4], [2, 12, 2]),
        ("frame", [3, 0, 4], [2, 12, 2]),
        ("cap", [-4, 11, -3], [8, 6, 9]),
        ("hub", [-1.5, 12.5, -6], [3, 3, 3]),
    ]),
    *frames("s", "tower", MILL_C, "z", 22.5, [
        # Two spars right across, one behind each pair of sails, clear of each other and the hub.
        ("stock", [-0.5, 1, -6.1], [1, 26, 1]),
        ("stock", [-0.5, 1, -6.2], [1, 26, 1], rot("z", 90, MILL_C)),
        *[("sail", [0.5, 15, -5.5], [4, 11, 0.5], rot("z", a, MILL_C)) for a in (0, 90, 180, -90)],
    ]),
]

# --- 蒸汽鍋爐 steam boiler: a riveted drum on a brick firebox, chimney, gauge, flywheel --------

STEAM_BOILER = [
    ("boiler", None, [0, 0, 0], [
        ("firebox", [-7, 0, -7], [14, 5, 14]),
        ("shell", [-6, 5, -6], [12, 9, 12]),
        ("shell_band", [-5, 14, -5], [10, 1, 10]),
        ("chimney", [1, 15, 1], [3, 8, 3]),
        ("dial", [-4, 10, -6.5], [3, 3, 0.5]),
        ("pipe", [-3, 13, -6.5], [1, 2, 1]),
        ("hub", [6, 7, -1], [2, 2, 2]),
    ]),
    ("fire", "boiler", [0, 0, 0], [("flame", [-3, 1, -7.25], [6, 3, 0.25])]),
    # The needle starts at the middle of the dial and sweeps from the viewer's left (-x) over the top.
    *[(f"gauge_{n}", "boiler", [-2.5, 11.5, -6.65],
       [("needle", [-3.9, 11.35, -6.8], [1.4, 0.3, 0.3], rot("z", 45 * n, [-2.5, 11.5, -6.65]))])
      for n in range(5)],
    # Round like the belt pulley's wheel.
    *frames("f", "boiler", [8, 8, 0], "x", 11.25, [
        ("fly", [8 + k * 0.05, 4, -1.65], [1, 8, 3.3], rot("x", 45 * k, [8, 8, 0])) for k in range(4)
    ]),
]

# --- 踏車 treadmill: a sloped slat belt between two rollers, side rails, a front bar ----------

TREADMILL = [
    ("mill", None, [0, 0, 0], [
        ("rail", [-8, 1, -8], [2, 3, 16]),
        ("rail", [6, 1, -8], [2, 3, 16]),
        ("leg", [-8, 0, -8], [2, 1, 2]),
        ("leg", [6, 0, -8], [2, 1, 2]),
        ("leg", [-8, 0, 6], [2, 1, 2]),
        ("leg", [6, 0, 6], [2, 1, 2]),
        ("upright", [-8, 4, -8], [2, 10, 2]),
        ("upright", [6, 4, -8], [2, 10, 2]),
        ("bar", [-7, 12, -8], [14, 2, 2]),
    ]),
    *[(f"t_{n}", "mill", [0, 2.5, 0], [
        ("roller", [-6, 1, -8], [12, 3, 3], rot("x", 22.5 * n, [0, 2.5, -6.5])),
        ("roller", [-6, 1, 5], [12, 3, 3], rot("x", 22.5 * n, [0, 2.5, 6.5])),
        *[("slat", [-6, 3, z], [12, 1, 2]) for z in range(-7 + n, 7, 4)],
    ]) for n in range(FRAMES)],
]

PAINT = {
    "shaft": {"axle": axle, "axle_v": axle},
    "gearbox": {"case": case, "hub": hub, "hub_y": hub, "gear": gear, "tooth": tooth},
    "belt_pulley": {"base": stand, "cheek": stand, "hub": hub, "rim": rim},
    "clutch": {"bearing": bearing, "hub": hub, "collar": brass, "lever": lever(IRON),
               "knob_on": knob((60, 170, 70)), "knob_off": knob((200, 50, 40))},
    "water_wheel": {"post": frame, "hub": hub, "spoke": axle, "paddle": paddle},
    "windmill": {"frame": frame, "cap": wood(WOOD), "hub": hub, "stock": axle, "sail": sail},
    "steam_boiler": {"firebox": firebox, "shell": boiler_shell, "shell_band": steel, "chimney": chimney,
                     "dial": dial, "pipe": brass, "hub": hub, "flame": flame, "needle": needle, "fly": flywheel},
    "treadmill": {"rail": rail, "leg": frame, "upright": frame, "bar": bar, "roller": roller, "slat": slat},
}

BLOCKS = {
    "shaft": SHAFT,
    "gearbox": GEARBOX,
    "belt_pulley": BELT_PULLEY,
    "clutch": CLUTCH,
    "water_wheel": WATER_WHEEL,
    "windmill": WINDMILL,
    "steam_boiler": STEAM_BOILER,
    "treadmill": TREADMILL,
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
