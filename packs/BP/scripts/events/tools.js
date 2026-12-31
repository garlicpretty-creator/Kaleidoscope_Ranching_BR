// Item custom components: 肥料 and 糞叉.

import { BlockStates } from "@minecraft/server";
import { CARE } from "../data/care_config.js";
import { DRIED_YAK_DUNG, MANURE_BLOCK, MANURE_ITEM } from "../custom_components/manure.js";
import { takeBlockData } from "../core/blockStore.js";
import { refuse } from "../core/feedback.js";
import { registerBlockInteraction } from "../core/interact.js";
import { today } from "../core/time.js";
import { consumeMainhand, damageMainhand, dropAt, center } from "../utils/world_util.js";

/**
 * Vanilla blocks fertilizer works on. ## A short list, as cactus, reeds, fire, leaf litter and
 * ## petals have an `age` or `growth` state too.
 */
const VANILLA_CROPS = new Set(
  ["wheat", "carrots", "potatoes", "beetroot", "melon_stem", "pumpkin_stem", "nether_wart", "cocoa", "sweet_berry_bush", "torchflower_crop", "pitcher_crop"].map((id) => `minecraft:${id}`)
);

/** Crops whose `growth` accepts more values than they have stages: the last real one. */
const RIPE = { "minecraft:sweet_berry_bush": 3, "minecraft:torchflower_crop": 1, "minecraft:pitcher_crop": 4 };

/** Find an integer growth-like state on any crop (vanilla, Cookery, Ranching). */
function growthState(permutation) {
  const states = permutation.getAllStates();
  for (const name of Object.keys(states)) {
    const short = name.includes(":") ? name.split(":")[1] : name;
    if (!["growth", "age", "growth_stage", "stage"].includes(short)) continue;
    if (typeof states[name] !== "number") continue;
    const values = BlockStates.get(name)?.validValues ?? [];
    const max = Math.max(...values.filter((v) => typeof v === "number"));
    if (Number.isFinite(max)) return { name, value: states[name], max };
  }
  return null;
}

/**
 * The crop a few stages on, or null when it cannot grow.
 * ## Blocks share a state's values (`age` runs to 15), so a crop that is ripe earlier (nether wart
 * ## at 3, cocoa at 2) refuses the values above it: take the largest step it accepts. An add-on's
 * ## block (Cookery's tea tree, ripe at 5) does not refuse, it quietly takes its first value.
 */
function grown(permutation) {
  const g = growthState(permutation);
  if (!g) return null;
  const max = Math.min(g.max, RIPE[permutation.type.id] ?? g.max);
  for (let step = Math.min(CARE.FERTILIZER_STAGES, max - g.value); step > 0; step--) {
    try {
      const next = permutation.withState(g.name, g.value + step);
      if (next.getState(g.name) === g.value + step) return next;
    } catch {}
  }
  return null;
}

const FERTILIZER = "kaleidoscope_ranching:fertilizer";
const COOKERY = "kaleidoscope_cookery:";
const PITCHER = "minecraft:pitcher_crop";
/** From this growth on a pitcher plant is two blocks tall. */
const PITCHER_TALL = 3;

/** Every block of the crop `block` belongs to: Cookery's rice stands in three that grow as one. */
function sections(block) {
  const at = block.permutation.getState(`${COOKERY}location`);
  if (typeof at !== "number") return [block];
  return [0, 1, 2].map((n) => block.offset({ x: 0, y: n - at, z: 0 })).filter((b) => b?.typeId === block.typeId);
}

/** Fertilizer used on a block: the crop grows a few stages. */
function fertilize(clicked, player) {
  const upper = clicked.typeId === PITCHER && clicked.permutation.getState("upper_block_bit");
  const block = upper ? clicked.below() : clicked;
  if (!block) return;
  // ## Of Ranching's own blocks only alfalfa grows: the `stage` of a compost bin or a station is
  // ## its work, and fertilizer must not finish that.
  if (block.typeId.startsWith("kaleidoscope_ranching:") && block.typeId !== "kaleidoscope_ranching:alfalfa_crop") return;
  if (block.typeId.startsWith("minecraft:") && !VANILLA_CROPS.has(block.typeId)) return;
  const next = grown(block.permutation);
  if (!next) return;
  try {
    if (block.typeId === PITCHER && next.getState("growth") >= PITCHER_TALL) {
      const above = block.above();
      if (!above?.isAir && above?.typeId !== PITCHER) return refuse(player); // no room to grow
      above.setPermutation(next.withState("upper_block_bit", true));
    }
    const { name, value } = growthState(next);
    for (const section of sections(block)) section.setPermutation(section.permutation.withState(name, value));
  } catch {
    return;
  }
  consumeMainhand(player, 1);
  block.dimension.spawnParticle("minecraft:crop_growth_emitter", center(block));
  block.dimension.playSound("item.bone_meal.use", block.location);
}

export const fertilizerComponent = {
  onUseOn({ source, block }) {
    if (source && block?.isValid) fertilize(block, source);
  },
};

// ## Cookery's crops answer clicks themselves (harvest), so fertilizer's onUseOn never reaches them.
// ## A ripe one is left to that harvest.
registerBlockInteraction({
  id: "fertilizer",
  match: ({ block, item }) => item?.typeId === FERTILIZER && block.typeId.startsWith(COOKERY) && !!grown(block.permutation),
  handle: ({ block, player }) => fertilize(block, player),
});

export const manureForkComponent = {
  onUseOn({ source, block }) {
    if (!source || !block) return;
    const dim = block.dimension;
    const { x, y, z } = block.location;
    let n = 0;
    let dried = 0;
    const day = today();
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (let dy = -1; dy <= 1; dy++) {
          const loc = { x: x + dx, y: y + dy, z: z + dz };
          try {
            if (dim.getBlock(loc)?.typeId === MANURE_BLOCK) {
              const yakDay = takeBlockData(dim, loc, null, MANURE_BLOCK)?.yak_day;
              dim.setBlockType(loc, "minecraft:air");
              if (yakDay !== undefined && day > yakDay) dried++;
              else n++;
            }
          } catch {}
        }
    if (n + dried === 0) return;
    if (n) dropAt(dim, center(block), MANURE_ITEM, n);
    if (dried) dropAt(dim, center(block), DRIED_YAK_DUNG, dried);
    dim.playSound("dig.gravel", block.location);
    damageMainhand(source);
  },
};
