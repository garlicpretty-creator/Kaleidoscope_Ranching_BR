// M3: the butcher rack. A carcass is hung on the rack and cut one stroke at a
// time with a kitchen knife (Cookery's tag), a sword or an axe. Each stroke
// gives the next entry of data/butcher.js; the last one empties the rack.
// Sneaking with the blade cuts every stroke left in a row (cutThrough).
//
// 1.1 掛架風乾: an empty rack also air-dries up to DRYING_SLOTS pieces
// (data/processing.js DRYING). Each piece keeps its own start time; using the
// rack takes down every piece that is done. A drying rack takes no carcass.
// Each strip shows how far it has got by its colour (fresh, half dry, dried), kept up to
// date by the block clock while the rack is loaded.

import { ItemStack, system, world } from "@minecraft/server";
import { DURABILITY_PER_STROKE, KNIFE_TAG, VANILLA_BLADE_TAGS } from "../data/butcher.js";
import { DRYING, DRYING_HALF, DRYING_SLOTS, DRYING_TICKS, dryingLook } from "../data/processing.js";
import { animalByCarcass, butcherEntry } from "../core/content.js";
import { clearBlockData, getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { defineClockBlock, startBlockClock, trackBlock, untrackBlock } from "../core/blockClock.js";
import { rid, shortId } from "../core/ids.js";
import { nowTick } from "../core/time.js";
import { emitRanchEvent } from "../core/events.js";
import { consumeMainHand, damageMainHand, dropItems, give, mainHand, takeItems } from "../core/inventory.js";
import { CARCASS_MALE, CARCASS_WOOL } from "./carcass.js";
import { refuse } from "../core/feedback.js";
import { APRON_SAVE_CHANCE, wearing } from "./textiles.js";

const STATE_CARCASS = "kaleidoscope_ranching:carcass";
const STATE_SKINNED = "kaleidoscope_ranching:skinned";
const STATE_CUT = "kaleidoscope_ranching:cut";
const STATE_DRYING = "kaleidoscope_ranching:drying";
const STATE_DRYING_MIX = "kaleidoscope_ranching:drying_mix";

const WOOL_COLORS = [
  "white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
  "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black",
];

// ## The rack's carcass state lists the built-in animals. A carcass from
// ## another add-on (api/ranchingApi.js) borrows one of those looks: the
// ## `look` it registered, else a cow for large carcasses and a chicken for small.
const LOOKS = new Set(["cow", "sheep", "goat", "pig", "chicken", "rabbit", "duck", "goose", "buffalo", "yak", "quail", "turkey", "alpaca"]);

/** Cuts for a carcass (full item id); data saved by older builds used short ids. */
export function cutsOf(carcass) {
  return butcherEntry(rid(carcass))?.cuts ?? [];
}

function lookOf(carcass) {
  const animal = animalByCarcass(rid(carcass));
  if (animal && LOOKS.has(animal.id)) return animal.id;
  const look = butcherEntry(rid(carcass))?.look;
  if (LOOKS.has(look)) return look;
  return animal?.largeCarcass === false ? "chicken" : "cow";
}


// --- 1.1 掛架風乾 ---------------------------------------------------------------

const RACK = "kaleidoscope_ranching:butcher_rack";

/** The dried result for a held item, or undefined if it cannot be dried. */
export function dryingResult(typeId) {
  if (!typeId?.startsWith("kaleidoscope_ranching:")) return undefined;
  const out = DRYING[shortId(typeId)];
  return out ? rid(out) : undefined;
}

// 1.1 漁歌握手: Fishing's sea salt, carried when hanging a piece, cures it a day sooner.
const SEA_SALT = "kaleidoscope_fishing:sea_salt";
const SALTED_TICKS = DRYING_TICKS - 24000;
const ticksOf = (piece) => (piece.salted ? SALTED_TICKS : DRYING_TICKS);

/** How far a piece has got: "dried" when done, "half" past DRYING_HALF of its time, else "fresh". */
export function pieceStage(piece, now = nowTick()) {
  const elapsed = now - piece.start;
  if (elapsed >= ticksOf(piece)) return "dried";
  return elapsed >= ticksOf(piece) * DRYING_HALF ? "half" : "fresh";
}

/** The rack's [drying, drying_mix] states for these pieces (data/processing.js DRYING_LOOKS). */
export function dryingStates(pieces, now = nowTick()) {
  const count = { dried: 0, half: 0, fresh: 0 };
  for (const piece of pieces.slice(0, DRYING_SLOTS)) count[pieceStage(piece, now)]++;
  return dryingLook(count.dried, count.half, count.fresh);
}

/** Shows the pieces hanging from the beam, driest first (bones dry_<n> and dry_<n>_<stage>). */
function showDrying(block, pieces) {
  const [row, col] = dryingStates(pieces ?? []);
  const permutation = block.permutation;
  if (permutation.getState(STATE_DRYING) === row && permutation.getState(STATE_DRYING_MIX) === col) return;
  try {
    block.setPermutation(permutation.withState(STATE_DRYING, row).withState(STATE_DRYING_MIX, col));
  } catch (error) {
    console.warn(`[kaleidoscope_ranching] butcher rack drying look ${row}/${col} not shown: ${error}`);
  }
}

/** Block clock pass: strips change colour on their own; a rack with nothing drying leaves the clock. */
function tickDrying(block) {
  const pieces = getBlockData(block)?.drying;
  showDrying(block, pieces);
  if (!pieces?.length) untrackBlock(RACK, block.dimension, block.location);
}

function hangToDry(block, player, item, data) {
  const pieces = data?.drying ?? [];
  if (pieces.length >= DRYING_SLOTS) return refuse(player); // every drying slot taken
  const salted = Boolean(takeItems(player, [SEA_SALT], 1));
  pieces.push({ item: item.typeId, start: nowTick(), ...(salted ? { salted: true } : {}) });
  consumeMainHand(player);
  setBlockData(block, { drying: pieces });
  showDrying(block, pieces);
  trackBlock(block);
  block.dimension.playSound("block.itemframe.add_item", block.location);
}

/** Takes down every finished piece; the rest stay up (their colour shows how far along they are). */
function takeDown(block, player, data) {
  const now = nowTick();
  const left = [];
  let taken = 0;
  for (const piece of data.drying) {
    if (now >= piece.start + ticksOf(piece)) {
      const out = dryingResult(piece.item);
      if (out) give(player, out, 1);
      taken++;
    } else left.push(piece);
  }
  if (left.length) setBlockData(block, { drying: left });
  else clearBlockData(block.dimension, block.location);
  showDrying(block, left);
  if (!left.length) untrackBlock(RACK, block.dimension, block.location);
  if (taken) block.dimension.playSound("random.pop", block.location);
  if (!taken) refuse(player); // nothing is done yet
}

// ## Racks saved before the drying pieces were drawn have the pieces in block data but a
// ## `drying` state of 0, and racks saved before the strips changed colour show every piece
// ## fresh. Once per session the stored racks are looked up, their states set from the data
// ## and the racks put on the block clock; racks in unloaded chunks are tried again later.
const STORE_KEY = /^kaleidoscope_ranching:block:(.+):(-?\d+),(-?\d+),(-?\d+)$/;
let savedRacks;

/** Brings the drying state of stored racks in line with their data. Returns how many could
 *  not be reached yet (their chunk is not loaded). */
export function showSavedDrying() {
  if (!savedRacks) {
    savedRacks = [];
    for (const id of world.getDynamicPropertyIds()) {
      const at = id.match(STORE_KEY);
      if (!at) continue;
      try {
        const record = JSON.parse(world.getDynamicProperty(id));
        if (record?.type === RACK && record.data?.drying?.length) {
          savedRacks.push({ dimension: at[1], location: { x: +at[2], y: +at[3], z: +at[4] } });
        }
      } catch {}
    }
  }
  savedRacks = savedRacks.filter(({ dimension, location }) => {
    let block;
    try {
      block = world.getDimension(dimension).getBlock(location);
    } catch {}
    if (!block) return true; // not loaded: try again later
    if (block.typeId !== RACK) return false;
    const pieces = getBlockData(block)?.drying;
    showDrying(block, pieces);
    if (pieces?.length) trackBlock(block);
    return false;
  });
  const left = savedRacks.length;
  if (!left) savedRacks = undefined; // done; a later call looks again
  return left;
}

/** Started with the other M3 systems (systems/m3.js). */
export function startSavedDrying() {
  defineClockBlock(RACK, "drying_racks", tickDrying);
  startBlockClock();
  const pass = () => {
    if (showSavedDrying() === 0) system.clearRun(timer);
  };
  const timer = system.runInterval(pass, 600);
  system.runTimeout(pass, 100);
}

export function isBlade(item) {
  if (!item) return false;
  return item.hasTag(KNIFE_TAG) || VANILLA_BLADE_TAGS.some((tag) => item.hasTag(tag));
}

/** Whether a cut applies to this carcass at all. */
function applies(cut, data) {
  if (cut.maleOnly && !data.male) return false;
  if (cut.ifUnshorn && data.wool === undefined) return false;
  return true;
}

/** Index of the next applicable cut at or after `from`, or -1. */
export function nextCut(cuts, data, from) {
  for (let i = from; i < cuts.length; i++) if (applies(cuts[i], data)) return i;
  return -1;
}

/** Rolls the items one cut yields: [{ typeId, amount }]. */
export function rollCut(cut, data) {
  if (cut.chance !== undefined && Math.random() >= cut.chance) return [];
  const [min, max] = cut.count;
  let amount = min + Math.floor(Math.random() * (max - min + 1));
  if (data.male && cut.maleBonus) amount += cut.maleBonus;
  let typeId = rid(cut.item);
  // The sheep's wool comes off in its own colour; other fleece (the alpaca's) is its own item.
  if (cut.ifUnshorn && cut.item === "minecraft:white_wool") typeId = `minecraft:${WOOL_COLORS[(data.wool ?? 0) & 15]}_wool`;
  return amount > 0 ? [{ typeId, amount }] : [];
}

/** Strokes that take the hide, wool or feathers: the carcass shows skinned from this stroke on.
 *  Carcasses from other add-ons that mark no skin cut count their first stroke as the skin. */
export function skinStrokes(cuts) {
  let last = -1;
  cuts.forEach((cut, i) => { if (cut.skin) last = i; });
  return last + 1 || 1;
}

/** Visual stage of a hanging carcass: whole with its skin, skinned, or partly cut. */
export function stageOf(cuts, stroke) {
  const skinned = stroke >= skinStrokes(cuts);
  const cut = stroke >= Math.max(skinStrokes(cuts) + 1, Math.ceil(cuts.length / 2));
  return { skinned: skinned || cut, cut };
}

function setVisual(block, data) {
  let permutation = block.permutation;
  if (!data) {
    permutation = permutation.withState(STATE_CARCASS, "none").withState(STATE_SKINNED, false).withState(STATE_CUT, false);
  } else {
    const { skinned, cut } = stageOf(cutsOf(data.carcass), data.stroke);
    permutation = permutation
      .withState(STATE_CARCASS, lookOf(data.carcass))
      .withState(STATE_SKINNED, skinned)
      .withState(STATE_CUT, cut);
  }
  block.setPermutation(permutation);
}

/** What a carcass item hangs as: { carcass, stroke, male, wool? }, at its first cut. */
export function carcassData(item) {
  const carcass = item.typeId;
  const data = { carcass, stroke: 0, male: false };
  try {
    data.male = item.getDynamicProperty(CARCASS_MALE) === true;
    const wool = item.getDynamicProperty(CARCASS_WOOL);
    if (typeof wool === "number") data.wool = wool;
  } catch {}
  data.stroke = Math.max(0, nextCut(cutsOf(carcass), data, 0));
  return data;
}

/** The carcass item back from hanging data that is still uncut (sex and fleece kept). */
export function carcassStack(data) {
  const carcass = new ItemStack(rid(data.carcass), 1);
  try {
    carcass.setDynamicProperty(CARCASS_MALE, data.male);
    if (data.wool !== undefined) carcass.setDynamicProperty(CARCASS_WOOL, data.wool);
  } catch {}
  return carcass;
}

/** Whether hanging data is still a whole carcass (no cut taken yet). */
export const isUncut = (data) => data.stroke === nextCut(cutsOf(data.carcass), data, 0);

/** Large carcasses (cows, pigs…) hang as a side of meat; small ones (birds, rabbits) as a bird. */
export function isLargeCarcass(carcass) {
  const animal = animalByCarcass(rid(carcass));
  if (animal) return animal.largeCarcass !== false;
  return lookOf(carcass) !== "chicken";
}

/** One stroke on hanging data: the player gets its yield, the blade wears. Returns the next
 *  stroke index, or -1 when the carcass is used up. */
export function strokeOnce(player, data) {
  const cuts = cutsOf(data.carcass);
  for (const { typeId, amount } of rollCut(cuts[data.stroke], data)) give(player, typeId, amount);
  // 1.1 皮圍裙: a leather apron sometimes spares the blade.
  if (!(wearing(player, "Chest", "leather_apron") && Math.random() < APRON_SAVE_CHANCE)) damageMainHand(player, DURABILITY_PER_STROKE);
  return nextCut(cuts, data, data.stroke + 1);
}

function hang(block, player, item) {
  const data = carcassData(item);
  consumeMainHand(player);
  setBlockData(block, data);
  setVisual(block, data);
  block.dimension.playSound("block.itemframe.add_item", block.location);
}

function cut(block, player, data) {
  const next = strokeOnce(player, data);
  block.dimension.playSound("dig.cloth", block.location);

  if (next < 0) {
    clearBlockData(block.dimension, block.location);
    setVisual(block, null);
    emitRanchEvent("butchered", { carcass: rid(data.carcass) });
    return;
  }
  data.stroke = next;
  setBlockData(block, data);
  setVisual(block, data);
}

// Sneak with a blade: every cut left, one stroke after another (each with its own sound),
// STROKE_GAP ticks apart. The rack takes no other use until the last stroke; a stroke whose
// rack, carcass or blade is gone ends the run there.
export const STROKE_GAP = 5;
const cutting = new Map(); // racks being cut through: "dimension|x,y,z" → run token
let runs = 0;
const rackKey = (block) => `${block.dimension.id}|${block.location.x},${block.location.y},${block.location.z}`;

function cutThrough(block, player, data) {
  const key = rackKey(block);
  const dimensionId = block.dimension.id;
  const location = { ...block.location };
  const carcass = data.carcass;
  const token = ++runs;
  cutting.set(key, token);
  const end = () => cutting.get(key) === token && cutting.delete(key);
  const stroke = (current) => {
    cut(current, player, getBlockData(current));
    const next = getBlockData(current);
    if (!next || next.drying || next.carcass !== carcass) return end();
    system.runTimeout(() => {
      let here;
      try {
        here = world.getDimension(dimensionId).getBlock(location);
      } catch {}
      const still = here?.typeId === RACK ? getBlockData(here) : undefined;
      if (cutting.get(key) !== token) return; // the rack was broken meanwhile
      if (!still || still.carcass !== carcass || !player.isValid || !isBlade(mainHand(player)?.getItem())) return end();
      stroke(here);
    }, STROKE_GAP);
  };
  stroke(block);
}

// 1.1 追加 整隻火雞 (docs/1.1_追加企劃書.md 二): once a turkey is plucked and nothing else is cut,
// sneaking with an empty hand takes it down whole, for the oven, instead of cutting it up.
const WHOLE = { [rid("turkey_carcass")]: rid("whole_turkey") };

/** Whole bird for a plucked carcass still uncut, or undefined. */
export function wholeOf(data) {
  const whole = WHOLE[rid(data.carcass)];
  if (!whole) return undefined;
  return data.stroke === skinStrokes(cutsOf(data.carcass)) ? whole : undefined;
}

function takeWhole(block, player, data) {
  const whole = wholeOf(data);
  if (!whole) return false;
  give(player, whole, 1);
  clearBlockData(block.dimension, block.location);
  setVisual(block, null);
  block.dimension.playSound("dig.cloth", block.location);
  return true;
}

/** Drops what is still on a broken rack: the whole carcass, or the remaining cuts. */
function spill(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  if (!data) return;
  const at = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 };
  if (data.drying) {
    // Finished pieces drop dried; the rest drop as they went up.
    const now = nowTick();
    for (const piece of data.drying) {
      const done = now >= piece.start + ticksOf(piece);
      dropItems(dimension, done ? dryingResult(piece.item) ?? piece.item : piece.item, 1, at);
    }
    return;
  }
  if (isUncut(data)) {
    dimension.spawnItem(carcassStack(data), at);
    return;
  }
  spillCuts(dimension, data, at);
}

/** Drops every cut still left on hanging data at `at`. */
export function spillCuts(dimension, data, at) {
  const cuts = cutsOf(data.carcass);
  for (let i = data.stroke; i >= 0 && i < cuts.length; i = nextCut(cuts, data, i + 1)) {
    for (const { typeId, amount } of rollCut(cuts[i], data)) dropItems(dimension, typeId, amount, at);
  }
}

export const butcherRackComponent = {
  beforeOnPlayerPlace(event) {
    // The rack is two blocks tall; it needs free space above.
    const above = event.block.above();
    if (above && !above.isAir) event.cancel = true;
  },

  onPlayerInteract({ block, player }) {
    if (!player || block.typeId !== RACK) return; // ## gone in the same tick
    if (cutting.has(rackKey(block))) return; // being cut through: the strokes are under way
    const item = mainHand(player)?.getItem();
    const data = getBlockData(block);
    if (data?.drying) {
      if (item && dryingResult(item.typeId)) {
        // Take down whatever is done first, so a full rack makes room by itself.
        if (data.drying.some((piece) => nowTick() >= piece.start + ticksOf(piece))) return takeDown(block, player, data);
        return hangToDry(block, player, item, data);
      }
      if (item && butcherEntry(item.typeId)) return refuse(player); // drying, not free for butchering
      return takeDown(block, player, data);
    }
    if (!data) {
      if (item && butcherEntry(item.typeId)) hang(block, player, item);
      else if (item && dryingResult(item.typeId)) hangToDry(block, player, item, null);
      else refuse(player);
      return;
    }
    if (item && butcherEntry(item.typeId)) return refuse(player); // a carcass already hangs here
    if (!item && player.isSneaking && takeWhole(block, player, data)) return;
    if (!isBlade(item)) return refuse(player); // needs a blade
    if (player.isSneaking) return cutThrough(block, player, data);
    cut(block, player, data);
  },

  onPlayerBreak({ block, dimension, brokenBlockPermutation }) {
    cutting.delete(rackKey(block));
    spill(dimension ?? block.dimension, block.location, brokenBlockPermutation?.type?.id);
  },

  onBreak({ block, dimension, brokenBlockPermutation }) {
    cutting.delete(rackKey(block));
    spill(dimension ?? block.dimension, block.location, brokenBlockPermutation?.type?.id);
  },
};

