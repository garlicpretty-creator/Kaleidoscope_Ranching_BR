"""16x16 item icons drawn from a few templates.

Each item id maps to a template plus colours. Quality tiers get a small star:
silver for fine, gold for superb. Fertilized eggs get a small pink heart.
"""

from __future__ import annotations

from PIL import Image

OUTLINE = (40, 30, 28, 255)


class Canvas:
    def __init__(self):
        self.image = Image.new("RGBA", (16, 16), (0, 0, 0, 0))

    def put(self, x, y, color):
        if 0 <= x < 16 and 0 <= y < 16:
            self.image.putpixel((x, y), tuple(color[:3]) + (color[3] if len(color) == 4 else 255,))

    def get(self, x, y):
        return self.image.getpixel((x, y))

    def fill(self, mask, color, shade=True):
        """Fills mask cells; darkens the bottom-right edge and lightens the top-left for volume."""
        for (x, y) in mask:
            c = color
            if shade:
                if (x + 1, y) not in mask or (x, y + 1) not in mask:
                    c = darken(color, 0.78)
                elif (x - 1, y) not in mask or (x, y - 1) not in mask:
                    c = lighten(color, 1.12)
            self.put(x, y, c)

    def outline(self):
        """Adds a dark outline around every opaque area."""
        filled = {(x, y) for x in range(16) for y in range(16) if self.get(x, y)[3] > 0}
        for (x, y) in filled:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                n = (x + dx, y + dy)
                if 0 <= n[0] < 16 and 0 <= n[1] < 16 and n not in filled:
                    self.put(*n, OUTLINE)


def darken(color, f):
    return tuple(max(0, min(255, round(c * f))) for c in color[:3])


def lighten(color, f):
    return tuple(max(0, min(255, round(c * f))) for c in color[:3])


def ellipse(cx, cy, rx, ry):
    return {(x, y) for x in range(16) for y in range(16) if ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1}


def rect(x0, y0, x1, y1):
    return {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}


# --- Templates ----------------------------------------------------------------

def bottle(c, liquid, cork=(150, 110, 70)):
    glass = (210, 230, 236)
    c.fill(rect(6, 2, 9, 3), cork, shade=False)
    c.fill(rect(6, 4, 9, 5), glass)
    body = ellipse(8, 10.5, 4.6, 4.6)
    c.fill(body, glass)
    c.fill({p for p in body if p[1] >= 8}, liquid)
    c.put(5, 8, (255, 255, 255))


def jar(c, content, lid=(140, 100, 60)):
    c.fill(rect(4, 3, 11, 4), lid, shade=False)
    c.fill(rect(4, 5, 11, 13), (214, 230, 234))
    c.fill(rect(5, 7, 10, 12), content)


def egg(c, color, speckle=None):
    shape = ellipse(8, 9, 4.2, 5.4)
    c.fill(shape, color)
    if speckle:
        for (x, y) in shape:
            if (x * 7 + y * 13) % 9 == 0:
                c.put(x, y, speckle)
    c.put(6, 6, lighten(color, 1.2))


def carcass(c, color, fat, big):
    c.fill(rect(7, 0, 8, 2), (120, 120, 126), shade=False)  # hook
    shape = ellipse(8, 9, 5.5 if big else 4, 6.5 if big else 5)
    c.fill(shape, color)
    for (x, y) in shape:
        if y % 3 == 0 and abs(x - 8) <= (3 if big else 2):
            c.put(x, y, fat)  # ribs


def meat(c, color, fat=(240, 220, 210), bone=False):
    shape = ellipse(8, 8.5, 5.5, 4.5)
    c.fill(shape, color)
    for (x, y) in shape:
        if (x - y) % 5 == 0:
            c.put(x, y, fat)
    if bone:
        c.fill(rect(12, 6, 14, 8), (236, 230, 214))


def drumstick(c, color):
    c.fill(ellipse(7, 7, 4.5, 4.5), color)
    c.fill({(x, y) for x in range(9, 14) for y in range(9, 14) if abs((x - 9) - (y - 9)) <= 1}, (236, 230, 214))
    c.fill(rect(12, 12, 14, 14), (236, 230, 214))


def bone(c, color=(236, 230, 214)):
    c.fill({(x, y) for x in range(3, 13) for y in range(3, 13) if abs(x - y) <= 1}, color)
    for cx, cy in ((3, 3), (12, 12)):
        c.fill(ellipse(cx + .5, cy + .5, 1.8, 1.8), color)


def sheet(c, color, spots=None):
    shape = {(x, y) for x in range(3, 14) for y in range(4, 13) if not ((x in (3, 13)) and (y in (4, 12)))}
    c.fill(shape, color)
    if spots:
        for (x, y) in shape:
            if (x * 3 + y * 5) % 7 == 0:
                c.put(x, y, spots)


def blob(c, color, rx=5, ry=4):
    c.fill(ellipse(8, 9, rx, ry), color)


def block(c, color, top=None):
    c.fill(rect(3, 6, 12, 12), color)
    c.fill(rect(3, 4, 12, 5), top or lighten(color, 1.15), shade=False)


def wheel(c, color, rind):
    c.fill(ellipse(8, 8.5, 6, 5), rind)
    c.fill(ellipse(8, 8.5, 4.6, 3.6), color)


def wedge(c, color):
    c.fill({(x, y) for x in range(3, 14) for y in range(5, 13) if y >= 13 - (x - 2)}, color)
    c.put(8, 10, darken(color, 0.8))
    c.put(10, 11, darken(color, 0.8))


def horn(c, color):
    pts = [(3, 12), (4, 11), (5, 10), (6, 9), (7, 8), (8, 7), (9, 6), (10, 5), (11, 4), (12, 4), (13, 5)]
    for i, (x, y) in enumerate(pts):
        w = 2 if i < 6 else 1
        for dx in range(w):
            for dy in range(w):
                c.put(x + dx, y + dy, color if i % 3 else darken(color, 0.85))


def fluff(c, color):
    for cx, cy in ((6, 9), (10, 8), (8, 6), (9, 11)):
        c.fill(ellipse(cx, cy, 3, 2.6), color)


def pile(c, color):
    c.fill({(x, y) for x in range(2, 14) for y in range(6, 14) if y >= 13 - min(x - 2, 13 - x) * 1.4}, color)


def sausage(c, color, links=2):
    """Plump links on a diagonal, tied between."""
    centres = [(5, 11), (8, 8), (11, 5)][:links] if links < 3 else [(4.5, 11.5), (8, 8), (11.5, 4.5)]
    for cx, cy in centres:
        c.fill({(x, y) for x in range(16) for y in range(16) if abs((x + .5 - cx) + (y + .5 - cy)) <= 3.2 and abs((x + .5 - cx) - (y + .5 - cy)) <= 2.2}, color)
    for cx, cy in centres[:-1]:
        c.put(int(cx + 1.5), int(cy - 1.5), darken(color, 0.6))


def coil(c, color):
    """A loop of intestine or casing."""
    ring = ellipse(8, 8.5, 5.5, 4.5) - ellipse(8, 8.5, 3, 2.2)
    c.fill(ring, color)
    for (x, y) in ring:
        if (x + y) % 4 == 0:
            c.put(x, y, darken(color, 0.86))


def tripe(c, color):
    shape = ellipse(8, 8.5, 5.5, 4.5)
    c.fill(shape, color)
    for (x, y) in shape:
        if x % 2 == 0 and y % 2 == 0:
            c.put(x, y, darken(color, 0.82))


def sack(c, color, tie=(150, 110, 70)):
    c.fill(ellipse(8, 10, 5.5, 4.5), color)
    c.fill(rect(6, 3, 9, 5), color)
    c.fill(rect(6, 5, 9, 5), tie, shade=False)


def bundle(c, color):
    for x in range(4, 13):
        for y in range(2, 15):
            if (x + y) % 2 == 0 or y in (7, 8):
                c.put(x, y, color if y not in (7, 8) else (150, 110, 70))


def sprig(c, leaf, flower):
    for y in range(4, 15):
        c.put(8, y, (70, 120, 50))
    for (x, y) in ((6, 9), (7, 10), (10, 8), (9, 9), (6, 12), (7, 12)):
        c.put(x, y, leaf)
    c.fill(ellipse(8, 3.5, 2.2, 2.2), flower)


def seeds(c, color):
    for (x, y) in ((5, 6), (9, 5), (7, 9), (11, 9), (5, 11), (9, 12), (12, 6)):
        c.put(x, y, color)
        c.put(x + 1, y, darken(color, 0.8))


def cookie(c, color, chip):
    shape = ellipse(8, 8.5, 5.5, 5)
    c.fill(shape, color)
    for (x, y) in ((6, 7), (10, 8), (8, 11), (7, 10)):
        c.put(x, y, chip)


def pail(c):
    metal = (176, 182, 190)
    c.fill({(x, y) for x in range(3, 14) for y in range(6, 14) if 3 + (y - 6) // 3 <= x <= 12 - (y - 6) // 3}, metal)
    for x in range(4, 12):
        c.put(x, int(3 + abs(x - 7.5) // 2), (90, 90, 96))
    c.fill(rect(4, 6, 11, 6), (236, 236, 228), shade=False)  # milk line


def brush(c):
    c.fill(rect(3, 4, 12, 7), (150, 104, 62))
    for x in range(3, 13):
        for y in range(8, 12):
            if x % 2 == 0:
                c.put(x, y, (226, 210, 180))


def bell(c):
    c.fill({(x, y) for x in range(3, 13) for y in range(4, 13) if abs(x - 7.5) <= 2 + (y - 4) * 0.45}, (210, 170, 60))
    c.fill(rect(7, 2, 8, 3), (90, 70, 40), shade=False)
    c.put(8, 13, (90, 70, 40))


def notebook(c):
    c.fill(rect(3, 2, 12, 13), (120, 82, 50))
    c.fill(rect(5, 4, 12, 12), (236, 228, 206), shade=False)
    for y in (6, 8, 10):
        for x in range(6, 12):
            c.put(x, y, (160, 150, 130))


def tag(c):
    c.fill({(x, y) for x in range(3, 13) for y in range(4, 13) if y >= 4 + abs(x - 7.5) - 3}, (238, 206, 52))
    c.put(8, 7, (60, 50, 30))


def nursing(c):
    c.fill(ellipse(8, 3, 1.6, 2), (226, 160, 120))
    c.fill(rect(6, 4, 9, 5), (120, 170, 210), shade=False)
    c.fill(rect(5, 6, 10, 13), (214, 230, 236))
    c.fill(rect(6, 8, 9, 12), (246, 244, 236))


def fork(c):
    for y in range(6, 15):
        c.put(8, y, (140, 100, 60))
    for x in (5, 8, 11):
        for y in range(1, 6):
            c.put(x, y, (170, 176, 184))
    c.fill(rect(5, 5, 11, 5), (170, 176, 184), shade=False)


def crate(c):
    # A small wooden crate with iron bars on the front (placeholder until the RetroDiffusion icon).
    wood, dark, iron = (170, 120, 70), (110, 74, 40), (150, 154, 160)
    c.fill(rect(2, 4, 13, 13), wood)
    for x in (2, 13):
        c.fill(rect(x, 4, x, 13), dark, shade=False)
    for y in (4, 13):
        c.fill(rect(2, y, 13, y), dark, shade=False)
    for x in (5, 8, 11):
        c.fill(rect(x, 6, x, 11), iron, shade=False)


def mark_star(c, color):
    for (x, y) in ((13, 0), (12, 1), (13, 1), (14, 1), (13, 2)):
        c.put(x, y, color)


def mark_heart(c):
    for (x, y) in ((12, 1), (14, 1), (11, 2), (12, 2), (13, 2), (14, 2), (15, 2), (12, 3), (13, 3), (14, 3), (13, 4)):
        c.put(x, y, (232, 92, 120))


# --- Item table ---------------------------------------------------------------

MILK = {"cow_milk": (246, 244, 236), "goat_milk": (250, 248, 240), "buffalo_milk": (244, 240, 226), "yak_milk": (240, 230, 206)}
EGG = {"egg": ((232, 214, 182), None), "duck_egg": ((206, 228, 216), None), "goose_egg": ((246, 244, 236), (210, 206, 196)),
       "quail_egg": ((226, 214, 190), (96, 74, 54)), "turkey_egg": ((232, 214, 186), (170, 130, 100))}
CARCASS = {
    "cow": ((170, 60, 56), True), "sheep": ((176, 76, 70), True), "goat": ((168, 72, 66), True), "pig": ((236, 160, 150), True),
    "chicken": ((244, 214, 190), False), "rabbit": ((196, 96, 90), False), "duck": ((236, 200, 176), False),
    "goose": ((240, 214, 190), False), "buffalo": ((150, 52, 50), True), "yak": ((150, 56, 52), True),
    "quail": ((236, 196, 170), False), "turkey": ((238, 206, 180), False), "alpaca": ((170, 62, 58), True),
}
RAW = (196, 70, 64)
COOKED = (140, 88, 54)


# Placeholder dish icons (M5), filled in by tools/gen_m3_art.py from data/dishes.js.
DISH_LOOKS = {}


def dish(c, shape, color):
    if shape == "bottle":
        bottle(c, color)
        return
    if shape == "plate":
        c.fill(ellipse(7.5, 11, 7, 2.5), (236, 236, 232))
        c.fill(ellipse(7.5, 9, 4.5, 2.5), color)
        return
    # bowl: rim of food over a wooden bowl
    c.fill(ellipse(7.5, 8, 6.5, 2.2), color)
    c.fill(rect(2, 9, 13, 11), (150, 104, 60))
    c.fill(rect(4, 12, 11, 13), (120, 82, 46))


def draw(item_id):
    c = Canvas()
    if item_id in DISH_LOOKS:
        dish(c, *DISH_LOOKS[item_id])
        c.outline()
        return c.image
    tier = None
    base = item_id
    for suffix in ("_fine", "_superb"):
        if item_id.endswith(suffix):
            tier, base = suffix[1:], item_id[: -len(suffix)]

    if base in MILK:
        bottle(c, MILK[base])
    elif base in EGG:
        egg(c, *EGG[base])
    elif base.startswith("fertilized_"):
        species = base.split("_")[1]
        egg(c, *EGG["egg" if species == "chicken" else f"{species}_egg"])
    elif base.endswith("_carcass"):
        color, big = CARCASS[base[: -len("_carcass")]]
        carcass(c, color, (240, 226, 214), big)
    elif base.startswith("cooked_"):
        meat(c, COOKED, (196, 150, 110))
    elif base.endswith("_meat"):
        meat(c, RAW)
    elif base == "whole_turkey":
        # 1.1 追加: a plucked bird, ready for the oven
        blob(c, (240, 206, 180), 6, 5)
    elif base == "turkey_breast":
        meat(c, (236, 186, 166))
    elif base in ("chicken_leg", "duck_leg", "goose_leg", "rabbit_leg", "lamb_leg", "turkey_leg"):
        drumstick(c, (232, 170, 150) if base != "lamb_leg" else RAW)
    elif base == "chicken_wing":
        drumstick(c, (240, 196, 170))
    elif base in ("beef_brisket", "beef_shank", "beef_sirloin", "lamb_chop"):
        meat(c, RAW, bone=base in ("lamb_chop", "beef_shank"))
    elif base == "pork_belly":
        meat(c, (232, 150, 140), fat=(250, 236, 226))
    elif base == "pork_ribs":
        meat(c, (226, 130, 120), bone=True)
    elif base == "pork_trotter":
        blob(c, (236, 170, 160), 4, 5)
    elif base in ("large_bone", "chicken_frame"):
        bone(c)
    elif base == "alpaca_hide":
        sheet(c, (196, 160, 120), (226, 214, 190))
    elif base in ("raw_hide", "pig_skin"):
        sheet(c, (186, 130, 100) if base == "raw_hide" else (238, 176, 166))
    elif base == "sheep_skin":
        sheet(c, (236, 232, 222), (210, 204, 194))
    elif base in ("beef_tallow", "mutton_tallow", "pork_fat"):
        blob(c, (246, 238, 220))
    elif base == "lard":
        jar(c, (250, 246, 236))
    elif base in ("cattle_horn", "billy_goat_horn"):
        horn(c, (220, 206, 176))
    elif base in ("down", "yak_hair", "pig_bristle", "alpaca_wool"):
        fluff(c, {"down": (248, 248, 244), "yak_hair": (70, 56, 46), "pig_bristle": (196, 160, 140), "alpaca_wool": (232, 220, 196)}[base])
    elif base in ("manure", "dried_yak_dung"):
        pile(c, (98, 72, 44) if base == "manure" else (150, 124, 88))
    elif base == "food_waste":
        pile(c, (128, 108, 64))
    elif base == "fertilizer":
        sack(c, (120, 150, 80))
    elif base == "butter":
        block(c, (246, 222, 110))
    elif base in ("cream", "yogurt"):
        jar(c, (252, 250, 242))
    elif base == "ghee":
        jar(c, (238, 196, 90))
    elif base == "whey":
        bottle(c, (232, 236, 200))
    elif base == "fresh_cheese":
        block(c, (250, 246, 228))
    elif base == "aged_cheese_wheel":
        wheel(c, (240, 200, 90), (200, 150, 60))
    elif base == "cheese_slice":
        wedge(c, (242, 204, 96))
    elif base == "salted_duck_egg":
        egg(c, (226, 236, 228), (250, 250, 250))
    elif base == "century_egg":
        egg(c, (70, 60, 40), (120, 100, 60))
    elif base == "alfalfa":
        sprig(c, (90, 150, 60), (160, 120, 210))
    elif base == "alfalfa_seeds":
        seeds(c, (170, 150, 80))
    elif base == "forage":
        bundle(c, (150, 180, 80))
    elif base == "mixed_feed":
        sack(c, (200, 176, 120))
    elif base == "premium_feed":
        sack(c, (230, 190, 70))
    elif base == "swill":
        jar(c, (130, 110, 70))
    elif base.endswith("_treat"):
        cookie(c, (210, 160, 100), (120, 80, 50))
    elif base == "milking_pail":
        pail(c)
    elif base == "brush":
        brush(c)
    elif base == "cowbell":
        bell(c)
    elif base == "animal_crate":
        crate(c)
    elif base == "ranch_notebook":
        notebook(c)
    elif base == "ear_tag":
        tag(c)
    elif base == "nursing_bottle":
        nursing(c)
    elif base == "feed_bag":
        sack(c, (170, 130, 80))
    elif base == "pitchfork":
        fork(c)
    # --- 1.1 肉類線與內臟線 ---
    elif base in ("pork_mince", "beef_mince", "mutton_mince"):
        pile(c, {"pork_mince": (232, 150, 140), "beef_mince": (196, 82, 76), "mutton_mince": (190, 96, 88)}[base])
    elif base == "raw_sausage":
        sausage(c, (226, 132, 120))
    elif base == "cured_sausage":
        sausage(c, (150, 50, 40), links=3)
    elif base == "cured_pork_belly":
        meat(c, (150, 70, 50), fat=(236, 210, 170))
    elif base == "cured_duck_leg":
        drumstick(c, (150, 80, 46))
    elif base == "beef_jerky":
        sheet(c, (110, 50, 34), (80, 36, 24))
    elif base == "pork_liver":
        blob(c, (120, 46, 40), 5.5, 3.8)
    elif base == "goose_liver":
        blob(c, (226, 188, 150), 5.5, 4)
    elif base == "chicken_gizzard":
        blob(c, (150, 70, 60), 4, 3.5)
    elif base == "duck_blood":
        block(c, (110, 30, 30))
    elif base in ("pig_intestine", "cleaned_intestine"):
        coil(c, (230, 170, 160) if base == "pig_intestine" else (240, 214, 200))
    elif base == "sausage_casing":
        coil(c, (244, 236, 220))
    elif base in ("beef_tripe", "cleaned_tripe"):
        tripe(c, (200, 180, 150) if base == "beef_tripe" else (236, 228, 210))
    elif base == "foie_gras_pate":
        jar(c, (220, 180, 140))
    # --- 1.1 蛋奶線與起司線 ---
    elif base == "skim_milk":
        bottle(c, (232, 238, 244))
    elif base.endswith("_ice_cream"):
        cone = {"vanilla_ice_cream": (250, 244, 220), "berry_ice_cream": (236, 150, 180), "chocolate_ice_cream": (120, 76, 50)}[base]
        c.fill(ellipse(8, 6, 4.5, 3.8), cone)
        c.fill({(x, y) for x in range(4, 13) for y in range(8, 15) if abs(x + .5 - 8) <= (15 - y) * 0.6}, (214, 160, 90))
    elif base == "custard":
        jar(c, (250, 220, 120))
    elif base == "truffle":
        blob(c, (70, 52, 40), 4.5, 4)
    elif base in ("goat_cheese", "mozzarella", "chhurpi", "ricotta", "milk_tofu"):
        block(c, {"goat_cheese": (250, 250, 242), "mozzarella": (252, 250, 236), "chhurpi": (238, 228, 200),
                  "ricotta": (252, 252, 246), "milk_tofu": (246, 240, 220)}[base])
    elif base in ("aged_goat_cheese", "chhurpi_block"):
        block(c, (236, 220, 170) if base == "aged_goat_cheese" else (220, 200, 160))
    elif base == "vintage_cheese_wheel":
        wheel(c, (226, 176, 70), (150, 100, 40))
    elif base == "smoked_cheese_wheel":
        wheel(c, (220, 170, 90), (120, 70, 30))
    elif base == "vintage_cheese_slice":
        wedge(c, (226, 180, 76))
    elif base == "smoked_cheese_slice":
        wedge(c, (206, 150, 80))
    # --- 1.1 皮革線、絨毛線、布料線、孵化與飼料線 ---
    elif base == "oiled_leather":
        sheet(c, (130, 80, 46), (110, 66, 38))
    elif base == "leather_apron":
        c.fill(rect(5, 3, 10, 5), (130, 80, 46))
        c.fill(rect(3, 6, 12, 14), (130, 80, 46))
    elif base == "lasso":
        c.fill(ellipse(8, 7, 5, 4) - ellipse(8, 7, 3.5, 2.6), (150, 100, 60))
        c.fill(rect(7, 11, 8, 14), (150, 100, 60))
    elif base in ("goat_cashmere", "rabbit_fur"):
        fluff(c, (236, 228, 214) if base == "goat_cashmere" else (214, 200, 186))
    elif base in ("yarn", "fine_yarn"):
        c.fill(ellipse(8, 8.5, 5, 5), (232, 222, 206) if base == "yarn" else (246, 240, 232))
        for x in range(4, 13, 2):
            c.put(x, 8, (200, 188, 170))
    elif base == "feather_duster":
        fluff(c, (220, 220, 214))
        c.fill(rect(7, 10, 8, 15), (130, 90, 50))
    elif base in ("felt", "wool_cloth", "plush_cloth"):
        sheet(c, {"felt": (200, 190, 176), "wool_cloth": (220, 210, 190), "plush_cloth": (246, 244, 238)}[base])
    elif base == "wool_hat":
        c.fill(ellipse(8, 9, 5.5, 4.5), (180, 60, 50))
        c.fill(rect(2, 11, 13, 12), (240, 236, 226))
    elif base == "wool_scarf":
        c.fill(rect(3, 4, 12, 6), (60, 110, 170))
        c.fill(rect(9, 6, 11, 14), (60, 110, 170))
    elif base == "egg_candler":
        c.fill(rect(6, 9, 9, 14), (150, 156, 164))
        c.fill(ellipse(7.5, 6, 3, 3.5), (250, 220, 120))
    elif base == "eggshell":
        egg(c, (236, 224, 200), (250, 246, 236))
    elif base == "calcium_powder":
        pile(c, (244, 244, 238))
    elif base == "calcium_feed":
        sack(c, (220, 220, 200))
    elif base == "silage":
        bundle(c, (150, 160, 70))
    # --- 1.1 役用與牧場管理 ---
    elif base == "harness":
        c.fill(ellipse(8, 8, 5.5, 5) - ellipse(8, 8, 3.5, 3), (120, 74, 42))
        c.fill(rect(7, 2, 8, 4), (160, 164, 170))
    elif base == "plough":
        c.fill(rect(2, 4, 11, 5), (140, 100, 60))
        c.fill({(x, y) for x in range(9, 15) for y in range(6, 14) if x - 9 >= (y - 6) * 0.4}, (160, 164, 170))
    elif base == "animal_blanket":
        sheet(c, (190, 60, 50), (240, 200, 80))
    elif base == "leather_gloves":
        c.fill(rect(4, 6, 10, 13), (130, 80, 46))
        c.fill(rect(4, 2, 5, 6), (130, 80, 46))
        c.fill(rect(7, 2, 8, 6), (130, 80, 46))
        c.fill(rect(10, 4, 11, 7), (130, 80, 46))
    elif base == "herding_horn":
        horn(c, (220, 206, 176))
    # --- 1.1 健康與系列整合 ---
    elif base == "vet_medicine":
        bottle(c, (120, 190, 110))
    elif base == "soap":
        block(c, (236, 226, 190))
    elif base == "cream_cocoa":
        bottle(c, (150, 100, 70))
    elif base == "yogurt_berry_drink":
        bottle(c, (232, 150, 180))
    # --- 1.1 馱袋與奶酒 ---
    elif base == "pack_bag":
        sack(c, (130, 80, 46), (190, 160, 90))
    elif base == "pasture_seed":
        # 1.1 追加: a small seed pouch with green and tan seeds spilling out
        sack(c, (176, 150, 104), (120, 170, 80))
    elif base in ("fresh_milk_bucket", "yak_milk_bucket"):
        c.fill({(x, y) for x in range(3, 13) for y in range(6, 14) if x - 3 >= (y - 6) // 4 and 12 - x >= (y - 6) // 4}, (168, 172, 178))
        c.fill(rect(4, 6, 11, 7), (250, 248, 240) if base == "fresh_milk_bucket" else (244, 226, 170))
        c.fill({(x, 3) for x in range(5, 11)} | {(4, 4), (11, 4), (4, 5), (11, 5)}, (120, 124, 130))
    elif base in ("horn_cup", "milk_wine", "yak_milk_wine"):
        c.fill({(x, y) for x in range(5, 12) for y in range(4, 13) if abs(x - 8) <= 3 - (y - 4) // 3}, (220, 206, 176))
        c.fill(rect(7, 12, 9, 13), (90, 70, 50))
        if base != "horn_cup":
            c.fill(rect(5, 4, 11, 5), (248, 244, 226) if base == "milk_wine" else (240, 216, 150))
    # 1.5 facilities: stand-ins until a RetroDiffusion icon is picked (tools/art/rd_icons.py).
    elif base == "scratching_post":
        c.fill(rect(4, 13, 12, 15), (104, 68, 40))
        c.fill(rect(6, 2, 10, 13), (150, 100, 60))
        c.fill(rect(5, 5, 11, 10), (196, 170, 120))
    elif base == "nursing_trough":
        c.fill(rect(2, 6, 14, 12), (150, 100, 60))
        c.fill(rect(3, 6, 13, 8), (244, 244, 238))
        c.fill(rect(4, 9, 6, 10), (220, 130, 130))
        c.fill(rect(10, 9, 12, 10), (220, 130, 130))
    elif base == "carcass_hook_rack":
        c.fill(rect(1, 2, 15, 4), (104, 68, 40))
        c.fill(rect(1, 4, 3, 15), (104, 68, 40))
        c.fill(rect(13, 4, 15, 15), (104, 68, 40))
        c.fill(rect(4, 5, 7, 12), (186, 70, 66))
        c.fill(rect(9, 5, 12, 9), (240, 206, 180))
    elif base == "milking_stall":
        c.fill(rect(1, 3, 3, 15), (104, 68, 40))
        c.fill(rect(13, 3, 15, 15), (104, 68, 40))
        c.fill(rect(3, 5, 13, 7), (150, 100, 60))
        c.fill(rect(6, 10, 10, 15), (176, 182, 188))
    # 1.2 M16 power blocks: stand-ins until a RetroDiffusion icon is picked.
    elif base == "shaft":
        c.fill({(x, y) for x in range(2, 15) for y in range(2, 15) if abs((x - y)) <= 1}, (150, 100, 60))
        c.fill({(x, x) for x in (4, 8, 12)}, (96, 96, 104))
    elif base == "gearbox":
        c.fill(rect(3, 3, 13, 13), (150, 100, 60))
        c.fill(rect(6, 1, 10, 3) | rect(6, 13, 10, 15) | rect(1, 6, 3, 10) | rect(13, 6, 15, 10), (196, 150, 60))
        c.fill(rect(6, 6, 10, 10), (112, 116, 124))
    elif base == "belt_pulley":
        c.fill({(x, y) for x in range(2, 15) for y in range(2, 15) if (x - 8) ** 2 + (y - 8) ** 2 <= 36}, (124, 76, 44))
        c.fill(rect(7, 7, 9, 9), (112, 116, 124))
    elif base == "drive_belt":
        c.fill({(x, y) for x in range(1, 16) for y in range(3, 14) if 16 <= (x - 8) ** 2 * 0.5 + (y - 8) ** 2 <= 30}, (124, 76, 44))
    elif base == "clutch":
        c.fill(rect(2, 7, 14, 11), (112, 116, 124))
        c.fill(rect(5, 6, 11, 12), (196, 150, 60))
        c.fill(rect(7, 1, 9, 6), (96, 96, 104))
        c.fill(rect(6, 1, 10, 3), (200, 50, 40))
    elif base == "water_wheel":
        c.fill({(x, y) for x in range(1, 16) for y in range(1, 16) if 30 <= (x - 8) ** 2 + (y - 8) ** 2 <= 49}, (150, 100, 60))
        c.fill({(8, y) for y in range(2, 15)} | {(x, 8) for x in range(2, 15)}, (104, 68, 40))
        c.fill(rect(1, 13, 16, 16), (64, 110, 200))
    elif base == "windmill":
        c.fill(rect(7, 8, 9, 16), (104, 68, 40))
        c.fill(rect(7, 1, 9, 8) | rect(2, 7, 8, 9) | rect(8, 7, 15, 9), (232, 224, 204))
    elif base == "steam_boiler":
        c.fill(rect(3, 4, 13, 11), (112, 116, 124))
        c.fill(rect(3, 11, 13, 15), (156, 78, 58))
        c.fill(rect(6, 12, 10, 14), (236, 120, 40))
        c.fill(rect(9, 1, 11, 4), (70, 72, 80))
    # 1.2 M17 dairy plant: stand-ins until a RetroDiffusion icon is picked.
    elif base in ("powered_churn", "powered_separator", "pasteurizer", "bottler", "spray_dryer", "freezer"):
        body = {"powered_churn": (150, 100, 60), "freezer": (236, 238, 240)}.get(base, (112, 116, 124))
        top = 2 if base == "spray_dryer" else 5
        c.fill(rect(4, top, 12, 13), body)
        c.fill(rect(2, 13, 14, 15), (70, 72, 80))
        c.fill(rect(6, top + 2, 10, top + 4), (246, 246, 240))
    elif base == "aging_cellar":
        c.fill(rect(2, 2, 14, 15), (104, 68, 40))
        c.fill(rect(3, 3, 13, 7) | rect(3, 9, 13, 14), (60, 40, 26))
        c.fill(rect(4, 5, 7, 7) | rect(9, 5, 12, 7) | rect(4, 12, 7, 14), (240, 200, 92))
    # 1.2 M18 meat and egg plant: stand-ins until a RetroDiffusion icon is picked.
    elif base in ("carcass_cutter", "powered_grinder", "sausage_filler", "egg_sorter"):
        body = {"egg_sorter": (82, 120, 84)}.get(base, (112, 116, 124))
        c.fill(rect(3, 4, 13, 13), body)
        c.fill(rect(2, 13, 14, 15), (70, 72, 80))
        mark = {"carcass_cutter": (232, 190, 40), "egg_sorter": (255, 196, 80)}.get(base, (196, 92, 96))
        c.fill(rect(6, 7, 10, 10), mark)
    elif base == "smokehouse":
        c.fill(rect(2, 4, 14, 6), (96, 70, 52))
        c.fill(rect(3, 6, 13, 12), (80, 60, 46))
        c.fill(rect(3, 12, 13, 15), (156, 78, 58))
        c.fill(rect(6, 13, 10, 14), (236, 120, 40))
        c.fill(rect(10, 1, 12, 4), (46, 44, 46))
    elif base == "egg_conveyor":
        c.fill(rect(1, 9, 15, 11), (60, 58, 60))
        c.fill(rect(1, 11, 15, 13), (104, 68, 40))
        c.fill(rect(4, 6, 7, 9) | rect(9, 6, 12, 9), (240, 228, 204))
    # 1.2 M19 feed plant and biogas: stand-ins until a RetroDiffusion icon is picked.
    elif base in ("powered_chaff_cutter", "pellet_mill", "biogas_engine"):
        body = {"powered_chaff_cutter": (104, 68, 40)}.get(base, (88, 108, 80))
        c.fill(rect(3, 4, 13, 13), body)
        c.fill(rect(2, 13, 14, 15), (70, 72, 80))
        mark = {"powered_chaff_cutter": (150, 176, 72), "pellet_mill": (186, 150, 92)}.get(base, (90, 150, 240))
        c.fill(rect(6, 7, 10, 10), mark)
    elif base == "feed_pipe":
        c.fill(rect(1, 6, 15, 10), (184, 115, 51))
        c.fill(rect(6, 5, 10, 11), (140, 82, 36))
    elif base == "manure_scraper":
        c.fill(rect(1, 12, 15, 14), (96, 96, 104))
        c.fill(rect(3, 7, 13, 12), (156, 156, 162))
    elif base == "biogas_digester":
        c.fill(rect(2, 8, 14, 15), (150, 80, 62))
        c.fill(rect(4, 4, 12, 8), (92, 112, 84))
    elif base == "sprinkler":
        c.fill(rect(7, 6, 9, 15), (200, 160, 60))
        c.fill(rect(3, 4, 13, 6), (200, 160, 60))
        c.fill({(2, 2), (13, 2), (4, 1), (11, 1)}, (140, 190, 240))
    elif base in ("mixed_feed_pellets", "concentrate_pellets", "calcium_pellets"):
        bag = (236, 232, 220) if base == "calcium_pellets" else (176, 150, 100)
        c.fill(rect(4, 5, 12, 15), bag)
        pel = {"mixed_feed_pellets": (150, 176, 72), "concentrate_pellets": (186, 150, 92)}.get(base, (240, 230, 200))
        c.fill({(x, y) for x in range(5, 11) for y in range(3, 6) if (x + y) % 2}, pel)
    # 1.2 M20 textile mill: stand-ins until a RetroDiffusion icon is picked.
    elif base in ("powered_spinning_wheel", "powered_loom", "tanning_vat", "shearing_station"):
        c.fill(rect(3, 5, 13, 13), (104, 68, 40))
        c.fill(rect(2, 13, 14, 15), (70, 72, 80))
        mark = {"powered_spinning_wheel": (236, 228, 210), "powered_loom": (196, 66, 60), "tanning_vat": (120, 74, 40)}.get(base, (240, 238, 232))
        c.fill(rect(5, 7, 11, 11), mark)
    # 1.2 M21 upkeep and the boiler gauge: stand-ins until a RetroDiffusion icon is picked.
    elif base == "machine_oil":
        c.fill(rect(6, 2, 10, 4), (140, 100, 60))
        c.fill(rect(5, 4, 11, 14), (230, 190, 70))
    elif base == "machine_brush":
        c.fill(rect(7, 8, 9, 15), (150, 100, 60))
        c.fill(rect(4, 2, 12, 8), (40, 36, 34))
    elif base == "pressure_gauge":
        c.fill(rect(3, 3, 13, 13), (230, 220, 196))
        c.fill(rect(5, 5, 11, 11), (240, 244, 246))
        c.fill({(8, 8), (9, 7), (10, 6)}, (200, 40, 40))
    elif base == "milk_crate":
        c.fill(rect(2, 8, 14, 14), (176, 124, 78))
        c.fill(rect(2, 10, 14, 11), (60, 120, 200))
        c.fill({(x, y) for x in (3, 6, 9, 12) for y in (5, 6, 7)}, (246, 246, 240))
        c.fill({(x, 4) for x in (3, 6, 9, 12)}, (60, 120, 200))
    elif base == "pasteurized_milk":
        c.fill(rect(6, 2, 9, 3), (60, 120, 200))
        c.fill(rect(5, 4, 10, 14), (246, 246, 240))
        c.fill(rect(5, 9, 10, 10), (60, 120, 200))
    elif base in ("milk_powder", "whey_powder"):
        c.fill(rect(3, 4, 12, 14), (214, 190, 140) if base == "milk_powder" else (190, 200, 150))
        c.fill(rect(4, 2, 11, 4), (160, 130, 90))
        c.fill(rect(5, 8, 10, 11), (244, 236, 214))
    elif base == "treadmill":
        c.fill(rect(1, 10, 15, 13), (150, 100, 60))
        c.fill(rect(1, 4, 3, 13) | rect(1, 4, 15, 5), (104, 68, 40))
        c.fill({(x, 11) for x in range(2, 15, 2)}, (176, 124, 78))
    else:
        raise KeyError(f"no icon template for {item_id}")

    c.outline()
    if tier == "fine":
        mark_star(c, (220, 226, 236))
    elif tier == "superb":
        mark_star(c, (250, 206, 60))
    if base.startswith("fertilized_"):
        mark_heart(c)
    return c.image
