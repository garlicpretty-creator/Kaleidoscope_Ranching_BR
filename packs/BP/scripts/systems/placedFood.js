// Dishes put down to share (data/placedFoods.js rows with `eat`): the dish item
// places the block, and each use eats one portion, whoever uses it. The `cut`
// state hides one portion (piece_4 first); the last portion leaves air and
// hands back the dish's bowl, if it has one. Like every Ranching food, it can be
// eaten even with a full hunger bar.
//
// ## A portion is eaten with a one-tick saturation effect: level n restores n
// ## hunger points (and 2n saturation), which is how the item's own food value
// ## is split across the portions without touching the hunger attribute.
//
// Breaking an untouched dish gives the item back. A started dish gives nothing
// but its bowl: the portions left cannot be picked up again.
//
// Drinks (rows with one portion) are drunk in one go: the item's hunger, its
// container back, and the block is gone, so a drink standing there is always
// untouched; like every dish, even with a full hunger bar. (The effect's saturation is 2 x hunger, a little more than the item's own
// 2 x hunger x saturation_modifier.)

import { ItemStack } from "@minecraft/server";
import { rid } from "../core/ids.js";
import { give } from "../core/inventory.js";
import { takeAway, wasTaken } from "../core/takeAway.js";
import { PLACED_FOODS } from "../data/placedFoods.js";
import { STATE_CUT } from "./cheeseWheel.js";
import { STEAM_SECONDS, addFx } from "./blockFx.js";

/** {block id: row} for the dishes eaten in place. */
export const EATEN = Object.fromEntries(PLACED_FOODS.filter((food) => food.eat).map((food) => [rid(food.block), food]));

const eatenOf = (permutation) => Number(permutation?.getState(STATE_CUT) ?? 0);

/** What breaking the dish gives back, given how many portions were already eaten. */
export function leftovers(eaten, blockId) {
  const food = EATEN[blockId];
  if (!food) return undefined;
  if (eaten <= 0) return rid(food.item);
  return food.gives;
}

export const placedFoodComponent = {
  // 1.1 追加 方塊動畫: a hot dish just set down steams for a while (systems/blockFx.js).
  onPlace({ block }) {
    const food = EATEN[block.typeId];
    if (food && !food.cold) addFx(block, "steam", { seconds: STEAM_SECONDS });
  },

  onPlayerInteract({ block, player }) {
    const food = EATEN[block.typeId];
    if (!player || !food) return;
    player.addEffect("saturation", 1, { amplifier: food.eat - 1, showParticles: false });
    block.dimension.playSound(food.drink ? "random.drink" : "random.eat", block.location);
    const eaten = eatenOf(block.permutation) + 1;
    if (eaten < food.portions) return block.setPermutation(block.permutation.withState(STATE_CUT, eaten));
    takeAway(block);
    if (food.gives) give(player, food.gives, 1);
  },

  // Only for a dish that was broken: one eaten up has nothing left to give (core/takeAway.js).
  onBreak({ block, dimension, brokenBlockPermutation }) {
    if (wasTaken({ block, dimension })) return;
    const typeId = leftovers(eatenOf(brokenBlockPermutation), brokenBlockPermutation?.type?.id);
    if (!typeId) return;
    const at = { x: block.location.x + 0.5, y: block.location.y + 0.3, z: block.location.z + 0.5 };
    (dimension ?? block.dimension).spawnItem(new ItemStack(typeId, 1), at);
  },
};
