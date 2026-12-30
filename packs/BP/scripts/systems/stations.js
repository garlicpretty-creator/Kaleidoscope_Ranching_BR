// M3: one engine for every processing block (butter churn, cheese press,
// aging rack, fermenting jar, pickling vat). Recipes come from
// data/processing.js; a block uses the recipes whose `station` is its id.
//
// Use a station while holding an ingredient: if the player carries every input
// of a recipe that takes that ingredient, the inputs are taken and the station
// starts. Using it again once the time is up gives the outputs. Nothing ticks
// while it works: the start time is stored and compared on the next use.
//
// 1.1 additions:
// - When several recipes take the held item, those it leads (first input) are
//   tried first, then the one with the most inputs (berry ice cream before
//   plain); a churn used with milk in hand still makes butter, not custard.
// - `aged`: collected after `aged.ticks` instead of `ticks`, the recipe gives
//   `aged.outputs` (熟成架: 3 days a wheel, 7 days a vintage wheel).
// - On an aging rack over a lit campfire, outputs listed in SMOKING come out
//   smoked (煙燻乳酪).
// - Automated stations (AUTO_STATIONS) also run on the ranch clock: they take
//   inputs from the container above and put outputs into the container below.
//   Hand-worked stations in AUTO_HAND_STATIONS (churn, press, jar, vat, tanning
//   rack) do the same on their clock pass; worked by hand they behave as before.
//
// Stages (no text on screen, so the block itself shows how far a job has got):
// - `busy` (bool) is true while a batch sits in the station, as before.
// - `stage` (1, 2, 3) is the third of its time the batch has reached: 1 in the
//   first third, 2 in the second, 3 from two thirds on and while the finished
//   batch waits to be taken. The model shows bone busy_<stage> (the contents in
//   that stage's colours, tools/gen_blocks.mjs). It goes back to 1 when idle.
// - It follows the stored start time: timers at the two boundaries while the
//   world runs (jobs shorter than a clock pass too), every station on the ranch
//   clock, and on every use. A save from before stages loads as stage 1 (the
//   state's first value) until the clock or a use brings it up to date.
// - The meat grinder and the ice cream churn only have instant recipes here
//   (ticks 0), so they are not on the clock and show stages only for timed
//   recipes other add-ons register (timers and uses keep those up to date).

import { AUTO_HAND_STATIONS, AUTO_STATIONS, PROCESSING_RECIPES, SMOKING, STATIONS } from "../data/processing.js";
import { recipeById, recipesForStation } from "../core/content.js";
import { getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { rid, shortId } from "../core/ids.js";
import { countItems, dropItems, give, mainHand, takeItems } from "../core/inventory.js";
import { nowTick } from "../core/time.js";
import { refuse } from "../core/feedback.js";
import { containerOf, countIn, putInto, takeFrom } from "../core/containers.js";
import { taggedItems } from "../core/tags.js";
import { clockBlockEvents, defineClockBlock } from "../core/blockClock.js";
import { system, world } from "@minecraft/server";
import { playFrames } from "../core/blockFrames.js";
import { addFx } from "./blockFx.js";

// ## The duration is stored with the running batch. A recipe another add-on
// ## registered is unknown again after a world reload until that add-on
// ## re-registers it; the batch must not finish early (or never) because of that.
const ticksOf = (data) => data.ticks ?? recipeById(data.recipe)?.ticks ?? 0;

const BUSY_STATE = "kaleidoscope_ranching:busy";
const STAGE_STATE = "kaleidoscope_ranching:stage";
export const STAGES = 3;


/** The stage a batch has reached now: 1..STAGES by the share of its time gone. */
export function stageOf(data, now = nowTick()) {
  const ticks = ticksOf(data);
  if (ticks <= 0) return STAGES;
  const share = (now - data.start) / ticks;
  return Math.max(1, Math.min(STAGES, Math.floor(share * STAGES) + 1));
}

/** Shows a stage on the block: 0 is idle (not busy), 1..STAGES a running batch. */
function setStage(block, stage) {
  const busy = stage > 0;
  const shown = busy ? stage : 1;
  const permutation = block.permutation;
  if (permutation.getState(BUSY_STATE) === busy && permutation.getState(STAGE_STATE) === shown) return;
  block.setPermutation(permutation.withState(BUSY_STATE, busy).withState(STAGE_STATE, shown));
}

/** Brings the shown stage up to date with the batch stored in the block (if any). */
export function refreshStage(block) {
  const data = getBlockData(block);
  if (!data) return;
  setStage(block, stageOf(data));
  if (shortId(block.typeId) === "aging_rack") smokeIfOverFire(block); // the fire lit later, or the world reloaded
}

/** Timers at the stage boundaries still ahead of a batch, so short jobs change too. */
function scheduleStages(block, data) {
  const ticks = ticksOf(data);
  const dimensionId = block.dimension.id;
  const location = { ...block.location };
  const typeId = block.typeId;
  for (let n = 1; n < STAGES; n++) {
    const delay = data.start + Math.ceil((ticks * n) / STAGES) - nowTick();
    if (delay <= 0) continue;
    system.runTimeout(() => {
      try {
        const here = world.getDimension(dimensionId).getBlock(location);
        if (here?.typeId !== typeId || getBlockData(here)?.start !== data.start) return;
        setStage(here, stageOf(getBlockData(here)));
      } catch {
        // unloaded or gone: the clock or the next use catches up
      }
    }, delay);
  }
}

function startBatch(block, data) {
  setBlockData(block, data);
  setStage(block, stageOf(data));
  scheduleStages(block, data);
}

// ## Recipes come from core/content.js: data/processing.js plus recipes other
// ## add-ons registered this session (kaleidoscope_ranching:register_recipe).

// 1.1: { tag } inputs take every item carrying a contract tag (core/tags.js).
const inputIds = (input) => (input.tag ? taggedItems(input.tag) : (input.anyOf ?? [input.item]).map(rid));

/** Takes a recipe's inputs and returns { taken }, or null if something is missing. */
function takeInputs(player, recipe, heldId) {
  for (const input of recipe.inputs) {
    if (countItems(player, inputIds(input)) < input.count) return null;
  }
  const taken = [];
  for (const input of recipe.inputs) {
    // Prefer the item in hand when an input accepts several.
    const order = [...inputIds(input)].sort((a, b) => (a === heldId ? -1 : b === heldId ? 1 : 0));
    taken.push(...takeItems(player, order, input.count));
  }
  return { taken };
}

function outputsFor(recipe, outputs = recipe.outputs) {
  return outputs.map((output) => ({ item: rid(output.item), count: output.count }));
}

/** The running batch as stored in block data. */
function batchFor(recipe, result) {
  const data = { recipe: recipe.id, start: nowTick(), ticks: recipe.ticks, outputs: outputsFor(recipe), refund: result.taken };
  if (recipe.aged) data.aged = { ticks: recipe.aged.ticks, outputs: outputsFor(recipe, recipe.aged.outputs) };
  return data;
}

const LIT_FIRES = ["minecraft:campfire", "minecraft:soul_campfire"];

function overLitFire(block) {
  try {
    const below = block.below();
    return LIT_FIRES.includes(below?.typeId) && below.permutation.getState("extinguished") !== true;
  } catch {
    return false;
  }
}

/** What a finished batch gives now: aged if it stayed long enough, smoked over a fire. */
function finalOutputs(block, data) {
  let outputs = data.outputs;
  if (data.aged && nowTick() >= data.start + data.aged.ticks) outputs = data.aged.outputs;
  if (shortId(block.typeId) === "aging_rack" && overLitFire(block)) {
    outputs = outputs.map((output) => {
      const smoked = SMOKING[shortId(output.item)];
      return smoked ? { item: rid(smoked), count: output.count } : output;
    });
  }
  return outputs;
}

/** Recipes that take `typeId`: those whose first input is the held item first, then the most specific. */
function candidatesFor(station, typeId) {
  const leads = (recipe) => (inputIds(recipe.inputs[0]).includes(typeId) ? 1 : 0);
  return recipesForStation(station)
    .filter((recipe) => recipe.inputs.some((input) => inputIds(input).includes(typeId)))
    .sort((a, b) => leads(b) - leads(a) || b.inputs.length - a.inputs.length);
}

function collect(block, player, data) {
  for (const output of finalOutputs(block, data)) give(player, output.item, output.count);
  takeBlockData(block.dimension, block.location, null, block.typeId);
  setStage(block, 0);
  block.dimension.playSound("random.pop", block.location);
}

// 1.1 追加 方塊動畫: smoke rises through an aging rack working over a lit campfire (systems/blockFx.js).
const isBusy = (block) => block.permutation.getState(BUSY_STATE) === true;
function smokeIfOverFire(block) {
  if (overLitFire(block)) addFx(block, "smoke", { keep: (b) => isBusy(b) && overLitFire(b) });
}

/** What loading a hand station sounds like; milk and other liquids pour. */
const LOAD_SOUND = {
  spinning_wheel: "dig.cloth",
  weaving_loom: "block.loom.use",
  tanning_rack: "armor.equip_leather",
  aging_rack: "block.itemframe.add_item",
  silage_barrel: "block.composter.fill",
  pickling_vat: "block.composter.fill",
};

function start(block, player) {
  const station = shortId(block.typeId);
  const held = mainHand(player)?.getItem();
  if (!held) return refuse(player);
  const candidates = candidatesFor(station, held.typeId);
  if (!candidates.length) return refuse(player); // not an input here

  for (const recipe of candidates) {
    const result = takeInputs(player, recipe, held.typeId);
    if (!result) continue;
    const outputs = outputsFor(recipe);
    if (recipe.ticks <= 0) {
      for (const output of outputs) give(player, output.item, output.count);
      block.dimension.playSound("block.grindstone.use", block.location);
      playFrames(block); // 1.1 工作台互動動畫: the crank turns
      return;
    }
    startBatch(block, batchFor(recipe, result));
    block.dimension.playSound(LOAD_SOUND[station] ?? "bucket.fill_water", block.location);
    playFrames(block); // the dasher plunges, the wheel turns
    smokeIfOverFire(block);
    return;
  }
  refuse(player); // an input of every matching recipe is missing
}

function spill(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  if (!data) return;
  const done = nowTick() >= data.start + ticksOf(data);
  const at = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 };
  if (done) {
    // The block is gone, so no fire bonus; aging still counts.
    const outputs = data.aged && nowTick() >= data.start + data.aged.ticks ? data.aged.outputs : data.outputs;
    for (const output of outputs) dropItems(dimension, output.item, output.count, at);
  } else {
    // Unfinished work gives the ingredients back.
    const counts = new Map();
    for (const id of data.refund ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const [id, count] of counts) dropItems(dimension, id, count, at);
  }
}

const stationEvents = {
  onPlayerInteract({ block, player }) {
    if (!player) return;
    const data = getBlockData(block);
    if (!data) return start(block, player);
    if (nowTick() >= data.start + ticksOf(data)) return collect(block, player, data);
    // Still working: no read-out (no text on screen); the contents show the stage.
    setStage(block, stageOf(data));
    smokeIfOverFire(block); // after a reload the smoke comes back once someone looks in
  },

  onPlayerBreak({ block, dimension, brokenBlockPermutation }) {
    spill(dimension ?? block.dimension, block.location, brokenBlockPermutation?.type?.id);
  },

  onBreak({ block, dimension, brokenBlockPermutation }) {
    spill(dimension ?? block.dimension, block.location, brokenBlockPermutation?.type?.id);
  },
};

// --- 1.1 automated stations ------------------------------------------------------

/** Takes a recipe's inputs from a container: { taken }, or null if something is missing. */
function takeInputsFrom(container, recipe) {
  for (const input of recipe.inputs) if (countIn(container, inputIds(input)) < input.count) return null;
  const taken = [];
  for (const input of recipe.inputs) taken.push(...takeFrom(container, inputIds(input), input.count));
  return { taken };
}

/** One clock pass of an automated station: unload a finished batch below, then load a new one from above. */
export function tickAutoStation(block) {
  let data = getBlockData(block);
  // First, so a finished batch that cannot be unloaded (no container below, or a full one) still shows stage 3.
  if (data) setStage(block, stageOf(data));
  if (data && nowTick() >= data.start + ticksOf(data)) {
    const below = containerOf(block.below());
    if (!below) return;
    const left = [];
    for (const output of finalOutputs(block, data)) {
      const rest = putInto(below, output.item, output.count);
      if (rest) left.push({ item: output.item, count: rest });
    }
    if (left.length) {
      setBlockData(block, { ...data, outputs: left, aged: undefined });
      return;
    }
    takeBlockData(block.dimension, block.location, null, block.typeId);
    setStage(block, 0);
    data = null;
  }
  if (data) return;
  const above = containerOf(block.above());
  if (!above) return;
  const recipes = [...recipesForStation(shortId(block.typeId))].filter((r) => r.ticks > 0).sort((a, b) => b.inputs.length - a.inputs.length);
  for (const recipe of recipes) {
    const result = takeInputsFrom(above, recipe);
    if (!result) continue;
    startBatch(block, batchFor(recipe, result));
    return;
  }
}

/** Hand-worked stations are tracked on the ranch clock too, to keep their stage up to date. */
export const stationComponent = clockBlockEvents(stationEvents);
/** The automated stations' component: the same events; the clock pass also loads and unloads them. */
export const autoStationComponent = clockBlockEvents(stationEvents);

export function startAutoStations() {
  for (const id of AUTO_STATIONS) defineClockBlock(rid(id), `auto_${id}`, tickAutoStation);
  // Only stations with timed recipes of their own (not the cranked meat grinder and ice cream churn).
  const timed = new Set(PROCESSING_RECIPES.filter((recipe) => recipe.ticks > 0).map((recipe) => recipe.station));
  // ## The registry keeps its `station_<id>` name so stations already placed stay on the clock;
  // ## AUTO_HAND_STATIONS also load from above and unload below (refreshStage is part of that pass).
  for (const id of STATIONS.filter((id) => timed.has(id))) {
    defineClockBlock(rid(id), `station_${id}`, AUTO_HAND_STATIONS.includes(id) ? tickAutoStation : refreshStage);
  }
}
