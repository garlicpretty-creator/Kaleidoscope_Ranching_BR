// 1.2 工業更新 M18 肉品與蛋品廠 (docs/1.2_企劃書.md 三, data/machines.js).
//
// 動力絞肉機 powered grinder and 灌腸機 sausage filler are ordinary machines (systems/machines.js).
// The rest have rules of their own:
//
// 屠體分切機 carcass cutter (4 轉): takes the first carcass off a carcass hook rack beside it, or a
//   carcass from the container above, and cuts it through inside: every cut it still has goes into
//   the container below. Nothing shows the carcass being cut; only the machine is heard. A player
//   who finds butchering too real can hang carcasses on the hook rack and let this do the rest.
// 煙燻房 smokehouse (no power, burns wood): up to SMOKEHOUSE_SLOTS pieces from the air-drying list
//   (sausages, pork belly, duck legs, beef shank) and cheese wheels to smoke, loaded from the
//   container above or by hand; meat smokes in half the air-drying time, a wheel in a day; done
//   pieces go below, or to an empty hand. Logs or charcoal by hand, or from the container above.
// 集蛋輸送帶 egg conveyor (1 轉 each): a belt under a nest box takes its eggs; belts side by side
//   make one line and carry every box's eggs to a container under any belt of the line.
// 照蛋機 egg sorter (1 轉): fertilized eggs from the container above go into the container below,
//   every other egg into a container beside it.
//
// No text on screen: the cutter and sorter turn while they work, the smokehouse shows its fire
// and the pieces hanging in it.

import { system } from "@minecraft/server";
import { clockBlockEvents, defineClockBlock, alsoOnBreak } from "../core/blockClock.js";
import { getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { containerOf, putInto } from "../core/containers.js";
import { emitRanchEvent } from "../core/events.js";
import { cue, refuse } from "../core/feedback.js";
import { burnStock, stockFuel, unburntFuel } from "../core/fuel.js";
import { rid, shortId } from "../core/ids.js";
import { consumeMainHand, dropItems, give, isCreative, mainHand } from "../core/inventory.js";
import { ITEMS } from "../data/items.js";
import {
  CARCASS_CUTTER, EGG_CONVEYOR, EGG_SORTER, PASS_TICKS, SMOKE_CHEESE_TICKS, SMOKEHOUSE_CAPACITY, SMOKEHOUSE_FUEL,
  SMOKEHOUSE_SLOTS,
} from "../data/machines.js";
import { DRYING, DRYING_TICKS, SMOKING } from "../data/processing.js";
import { carcassData, carcassStack, cutsOf, isUncut, nextCut, rollCut } from "./butcherRack.js";
import { butcherEntry } from "../core/content.js";
import { addFx } from "./blockFx.js";
import { HOOK_RACK, takeHook } from "./facilities.js";
import { takeStoredEggs } from "./nest.js";
import { machineEvent } from "./machines.js";
import { machineSpeed, machineTurning, powerBlockEvents, registerMachine, workedLastPass } from "./power.js";

const BUSY = rid("busy");
const LIT = rid("lit");
const PIECES = rid("pieces");
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function setStates(block, states) {
  try {
    let permutation = block.permutation;
    for (const [name, value] of Object.entries(states)) {
      if (permutation.getState(name) !== undefined && permutation.getState(name) !== value) permutation = permutation.withState(name, value);
    }
    if (permutation !== block.permutation) block.setPermutation(permutation);
  } catch {}
}
const at = ({ x, y, z }) => ({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });
const side = (block, [x, z]) => {
  try {
    return block.offset({ x, y: 0, z });
  } catch {
    return undefined;
  }
};
/** Puts items into the first of the containers that has room, then the next; returns how many did not fit. */
function putAmong(containers, typeId, count) {
  let left = count;
  for (const container of containers) if (left) left = putInto(container, typeId, left);
  return left;
}
/** Puts { item, count } outputs into a container; returns what did not fit. */
function putAll(container, outputs) {
  const left = [];
  for (const output of outputs) {
    const rest = container ? putInto(container, output.item, output.count) : output.count;
    if (rest) left.push({ item: output.item, count: rest });
  }
  return left;
}
function dropAll(dimension, location, outputs) {
  for (const output of outputs) dropItems(dimension, output.item, output.count, at(location));
}

// --- 屠體分切機 carcass cutter --------------------------------------------------------

// ## Any carcass with cuts, the API's included (core/content.js).
const isCarcass = (typeId) => !!butcherEntry(typeId)?.cuts?.length;

/** Every cut a hanging carcass still has, rolled: [{ item, count }]. */
export function allCuts(data) {
  const cuts = cutsOf(data.carcass);
  const out = new Map();
  for (let i = data.stroke; i >= 0 && i < cuts.length; i = nextCut(cuts, data, i + 1)) {
    for (const { typeId, amount } of rollCut(cuts[i], data)) out.set(typeId, (out.get(typeId) ?? 0) + amount);
  }
  return [...out].map(([item, count]) => ({ item, count }));
}

/** The next carcass for the cutter: off a hook rack beside it, else out of the container above. */
function nextCarcass(block) {
  for (const offset of SIDES) {
    const rack = side(block, offset);
    if (rack?.typeId !== HOOK_RACK) continue;
    const hook = takeHook(rack);
    if (hook) return hook;
  }
  const above = containerOf(block.above());
  if (!above) return undefined;
  for (let i = 0; i < above.size; i++) {
    const stack = above.getItem(i);
    if (!stack || !isCarcass(stack.typeId)) continue;
    const data = carcassData(stack);
    if (stack.amount > 1) {
      stack.amount -= 1;
      above.setItem(i, stack);
    } else above.setItem(i, undefined);
    return data;
  }
  return undefined;
}

/** One clock pass of the cutter. */
export function tickCutter(block) {
  const data = getBlockData(block, {}) ?? {};
  const speed = machineSpeed(block);
  let batch = data.batch;
  if (batch && batch.progress < batch.passes) batch.progress = Math.min(batch.passes, batch.progress + speed);
  if (batch && batch.progress >= batch.passes) {
    const left = putAll(containerOf(block.below()), batch.outputs);
    if (left.length) batch.outputs = left;
    else {
      emitRanchEvent("machine_finished", machineEvent(block, "cut/carcass"));
      batch = undefined;
    }
  }
  if (!batch && speed > 0) {
    const carcass = nextCarcass(block);
    if (carcass) {
      batch = { carcass, passes: CARCASS_CUTTER.passes, progress: 0, outputs: allCuts(carcass) };
      emitRanchEvent("butchered", { carcass: rid(carcass.carcass) });
      emitRanchEvent("machine_started", machineEvent(block, "cut/carcass"));
      cue(block, "block.grindstone.use", { pitch: 0.8 });
    }
  }
  setBlockData(block, { ...data, batch });
  setStates(block, { [BUSY]: !!batch });
  machineTurning(block, !!batch && batch.progress < batch.passes && speed > 0);
  return batch;
}

// --- 集蛋輸送帶 egg conveyor ----------------------------------------------------------

const CONVEYOR = rid("egg_conveyor");
const NEST = rid("nest_box");

/** The belts of a line: this one and every conveyor joined to it side by side. */
export function conveyorLine(block) {
  const seen = new Map([[`${block.location.x},${block.location.z}`, block]]);
  const queue = [block];
  while (queue.length && seen.size < EGG_CONVEYOR.reach) {
    const here = queue.shift();
    for (const offset of SIDES) {
      const next = side(here, offset);
      if (next?.typeId !== CONVEYOR) continue;
      const key = `${next.location.x},${next.location.z}`;
      if (seen.has(key)) continue;
      seen.set(key, next);
      queue.push(next);
    }
  }
  return [...seen.values()];
}

/** One clock pass of a belt: the nest box above it hands over its eggs, which go to the line's containers. */
export function tickConveyor(block) {
  const data = getBlockData(block, {}) ?? {};
  const carried = { ...(data.carried ?? {}) };
  const speed = machineSpeed(block);
  let worked = false;
  if (speed > 0) {
    const above = block.above();
    if (above?.typeId === NEST) {
      for (const [egg, count] of Object.entries(takeStoredEggs(above))) carried[egg] = (carried[egg] ?? 0) + count;
    }
    const containers = conveyorLine(block).map((belt) => containerOf(belt.below())).filter(Boolean);
    if (containers.length) {
      const moved = {};
      for (const [egg, count] of Object.entries(carried)) {
        const left = putAmong(containers, egg, count);
        if (left) carried[egg] = left;
        else delete carried[egg];
        if (count - left > 0) moved[egg] = count - left;
      }
      if (Object.keys(moved).length) {
        worked = true;
        emitRanchEvent("harvested", { product: "egg", items: moved });
      }
    }
  }
  // ## Eggs show on the belt that waits with them, and on one that moved some this pass.
  const busy = worked || Object.keys(carried).length > 0;
  setBlockData(block, { ...data, carried });
  setStates(block, { [BUSY]: busy });
  machineTurning(block, speed > 0, worked);
  return carried;
}

// --- 照蛋機 egg sorter ----------------------------------------------------------------

const FERTILIZED = new Set(ITEMS.filter((item) => item.category === "fertilized_egg").map((item) => rid(item.id)));
const PLAIN_EGGS = new Set(["minecraft:egg", ...ITEMS.filter((item) => item.category === "egg").map((item) => rid(item.id))]);

/** One clock pass of the sorter: up to perPass eggs from above, fertilized below, the rest beside. */
export function tickSorter(block) {
  const speed = machineSpeed(block);
  const above = containerOf(block.above());
  let moved = 0;
  if (speed > 0 && above) {
    const below = [containerOf(block.below())].filter(Boolean);
    const beside = SIDES.map((offset) => containerOf(side(block, offset))).filter(Boolean);
    const budget = Math.max(1, Math.round(EGG_SORTER.perPass * speed));
    for (let i = 0; i < above.size && moved < budget; i++) {
      const stack = above.getItem(i);
      if (!stack) continue;
      const to = FERTILIZED.has(stack.typeId) ? below : PLAIN_EGGS.has(stack.typeId) ? beside : [];
      if (!to.length) continue;
      const n = Math.min(stack.amount, budget - moved);
      const left = putAmong(to, stack.typeId, n);
      const done = n - left;
      if (!done) continue;
      moved += done;
      if (stack.amount > done) {
        stack.amount -= done;
        above.setItem(i, stack);
      } else above.setItem(i, undefined);
    }
  }
  setStates(block, { [BUSY]: moved > 0 });
  machineTurning(block, moved > 0);
  return moved;
}

// --- 煙燻房 smokehouse ----------------------------------------------------------------

/** What a piece smokes into, and how long it takes: { item, ticks }, or undefined. */
export function smokedOf(typeId) {
  const id = shortId(typeId ?? "");
  if (!typeId?.startsWith("kaleidoscope_ranching:")) return undefined;
  if (DRYING[id]) return { item: rid(DRYING[id]), ticks: DRYING_TICKS / 2 };
  if (SMOKING[id]) return { item: rid(SMOKING[id]), ticks: SMOKE_CHEESE_TICKS };
  return undefined;
}

/** Passes one item of fuel burns, or 0. */
export function fuelOf(stack) {
  if (!stack) return 0;
  if (SMOKEHOUSE_FUEL[stack.typeId]) return SMOKEHOUSE_FUEL[stack.typeId];
  try {
    if (stack.hasTag("minecraft:logs")) return SMOKEHOUSE_FUEL.logs;
  } catch {}
  return /_(log|wood|stem|hyphae)$/.test(stack.typeId) ? SMOKEHOUSE_FUEL.logs : 0;
}

const smokehouseData = (block) => ({ pieces: [], fuel: 0, ...(getBlockData(block, {}) ?? {}) });

function showSmokehouse(block, data) {
  const lit = data.fuel > 0 && data.pieces.some((p) => p.age < p.ticks);
  setStates(block, { [LIT]: lit, [PIECES]: Math.min(SMOKEHOUSE_SLOTS, data.pieces.length) });
  if (lit) addFx(block, "chimney", { seconds: PASS_TICKS / 20, keep: (house) => house.permutation.getState(LIT) === true });
}

/** One clock pass: pieces smoke while fuel burns, done ones go below, new ones and fuel come from above. */
export function tickSmokehouse(block) {
  const data = smokehouseData(block);
  const above = containerOf(block.above());
  if (above) {
    for (let i = 0; i < above.size; i++) {
      const stack = above.getItem(i);
      if (!stack) continue;
      const smoked = smokedOf(stack.typeId);
      const fuel = fuelOf(stack);
      let take = 0;
      if (smoked) {
        take = Math.min(stack.amount, SMOKEHOUSE_SLOTS - data.pieces.length);
        for (let n = 0; n < take; n++) data.pieces.push({ item: stack.typeId, out: smoked.item, ticks: smoked.ticks, age: 0 });
      } else if (fuel && data.fuel + fuel <= SMOKEHOUSE_CAPACITY) {
        take = Math.min(stack.amount, Math.floor((SMOKEHOUSE_CAPACITY - data.fuel) / fuel));
        data.fuel += take * fuel;
        data.stock = stockFuel(data.stock, stack.typeId, take, fuel);
      }
      if (!take) continue;
      if (stack.amount > take) {
        stack.amount -= take;
        above.setItem(i, stack);
      } else above.setItem(i, undefined);
    }
  }
  const smoking = data.pieces.some((p) => p.age < p.ticks);
  if (smoking && data.fuel > 0) {
    data.fuel--;
    data.stock = burnStock(data.stock, data.fuel);
    for (const piece of data.pieces) piece.age += PASS_TICKS;
  }
  const below = containerOf(block.below());
  if (below) {
    data.pieces = data.pieces.filter((piece) => piece.age < piece.ticks || putInto(below, piece.out, 1) > 0);
  }
  setBlockData(block, data);
  showSmokehouse(block, data);
  return data;
}

/** By hand: a smokable piece goes in (sneak: the stack), fuel goes in, an empty hand takes what is done. */
export function useSmokehouse(block, player) {
  const data = smokehouseData(block);
  const stack = mainHand(player)?.getItem();
  if (!stack) {
    const done = data.pieces.filter((piece) => piece.age >= piece.ticks);
    if (!done.length) return refuse(player);
    for (const piece of done) give(player, piece.out, 1);
    data.pieces = data.pieces.filter((piece) => piece.age < piece.ticks);
    cue(block, "random.pop");
  } else if (smokedOf(stack.typeId)) {
    const n = Math.min(player.isSneaking ? stack.amount : 1, SMOKEHOUSE_SLOTS - data.pieces.length);
    if (n <= 0) return refuse(player);
    const smoked = smokedOf(stack.typeId);
    for (let k = 0; k < n; k++) data.pieces.push({ item: stack.typeId, out: smoked.item, ticks: smoked.ticks, age: 0 });
    if (!isCreative(player)) consumeMainHand(player, n);
    cue(block, "block.itemframe.add_item");
  } else if (fuelOf(stack)) {
    const each = fuelOf(stack);
    const n = Math.min(player.isSneaking ? stack.amount : 1, Math.floor((SMOKEHOUSE_CAPACITY - data.fuel) / each));
    if (n <= 0) return refuse(player);
    data.fuel += n * each;
    data.stock = stockFuel(data.stock, stack.typeId, n, each);
    if (!isCreative(player)) consumeMainHand(player, n);
    cue(block, "fire.ignite", { particle: "minecraft:basic_flame_particle", y: 0.2 });
  } else return refuse(player);
  setBlockData(block, data);
  showSmokehouse(block, data);
}

function spillSmokehouse(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  dropAll(dimension, location, (data?.pieces ?? []).map((piece) => ({ item: piece.age >= piece.ticks ? piece.out : piece.item, count: 1 })));
  dropAll(dimension, location, unburntFuel(data?.stock, data?.fuel));
}

// --- components --------------------------------------------------------------------

const brokenType = (event) => event.brokenBlockPermutation?.type?.id ?? event.block.typeId;
const dimensionOf = (event) => event.dimension ?? event.block.dimension;

function spillBatch(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  const batch = data?.batch;
  // ## Broken before the cut was through: the carcass comes back whole, not its cuts for free.
  if (batch && batch.progress < batch.passes && batch.carcass && isUncut(batch.carcass)) {
    try {
      dimension.spawnItem(carcassStack(batch.carcass), at(location));
    } catch {}
  } else if (batch) dropAll(dimension, location, batch.outputs);
  const carried = Object.entries(data?.carried ?? {}).map(([item, count]) => ({ item, count }));
  dropAll(dimension, location, carried);
}

function powered(spill) {
  const component = powerBlockEvents({
    onPlayerBreak(event) {
      spill(dimensionOf(event), event.block.location, brokenType(event));
    },
  });
  return alsoOnBreak(component, (event) => spill(dimensionOf(event), event.block.location, brokenType(event)));
}

export const cutterComponent = powered(spillBatch);
export const conveyorComponent = powered(spillBatch);
export const sorterComponent = powered(() => {});
export const smokehouseComponent = clockBlockEvents({
  onPlayerInteract({ block, player }) {
    if (player) system.run(() => useSmokehouse(block, player));
  },
  onPlayerBreak(event) {
    spillSmokehouse(dimensionOf(event), event.block.location, brokenType(event));
  },
});
alsoOnBreak(smokehouseComponent, (event) => spillSmokehouse(dimensionOf(event), event.block.location, brokenType(event)));

let started = false;
/** Call after startPower(), so the machines tick after the sources. */
export function startMeatPlant() {
  if (started) return;
  started = true;
  registerMachine(rid("carcass_cutter"), {
    demand: CARCASS_CUTTER.demand,
    working: (block) => {
      const batch = getBlockData(block, {})?.batch;
      return !!batch && batch.progress < batch.passes;
    },
  });
  registerMachine(rid("egg_conveyor"), { demand: EGG_CONVEYOR.demand, working: workedLastPass });
  registerMachine(rid("egg_sorter"), { demand: EGG_SORTER.demand, working: workedLastPass });
  system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(rid("carcass_cutter"), cutterComponent);
    blockComponentRegistry.registerCustomComponent(rid("egg_conveyor"), conveyorComponent);
    blockComponentRegistry.registerCustomComponent(rid("egg_sorter"), sorterComponent);
    blockComponentRegistry.registerCustomComponent(rid("smokehouse"), smokehouseComponent);
  });
  defineClockBlock(rid("carcass_cutter"), "machine_carcass_cutter", tickCutter);
  defineClockBlock(rid("egg_conveyor"), "machine_egg_conveyor", tickConveyor);
  defineClockBlock(rid("egg_sorter"), "machine_egg_sorter", tickSorter);
  defineClockBlock(rid("smokehouse"), "smokehouse", tickSmokehouse);
}
