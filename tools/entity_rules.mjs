// Engine rules an entity file must respect, checked by tools/validate.mjs and tried out in
// tools/test/run.mjs. Measured on Bedrock Dedicated Server 1.26.71.
//
// 1. Removing a component group takes its components off the entity, also those the base
//    `components` or another group had put there, and also when the group was not on the entity.
//    Nothing comes back by itself, and the loss is saved with the entity.
// 2. damage_sensor `deals_damage` as text is ignored in files of format 1.21.0: "no" lets the
//    damage through. Only the boolean false stops it. (Since format 1.26.0 the text works.)

const list = (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What one event response does to the base components: `state` maps a base component's name to its
 * value now, undefined once it is gone. A `randomize` that loses one in any branch loses it.
 */
function apply(entity, response, state, depth = 0) {
  if (!response || depth > 8) return;
  for (const step of response.sequence ?? []) apply(entity, step, state, depth + 1);
  if (response.randomize) {
    const ends = response.randomize.map((option) => {
      const end = new Map(state);
      apply(entity, option, end, depth + 1);
      return end;
    });
    for (const name of state.keys()) state.set(name, ends.some((end) => end.get(name) === undefined) ? undefined : ends[0].get(name));
  }
  const groups = entity.component_groups ?? {};
  for (const group of list(response.remove?.component_groups)) {
    for (const name of Object.keys(groups[group] ?? {})) if (state.has(name)) state.set(name, undefined);
  }
  for (const group of list(response.add?.component_groups)) {
    for (const [name, value] of Object.entries(groups[group] ?? {})) if (state.has(name)) state.set(name, value);
  }
  for (const trigger of list(response.trigger)) apply(entity, entity.events?.[trigger.event ?? trigger], state, depth + 1);
}

/** Rule 1: every event that takes a base component off must put one back, and a group that replaces
 *  one for a while must have an event that ends with the base value. */
export function groupProblems(entity) {
  const base = entity.components ?? {};
  const problems = [];
  const restored = new Set(); // base components some event puts back at their base value
  const removed = new Set(); // groups some event removes
  const collect = (response) => {
    for (const group of list(response.remove?.component_groups)) removed.add(group);
    for (const step of [...(response.sequence ?? []), ...(response.randomize ?? [])]) collect(step);
  };
  for (const [event, response] of Object.entries(entity.events ?? {})) {
    collect(response);
    const state = new Map(Object.entries(base));
    apply(entity, response, state);
    for (const [name, value] of state) {
      if (value === undefined) problems.push(`event ${event} takes away ${name}, a base component, and does not put it back`);
    }
    // Asked again from a state where every base component is replaced, to see what the event itself sets.
    const blank = new Map(Object.keys(base).map((name) => [name, null]));
    apply(entity, response, blank);
    for (const [name, value] of blank) if (value && same(value, base[name])) restored.add(name);
  }
  for (const [group, components] of Object.entries(entity.component_groups ?? {})) {
    if (!removed.has(group)) continue; // there for good: a lasting change, not one to undo
    for (const [name, value] of Object.entries(components)) {
      if (name in base && !same(value, base[name]) && !restored.has(name)) {
        problems.push(`group ${group} replaces ${name}, a base component, and no event puts the base value back`);
      }
    }
  }
  return problems;
}

/** Rule 2: `deals_damage` text other than "yes" (the default anyway), wherever it stands. */
export function damageProblems(entity, formatVersion) {
  const [major, minor] = String(formatVersion).split(".").map(Number);
  if (major > 1 || minor >= 26) return [];
  const problems = [];
  const walk = (value, where) => {
    if (!value || typeof value !== "object") return;
    for (const [key, inner] of Object.entries(value)) {
      if (key === "deals_damage" && typeof inner === "string" && inner !== "yes") {
        problems.push(`${where}: deals_damage "${inner}" is ignored in format ${formatVersion}; write false`);
      } else walk(inner, key.startsWith("minecraft:") ? key : where);
    }
  };
  walk({ components: entity.components, component_groups: entity.component_groups }, "entity");
  return problems;
}
