// 1.2 工業更新 M17 乳品廠 (docs/1.2_企劃書.md 二): powered machines (systems/machines.js).
//
// Every machine is one block on a power network (systems/power.js): it takes a recipe's inputs
// from the container above, works for `passes` ranch-clock passes (30 seconds each) at full speed,
// and puts the outputs into the container below. A network short of power slows it by the same
// share as every other machine on it (machineSpeed); without power it does not start a batch.
//
// - demand:  power (轉) it asks for while it works.
// - batch:   how many times over it runs one recipe at once (4 portions, 8 bottles to a crate).
// - from:    a hand station whose recipes it runs (data/processing.js, and recipes other add-ons
//            registered for that station); `speed` times faster than the station by hand.
// - recipes: recipes of its own, as in data/processing.js with `passes` in place of `ticks`.
// - swap:    inputs it takes in place of another (the freezer takes snow for ice).
// - only / except: recipe ids of its station it keeps, or leaves out.
//
// Plain data: no @minecraft imports (scripts/ARCHITECTURE.md).

const ANY_MILK = ["cow_milk", "goat_milk", "buffalo_milk", "yak_milk"];

export const MACHINES = {
  // 動力攪乳機: the butter churn's recipes, four at once, twice as fast.
  powered_churn: { demand: 2, batch: 4, from: "butter_churn", speed: 2 },
  // 動力分離機: the cream separator's, four at once.
  powered_separator: { demand: 2, batch: 4, from: "cream_separator", speed: 1 },
  // 巴氏殺菌槽: any milk becomes 鮮乳.
  pasteurizer: {
    demand: 3,
    batch: 4,
    recipes: [{ id: "pasteurize/milk", inputs: [{ anyOf: ANY_MILK, count: 1 }], outputs: [{ item: "pasteurized_milk", count: 1 }], passes: 2 }],
  },
  // 裝瓶機: eight bottles of 鮮乳 into a crate.
  bottler: {
    demand: 1,
    batch: 1,
    recipes: [{ id: "bottle/milk_crate", inputs: [{ item: "pasteurized_milk", count: 8 }], outputs: [{ item: "milk_crate", count: 1 }], passes: 1 }],
  },
  // 噴霧乾燥塔: skim milk into milk powder, whey into whey powder; the bottles come back.
  spray_dryer: {
    demand: 4,
    batch: 4,
    recipes: [
      { id: "dry/milk_powder", inputs: [{ item: "skim_milk", count: 2 }], outputs: [{ item: "milk_powder", count: 1 }, { item: "minecraft:glass_bottle", count: 2 }], passes: 4 },
      { id: "dry/whey_powder", inputs: [{ item: "whey", count: 2 }], outputs: [{ item: "whey_powder", count: 1 }, { item: "minecraft:glass_bottle", count: 2 }], passes: 4 },
    ],
  },
  // 冷凍機: the ice cream churn's recipes without the crank; snow or packed ice does for ice.
  freezer: {
    demand: 3,
    batch: 4,
    from: "ice_cream_churn",
    speed: 1,
    passes: 2,
    swap: { "minecraft:ice": ["minecraft:ice", "minecraft:packed_ice", "minecraft:snowball", "minecraft:snow"] },
  },
  // 1.2 M18 肉品與蛋品廠 (docs/1.2_企劃書.md 三)
  // 動力絞肉機: the meat grinder's recipes, four at once, uncranked; sausages are the filler's.
  powered_grinder: { demand: 2, batch: 4, from: "meat_grinder", passes: 1, except: ["grind/sausage"] },
  // 灌腸機: mince and casing straight into raw sausages.
  sausage_filler: { demand: 2, batch: 4, from: "meat_grinder", passes: 1, only: ["grind/sausage"] },
  // 1.2 M19 飼料廠 (docs/1.2_企劃書.md 四)
  // 動力鍘草機: the chaff cutter's cuts (a crafting grid by hand), four at a pass.
  powered_chaff_cutter: {
    demand: 2,
    batch: 4,
    recipes: [
      { id: "chaff/hay", inputs: [{ item: "minecraft:hay_block", count: 1 }], outputs: [{ item: "forage", count: 12 }], passes: 1 },
      { id: "chaff/alfalfa", inputs: [{ item: "alfalfa", count: 1 }], outputs: [{ item: "forage", count: 3 }], passes: 1 },
      { id: "chaff/wheat", inputs: [{ item: "minecraft:wheat", count: 1 }], outputs: [{ item: "forage", count: 2 }], passes: 1 },
      { id: "chaff/grass", inputs: [{ anyOf: ["minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern"], count: 2 }], outputs: [{ item: "forage", count: 1 }], passes: 1 },
    ],
  },
  // 製粒機: three feeds pressed into two pellets, each worth two in a trough.
  pellet_mill: {
    demand: 3,
    batch: 4,
    recipes: [
      { id: "pellet/mixed", inputs: [{ item: "mixed_feed", count: 3 }], outputs: [{ item: "mixed_feed_pellets", count: 2 }], passes: 2 },
      { id: "pellet/concentrate", inputs: [{ item: "concentrate_feed", count: 3 }], outputs: [{ item: "concentrate_pellets", count: 2 }], passes: 2 },
      { id: "pellet/calcium", inputs: [{ item: "calcium_feed", count: 3 }], outputs: [{ item: "calcium_pellets", count: 2 }], passes: 2 },
    ],
  },
  // 1.2 M20 紡織廠 (docs/1.2_企劃書.md 六)
  // 動力紡紗機: the spinning wheel's recipes, four at once, twice as fast.
  powered_spinning_wheel: { demand: 2, batch: 4, from: "spinning_wheel", speed: 2 },
  // 動力織布機: the weaving loom's, four at once, twice as fast.
  powered_loom: { demand: 2, batch: 4, from: "weaving_loom", speed: 2 },
  // 鞣製槽: the tanning rack's, eight hides at once, in the rack's time.
  tanning_vat: { demand: 2, batch: 8, from: "tanning_rack", speed: 1 },
};

/** 自動熟成庫: holds AGING_SLOTS batches of the aging rack's recipes, each aging on its own. */
export const AGING_CELLAR = { demand: 1, from: "aging_rack" };
export const AGING_SLOTS = 8;

/** Ticks one clock pass stands for (core/clock.js CLOCK_INTERVAL). */
export const PASS_TICKS = 600;

/** 屠體分切機: takes a carcass from a carcass hook rack beside it (or the container above) and
 *  cuts it through inside, every cut into the container below. */
export const CARCASS_CUTTER = { demand: 4, passes: 2 };

/** 煙燻房: burns wood, needs no power. Smokes SMOKEHOUSE_SLOTS pieces at once, twice as fast as air-drying. */
export const SMOKEHOUSE_SLOTS = 8;
/** Fuel: clock passes one item burns. Logs are any item tagged minecraft:logs. */
export const SMOKEHOUSE_FUEL = { "minecraft:charcoal": 16, logs: 12 };
/** Passes of fuel the firebox holds. */
export const SMOKEHOUSE_CAPACITY = 192;
/** Ticks a cheese wheel takes to smoke (the meat takes half the air-drying time). */
export const SMOKE_CHEESE_TICKS = 24000;

/** 集蛋輸送帶: carries the eggs of the nest box above it along the belt to a container below any belt of the row. */
export const EGG_CONVEYOR = { demand: 1, reach: 32 };
/** 照蛋機: fertilized eggs from the container above go below, other eggs to a container beside it. */
export const EGG_SORTER = { demand: 1, perPass: 16 };

/** Every machine block, in the order the guidebook and tests list them. */
// --- 1.2 M19 飼料廠、循環與能源 (systems/biogas.js) ------------------------------------

/** 輸料管: feed pipes joined face to face, up to `reach` of them, carry feed from any container
 *  beside the line to every auto feeder under a pipe of it. No power. */
export const FEED_PIPE = { reach: 16 };

/** 刮糞板: each clock pass with power, scrapes the manure along a straight line in front of it, up
 *  to `reach` blocks, into the container at the end of the line. */
export const MANURE_SCRAPER = { demand: 1, reach: 16 };

/** 沼氣池: what goes in, how much gas (passes of the biogas engine) and sludge each makes. Every
 *  `sludgePerFertilizer` sludge is one fertilizer. It digests `digestPerPass` gas a clock pass. */
export const BIOGAS = {
  inputs: {
    "kaleidoscope_ranching:manure_item": { gas: 4, sludge: 2 },
    "kaleidoscope_ranching:dried_yak_dung": { gas: 4, sludge: 2 },
    "kaleidoscope_ranching:food_waste": { gas: 2, sludge: 1 },
    "kaleidoscope_ranching:whey": { gas: 2, sludge: 1, returns: "minecraft:glass_bottle" },
  },
  sludgePerFertilizer: 8,
  digestPerPass: 2,
  /** Undigested feedstock (in gas) the tank holds. */
  rawCapacity: 256,
  /** Gas stored, ready for the engine. */
  gasCapacity: 128,
  /** Steps of the dome gauge (state `gas`). */
  gaugeSteps: 4,
};

/** 灑水器: with power and water beside it, once a day waters a square of `radius` round it:
 *  up to `regrow` bare dirt blocks turn back to grass, and every alfalfa plant grows a stage. */
export const SPRINKLER = { demand: 1, radius: 4, regrow: 8 };

/** 剪毛站: each clock pass with power, shears the adults within `radius` blocks of it, into the
 *  container below. Sheep and alpacas as with shears (they regrow by grazing); goats, yaks and
 *  rabbits give `daily` once a day each. */
export const SHEARING_STATION = {
  demand: 2,
  radius: 2,
  daily: { goat: "goat_cashmere", yak: "yak_hair", rabbit: "rabbit_fur" },
};

// --- 1.2 M21 保養 (systems/maintenance.js) ------------------------------------------------

/** Maintenance, on unless turned off in the notebook's settings. A machine counts the clock passes
 *  it works: after `oilPasses` (7 days) it wants oil and runs at `oilSpeed`; after `dustPasses`
 *  (3 days) dust has settled on it and it runs at `dustSpeed`, until a cleaning brush takes it off.
 *  Neither ever breaks a machine. */
export const MAINTENANCE = { oilPasses: 280, dustPasses: 120, oilSpeed: 0.5, dustSpeed: 0.75 };

export const MACHINE_IDS = [...Object.keys(MACHINES), "aging_cellar", "carcass_cutter", "egg_conveyor", "egg_sorter", "manure_scraper", "sprinkler", "shearing_station"];
