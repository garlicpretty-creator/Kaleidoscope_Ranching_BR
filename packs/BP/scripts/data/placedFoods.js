// Food that can be put down as a block (the item carries minecraft:block_placer).
// One row per food; the block files (tools/gen_blocks.mjs), the items'
// block_placer (tools/gen_items.mjs) and the two block components
// (systems/cheeseWheel.js, systems/placedFood.js) all read this table.
//
// item:     the food item that places the block
// block:    the placed block; its `cut` state counts portions already taken
// portions: how many portions the block holds
// cut:      a blade takes one of this item per portion (cheese wheels)
// eat:      an empty-handed or any-handed use eats one portion: hunger points
//           per portion (the saturation effect gives twice that as saturation)
// gives:    handed back with the last portion (the dish's bowl)
// drink:    drunk rather than eaten (the item's drink animation): the drinking sound
// cold:     served cold: no steam when it is put down (systems/placedFood.js)
// shape:    which boxes the block uses (tools/gen_blocks.mjs PLACED_SHAPES): wheel, pizza, pot, lugged,
//           wok, fondue, claypot, dish, cake, cazuela, paella, and the drinks' goblet, beaker, crock, mug, bottle, tumbler, saucer_bowl;
//           every dish and drink has its own model
//           (tools/gen_blocks.mjs; art_src/m4_scripts/placed_food.py)
//
// Plain data: no @minecraft imports (scripts/ARCHITECTURE.md).

export const PORTIONS = 4;

/** Hearty dishes served from a shared pot or baking dish: four portions of 3 hunger, the bowl comes back. */
const shared = (item, shape) => ({ item, block: `placed_${item}`, shape, portions: PORTIONS, eat: 3, gives: "minecraft:bowl" });

/** A drink in its cup: one serving of `eat` hunger, drunk (or with drink: false, eaten) in one go. */
const drink = (item, shape, eat, { gives, drink = true, cold } = {}) =>
  ({ item, block: `placed_${item}`, shape, portions: 1, eat, drink, ...(gives ? { gives } : {}), ...(cold ? { cold } : {}) });

export const PLACED_FOODS = [
  { item: "aged_cheese_wheel", block: "cheese_wheel", shape: "wheel", portions: PORTIONS, cut: "cheese_slice" },
  { item: "vintage_cheese_wheel", block: "vintage_cheese_wheel", shape: "wheel", portions: PORTIONS, cut: "vintage_cheese_slice" },
  { item: "smoked_cheese_wheel", block: "smoked_cheese_wheel", shape: "wheel", portions: PORTIONS, cut: "smoked_cheese_slice" },
  // 12 hunger as an item; four slices of 3.
  { item: "margherita_pizza", block: "placed_pizza", shape: "pizza", portions: PORTIONS, eat: 3 },
  // 11 hunger as an item; four dips of 3, so sharing the pot is worth one point more.
  { item: "cheese_fondue", block: "placed_fondue", shape: "fondue", portions: PORTIONS, eat: 3, gives: "minecraft:bowl" },
  // The big stews (10 to 12 hunger as an item), each in its own pot; the rice in a wide clay pot.
  shared("old_duck_soup", "pot"),
  shared("braised_brisket", "lugged"),
  shared("yak_stew", "lugged"),
  shared("goose_stew", "wok"),
  shared("lion_head_meatballs", "pot"),
  shared("claypot_rice", "claypot"),
  // Baked in a dish and cut into four.
  shared("cheese_gratin", "dish"),
  // 1.1 追加: the roast turkey on its platter, six portions; a bone is left
  { item: "roast_turkey", block: "placed_roast_turkey", shape: "roast", portions: 6, eat: 3, gives: "kaleidoscope_ranching:large_bone" },
  shared("truffle_gratin", "dish"),
  // 1.2 料理擴充: two more stews, and a cheesecake cut into four
  shared("chorizo_potato_stew", "cazuela"),
  shared("paella", "paella"),
  { item: "cheesecake", block: "placed_cheesecake", shape: "cake", portions: PORTIONS, eat: 3, cold: true },
  // Drinks put down in their cup, glass or bottle: one serving, drunk in one go for the item's own
  // hunger, and the item's container comes back (tools/test/run.mjs checks both against the item).
  drink("milk_wine", "goblet", 3, { gives: "kaleidoscope_ranching:horn_cup", cold: true }),
  drink("yak_milk_wine", "beaker", 4, { gives: "kaleidoscope_ranching:horn_cup", cold: true }),
  drink("cream_cocoa", "mug", 4, { gives: "minecraft:glass_bottle" }),
  drink("yogurt_berry_drink", "bottle", 4, { gives: "minecraft:glass_bottle", cold: true }),
  drink("milk_tea", "tumbler", 4, { gives: "minecraft:glass_bottle" }),
  drink("milk_skin_tea", "saucer_bowl", 6, { gives: "minecraft:glass_bottle" }),
  drink("hot_cocoa", "cocoa_mug", 5, { gives: "minecraft:glass_bottle" }),
  // Yogurt is eaten with a spoon from its crock, as from the hand.
  drink("yogurt", "crock", 4, { drink: false, cold: true }),
];
