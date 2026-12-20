// Feed table. Each feed item gives `units` of a trough "kind".
// Trough state `kaleidoscope_ranching:kind`: 0 empty, then the ids below.
// Tier (乾草 1 / 混合 2 / 精飼料 3): which animals a feed suits. Milk and eggs have no quality grades.

export const KIND = {
  EMPTY: 0,
  GRASS: 1, // 乾草·飼草 (ruminants, rabbits)
  GRAIN: 2, // 穀粒 (poultry)
  VEG: 3, // 蔬菜·廚餘 (pigs, rabbits)
  MIXED: 4, // 混合飼料 (everyone)
  CONCENTRATE: 5, // 精飼料 (everyone)
  SILAGE: 6, // 1.1 青貯料 (ruminants only)
  CALCIUM: 7, // 1.1 鈣質飼料 (poultry only)
};

export const KIND_TIER = {
  [KIND.GRASS]: 1,
  [KIND.GRAIN]: 1,
  [KIND.VEG]: 1,
  [KIND.MIXED]: 2,
  [KIND.CONCENTRATE]: 3,
  // 1.1: concentrate-grade feeds for one group only (企劃書 1.1 八、孵化與飼料線).
  [KIND.SILAGE]: 3,
  [KIND.CALCIUM]: 3,
};

/** itemId → { kind, units } */
export const FEEDS = {
  "kaleidoscope_ranching:forage": { kind: KIND.GRASS, units: 1 },
  "kaleidoscope_ranching:alfalfa": { kind: KIND.GRASS, units: 1 },
  "minecraft:wheat": { kind: KIND.GRASS, units: 1 },
  "minecraft:hay_block": { kind: KIND.GRASS, units: 9 },

  "minecraft:wheat_seeds": { kind: KIND.GRAIN, units: 1 },
  "minecraft:beetroot_seeds": { kind: KIND.GRAIN, units: 1 },
  "minecraft:pumpkin_seeds": { kind: KIND.GRAIN, units: 1 },
  "minecraft:melon_seeds": { kind: KIND.GRAIN, units: 1 },
  "minecraft:torchflower_seeds": { kind: KIND.GRAIN, units: 1 },

  "minecraft:carrot": { kind: KIND.VEG, units: 1 },
  "minecraft:potato": { kind: KIND.VEG, units: 1 },
  "minecraft:beetroot": { kind: KIND.VEG, units: 1 },
  "minecraft:apple": { kind: KIND.VEG, units: 1 },
  // 廚餘 (proposal: 豬吃廚餘): scraps from the food waste bin.
  "kaleidoscope_ranching:food_waste": { kind: KIND.VEG, units: 1 },

  // 1.1 內臟線: offal nobody cooked is pig feed (企劃書: 沒用完的生內臟可以餵豬).
  ...Object.fromEntries(
    ["pork_liver", "pig_intestine", "chicken_gizzard", "duck_blood", "goose_liver", "beef_tripe", "cleaned_intestine", "cleaned_tripe"]
      .map((id) => [`kaleidoscope_ranching:${id}`, { kind: KIND.VEG, units: 1 }])
  ),

  "kaleidoscope_ranching:mixed_feed": { kind: KIND.MIXED, units: 1 },
  // 乳清餵豬 (proposal, by-products line): whey from the cheese press fills a
  // trough as mixed feed, so pigs and cattle drink it.
  // `returns`: the container left over once it is poured in (the bottle comes back).
  "kaleidoscope_ranching:whey": { kind: KIND.MIXED, units: 2, returns: "minecraft:glass_bottle" },
  "kaleidoscope_ranching:concentrate_feed": { kind: KIND.CONCENTRATE, units: 1 },
  // 1.2 M17 乳品廠: the spray dryer's powders keep, and fill a trough as concentrate.
  "kaleidoscope_ranching:milk_powder": { kind: KIND.CONCENTRATE, units: 2 },
  "kaleidoscope_ranching:whey_powder": { kind: KIND.CONCENTRATE, units: 2 },
  "kaleidoscope_ranching:silage": { kind: KIND.SILAGE, units: 1 },
  "kaleidoscope_ranching:calcium_feed": { kind: KIND.CALCIUM, units: 1 },
  // 1.2 M19 製粒機: pellets fill a trough as two of their feed; auto feeders take them first.
  "kaleidoscope_ranching:mixed_feed_pellets": { kind: KIND.MIXED, units: 2, pellet: true },
  "kaleidoscope_ranching:concentrate_pellets": { kind: KIND.CONCENTRATE, units: 2, pellet: true },
  "kaleidoscope_ranching:calcium_pellets": { kind: KIND.CALCIUM, units: 2, pellet: true },
};

/** External feeds registered at runtime (M5 API will call this). */
const BUILTIN_FEEDS = new Set(Object.keys(FEEDS));

/** External feeds (the public API's register_feed). Built-ins win (企劃書 API 規則); re-registering an external feed updates it. */
export function registerFeed(itemId, kind, units = 1) {
  if (BUILTIN_FEEDS.has(itemId)) return false;
  FEEDS[itemId] = { kind, units };
  return true;
}

// --- Optional: Kaleidoscope Fishing Voyage (森羅物語：漁歌) -----------------
// 企劃書 系列定位: 漁歌的雜魚、魚骨可做成家禽飼料. These items exist only when
// Fishing Voyage is installed, so api/fishing.js registers them as feed after
// Fishing answers its api_ping; without Fishing nothing refers to them (a
// crafting recipe would log an error for the unknown item).
export const FISHING_FEEDS = {
  "kaleidoscope_fishing:fish_offal": { kind: KIND.GRAIN, units: 2 }, // 魚雜
  "kaleidoscope_fishing:fish_bones": { kind: KIND.GRAIN, units: 1 }, // 魚骨
};
