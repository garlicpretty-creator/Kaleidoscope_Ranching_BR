// 廚餘桶 (food waste bin): leftover food becomes pig and rabbit feed.
//
// Use the bin holding any food to scrape one into it (sneak to tip in the whole
// stack). Each food becomes one portion of 廚餘 (food_waste), a vegetable-kind
// feed (data/feeds.js). Use it with anything else, or an empty hand, to take
// all the scraps out. A bowl, bottle or cup the food came in is handed back. Breaking the bin drops what is inside. The bin holds 32
// portions; its `fill` state (0..4) shows how full it is.

import { ItemStack } from "@minecraft/server";
import { clearBlockData, getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { rid } from "../core/ids.js";
import { consumeMainHand, give, isCreative, mainHand } from "../core/inventory.js";
import { levelPitch, refuse } from "../core/feedback.js";

export const CAPACITY = 32;
export const STATE_FILL = rid("fill");
export const FOOD_WASTE = rid("food_waste");
const BIN = rid("food_waste_bin");

/** Whether an item can go in the bin: anything edible except the scraps themselves. */
export function isScrapable(item) {
  if (!item || item.typeId === FOOD_WASTE) return false;
  return Boolean(item.getComponent("minecraft:food")) || item.hasTag("minecraft:is_food");
}

// ## Scripts cannot read the food component of a vanilla item (all but the apple have none), only its
// ## tag: these are the vanilla foods that leave something behind.
const VANILLA_LEFT = {
  "minecraft:mushroom_stew": "minecraft:bowl",
  "minecraft:rabbit_stew": "minecraft:bowl",
  "minecraft:beetroot_soup": "minecraft:bowl",
  "minecraft:suspicious_stew": "minecraft:bowl",
  "minecraft:honey_bottle": "minecraft:glass_bottle",
};

/** The bowl, bottle or cup left when the food is eaten, if any. */
function containerLeft(item) {
  if (VANILLA_LEFT[item.typeId]) return VANILLA_LEFT[item.typeId];
  try {
    return item.getComponent("minecraft:food")?.usingConvertsTo || undefined;
  } catch {
    return undefined; // ## the game may refuse to read it on a food without one
  }
}

/** 0..4 by how full the bin is; any scraps at all show at least the first level. */
export function fillLevel(count) {
  return count <= 0 ? 0 : Math.min(4, Math.ceil((count / CAPACITY) * 4));
}

const countOf = (block) => Number(getBlockData(block, {})?.count ?? 0);

function store(block, count) {
  if (count > 0) setBlockData(block, { count });
  else clearBlockData(block.dimension, block.location);
  block.setPermutation(block.permutation.withState(STATE_FILL, fillLevel(count)));
}

export const foodWasteBinComponent = {
  onPlayerInteract({ block, player }) {
    if (!player || block.typeId !== BIN) return; // ## gone in the same tick
    const item = mainHand(player)?.getItem();
    const count = countOf(block);
    if (isScrapable(item)) {
      if (count >= CAPACITY) return refuse(player); // full
      const amount = Math.min(player.isSneaking ? item.amount : 1, CAPACITY - count);
      const container = containerLeft(item);
      consumeMainHand(player, amount);
      if (container && !isCreative(player)) give(player, container, amount);
      store(block, count + amount);
      // The fill shows in the bin (fill state); the sound rises as it fills.
      block.dimension.playSound("block.composter.fill", block.location, { pitch: levelPitch(count + amount, CAPACITY) });
      return;
    }
    if (count <= 0) return refuse(player); // nothing to take
    give(player, FOOD_WASTE, count);
    store(block, 0);
    block.dimension.playSound("block.composter.empty", block.location);
  },

  onBreak({ block, dimension, brokenBlockPermutation }) {
    const where = dimension ?? block.dimension;
    const data = takeBlockData(where, block.location, null, brokenBlockPermutation?.type?.id);
    const count = Number(data?.count ?? 0);
    if (count <= 0) return;
    const at = { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 };
    for (let left = count; left > 0; left -= 64) where.spawnItem(new ItemStack(FOOD_WASTE, Math.min(64, left)), at);
  },
};
