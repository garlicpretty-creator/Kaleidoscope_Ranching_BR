// What the player hears and sees when they do something. Ranching puts no text on the
// screen (immersion, as in the rest of the series): every outcome is a sound, a
// particle, or the block's or animal's model.
//
//   cue(target, sound, options)  a sound (and particle) at a block or an animal: something happened
//   voice(animal, options)       the animal's own call at its own pitch, as a cue
//   topOf(animal, baby?)         how high above its feet a still particle clears the animal's back
//   refuse(player, animal?)      a low note for that player only: "no"; an animal also shakes its head
//   levelPitch(n, max)           a pitch that rises with a fill level, so a fuller block sounds higher
//   seenBy(dimension, at, range) whether a player is near enough to see a particle there

import { system, world } from "@minecraft/server";

/** Ticks between two refusals or answers heard by one player (one held click is one "no"). */
const HINT_GAP = 10;
const last = new Map(); // player id → tick of the last refusal or answer

function tooSoon(player) {
  const now = system.currentTick;
  const prev = last.get(player.id);
  if (prev !== undefined && now - prev >= 0 && now - prev < HINT_GAP) return true;
  last.set(player.id, now);
  return false;
}

/** The ambient sound of each Ranching animal (packs/RP/sounds.json; tools/validate.mjs checks they match). */
export const AMBIENT = {
  "kaleidoscope_ranching:cow": "mob.cow.say",
  "kaleidoscope_ranching:sheep": "mob.sheep.say",
  "kaleidoscope_ranching:goat": "mob.goat.ambient",
  "kaleidoscope_ranching:pig": "mob.pig.say",
  "kaleidoscope_ranching:chicken": "mob.chicken.say",
  "kaleidoscope_ranching:rabbit": "mob.rabbit.idle",
  "kaleidoscope_ranching:duck": "mob.chicken.say",
  "kaleidoscope_ranching:goose": "mob.chicken.say",
  "kaleidoscope_ranching:buffalo": "mob.cow.say",
  "kaleidoscope_ranching:yak": "mob.cow.say",
  "kaleidoscope_ranching:quail": "mob.chicken.say",
  "kaleidoscope_ranching:turkey": "mob.chicken.say",
  "kaleidoscope_ranching:alpaca": "mob.llama.idle",
  "minecraft:wolf": "mob.wolf.growl",
};

/**
 * The pitch of each animal's voice: the middle of its range in packs/RP/sounds.json (1 when not
 * listed; tools/validate.mjs checks they match). Species share samples, so a turkey is a low hen.
 */
export const VOICE = {
  "kaleidoscope_ranching:duck": 0.75,
  "kaleidoscope_ranching:goose": 0.6,
  "kaleidoscope_ranching:buffalo": 0.8,
  "kaleidoscope_ranching:yak": 0.7,
  "kaleidoscope_ranching:quail": 1.5,
  "kaleidoscope_ranching:turkey": 0.5,
  "kaleidoscope_ranching:alpaca": 1.2,
};

/** Blocks above an adult's feet where a particle that stays put shows (over the back, males included). */
const TOP = {
  "kaleidoscope_ranching:cow": 1.7,
  "kaleidoscope_ranching:sheep": 1.5,
  "kaleidoscope_ranching:goat": 1.6,
  "kaleidoscope_ranching:pig": 1.1,
  "kaleidoscope_ranching:chicken": 1.1,
  "kaleidoscope_ranching:rabbit": 0.9,
  "kaleidoscope_ranching:duck": 0.9,
  "kaleidoscope_ranching:goose": 1.3,
  "kaleidoscope_ranching:buffalo": 1.85,
  "kaleidoscope_ranching:yak": 1.7,
  "kaleidoscope_ranching:quail": 0.7,
  "kaleidoscope_ranching:turkey": 1.3,
  "kaleidoscope_ranching:alpaca": 1.85,
};

function isYoung(animal) {
  try {
    return animal.hasComponent("minecraft:is_baby");
  } catch {
    return false;
  }
}

/** Where a particle clears the animal: over its back, half as high for a baby. */
export const topOf = (animal, baby = isYoung(animal)) => (TOP[animal?.typeId] ?? 1.2) * (baby ? 0.5 : 1);

/** Where a cue sits: a block's centre (plus `y`), or an animal's location plus `y` (its head by default). */
function spot(target, y) {
  const { x, y: ty, z } = target.location;
  if (target.permutation !== undefined) return { x: x + 0.5, y: ty + 0.5 + (y ?? 0), z: z + 0.5 };
  return { x, y: ty + (y ?? 1), z };
}

/** Plays `sound` (and spawns `particle`) at a block or an entity, for everyone near. */
export function cue(target, sound, { pitch, volume, particle, y } = {}) {
  if (!target?.dimension || !target.location) return;
  const at = spot(target, y);
  if (sound) {
    const options = {};
    if (pitch !== undefined) options.pitch = pitch;
    if (volume !== undefined) options.volume = volume;
    try {
      target.dimension.playSound(sound, at, options);
    } catch {}
  }
  if (particle) {
    try {
      target.dimension.spawnParticle(particle, at);
    } catch {}
  }
}

/** The animal's own call; `pitch` is relative to how it usually sounds. The other options are cue()'s. */
export function voice(animal, { pitch = 1, ...options } = {}) {
  cue(animal, AMBIENT[animal?.typeId], { ...options, pitch: pitch * (VOICE[animal?.typeId] ?? 1) });
}

/** The animal's own voice, low, and an angry puff over its head. */
export function grumble(animal) {
  voice(animal, { particle: "minecraft:villager_angry", y: topOf(animal), pitch: 0.8 });
}

/** Nothing to do, and nothing wrong: the animal only answers, at most every HINT_GAP ticks per player. */
export function answer(player, animal) {
  if (player && !tooSoon(player)) voice(animal, { volume: 0.4 });
}

/**
 * The action was refused: a low note heard only by this player, at most every HINT_GAP ticks.
 * With an animal it also grumbles (its own sound and an angry puff).
 */
export function refuse(player, animal) {
  if (!player || tooSoon(player)) return;
  try {
    player.playSound("note.bass", { pitch: 0.7, volume: 0.6 });
  } catch {}
  if (animal?.isValid !== false && animal?.location) grumble(animal);
}

/** Whether any player is within `range` blocks of `location`: particles nobody sees are not spawned. */
export function seenBy(dimension, location, range) {
  try {
    return dimension.getPlayers({ location, maxDistance: range }).length > 0;
  } catch {
    return false;
  }
}

/** A pitch from 0.7 (empty) to 1.3 (full) for a fill level n of max. */
export function levelPitch(n, max) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, n / max)) : 0;
  return 0.7 + 0.6 * ratio;
}

world.afterEvents.playerLeave.subscribe((event) => last.delete(event.playerId));
