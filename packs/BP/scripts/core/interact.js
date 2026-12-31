// One router for "player uses something on an animal".
//
// ## Several milestones react to player interactions (M1 breeding, M2 petting
// ## and brushing, M3 milking and bottle feeding). Bedrock gives every
// ## subscriber the same event, so without a router two systems could both
// ## act on one click. Handlers register here; the first whose `match` returns
// ## true consumes the interaction and the vanilla interaction is cancelled.

//
// ## `handle` runs a tick after the click, and a lot can happen in that tick: the player scrolls
// ## to another slot (the handler would use up, or a crate replace, the wrong item), or a second
// ## click lands on the same animal (one fleece paid out twice). So a click only counts while the
// ## item it was made with is still in hand, and an animal answers one click per tick.
// ## `match` is not asked again: the player may have stood up since the click.

import { system, world } from "@minecraft/server";
import { mainHand } from "./inventory.js";

/**
 * @typedef {object} EntityInteraction
 * @property {string} id                 For logs.
 * @property {number} [priority]         Lower runs first. Default 100.
 * @property {(ctx: InteractContext) => boolean} match   Read-only check; runs in a before-event.
 * @property {(ctx: InteractContext) => void} handle     Runs one tick later with full write access.
 *
 * @typedef {object} InteractContext
 * @property {import("@minecraft/server").Player} player
 * @property {import("@minecraft/server").Entity} entity
 * @property {import("@minecraft/server").ItemStack | undefined} item   Main-hand item at click time.
 */

const handlers = [];
const blockHandlers = [];
let started = false;
let blocksStarted = false;
const acted = new Set(); // ids of the animals that answered a click in tick `actedAt`
let actedAt = -1;

/** Whether a click may act now; an animal it may act on is taken for this tick. */
function claim({ player, entity, item }) {
  if (mainHand(player)?.getItem()?.typeId !== item?.typeId) return false;
  if (actedAt !== system.currentTick) {
    actedAt = system.currentTick;
    acted.clear();
  }
  if (acted.has(entity.id)) return false;
  acted.add(entity.id);
  return true;
}

/** @param {EntityInteraction} handler */
export function registerEntityInteraction(handler) {
  handlers.push({ priority: 100, ...handler });
  handlers.sort((a, b) => a.priority - b.priority);
  start();
}

function start() {
  if (started) return;
  started = true;
  world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    const ctx = { player: event.player, entity: event.target, item: event.itemStack };
    for (const handler of handlers) {
      let matched = false;
      try {
        matched = handler.match(ctx);
      } catch (error) {
        console.warn(`[kaleidoscope_ranching] interaction ${handler.id} match failed: ${error}`);
      }
      if (!matched) continue;
      event.cancel = true;
      system.run(() => {
        if (!ctx.entity.isValid || !ctx.player.isValid) return;
        try {
          if (claim(ctx)) handler.handle(ctx);
        } catch (error) {
          console.warn(`[kaleidoscope_ranching] interaction ${handler.id} failed: ${error}`);
        }
      });
      return;
    }
  });
}

// --- a held item used on a block ---------------------------------------------------------
//
// ## The game gives a click to one side only: when the block answers onPlayerInteract itself (the
// ## aging cellar, a Cookery crop, a crafting table), the held item's onUseOn is never called. An
// ## item that must work on such a block registers here: the click is taken before the block sees it.

/**
 * @typedef {object} BlockInteraction
 * @property {string} id   For logs.
 * @property {(ctx: BlockContext) => boolean} match   Read-only check; runs in a before-event.
 * @property {(ctx: BlockContext) => void} handle     Runs one tick later with full write access.
 *
 * @typedef {object} BlockContext
 * @property {import("@minecraft/server").Player} player
 * @property {import("@minecraft/server").Block} block
 * @property {import("@minecraft/server").ItemStack | undefined} item   Main-hand item at click time.
 */

/** @param {BlockInteraction} handler */
export function registerBlockInteraction(handler) {
  blockHandlers.push(handler);
  if (blocksStarted) return;
  blocksStarted = true;
  world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    if (!event.block.isValid) return; // ## at the rim of the loaded area: reading it throws
    const ctx = { player: event.player, block: event.block, item: event.itemStack };
    const handler = blockHandlers.find(({ id, match }) => {
      try {
        return match(ctx);
      } catch (error) {
        console.warn(`[kaleidoscope_ranching] interaction ${id} match failed: ${error}`);
        return false;
      }
    });
    if (!handler) return;
    event.cancel = true;
    if (!event.isFirstEvent) return; // the button is held down: one use a press
    nextTick(ctx.block, ctx.player, () => {
      if (mainHand(ctx.player)?.getItem()?.typeId === ctx.item?.typeId) handler.handle(ctx);
    });
  });
}

/**
 * Runs `act(block, player)` a tick after a click on `block`.
 * ## Not when the block has gone or changed in that tick: what the player held would go into nothing.
 */
export function nextTick(block, player, act) {
  const { typeId } = block;
  system.run(() => {
    if (player.isValid && block.isValid && block.typeId === typeId) act(block, player);
  });
}
