// 1.2 工業更新 M16 動力系統 (docs/1.2_企劃書.md 一): power sources, transmission and the
// rules of a power network. Read by systems/power.js, tools/gen_blocks.mjs and the guidebook.
//
// A network is every power block joined face to face (a shaft only along its axis), plus the
// pulleys a drive belt links. Its supply is the sum of its sources' output in 轉; machines on it
// share the supply: when they ask for more than it gives, all of them run slower by the same
// ratio, never stop and never break.
//
// Plain data: no @minecraft imports (scripts/ARCHITECTURE.md).

/** A network of more than this many blocks does not turn at all. */
export const NETWORK_LIMIT = 64;

/** Blocks a drive belt can span between two belt pulleys. */
export const BELT_REACH = 8;

/** Transmission blocks: how each joins its neighbours. */
export const TRANSMISSION = {
  shaft: "axis", // only the two faces along its axis (state `vertical`, else its facing)
  gearbox: "all",
  belt_pulley: "all", // and the pulley its belt links
  clutch: "all", // joins nothing while it has a redstone signal
};

/** Power sources: output in 轉 (systems/power.js decides each clock pass whether they give it). */
export const SOURCES = {
  // Flowing water within WATER_REACH blocks below the wheel.
  water_wheel: { output: 4 },
  // Open sky above; WINDMILL_BASE at or below Y WINDMILL_FROM, one more for every WINDMILL_STEP higher.
  windmill: { output: 2 },
  // Burning fuel, with water beside it.
  steam_boiler: { output: 8 },
  // A fed, watered and cared-for adult tied to it, before dusk.
  treadmill: { output: 2 },
  // 1.2 M19: gas from a biogas digester beside it, BIOGAS_ENGINE_GAS a pass (systems/biogas.js).
  biogas_engine: { output: 6 },
};

/** Gas the biogas engine burns a clock pass while it runs. */
export const BIOGAS_ENGINE_GAS = 1;

export const WATER_REACH = 2;
export const WINDMILL_BASE = 2;
export const WINDMILL_MAX = 6;
export const WINDMILL_FROM = 64;
export const WINDMILL_STEP = 16;

/** Ranch clock passes (30 seconds each) one item of fuel keeps the boiler going. */
export const BOILER_FUEL = {
  "minecraft:coal": 16,
  "minecraft:charcoal": 16,
  "minecraft:coal_block": 160,
  "kaleidoscope_ranching:dried_yak_dung": 8,
  "kaleidoscope_ranching:beef_tallow": 8,
  "kaleidoscope_ranching:mutton_tallow": 8,
  "minecraft:blaze_rod": 24,
};
/** Passes of fuel a boiler can hold. */
export const BOILER_CAPACITY = 640;

/** Animals that walk a treadmill (adults only). */
export const TREADMILL_ANIMALS = ["cow", "buffalo", "yak", "alpaca"];
/** Time of day (ticks) from which a treadmill animal is too tired to walk, until the next morning. */
export const TREADMILL_DUSK = 12000;

/** Ticks between two steps of the turning parts at full speed; a slowed network steps half as often. */
export const TURN_TICKS = 4;
/** Turning parts only move within this many blocks of a player, */
export const TURN_RANGE = 48;
/** and no deeper than this below one: a factory underground stands still for a player on the surface. */
export const TURN_BELOW = 16;
/** Ticks between two looks at the clutches' redstone signals (a stone button is on for 20). */
export const CLUTCH_TICKS = 10;
/** Positions of a turning part (bones <part>_0 .. <part>_3). */
export const TURN_FRAMES = 4;

/** The boiler's gauge: 0 cold, 1..GAUGE_STEPS how much of its network's supply is asked for. */
export const GAUGE_STEPS = 4;
