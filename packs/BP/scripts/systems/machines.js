// 1.2 工業更新 M17 乳品廠 (docs/1.2_企劃書.md 二, data/machines.js): powered machines.
//
// 動力攪乳機 powered churn, 動力分離機 powered separator, 巴氏殺菌槽 pasteurizer, 裝瓶機 bottler,
// 噴霧乾燥塔 spray dryer, 冷凍機 freezer: each clock pass a machine with power loads a batch from the
// container above (a recipe up to `batch` times over), works it at its network's speed, and unloads
// it into the container below. Without power it starts nothing and a batch in it waits.
//
// 自動熟成庫 aging cellar: up to AGING_SLOTS batches of the aging rack's recipes, loaded from above,
// each aging on its own while the cellar has power. A wheel that can turn vintage stays in until it
// has; one with a lit campfire beside the cellar comes out smoked. Use it with an empty hand to take
// every finished batch at once (as it is: aged, or vintage if it got there).
//
// No text on screen: the `busy` state shows the contents, the moving part turns while it works,
// and the cellar's `wheels` state shows how many batches it holds.
//
// ## Machines run on the ranch clock after the power sources (systems/power.js), so the speed
// ## they read is this pass's. Batches live in block data; a broken machine gives back the inputs
// ## of an unfinished batch and the outputs of a finished one.

import { system } from "@minecraft/server";
import { defineClockBlock, alsoOnBreak } from "../core/blockClock.js";
import { getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { containerOf, countIn, putInto, takeFrom } from "../core/containers.js";
import { recipesForStation } from "../core/content.js";
import { emitRanchEvent } from "../core/events.js";
import { cue, refuse } from "../core/feedback.js";
import { rid, shortId } from "../core/ids.js";
import { nextTick } from "../core/interact.js";
import { dropItems, give, mainHand } from "../core/inventory.js";
import { taggedItems } from "../core/tags.js";
import { AGING_CELLAR, AGING_SLOTS, MACHINES, PASS_TICKS } from "../data/machines.js";
import { SMOKING } from "../data/processing.js";
import { addFx } from "./blockFx.js";
import { machineSpeed, machineTurning, powerBlockEvents, registerMachine } from "./power.js";

const BUSY = rid("busy");
const WHEELS = rid("wheels");

function setStates(block, states) {
  try {
    let permutation = block.permutation;
    for (const [name, value] of Object.entries(states)) {
      if (permutation.getState(name) !== undefined && permutation.getState(name) !== value) permutation = permutation.withState(name, value);
    }
    if (permutation !== block.permutation) block.setPermutation(permutation);
  } catch {}
}

// --- recipes -----------------------------------------------------------------------

const inputIds = (input) => (input.tag ? taggedItems(input.tag) : (input.anyOf ?? [input.item]).map(rid));
const scaled = (list, times) => list.map(({ item, count }) => ({ item: rid(item), count: count * times }));

/** The recipes a machine runs now: its own, or its station's (with add-ons' recipes) made machine-speed. */
export function machineRecipes(id) {
  const machine = MACHINES[id];
  if (machine.recipes) return machine.recipes;
  return recipesForStation(machine.from)
    .filter((recipe) => (!machine.only || machine.only.includes(recipe.id)) && !machine.except?.includes(recipe.id))
    .map((recipe) => ({
    id: `${id}/${recipe.id}`,
    inputs: recipe.inputs.map((input) => {
      const swap = input.item && machine.swap?.[rid(input.item)];
      return swap ? { anyOf: swap, count: input.count } : input;
    }),
    outputs: recipe.outputs,
    passes: machine.passes ?? Math.max(1, Math.ceil(recipe.ticks / PASS_TICKS / machine.speed)),
  }));
}

/** How many times over (up to `most`) the container holds every input of `recipe`. */
function timesIn(container, recipe, most) {
  let times = most;
  for (const input of recipe.inputs) times = Math.min(times, Math.floor(countIn(container, inputIds(input)) / input.count));
  return times;
}

function takeTimes(container, recipe, times) {
  const taken = [];
  for (const input of recipe.inputs) taken.push(...takeFrom(container, inputIds(input), input.count * times));
  return taken;
}

/** Puts outputs into the container below; returns what did not fit. */
function unload(block, outputs) {
  const below = containerOf(block.below());
  if (!below) return outputs;
  const left = [];
  for (const output of outputs) {
    const rest = putInto(below, output.item, output.count);
    if (rest) left.push({ item: output.item, count: rest });
  }
  return left;
}

// --- the machines ------------------------------------------------------------------

/** The data of a machine_started / machine_finished ranch event (api: industry_event). */
export const machineEvent = (block, recipe) => ({
  machine: block.typeId,
  recipe,
  dimension: block.dimension.id,
  location: { x: block.location.x, y: block.location.y, z: block.location.z },
});

const working = (block) => {
  const batch = getBlockData(block, {})?.batch;
  return !!batch && batch.progress < batch.passes;
};

/**
 * One pass of work on a batch at `speed`. Returns the share of the pass left over once it is done:
 * the next batch starts with it. ## Without it a machine at three quarters speed took two whole
 * passes for a one-pass batch, as one at half speed does.
 */
export function workBatch(batch, speed) {
  if (!batch || batch.progress >= batch.passes) return 0;
  const progress = batch.progress + speed;
  // ## Thirds and sixths do not add up to a whole pass exactly.
  batch.progress = progress > batch.passes - 1e-6 ? batch.passes : progress;
  return Math.max(0, progress - batch.passes);
}

/** One clock pass of a machine: work the batch, unload it when done, load the next. */
export function tickMachine(block) {
  const id = shortId(block.typeId);
  const machine = MACHINES[id];
  const data = getBlockData(block, {}) ?? {};
  const speed = machineSpeed(block);
  let batch = data.batch;
  const spare = workBatch(batch, speed);
  if (batch && batch.progress >= batch.passes) {
    const left = unload(block, batch.outputs);
    if (left.length) batch.outputs = left;
    else {
      emitRanchEvent("machine_finished", machineEvent(block, batch.recipe));
      batch = undefined;
      cue(block, "random.pop", { pitch: 1.1 });
    }
  }
  if (!batch && speed > 0) {
    const above = containerOf(block.above());
    if (above) {
      const recipes = [...machineRecipes(id)].sort((a, b) => b.inputs.length - a.inputs.length);
      for (const recipe of recipes) {
        const times = timesIn(above, recipe, machine.batch);
        if (times <= 0) continue;
        const taken = takeTimes(above, recipe, times);
        batch = { recipe: recipe.id, times, passes: recipe.passes, progress: spare, outputs: scaled(recipe.outputs, times), refund: taken };
        emitRanchEvent("machine_started", machineEvent(block, recipe.id));
        break;
      }
    }
  }
  setBlockData(block, { ...data, batch });
  const busy = !!batch && batch.progress < batch.passes;
  setStates(block, { [BUSY]: !!batch });
  machineTurning(block, busy && speed > 0);
  return batch;
}

function spillMachine(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  const batch = data?.batch;
  if (!batch) return;
  const at = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 };
  if (batch.progress >= batch.passes) {
    for (const output of batch.outputs) dropItems(dimension, output.item, output.count, at);
    return;
  }
  const counts = new Map();
  for (const item of batch.refund ?? []) counts.set(item, (counts.get(item) ?? 0) + 1);
  for (const [item, count] of counts) dropItems(dimension, item, count, at);
}

// --- the aging cellar --------------------------------------------------------------

const LIT_FIRES = ["minecraft:campfire", "minecraft:soul_campfire"];
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** A lit campfire beside the cellar (the container below takes the rack's campfire spot). */
export function cellarSmoked(block) {
  return SIDES.some(([x, z]) => {
    try {
      const side = block.offset({ x, y: 0, z });
      return LIT_FIRES.includes(side?.typeId) && side.permutation.getState("extinguished") !== true;
    } catch {
      return false;
    }
  });
}

const slotDone = (slot) => slot.age >= slot.ticks;
const slotFinal = (slot) => slotDone(slot) && (!slot.aged || slot.age >= slot.aged.ticks);
function slotOutputs(block, slot) {
  const outputs = slot.aged && slot.age >= slot.aged.ticks ? slot.aged.outputs : slot.outputs;
  if (!cellarSmoked(block)) return outputs;
  return outputs.map((output) => {
    const smoked = SMOKING[shortId(output.item)];
    return smoked ? { item: rid(smoked), count: output.count } : output;
  });
}

/** One clock pass of the cellar: every batch ages by the power it has, finished ones go below, new ones come in. */
export function tickCellar(block) {
  const data = getBlockData(block, {}) ?? {};
  const speed = machineSpeed(block);
  let slots = data.slots ?? [];
  for (const slot of slots) slot.age += Math.round(PASS_TICKS * speed);
  const kept = [];
  for (const slot of slots) {
    if (!slotFinal(slot)) {
      kept.push(slot);
      continue;
    }
    const left = unload(block, slotOutputs(block, slot));
    if (left.length) kept.push({ ...slot, outputs: left, aged: undefined });
  }
  slots = kept;
  const above = speed > 0 && containerOf(block.above());
  if (above) {
    const recipes = [...recipesForStation(AGING_CELLAR.from)].filter((r) => r.ticks > 0).sort((a, b) => b.inputs.length - a.inputs.length);
    for (const recipe of recipes) {
      while (slots.length < AGING_SLOTS && timesIn(above, recipe, 1) > 0) {
        const refund = takeTimes(above, recipe, 1);
        slots.push({
          recipe: recipe.id, age: 0, ticks: recipe.ticks, outputs: scaled(recipe.outputs, 1), refund,
          ...(recipe.aged ? { aged: { ticks: recipe.aged.ticks, outputs: scaled(recipe.aged.outputs, 1) } } : {}),
        });
      }
    }
  }
  setBlockData(block, { ...data, slots });
  setStates(block, { [WHEELS]: slots.length, [BUSY]: slots.length > 0 });
  // Smoke drifts from the cellar while a campfire beside it smokes the cheese, as on an aging rack.
  if (slots.length && cellarSmoked(block)) addFx(block, "smoke", { seconds: PASS_TICKS / 20, keep: cellarSmoked });
  machineTurning(block, slots.some((slot) => !slotFinal(slot)) && speed > 0);
  return slots;
}

/** An empty hand takes every finished batch out of the cellar. */
export function emptyCellar(block, player) {
  if (mainHand(player)?.getItem()) return refuse(player);
  const data = getBlockData(block, {}) ?? {};
  const slots = data.slots ?? [];
  const done = slots.filter(slotDone);
  if (!done.length) return refuse(player);
  for (const slot of done) for (const output of slotOutputs(block, slot)) give(player, output.item, output.count);
  const rest = slots.filter((slot) => !slotDone(slot));
  setBlockData(block, { ...data, slots: rest });
  setStates(block, { [WHEELS]: rest.length, [BUSY]: rest.length > 0 });
  cue(block, "random.pop");
}

function spillCellar(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  const at = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 };
  for (const slot of data?.slots ?? []) {
    if (slotDone(slot)) {
      const outputs = slot.aged && slot.age >= slot.aged.ticks ? slot.aged.outputs : slot.outputs;
      for (const output of outputs) dropItems(dimension, output.item, output.count, at);
    } else {
      for (const item of slot.refund ?? []) dropItems(dimension, item, 1, at);
    }
  }
}

// --- components --------------------------------------------------------------------

const brokenType = (event) => event.brokenBlockPermutation?.type?.id ?? event.block.typeId;
const dimensionOf = (event) => event.dimension ?? event.block.dimension;
function withSpill(spill, extra = {}) {
  const component = powerBlockEvents({
    ...extra,
    onPlayerBreak(event) {
      spill(dimensionOf(event), event.block.location, brokenType(event));
    },
  });
  return alsoOnBreak(component, (event) => spill(dimensionOf(event), event.block.location, brokenType(event)));
}

export const machineComponent = withSpill(spillMachine);
export const cellarComponent = withSpill(spillCellar, {
  onPlayerInteract({ block, player }) {
    if (player) nextTick(block, player, emptyCellar);
  },
});

let started = false;
/** Call after startPower(), so the machines tick after the sources. */
export function startMachines() {
  if (started) return;
  started = true;
  for (const [id, machine] of Object.entries(MACHINES)) registerMachine(rid(id), { demand: machine.demand, working });
  registerMachine(rid("aging_cellar"), {
    demand: AGING_CELLAR.demand,
    working: (block) => (getBlockData(block, {})?.slots ?? []).some((slot) => !slotFinal(slot)),
  });
  system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(rid("machine"), machineComponent);
    blockComponentRegistry.registerCustomComponent(rid("aging_cellar"), cellarComponent);
  });
  for (const id of Object.keys(MACHINES)) defineClockBlock(rid(id), `machine_${id}`, tickMachine);
  defineClockBlock(rid("aging_cellar"), "machine_aging_cellar", tickCellar);
}
