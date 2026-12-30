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
let started = false;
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
