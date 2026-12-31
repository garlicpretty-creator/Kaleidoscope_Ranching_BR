#!/usr/bin/env python3
"""Generate every M2 block / item / recipe / loot / lang / texture file from one
definition table (企劃書 · 可維護性約定). Run from the repo root:

    python3 tools/m2/gen_content.py

Re-running overwrites generated files only.

Repo integration: pack files go to packs/BP and packs/RP. Files every
milestone shares (language files, texture atlases, blocks.json) are written
to tools/fragments/m2/ instead, and `node tools/gen_shared.mjs` merges all
fragments into the final files.
"""
import json, os, random
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
BP, RP = ROOT / "packs" / "BP", ROOT / "packs" / "RP"
SHARED = ROOT / "tools" / "fragments" / "m2"
NS = "kaleidoscope_ranching"
FMT = "1.21.90"
# minecraft:movable is out of its experiment from this block format on (validate.mjs checks it).
BLOCK_FMT = "1.21.100"

# --------------------------------------------------------------------------
# Names: (zh_TW, zh_CN, en_US)
# --------------------------------------------------------------------------
BLOCK_NAMES = {
    "trough": ("飼槽", "饲槽", "Feed Trough"),
    "water_trough": ("水槽", "水槽", "Water Trough"),
    "auto_feeder": ("自動餵食器", "自动喂食器", "Auto Feeder"),
    "auto_waterer": ("自動飲水器", "自动饮水器", "Auto Waterer"),
    "chaff_cutter": ("鍘草機", "铡草机", "Chaff Cutter"),
    "feed_mixer": ("飼料攪拌桶", "饲料搅拌桶", "Feed Mixer"),
    "salt_lick": ("鹽磚", "盐砖", "Salt Lick"),
    "compost_bin": ("堆肥槽", "堆肥槽", "Compost Bin"),
    "alfalfa_crop": ("苜蓿", "苜蓿", "Alfalfa"),
    "manure": ("糞便", "粪便", "Manure"),
}
ITEM_NAMES = {
    "alfalfa_seeds": ("苜蓿種子", "苜蓿种子", "Alfalfa Seeds"),
    "alfalfa": ("苜蓿", "苜蓿", "Alfalfa"),
    "forage": ("飼草", "饲草", "Chopped Forage"),
    "mixed_feed": ("混合飼料", "混合饲料", "Mixed Feed"),
    "concentrate_feed": ("精飼料", "精饲料", "Concentrate Feed"),
    "manure_item": ("糞便", "粪便", "Manure"),
    "fertilizer": ("肥料", "肥料", "Fertilizer"),
    "pig_bristle": ("豬鬃", "猪鬃", "Pig Bristle"),
    "brush": ("毛刷", "毛刷", "Grooming Brush"),
    "ranch_notebook": ("觀察手冊", "观察手册", "Observation Journal"),
    "ear_tag": ("耳標", "耳标", "Ear Tag"),
    "manure_fork": ("糞叉", "粪叉", "Manure Fork"),
    "feed_bag": ("飼料袋", "饲料袋", "Feed Bag"),
    "alfalfa_cake": ("苜蓿草餅", "苜蓿草饼", "Alfalfa Cake"),
    "grain_cake": ("穀物糕", "谷物糕", "Grain Cake"),
    "beet_sugar_cube": ("甜菜糖塊", "甜菜糖块", "Beet Sugar Cube"),
    "carrot_chips": ("胡蘿蔔脆片", "胡萝卜脆片", "Carrot Chips"),
}

UI = {
    "notebook.title": ("觀察手冊", "观察手册", "Observation Journal"),
    "notebook.rename": ("命名", "命名", "Rename"),
    "notebook.rename_label": ("名字", "名字", "Name"),
    "notebook.close": ("關閉", "关闭", "Close"),
    "info.name": ("名字：%s", "名字：%s", "Name: %s"),
    "info.unnamed": ("（未命名）", "（未命名）", "(unnamed)"),
    "info.species": ("種類：%s", "种类：%s", "Species: %s"),
    "info.gender": ("性別：%s", "性别：%s", "Sex: %s"),
    "gender.male": ("公", "公", "Male"),
    "gender.female": ("母", "母", "Female"),
    "info.hearts": ("好感度：%s", "好感度：%s", "Affection: %s"),
    "info.pregnant": ("懷孕中：約 %s 天後生產", "怀孕中：约 %s 天后生产", "Pregnant: due in about %s days"),
    "info.not_pregnant": ("未懷孕", "未怀孕", "Not pregnant"),
    "info.pregnant_na": ("懷孕：—", "怀孕：—", "Pregnancy: —"),
    "info.ear_tag": ("耳標：%s", "耳标：%s", "Ear tag: %s"),
    "info.sick": ("§c生病了：停產、不繁殖，用獸藥治療§r", "§c生病了：停产、不繁殖，用兽药治疗§r", "§cSick: no products, no breeding; cure with medicine§r"),
    "info.asleep": ("睡著了", "睡着了", "Asleep"),
    "info.none": ("無", "无", "None"),
    "info.needs": ("今日需求：", "今日需求：", "Today's needs:"),
    "need.fed": ("飼料", "饲料", "Feed"),
    "need.water": ("飲水", "饮水", "Water"),
    "need.groom": ("照料", "照料", "Care"),
    "need.clean": ("清潔", "清洁", "Clean"),
    # 1.1 追加 草場與放牧 (systems/pasture.js)
    "settings.pasture": ("放牧（草場界樁範圍內的草可以當飼料）", "放牧（草场界桩范围内的草可以当饲料）", "Grazing (grass around a pasture post counts as feed)"),
    "settings.block_fx": ("方塊動畫與粒子（工作台轉動、煙與熱氣）", "方块动画与粒子（工作台转动、烟与热气）", "Block animations and particles (moving stations, smoke and steam)"),
    "settings.maintenance": ("機器保養（機器要上油、清灰塵，否則變慢）", "机器保养（机器要上油、清灰尘，否则变慢）", "Machine upkeep (machines want oil and dusting, or they slow down)"),
    "observe.needs.grazed": ("今天在草場吃草。", "今天在草场吃草。", "Grazed on a pasture today."),
    "pasture.title": ("草場", "草场", "Pasture"),
    "pasture.grass": ("今天的草：%s 格，已吃掉 %s 格", "今天的草：%s 格，已吃掉 %s 格", "Today's grass: %s blocks, %s eaten"),
    "pasture.rested": ("§a休養過：今天在這裡吃飽的動物好感度多加一點。§r", "§a休养过：今天在这里吃饱的动物好感度多加一点。§r", "§aRested: animals that graze here today gain a little more affection.§r"),
    "pasture.not_rested": ("連續 2 天沒有動物吃草，草場就算休養過。", "连续 2 天没有动物吃草，草场就算休养过。", "Leave it ungrazed for two days to rest it."),
    "pasture.off": ("放牧已在設定中關閉。", "放牧已在设置中关闭。", "Grazing is turned off in the settings."),
    "roster.title": ("耳標名冊", "耳标名册", "Ear Tag Roster"),
    "roster.count": ("共 %s 隻掛上耳標的動物", "共 %s 只挂上耳标的动物", "%s tagged animals"),
    "roster.empty": ("還沒有掛上耳標的動物。", "还没有挂上耳标的动物。", "No tagged animals yet."),
    "roster.last_seen": ("最後位置：%s, %s, %s", "最后位置：%s, %s, %s", "Last seen: %s, %s, %s"),
    "settings.title": ("牧場設定", "牧场设定", "Ranch Settings"),
    "settings.clean_need": ("啟用「清潔」需求（糞便）", "启用“清洁”需求（粪便）", "Enable the Clean need (manure)"),
    "settings.sleep": ("動物作息（晚上睡覺）", "动物作息（晚上睡觉）", "Animal routine (sleep at night)"),
    "settings.disease": ("疾病（缺水、髒亂會生病）", "疾病（缺水、脏乱会生病）", "Illness (thirst and dirt make animals sick)"),
}

# --------------------------------------------------------------------------
# Geometry helpers (block units: x/z −8..8, y 0..16)
# --------------------------------------------------------------------------
def cube(origin, size, mat=None, faces_mat=None):
    ox, oy, oz = origin
    w, h, d = size
    def uv(u, v, su, sv):
        return {"uv": [u % 16, v % 16], "uv_size": [su, sv]}
    faces = {
        "north": uv(ox + 8, 16 - oy - h, w, h),
        "south": uv(ox + 8, 16 - oy - h, w, h),
        "east": uv(oz + 8, 16 - oy - h, d, h),
        "west": uv(oz + 8, 16 - oy - h, d, h),
        "up": uv(ox + 8, oz + 8, w, d),
        "down": uv(ox + 8, oz + 8, w, d),
    }
    for k, f in faces.items():
        m = (faces_mat or {}).get(k, mat)
        if m:
            f["material_instance"] = m
    return {"origin": list(origin), "size": list(size), "uv": faces}

def geo(name, bones):
    return {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {"identifier": f"geometry.{NS}.{name}", "texture_width": 16, "texture_height": 16},
            "bones": bones,
        }],
    }

# Tops of what lies in a trough: low, half and full (the floor is at 2, the rim at 7).
TROUGH_TOPS = (3, 4, 5.5)

def trough_bones(inner):
    """The box, and bones <inner>_1..3 of material <inner> for the three levels."""
    walls = [
        cube([-8, 0, -8], [16, 7, 1]), cube([-8, 0, 7], [16, 7, 1]),
        cube([-8, 0, -7], [1, 7, 14]), cube([7, 0, -7], [1, 7, 14]),
        cube([-7, 0, -7], [14, 2, 14]),
    ]
    return [
        {"name": "frame", "pivot": [0, 0, 0], "cubes": walls},
        *[{"name": f"{inner}_{n}", "parent": "frame", "pivot": [0, 0, 0],
           "cubes": [cube([-7, 2, -7], [14, top - 2, 14], mat=inner)]} for n, top in enumerate(TROUGH_TOPS, 1)],
    ]

GEOMETRY = {
    "trough": geo("trough", trough_bones("feed")),
    "water_trough": geo("water_trough", trough_bones("water")),
    # Licked down in three steps by the `bites` state: whole, a corner gone, a low hollowed rest.
    "salt_lick": geo("salt_lick", [
        {"name": "lick_1", "pivot": [0, 0, 0], "cubes": [cube([-5, 0, -5], [10, 6, 10])]},
        {"name": "lick_2", "pivot": [0, 0, 0], "cubes": [
            cube([-5, 0, -4], [9, 3, 9]), cube([-5, 3, 0], [9, 2, 5]), cube([-5, 3, -4], [5, 2, 4])]},
        {"name": "lick_3", "pivot": [0, 0, 0], "cubes": [cube([-4, 0, -4], [8, 2, 8]), cube([-4, 2, 0], [5, 1, 4])]}]),
    "manure": geo("manure", [{"name": "pile", "pivot": [0, 0, 0], "cubes": [
        cube([-4, 0, -3], [6, 1, 5]), cube([-3, 1, -2], [4, 1, 3]), cube([2, 0, 1], [3, 1, 3])]}]),
    "cross": geo("cross", [{"name": "cross", "pivot": [0, 0, 0], "cubes": [
        {"origin": [-8, 0, 0], "size": [16, 16, 0], "pivot": [0, 0, 0], "rotation": [0, 45, 0],
         "uv": {"north": {"uv": [0, 0], "uv_size": [16, 16]}, "south": {"uv": [16, 0], "uv_size": [-16, 16]}}},
        {"origin": [-8, 0, 0], "size": [16, 16, 0], "pivot": [0, 0, 0], "rotation": [0, -45, 0],
         "uv": {"north": {"uv": [0, 0], "uv_size": [16, 16]}, "south": {"uv": [16, 0], "uv_size": [-16, 16]}}},
    ]}]),
}

# --------------------------------------------------------------------------
# Block definitions
# --------------------------------------------------------------------------
# Model blocks render single-sided: plain alpha_test draws back faces too, so the
# faces inside a model and faces that touch fought each other and flickered.
# (The alfalfa crop keeps alpha_test: its crossed planes are seen from both sides.)
SOLID = "alpha_test_single_sided"

def mats(default, **named):
    m = {"*": {"texture": default, "render_method": SOLID}}
    for k, v in named.items():
        m[k] = {"texture": v, "render_method": SOLID}
    return m

def box(x, y, z, w, h, d):
    return {"origin": [x, y, z], "size": [w, h, d]}

# ## Troughs, water troughs, auto feeders and salt licks used to carry a
# ## minecraft:tick component. They now run on the shared ranch clock
# ## (scripts/core/blockClock.js), so the block files carry no tick.

def facing():
    """Block traits and permutations that turn a model toward the player who places it, the same
    rotation tools/gen_blocks.mjs gives the M3 stations (model north faces the player)."""
    rotation = {"north": 0, "east": 270, "south": 180, "west": 90}
    return {
        "traits": {"minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"],
                                                     "y_rotation_offset": 180}},
        "permutations": [{"condition": f"q.block_state('minecraft:cardinal_direction') == '{d}'",
                          "components": {"minecraft:transformation": {"rotation": [0, deg, 0]}}}
                         for d, deg in rotation.items()],
    }


# Pistons would carry the block away from its stored data and clock entry (as in tools/gen_blocks.mjs).
FIXED = {"minecraft:movable": {"movement_type": "immovable"}}
# The crop and the manure pile hold nothing: a piston breaks them for their loot, as it does wheat.
POPPED = {"minecraft:movable": {"movement_type": "popped"}}

def state(name, lo, hi):
    return {f"{NS}:{name}": {"values": {"min": lo, "max": hi}}}

def q(name):
    return f"q.block_state('{NS}:{name}')"

# 1.1: silage looks like mixed feed and calcium feed like grain until they get their own art.
FEED_TEX = {1: "kr_feed_grass", 2: "kr_feed_grain", 3: "kr_feed_veg", 4: "kr_feed_mixed", 5: "kr_feed_concentrate", 6: "kr_feed_mixed", 7: "kr_feed_grain"}

def block_defs():
    B = {}
    low = box(-8, 0, -8, 16, 8, 16)
    B["trough"] = dict(
        states={**state("fill", 0, 15), **state("kind", 0, 7)},
        components={
            "minecraft:geometry": {"identifier": f"geometry.{NS}.trough",
                                   "bone_visibility": {"feed_1": f"{q('fill')} > 0 && {q('fill')} <= 5",
                                                       "feed_2": f"{q('fill')} > 5 && {q('fill')} <= 10",
                                                       "feed_3": f"{q('fill')} > 10"}},
            "minecraft:material_instances": mats("kr_trough", feed=FEED_TEX[1]),
            "minecraft:collision_box": low, "minecraft:selection_box": low,
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 1.0},
            "minecraft:map_color": "#8a5a32", "minecraft:light_dampening": 0, **FIXED,
            f"{NS}:trough": {},
        },
        permutations=[{"condition": f"{q('kind')} == {k}",
                       "components": {"minecraft:material_instances": mats("kr_trough", feed=t)}}
                      for k, t in FEED_TEX.items()],
    )
    B["water_trough"] = dict(
        states=state("water", 0, 3),
        components={
            "minecraft:geometry": {"identifier": f"geometry.{NS}.water_trough",
                                   "bone_visibility": {f"water_{n}": f"{q('water')} == {n}" for n in (1, 2, 3)}},
            "minecraft:material_instances": mats("kr_water_trough", water="kr_water"),
            "minecraft:collision_box": low, "minecraft:selection_box": low,
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 1.5},
            "minecraft:map_color": "#7d7d7d", "minecraft:light_dampening": 0, **FIXED,
            f"{NS}:water_trough": {},
        },
    )
    B["auto_waterer"] = dict(
        components={
            # The same model, always full.
            "minecraft:geometry": {"identifier": f"geometry.{NS}.water_trough",
                                   "bone_visibility": {"water_1": False, "water_2": False}},
            "minecraft:material_instances": mats("kr_auto_waterer", water="kr_water"),
            "minecraft:collision_box": low, "minecraft:selection_box": low,
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 1.5},
            "minecraft:map_color": "#6d7f8a", "minecraft:light_dampening": 0, **FIXED,
            f"{NS}:auto_waterer": {},
        },
    )
    full = lambda top, side, bottom=None: {
        "minecraft:geometry": "minecraft:geometry.full_block",
        "minecraft:material_instances": {
            "*": {"texture": side}, "up": {"texture": top}, "down": {"texture": bottom or top},
        },
    }

    # A hand-made model in art/blocks/<id>.geo.json (art_src/m4_scripts/blocks_m2.py, installed by
    # tools/gen_m3_art.py with the terrain key kr_<id>) replaces the textured full cube. The model
    # fills the block, so collision stays the default full cube.
    def handmade(bid, bones=None):
        if not (ROOT / "art" / "blocks" / f"{bid}.geo.json").exists():
            return None
        geo = {"identifier": f"geometry.{NS}.{bid}"}
        if bones:
            geo["bone_visibility"] = bones
        return {"minecraft:geometry": geo, "minecraft:material_instances": mats(f"kr_{bid}"),
                "minecraft:light_dampening": 0}

    look = lambda bid, *textures: handmade(bid) or full(*textures)
    B["auto_feeder"] = dict(components={
        **look("auto_feeder", "kr_auto_feeder_top", "kr_auto_feeder_side"),
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 2.0}, "minecraft:map_color": "#5b5b5b", **FIXED,
        f"{NS}:auto_feeder": {},
    })
    # 1.1 追加 方塊動畫: the blade's two positions (data/stationFrames.js, core/blockFrames.js)
    cutter_model = handmade("chaff_cutter", {f"blade_{n}": f"{q('frame')} == {n}" for n in (0, 1)})
    # The model turns to face whoever places it, knife side toward them, as the M3 stations do
    # (tools/gen_blocks.mjs ROTATION); a frame change keeps the facing (core/blockFrames.js withState).
    B["chaff_cutter"] = dict(states=state("frame", 0, 1) if cutter_model else {}, **(facing() if cutter_model else {}), components={
        **(cutter_model or full("kr_chaff_cutter_top", "kr_chaff_cutter_side", "kr_planks")),
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 2.0}, "minecraft:map_color": "#8a5a32", **FIXED,
        "minecraft:crafting_table": {"table_name": f"tile.{NS}:chaff_cutter.name",
                                     "crafting_tags": [f"{NS}_chaff_cutter"]},
    })
    B["feed_mixer"] = dict(components={
        **look("feed_mixer", "kr_feed_mixer_top", "kr_feed_mixer_side", "kr_planks"),
        "minecraft:destructible_by_mining": {"seconds_to_destroy": 2.0}, "minecraft:map_color": "#9a6a3a", **FIXED,
        "minecraft:crafting_table": {"table_name": f"tile.{NS}:feed_mixer.name",
                                     "crafting_tags": [f"{NS}_feed_mixer"]},
    })
    lick = box(-5, 0, -5, 10, 6, 10)
    B["salt_lick"] = dict(
        states=state("bites", 0, 6),
        components={
            "minecraft:geometry": {"identifier": f"geometry.{NS}.salt_lick",
                                   "bone_visibility": {"lick_1": f"{q('bites')} <= 2",
                                                       "lick_2": f"{q('bites')} > 2 && {q('bites')} <= 4",
                                                       "lick_3": f"{q('bites')} > 4"}},
            "minecraft:material_instances": mats("kr_salt_lick"),
            "minecraft:collision_box": lick, "minecraft:selection_box": lick,
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 1.0},
            "minecraft:map_color": "#e8d8d0", "minecraft:light_dampening": 0, **FIXED,
            "minecraft:loot": f"loot_tables/{NS}/empty.json",
            f"{NS}:salt_lick": {},
        },
    )
    comp = lambda top: full(top, "kr_compost_bin_side", "kr_planks")
    # Hand-made bin: the contents are bones (manure_1..4 by load, fermenting, ready) instead of
    # per-state top textures.
    bin_model = handmade("compost_bin", {
        **{f"manure_{n}": f"{q('stage')} == 0 && {q('manure')} == {n}" for n in (1, 2, 3, 4)},
        "fermenting": f"{q('stage')} == 1",
        "ready": f"{q('stage')} == 2",
    })
    B["compost_bin"] = dict(
        states={**state("stage", 0, 2), **state("manure", 0, 4)},
        components={
            **(bin_model or comp("kr_compost_bin_top_empty")),
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 1.5}, "minecraft:map_color": "#6b4a2a", **FIXED,
            f"{NS}:compost_bin": {},
        },
        permutations=[] if bin_model else [
            {"condition": f"{q('stage')} == 0 && {q('manure')} > 0",
             "components": {"minecraft:material_instances": comp("kr_compost_bin_top_manure")["minecraft:material_instances"]}},
            {"condition": f"{q('stage')} == 1",
             "components": {"minecraft:material_instances": comp("kr_compost_bin_top_fermenting")["minecraft:material_instances"]}},
            {"condition": f"{q('stage')} == 2",
             "components": {"minecraft:material_instances": comp("kr_compost_bin_top_ready")["minecraft:material_instances"]}},
        ],
    )
    crop_sel = box(-8, 0, -8, 16, 6, 16)
    B["alfalfa_crop"] = dict(
        menu=False,
        states=state("growth", 0, 3),
        components={
            "minecraft:geometry": f"geometry.{NS}.cross",
            "minecraft:material_instances": {"*": {"texture": "kr_alfalfa_stage0", "render_method": "alpha_test",
                                                   "face_dimming": False, "ambient_occlusion": False}},
            "minecraft:collision_box": False, "minecraft:selection_box": crop_sel,
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 0},
            "minecraft:light_dampening": 0, "minecraft:map_color": "#5f9e3a",
            "minecraft:placement_filter": {"conditions": [
                {"allowed_faces": ["up"], "block_filter": ["minecraft:farmland"]}]},
            "minecraft:loot": f"loot_tables/{NS}/alfalfa_young.json",
            "minecraft:random_offset": None,
            f"{NS}:alfalfa_crop": {}, **POPPED,
        },
        permutations=[
            {"condition": f"{q('growth')} == {g}",
             "components": {"minecraft:material_instances": {"*": {
                 "texture": f"kr_alfalfa_stage{g}", "render_method": "alpha_test",
                 "face_dimming": False, "ambient_occlusion": False}},
                 **({"minecraft:loot": f"loot_tables/{NS}/alfalfa_mature.json"} if g == 3 else {})}}
            for g in range(1, 4)
        ],
    )
    B["alfalfa_crop"]["components"].pop("minecraft:random_offset")
    pile = box(-5, 0, -5, 10, 2, 10)
    B["manure"] = dict(
        menu=False,
        components={
            "minecraft:geometry": f"geometry.{NS}.manure",
            "minecraft:material_instances": mats("kr_manure"),
            "minecraft:collision_box": False, "minecraft:selection_box": pile,
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 0.2},
            "minecraft:light_dampening": 0, "minecraft:map_color": "#5a3e22",
            "minecraft:loot": f"loot_tables/{NS}/manure.json",
            "minecraft:placement_filter": {"conditions": [{"allowed_faces": ["up"]}]}, **POPPED,
        },
    )
    return B

# --------------------------------------------------------------------------
# Item definitions
# --------------------------------------------------------------------------
TOOLS = {"brush", "ranch_notebook", "ear_tag", "feed_bag", "manure_fork"}


def item_defs():
    feed_tag = {"minecraft:tags": {"tags": [f"{NS}:feed"]}}
    I = {
        "alfalfa_seeds": {"minecraft:block_placer": {"block": f"{NS}:alfalfa_crop",
                                                     "use_on": ["minecraft:farmland"]}},
        "alfalfa": dict(feed_tag),
        "forage": dict(feed_tag),
        "mixed_feed": dict(feed_tag),
        "concentrate_feed": dict(feed_tag),
        "manure_item": {},
        "fertilizer": {f"{NS}:fertilizer": {}},
        "pig_bristle": {},
        "brush": {"minecraft:max_stack_size": 1, "minecraft:hand_equipped": True,
                  "minecraft:durability": {"max_durability": 64},
                  "minecraft:tags": {"tags": [f"{NS}:brush"]}},
        "ranch_notebook": {"minecraft:max_stack_size": 1},
        "ear_tag": {},
        "manure_fork": {"minecraft:max_stack_size": 1, "minecraft:hand_equipped": True,
                        "minecraft:durability": {"max_durability": 128}, f"{NS}:manure_fork": {}},
        "feed_bag": {"minecraft:max_stack_size": 1, f"{NS}:feed_bag": {}},
        "alfalfa_cake": {}, "grain_cake": {}, "beet_sugar_cube": {}, "carrot_chips": {},
    }
    return I

# --------------------------------------------------------------------------
# Recipes
# --------------------------------------------------------------------------
R = []
def it(i):
    return {"tag": i[4:]} if i.startswith("tag:") else {"item": i}
# Tags cannot unlock a recipe, and game 1.26 drops a recipe whose unlock is
# {"context": "AlwaysUnlocked"} ("invalid unlock ingredient"), so a tag stands for its items here.
TAG_UNLOCK = {"minecraft:planks": [f"minecraft:{wood}_planks" for wood in (
    "oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak",
    "bamboo", "crimson", "warped")],
    "minecraft:wool": [f"minecraft:{colour}_wool" for colour in (
    "white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime", "green",
    "cyan", "light_blue", "blue", "purple", "magenta", "pink")]}

def unlock(ingredients):
    """1.20+ recipes need unlock data: shown once the player holds any ingredient."""
    items = []
    for ingredient in ingredients:
        for item in [ingredient["item"]] if "item" in ingredient else TAG_UNLOCK.get(ingredient["tag"], []):
            if {"item": item} not in items:
                items.append({"item": item})
    if not items:
        raise ValueError(f"no item to unlock a recipe made of {ingredients}")
    return items

def shaped(name, pattern, key, result, count=1, tag="crafting_table"):
    R.append((name, {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": f"{NS}:{name}"}, "tags": [tag], "pattern": pattern,
        "key": {k: it(v) for k, v in key.items()},
        "result": {"item": result if ":" in result else f"{NS}:{result}", "count": count},
        "unlock": unlock([it(v) for v in key.values()])}}))
def shapeless(name, ingredients, result, count=1, tag="crafting_table"):
    ing = []
    for x in ingredients:
        i, n = (x if isinstance(x, tuple) else (x, 1))
        ing.append({**it(i if ":" in i else f"{NS}:{i}"), "count": n})
    R.append((name, {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
        "description": {"identifier": f"{NS}:{name}"}, "tags": [tag], "ingredients": ing,
        "result": {"item": result if ":" in result else f"{NS}:{result}", "count": count},
        "unlock": unlock(ing)}}))

def recipes():
    P, I = "tag:minecraft:planks", "minecraft:iron_ingot"
    # Sticks on top: five planks alone are every vanilla boat.
    shaped("trough", ["S S", "PPP"], {"S": "minecraft:stick", "P": P}, "trough")
    shaped("water_trough", ["C C", "CIC"], {"C": "minecraft:cobblestone", "I": I}, "water_trough")
    shaped("auto_feeder", ["I I", "IHI"], {"I": I, "H": "minecraft:hopper"}, "auto_feeder")
    shapeless("auto_waterer", ["water_trough", "minecraft:bucket", "minecraft:iron_ingot"], "auto_waterer")
    shaped("chaff_cutter", ["III", "PSP", "P P"], {"I": I, "P": P, "S": "minecraft:shears"}, "chaff_cutter")
    shapeless("feed_mixer", ["minecraft:barrel", "minecraft:iron_ingot", "minecraft:stick"], "feed_mixer")
    shapeless("salt_lick", [("minecraft:clay_ball", 2), ("minecraft:bone_meal", 2)], "salt_lick")
    shaped("compost_bin", ["P P", "P P", "PPP"], {"P": P}, "compost_bin")
    shaped("brush_bristle", ["B", "S"], {"B": f"{NS}:pig_bristle", "S": "minecraft:stick"}, "brush")
    shaped("brush_wool", ["W", "S"], {"W": "tag:minecraft:wool", "S": "minecraft:stick"}, "brush")
    shapeless("ranch_notebook", ["minecraft:book", "minecraft:wheat"], "ranch_notebook")
    shapeless("ear_tag", ["minecraft:iron_nugget", "minecraft:paper"], "ear_tag", 4)
    shaped("manure_fork", ["I I", " S ", " S "], {"I": I, "S": "minecraft:stick"}, "manure_fork")
    shaped("feed_bag", ["L L", "LWL", "LLL"], {"L": "minecraft:leather", "W": "minecraft:wheat"}, "feed_bag")
    # forage: hand crafting vs chaff cutter (cutter yields more, 企劃書). Two wheat, as three are bread.
    shapeless("forage_hand", [("minecraft:wheat", 2)], "forage", 1)
    cut = f"{NS}_chaff_cutter"
    shapeless("forage_wheat", ["minecraft:wheat"], "forage", 2, tag=cut)
    # The grasses the powered cutter takes (data/machines.js chaff/grass).
    for name, plant in [("grass", "short_grass"), ("tall_grass", "tall_grass"), ("fern", "fern")]:
        shapeless(f"forage_{name}", [(f"minecraft:{plant}", 2)], "forage", 1, tag=cut)
    shapeless("forage_alfalfa", ["alfalfa"], "forage", 3, tag=cut)
    shapeless("forage_hay", ["minecraft:hay_block"], "forage", 18, tag=cut)
    mix = f"{NS}_feed_mixer"
    # food_waste: scraps from Ranching's food waste bin (systems/foodWasteBin.js)
    for extra in ["minecraft:wheat_seeds", "minecraft:carrot", "minecraft:potato", "minecraft:beetroot", f"{NS}:food_waste"]:
        shapeless(f"mixed_feed_{extra.split(':')[1]}", [("forage", 2), "alfalfa", extra], "mixed_feed", 4, tag=mix)
    shapeless("concentrate_feed", [("mixed_feed", 2), ("minecraft:wheat", 2), "minecraft:bone_meal"],
              "concentrate_feed", 4, tag=mix)
    # treats
    shapeless("alfalfa_cake", [("alfalfa", 2), "minecraft:sugar"], "alfalfa_cake", 2)
    shapeless("grain_cake", [("minecraft:wheat_seeds", 2), "minecraft:wheat"], "grain_cake", 2)
    shapeless("beet_sugar_cube", ["minecraft:beetroot", "minecraft:sugar"], "beet_sugar_cube", 2)
    shapeless("carrot_chips", ["minecraft:carrot", "minecraft:sugar"], "carrot_chips", 2)

LOOT = {
    "empty": {"pools": []},
    "manure": {"pools": [{"rolls": 1, "entries": [{"type": "item", "name": f"{NS}:manure_item", "weight": 1}]}]},
    "alfalfa_young": {"pools": [{"rolls": 1, "entries": [{"type": "item", "name": f"{NS}:alfalfa_seeds", "weight": 1}]}]},
    "alfalfa_mature": {"pools": [
        {"rolls": 1, "entries": [{"type": "item", "name": f"{NS}:alfalfa", "weight": 1,
                                  "functions": [{"function": "set_count", "count": {"min": 1, "max": 2}}]}]},
        {"rolls": 1, "entries": [{"type": "item", "name": f"{NS}:alfalfa_seeds", "weight": 1,
                                  "functions": [{"function": "set_count", "count": {"min": 1, "max": 2}}]}]},
    ]},
}

# --------------------------------------------------------------------------
# Placeholder pixel art (M0 art pass replaces these)
# --------------------------------------------------------------------------
PAL = {
    "wood": [(122, 80, 44), (146, 98, 56), (170, 118, 70), (96, 62, 34)],
    "stone": [(110, 110, 112), (132, 132, 134), (150, 150, 152), (90, 90, 92)],
    "iron": [(170, 172, 178), (200, 202, 208), (225, 228, 232), (130, 132, 138)],
}
rnd = random.Random(7)

def noise(base, var=10):
    shift = [rnd.randint(-var, var) for _ in base]
    if max(base) - min(base) <= 12:  # greys: lighter or darker, not coloured specks
        shift = [shift[0]] * 3
    return tuple(max(0, min(255, c + s)) for c, s in zip(base, shift))

def tex_planks():
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            c = PAL["wood"][1] if (y // 4) % 2 == 0 else PAL["wood"][2]
            if y % 4 == 3: c = PAL["wood"][3]
            if (x + (y // 4) * 5) % 16 == 0: c = PAL["wood"][3]
            im.putpixel((x, y), noise(c, 6) + (255,))
    return im

def tex_fill(base, var=12, border=None):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            c = noise(base, var)
            if border and (x in (0, 15) or y in (0, 15)): c = border
            im.putpixel((x, y), c + (255,))
    return im

# The water trough's stones: middle (x, y) and shade. The sides show rows 9-15, the rim the edges.
STONES = [(2, 0.5, 6), (7.5, 1.5, -8), (12.5, 0, 0), (4, 6, -4), (10, 5.5, 8), (15, 6, -8), (1.5, 11, 2),
          (7, 11.5, -10), (12.5, 10.5, 6)]

def tex_cobble():
    """Rounded grey stones in darker joints, each lit at its top left. Repeats in both directions."""
    def gap(a, b):
        return min(abs(a - b), 16 - abs(a - b))

    def stone(x, y):
        far = sorted((((gap(x % 16, sx) ** 2 + 1.4 * gap(y % 16, sy) ** 2) ** 0.5, n) for n, (sx, sy, _) in enumerate(STONES)))
        return far[0][1] if far[1][0] - far[0][0] > 0.6 else None  # a joint lies halfway between two stones

    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            n = stone(x, y)
            if n is None:
                c = 96
            else:
                c = 133 + STONES[n][2]
                if stone(x, y - 1) != n:
                    c += 16
                elif stone(x, y + 1) != n:
                    c -= 14
            im.putpixel((x, y), (c, c, c + 2, 255))
    return im

def tex_auto_waterer():
    """Iron plate with a dark frame, rivets and a blue drop, so it does not pass for a full water
    trough. The model shows rows 9-15 on its sides, and the edges of the tile on its rim."""
    im = tex_fill(PAL["iron"][0], 8)
    dark, rivet = (74, 78, 88), PAL["iron"][2]
    for i in range(16):
        for p in [(i, 0), (i, 9), (i, 15), (0, i), (15, i)]:
            im.putpixel(p, dark + (255,))
    for x in (2, 13):
        for y in (11, 13):
            im.putpixel((x, y), rivet + (255,))
    drop = {"B": (40, 98, 206), "b": (78, 150, 242), "L": (206, 232, 255)}
    for y, row in enumerate([".BB.", ".bB.", "bbbB", "LbbB", ".BB."], 10):
        for x, ch in enumerate(row, 6):
            if ch != ".":
                im.putpixel((x, y), drop[ch] + (255,))
    return im

def tex_speckle(base, dots, density=0.25):
    im = tex_fill(base, 8)
    for y in range(16):
        for x in range(16):
            if rnd.random() < density:
                im.putpixel((x, y), noise(rnd.choice(dots), 8) + (255,))
    return im

def tex_top_with_inner(inner, rim=PAL["wood"][3], var=10):
    im = tex_planks()
    for y in range(2, 14):
        for x in range(2, 14):
            im.putpixel((x, y), noise(inner, var) + (255,))
    for i in range(16):
        for p in [(i, 0), (i, 15), (0, i), (15, i)]:
            im.putpixel(p, rim + (255,))
    return im

def sprite(rows, colors):
    """rows: 16 strings; '.' transparent; other chars map to colors."""
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row.ljust(16, ".")):
            if ch != ".":
                im.putpixel((x, y), colors[ch] + (255,))
    return im

def crop(stage):
    """Four alfalfa plants: bent stems, leaves on alternate sides, darker at the foot; the grown ones
    carry a purple flower head, as on the item's icon."""
    r = random.Random(40 + stage)  # its own, so the other textures do not depend on this one
    dark, light = (52, 108, 44), (104, 172, 66)
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))

    def put(x, y, c, var=6):
        if 0 <= x < 16 and 0 <= y < 16:
            v = r.randint(-var, var)
            im.putpixel((x, y), tuple(max(0, min(255, k + v)) for k in c) + (255,))

    h = [4, 7, 11, 14][stage]
    for n, (foot, bend, short) in enumerate(((2, -1, 1), (5, 1, 0), (10, -1, 2), (13, 1, 0))):
        top = 16 - h + (short if stage else short // 2)
        middle = (top + 16) // 2
        for y in range(15, top - 1, -1):
            t = (15 - y) / max(1, 15 - top)
            x = foot if y > middle else foot + bend
            green = tuple(int(a + (b - a) * t) for a, b in zip(dark, light))
            put(x, y, green)
            if y < 15 and (y + n) % 2 == 0:  # a leaf, left and right in turn, longer low down
                side = 1 if ((y + n) // 2) % 2 else -1
                leaf = tuple(min(255, k + 14) for k in green)
                put(x + side, y, leaf)
                if stage >= 2 and t < 0.7:
                    put(x + 2 * side, y - 1, leaf)
        if stage == 3:
            left = foot + bend
            for dx, dy, c in ((0, 0, (196, 160, 236)), (1, 0, (150, 104, 204)), (0, 1, (158, 112, 212)),
                              (1, 1, (128, 82, 182)), (0, 2, (134, 88, 188)), (1, 2, (108, 66, 158))):
                put(left + dx, top - 1 + dy, c, 0)
    return im

def blocks_textures():
    T = {}
    T["kr_planks"] = tex_planks()
    T["kr_trough"] = tex_planks()
    for k, c in {"grass": (196, 178, 92), "grain": (214, 184, 112), "veg": (200, 120, 60),
                 "mixed": (170, 150, 90), "concentrate": (150, 110, 70)}.items():
        T[f"kr_feed_{k}"] = tex_speckle(c, [(120, 160, 60), (230, 210, 140)], 0.2)
    tex_fill(PAL["stone"][1], 10)  # the texture before tex_cobble; its draws keep the later ones as they are
    T["kr_water_trough"] = tex_cobble()
    T["kr_auto_waterer"] = tex_auto_waterer()
    T["kr_water"] = tex_fill((60, 110, 200), 8)
    T["kr_auto_feeder_side"] = tex_fill(PAL["iron"][3], 8, border=(70, 70, 74))
    T["kr_auto_feeder_top"] = tex_top_with_inner((50, 50, 54), rim=(70, 70, 74))
    T["kr_chaff_cutter_side"] = tex_planks()
    cc = tex_planks()
    for x in range(1, 15):
        cc.putpixel((x, 7), PAL["iron"][2] + (255,)); cc.putpixel((x, 8), PAL["iron"][3] + (255,))
    T["kr_chaff_cutter_top"] = cc
    T["kr_feed_mixer_side"] = tex_planks()
    T["kr_feed_mixer_top"] = tex_top_with_inner((170, 150, 90))
    T["kr_salt_lick"] = tex_speckle((228, 214, 206), [(240, 200, 196), (250, 245, 240)], 0.3)
    T["kr_compost_bin_side"] = tex_planks()
    T["kr_compost_bin_top_empty"] = tex_top_with_inner((60, 40, 24))
    T["kr_compost_bin_top_manure"] = tex_top_with_inner((96, 66, 36))
    T["kr_compost_bin_top_fermenting"] = tex_top_with_inner((80, 64, 40))
    T["kr_compost_bin_top_ready"] = tex_top_with_inner((52, 36, 26))
    T["kr_manure"] = tex_speckle((96, 66, 36), [(70, 48, 26), (120, 86, 50)], 0.35)
    for g in range(4):
        T[f"kr_alfalfa_stage{g}"] = crop(g)
    return T

def item_textures():
    C = {"w": (146, 98, 56), "W": (96, 62, 34), "g": (95, 170, 60), "G": (60, 120, 40),
         "p": (150, 110, 200), "y": (214, 184, 112), "Y": (180, 150, 80), "b": (96, 66, 36),
         "B": (70, 48, 26), "i": (200, 202, 208), "I": (130, 132, 138), "r": (190, 60, 50),
         "k": (60, 50, 40), "o": (230, 140, 60), "s": (240, 236, 228), "S": (200, 190, 180),
         "c": (230, 210, 140), "m": (170, 150, 90), "n": (110, 80, 50), "R": (140, 30, 40),
         "l": (150, 100, 60), "L": (110, 70, 40)}
    S = {}
    S["alfalfa_seeds"] = sprite(["", "", "", "", "", "......y.........", "....y...y.......", ".......Y..y.....",
                                 "...y..........", ".....Y..y.Y.....", "...y.......y....", ".....y..Y.......",
                                 "........y.......", "", "", ""], C)
    S["alfalfa"] = sprite(["", "......p.p.......", ".....ppgp.......", "......gpg.......", ".....g.g.g......",
                           "....gg.g.gg.....", "......ggg.......", ".....g.g.g......", "....g..g..g.....",
                           ".......g........", "......Gg........", ".......G........", ".......G........",
                           ".......G........", "", ""], C)
    S["forage"] = sprite(["", "", "....y.Y.y.......", "...yYyyYyy......", "..yyYyYyyYy.....", "..YyyyYyyyy.....",
                          "...yYyyyYy......", "....yyYyy.......", "", "", "", "", "", "", "", ""], C)
    def sack(fill):
        rows = ["", ".....ww.........", "....wWWw........", "....wkkw........", "...wwwwww.......",
                "..wwFFFFww......", "..wFFFFFFw......", "..wFFFFFFw......", "..wFFFFFFw......",
                "..wwFFFFww......", "...wwwwww.......", "", "", "", "", ""]
        return sprite([r.replace("F", "f") for r in rows], {**C, "f": fill})
    S["mixed_feed"] = sack(C["m"])
    S["concentrate_feed"] = sack(C["n"])
    S["manure_item"] = sprite(["", "", "", "", "", "", "......bb........", ".....bBbb.......", "....bbbBbb......",
                               "...bBbbbbBb.....", "...bbbBbbbb.....", "", "", "", "", ""], C)
    S["fertilizer"] = sprite(["", "", "....wwwww.......", "....wkkkw.......", "...wwwwwww......", "...wgGgGgw......",
                              "...wGgGgGw......", "...wgGgGgw......", "...wGgGgGw......", "...wwwwwww......",
                              "", "", "", "", "", ""], C)
    S["pig_bristle"] = sprite(["", "", "......S.S.......", ".....S.S.S......", "......SSS.......", ".....S.S.S......",
                               "......SSS.......", ".......S........", "", "", "", "", "", "", "", ""], C)
    S["brush"] = sprite(["", "", "...SSSSSS.......", "...SSSSSS.......", "...wwwwww.......", "...wWWWWw.......",
                         "......ww........", "......wW........", ".......wW.......", "........wW......",
                         ".........wW.....", "..........W.....", "", "", "", ""], C)
    S["ranch_notebook"] = sprite(["", "...LLLLLLLLL....", "...LlllllllL....", "...LlssssslL....", "...LlsyyyslL....",
                                  "...LlssssslL....", "...LlllllllL....", "...LlgggggL.....", "...LlllllllL....",
                                  "...LlllllllL....", "...LLLLLLLLL....", "", "", "", "", ""], C)
    S["ear_tag"] = sprite(["", "", "......I.........", ".....oIo........", "....ooooo.......", "....okkko.......",
                           "....ooooo.......", "....ooooo.......", ".....ooo........", "", "", "", "", "", "", ""], C)
    S["manure_fork"] = sprite(["", "...i.i.i........", "...i.i.i........", "...i.i.i........", "...iiiii........",
                               ".....w..........", ".....w..........", ".....W..........", ".....w..........",
                               ".....W..........", ".....w..........", ".....W..........", "", "", "", ""], C)
    S["feed_bag"] = sprite(["", "......kk........", ".....l..l.......", "....LLLLLL......", "...LllllllL.....",
                            "...LlyyyylL.....", "...LllllllL.....", "...LllllllL.....", "...LllllllL.....",
                            "....LLLLLL......", "", "", "", "", "", ""], C)
    S["alfalfa_cake"] = sprite(["", "", "", "", "....gggggg......", "...gGgGgGgg.....", "...gggggggg.....",
                                "...GgGgGgGG.....", "....GGGGGG......", "", "", "", "", "", "", ""], C)
    S["grain_cake"] = sprite(["", "", "", "", "....cccccc......", "...cYcYcYcc.....", "...cccccccc.....",
                              "...YcYcYcYY.....", "....YYYYYY......", "", "", "", "", "", "", ""], C)
    S["beet_sugar_cube"] = sprite(["", "", "", "", ".....RRRR.......", "....RrrrRR......", "....RrsrRR......",
                                   "....RrrrRR......", ".....RRRR.......", "", "", "", "", "", "", ""], C)
    S["carrot_chips"] = sprite(["", "", "", "", "...oo...........", "..oOOo..oo......", "...oo..oOOo.....",
                                "........oo......", "....oo..........", "...oOOo.........", "....oo..........",
                                "", "", "", "", ""], {**C, "O": (250, 180, 90)})
    return S

# --------------------------------------------------------------------------
# Writers
# --------------------------------------------------------------------------
def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def main():
    blocks = block_defs()
    for name, d in blocks.items():
        desc = {"identifier": f"{NS}:{name}"}
        if d.get("menu", True):
            desc["menu_category"] = {"category": "items"}
        else:
            desc["menu_category"] = {"category": "none"}
        if d.get("traits"):
            desc["traits"] = d["traits"]
        if d.get("states"):
            desc["states"] = d["states"]
        comps = {"minecraft:display_name": f"tile.{NS}:{name}.name", **d["components"]}
        body = {"description": desc, "components": comps}
        if d.get("permutations"):
            body["permutations"] = d["permutations"]
        write_json(BP / "blocks" / f"{name}.json", {"format_version": BLOCK_FMT, "minecraft:block": body})

    for name, comps in item_defs().items():
        # Tools go in the Equipment tab, like the other Ranching tools.
        category = "equipment" if name in TOOLS else "items"
        write_json(BP / "items" / f"{name}.json", {"format_version": FMT, "minecraft:item": {
            "description": {"identifier": f"{NS}:{name}", "menu_category": {"category": category}},
            # The explicit key keeps the name working inside a creative catalog group (gen_catalog.mjs).
            "components": {"minecraft:icon": f"kr_{name}",
                           "minecraft:display_name": {"value": f"item.{NS}:{name}.name"}, **comps}}})

    recipes()
    for name, data in R:
        write_json(BP / "recipes" / f"{name}.json", data)
    for name, data in LOOT.items():
        write_json(BP / "loot_tables" / NS / f"{name}.json", data)

    for name, g in GEOMETRY.items():
        write_json(RP / "models" / "blocks" / f"{NS}.{name}.geo.json", g)

    def save_png(im, path):
        # Keep the committed bytes when the pixels match, so another machine's PNG encoder
        # does not rewrite every texture on a rerun.
        if path.exists():
            with Image.open(path) as old:
                if old.mode == im.mode and old.size == im.size and old.tobytes() == im.tobytes():
                    return
        im.save(path)

    tex_dir = RP / "textures" / "blocks" / NS
    tex_dir.mkdir(parents=True, exist_ok=True)
    terrain = {}
    for key, im in blocks_textures().items():
        save_png(im, tex_dir / f"{key}.png")
        terrain[key] = {"textures": f"textures/blocks/{NS}/{key}"}
    write_json(SHARED / "terrain_texture.json", {
        "resource_pack_name": NS, "texture_name": "atlas.terrain", "padding": 8, "num_mip_levels": 4,
        "texture_data": terrain})

    itex_dir = RP / "textures" / "items" / NS
    itex_dir.mkdir(parents=True, exist_ok=True)
    itemtex = {}
    for key, im in item_textures().items():
        save_png(im, itex_dir / f"{key}.png")
        itemtex[f"kr_{key}"] = {"textures": f"textures/items/{NS}/{key}"}
    write_json(SHARED / "item_texture.json", {
        "resource_pack_name": NS, "texture_name": "atlas.items", "texture_data": itemtex})

    # blocks.json: sounds
    sounds = {"trough": "wood", "water_trough": "stone", "auto_waterer": "metal", "auto_feeder": "metal",
              "chaff_cutter": "wood", "feed_mixer": "wood", "salt_lick": "stone", "compost_bin": "wood",
              "alfalfa_crop": "grass", "manure": "gravel"}
    write_json(SHARED / "blocks.json", {"format_version": "1.21.40",
                                    **{f"{NS}:{k}": {"sound": v} for k, v in sounds.items()}})

    for li, lang in enumerate(["zh_TW", "zh_CN", "en_US"]):
        out = [f"## 森羅物語：樂牧 · M2 照顧核心 ({lang})"]
        for k, v in BLOCK_NAMES.items():
            out.append(f"tile.{NS}:{k}.name={v[li]}")
        for k, v in ITEM_NAMES.items():
            out.append(f"item.{NS}:{k}.name={v[li]}")
        for k, v in UI.items():
            out.append(f"{NS}.ui.{k}={v[li]}")
        p = SHARED / "texts" / f"{lang}.lang"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("\n".join(out) + "\n", encoding="utf-8")

    print(f"blocks {len(blocks)}, items {len(item_defs())}, recipes {len(R)}, "
          f"block textures {len(terrain)}, item textures {len(itemtex)}")

if __name__ == "__main__":
    main()
