// 飼料袋: holds up to 64 units of one feed kind.
//   sneak + use in the air → gather that kind of feed from your inventory
//   use on a trough or a hay rack → pour it in (handled by the block's interact)

import { CARE } from "../data/care_config.js";
import { FEEDS, KIND } from "../data/feeds.js";
import { addToTrough } from "../custom_components/trough.js";
import { setMainhand, getState } from "../utils/world_util.js";
import { cue, refuse, levelPitch } from "../core/feedback.js";
import { give } from "../core/inventory.js";

export const FEED_BAG = "kaleidoscope_ranching:feed_bag";

export function readBag(bag) {
  return {
    kind: bag.getDynamicProperty("kr:bag_kind") ?? KIND.EMPTY,
    units: bag.getDynamicProperty("kr:bag_units") ?? 0,
  };
}
/** Puts the bag back in the hand holding `units` of `kind`. */
export function writeBag(player, bag, kind, units) {
  bag.setDynamicProperty("kr:bag_kind", units > 0 ? kind : KIND.EMPTY);
  bag.setDynamicProperty("kr:bag_units", units);
  bag.setLore([`§7${units} / ${CARE.FEED_BAG_CAPACITY}`]);
  setMainhand(player, bag);
}
/** The bag rustles, higher the fuller it is (its lore holds the count); an empty bag says no. */
function rustle(player, units) {
  if (units <= 0) return refuse(player);
  try {
    player.playSound("block.composter.fill", { pitch: levelPitch(units, CARE.FEED_BAG_CAPACITY), volume: 0.6 });
  } catch {}
}

const PRESSED = [KIND.MIXED, KIND.CONCENTRATE, KIND.CALCIUM];

/** Pours the bag into a trough; returns false when nothing went in (empty bag, full trough, other feed). */
export function bagToTrough(player, bag, trough) {
  const { kind, units } = readBag(bag);
  const room = CARE.TROUGH_CAPACITY - getState(trough, "fill");
  // ## Pressed feed goes in by whole pellets (two units): half a pellet would come back out of a
  // ## broken trough as a whole plain feed, which presses into more than it came from.
  const offer = PRESSED.includes(kind) && room < units ? room - (room % 2) : units;
  const accepted = offer > 0 ? addToTrough(trough, kind, offer) : 0;
  if (accepted <= 0) {
    refuse(player);
    return false;
  }
  writeBag(player, bag, kind, units - accepted);
  cue(trough, "block.composter.fill", { pitch: levelPitch(getState(trough, "fill"), CARE.TROUGH_CAPACITY) });
  return true;
}

/** The kind of feed the inventory (but the slot in hand) holds most of, in units. */
function mostKind(inv, skip) {
  const totals = new Map();
  for (let i = 0; i < inv.size; i++) {
    const s = i === skip ? undefined : inv.getItem(i);
    const feed = s && FEEDS[s.typeId];
    if (feed) totals.set(feed.kind, (totals.get(feed.kind) ?? 0) + s.amount * feed.units);
  }
  let most = KIND.EMPTY;
  for (const [kind, total] of totals) if (total > (totals.get(most) ?? 0)) most = kind;
  return most;
}

export function gatherIntoBag(player, bag) {
  let { kind, units } = readBag(bag);
  const before = units;
  const emptied = [];
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  // ## An empty bag takes the feed you carry most of, not the first one it meets: a few apples
  // ## in the hotbar are your lunch.
  if (kind === KIND.EMPTY) kind = mostKind(inv, player.selectedSlotIndex);
  for (let i = 0; i < inv.size && units < CARE.FEED_BAG_CAPACITY; i++) {
    if (i === player.selectedSlotIndex) continue;
    const s = inv.getItem(i);
    const feed = s && FEEDS[s.typeId];
    if (!feed || feed.kind !== kind) continue;
    const n = Math.min(s.amount, Math.floor((CARE.FEED_BAG_CAPACITY - units) / feed.units));
    if (n <= 0) continue;
    units += n * feed.units;
    if (s.amount > n) {
      s.amount -= n;
      inv.setItem(i, s);
    } else inv.setItem(i, undefined);
    if (feed.returns) emptied.push([feed.returns, n]);
  }
  for (const [item, n] of emptied) give(player, item, n);
  writeBag(player, bag, kind, units);
  if (units > before) rustle(player, units);
  else refuse(player);
}

export const feedBagComponent = {
  onUse({ source, itemStack }) {
    if (!source || !itemStack) return;
    if (source.isSneaking) gatherIntoBag(source, itemStack);
    else rustle(source, readBag(itemStack).units);
  },
};
