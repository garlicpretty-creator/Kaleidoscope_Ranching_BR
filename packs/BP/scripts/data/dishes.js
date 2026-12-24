// M5 dishes: Ranching foods cooked on Cookery's stations, plus a few made with
// vanilla crafting or the furnace. One row per dish; the items, recipes,
// Cookery registrations (api/cookeryRecipes.js) and the guidebook chapter all
// come from this table.
//
// station:
//   stockpot  Cookery stockpot, exact recipe. `slots`: each slot lists the
//             items that may fill it (any one).
//   wok       Cookery wok. `slots` as above (Cookery 1.6.6 accepts alternatives).
//   steamer   Cookery steamer: one `input` item becomes the dish.
//   furnace   vanilla furnace and smoker: one `input` item becomes the dish.
//   crafting  shapeless crafting table recipe from `slots` (one item each).
// carrier: what the player holds to take the dish out of a Cookery station;
//   eating the dish gives it back. "" = taken by hand, nothing given back.
// food: [hunger, saturation]. Never less hunger than the ingredients eaten raw
//   (the cheapest choice of each slot); tools/validate.mjs checks it.
// look: placeholder icon until the RetroDiffusion icons are picked.

const NS = "kaleidoscope_ranching";
const r = (id) => (id.includes(":") ? id : `${NS}:${id}`);
const KC = (id) => `kaleidoscope_cookery:${id}`;

/** Any Ranching milk, pasteurized too. */
export const ANY_MILK = ["cow_milk", "goat_milk", "buffalo_milk", "yak_milk", "pasteurized_milk"].map(r);
/** A duck egg. */
export const ANY_DUCK_EGG = [r("duck_egg")];

const BOWL = "minecraft:bowl";

export const DISHES = [
  // --- Stockpot ---------------------------------------------------------------
  {
    id: "cream_stew", zh: "奶油燉菜", en: "Cream Stew", food: [8, 0.75], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("cream")], ["minecraft:potato"], ["minecraft:carrot"], ["minecraft:beef", r("beef_brisket"), "minecraft:chicken", r("chicken_leg"), "minecraft:mutton"]],
    look: ["bowl", [240, 232, 210]],
  },
  {
    id: "bone_broth", zh: "大骨高湯", en: "Bone Broth", food: [6, 0.6], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("large_bone"), r("chicken_frame")], [r("large_bone"), r("chicken_frame")], ["minecraft:carrot", "minecraft:potato"]],
    look: ["bowl", [226, 206, 160]],
  },
  {
    id: "old_duck_soup", zh: "老鴨湯", en: "Old Duck Soup", food: [10, 0.8], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("duck_meat"), r("duck_leg")], [r("duck_meat"), r("duck_leg")], ["minecraft:bamboo"]],
    look: ["bowl", [214, 186, 120]],
  },
  {
    id: "braised_brisket", zh: "燉牛腩", en: "Braised Beef Brisket", food: [12, 0.8], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("beef_brisket")], [r("beef_brisket")], ["minecraft:potato"], ["minecraft:carrot"]],
    look: ["bowl", [150, 80, 50]],
  },
  {
    id: "yak_stew", zh: "氂牛肉燉菜", en: "Yak Meat Stew", food: [11, 0.8], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("yak_meat")], [r("yak_meat")], ["minecraft:potato"], ["minecraft:beetroot", "minecraft:carrot"]],
    look: ["bowl", [130, 70, 50]],
  },
  {
    id: "goose_stew", zh: "鐵鍋燉大鵝", en: "Iron Pot Goose Stew", food: [12, 0.8], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("goose_meat"), r("goose_leg")], [r("goose_meat"), r("goose_leg")], ["minecraft:potato"], [KC("red_chili"), KC("green_chili")]],
    look: ["bowl", [170, 110, 60]],
  },
  {
    id: "trotter_soup", zh: "豬蹄湯", en: "Pork Trotter Soup", food: [9, 0.7], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("pork_trotter")], [r("pork_trotter")], [r("large_bone")]],
    look: ["bowl", [236, 224, 200]],
  },
  {
    id: "century_egg_congee", zh: "皮蛋瘦肉粥", en: "Century Egg and Pork Congee", food: [9, 0.7], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[KC("rice")], [r("century_egg")], ["minecraft:porkchop", r("pork_belly")]],
    look: ["bowl", [236, 232, 220]],
  },
  {
    id: "milk_tea", zh: "奶茶", en: "Milk Tea", food: [4, 0.5], station: "stockpot", carrier: "minecraft:glass_bottle", time: 300,
    slots: [[KC("dried_tea_leaves")], ANY_MILK, ["minecraft:sugar"]],
    look: ["bottle", [200, 160, 110]],
  },

  // --- Wok ---------------------------------------------------------------------
  {
    id: "salted_egg_yolk_greens", zh: "鹹蛋黃炒菜", en: "Salted Egg Yolk Greens", food: [6, 0.6], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("salted_duck_egg")], [KC("lettuce")]],
    look: ["bowl", [120, 170, 70]],
  },
  {
    id: "braised_pork_belly", zh: "紅燒五花肉", en: "Braised Pork Belly", food: [10, 0.8], station: "wok", carrier: BOWL, time: 300,
    slots: [[r("pork_belly")], [r("pork_belly")], ["minecraft:sugar"]],
    look: ["bowl", [150, 60, 40]],
  },
  {
    id: "tomato_duck_egg", zh: "番茄炒鴨蛋", en: "Tomato and Duck Egg Stir-fry", food: [6, 0.6], station: "wok", carrier: BOWL, time: 200,
    slots: [ANY_DUCK_EGG, [KC("tomato")]],
    look: ["bowl", [230, 110, 70]],
  },
  {
    id: "butter_steak", zh: "奶油煎牛排", en: "Butter-seared Steak", food: [10, 0.85], station: "wok", carrier: "", time: 200,
    slots: [[r("beef_sirloin")], [r("butter")]],
    look: ["plate", [120, 64, 40]],
  },
  {
    id: "cumin_lamb_chops", zh: "孜然羊排", en: "Spiced Lamb Chops", food: [10, 0.8], station: "wok", carrier: "", time: 200,
    slots: [[r("lamb_chop")], [r("lamb_chop")], [KC("red_chili")]],
    look: ["plate", [160, 80, 40]],
  },
  {
    id: "spicy_chicken_legs", zh: "辣子雞腿", en: "Spicy Chicken Legs", food: [9, 0.75], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("chicken_leg")], [r("chicken_leg")], [KC("red_chili")], [KC("green_chili")]],
    look: ["bowl", [200, 60, 40]],
  },
  {
    id: "ghee_rice", zh: "酥油飯", en: "Ghee Rice", food: [8, 0.7], station: "wok", carrier: BOWL, time: 200,
    slots: [[KC("cooked_rice")], [r("ghee")]],
    look: ["bowl", [244, 222, 140]],
  },

  // --- Steamer, furnace, crafting ---------------------------------------------------
  {
    id: "steamed_egg", zh: "蒸蛋", en: "Steamed Egg Custard", food: [6, 0.6], station: "steamer", carrier: BOWL, time: 300,
    input: r("egg_custard"),
    look: ["bowl", [250, 220, 110]],
  },
  {
    id: "cheese_gratin", zh: "乳酪焗烤", en: "Cheese Gratin", food: [10, 0.8], station: "furnace", carrier: BOWL,
    input: r("raw_cheese_gratin"),
    look: ["bowl", [240, 180, 70]],
  },
  {
    id: "cheese_toast", zh: "乳酪吐司", en: "Cheese Toast", food: [7, 0.7], station: "crafting", carrier: "",
    slots: [["minecraft:bread"], [r("cheese_slice")]],
    look: ["plate", [236, 196, 100]],
  },
  {
    id: "berry_yogurt", zh: "莓果優格", en: "Berry Yogurt", food: [6, 0.6], station: "crafting", carrier: BOWL,
    slots: [[r("yogurt")], ["minecraft:sweet_berries"], [BOWL]],
    look: ["bowl", [230, 150, 180]],
  },

  // --- 1.1 肉類線 ----------------------------------------------------------------
  {
    id: "claypot_rice", zh: "臘味煲仔飯", en: "Cured Meat Claypot Rice", food: [12, 0.85], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[KC("rice")], [r("cured_sausage")], [r("cured_pork_belly")]],
    look: ["bowl", [180, 80, 60]],
  },
  {
    id: "cured_pork_peppers", zh: "臘肉炒青椒", en: "Cured Pork with Peppers", food: [9, 0.75], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("cured_pork_belly")], [KC("green_chili")]],
    look: ["bowl", [150, 120, 60]],
  },
  {
    id: "pan_fried_sausage", zh: "香煎香腸", en: "Pan-fried Sausages", food: [8, 0.7], station: "wok", carrier: "", time: 200,
    slots: [[r("raw_sausage")], [r("raw_sausage")]],
    look: ["plate", [170, 70, 50]],
  },
  {
    id: "cured_duck_leg_rice", zh: "臘鴨腿飯", en: "Cured Duck Leg Rice", food: [11, 0.8], station: "wok", carrier: BOWL, time: 200,
    slots: [[KC("cooked_rice")], [r("cured_duck_leg")]],
    look: ["bowl", [160, 90, 50]],
  },
  {
    id: "lion_head_meatballs", zh: "紅燒獅子頭", en: "Braised Lion's Head Meatballs", food: [11, 0.8], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("pork_mince")], [r("pork_mince")], ["minecraft:egg"]],
    look: ["bowl", [150, 80, 50]],
  },
  {
    id: "hamburg_steak", zh: "漢堡排", en: "Hamburg Steak", food: [10, 0.8], station: "wok", carrier: "", time: 200,
    slots: [[r("beef_mince")], [r("beef_mince")], ["minecraft:bread"]],
    look: ["plate", [120, 70, 45]],
  },
  {
    id: "lamb_meatball_soup", zh: "羊肉丸湯", en: "Lamb Meatball Soup", food: [9, 0.7], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("mutton_mince")], [r("mutton_mince")], ["minecraft:carrot"]],
    look: ["bowl", [220, 200, 160]],
  },

  // --- 1.1 內臟線 ----------------------------------------------------------------
  {
    id: "pork_liver_soup", zh: "豬肝湯", en: "Pork Liver Soup", food: [7, 0.7], station: "stockpot", carrier: BOWL, time: 300,
    slots: [[r("pork_liver")], [KC("lettuce")]],
    look: ["bowl", [170, 110, 80]],
  },
  {
    id: "sesame_oil_pork_liver", zh: "麻油豬肝", en: "Sesame Oil Pork Liver", food: [8, 0.75], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("pork_liver")], [r("pork_liver")]],
    look: ["bowl", [120, 60, 40]],
  },
  {
    id: "braised_intestine", zh: "滷大腸", en: "Braised Pork Intestine", food: [8, 0.7], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("cleaned_intestine")], [r("cleaned_intestine")], ["minecraft:sugar"]],
    look: ["bowl", [150, 90, 50]],
  },
  {
    id: "duck_blood_noodle_soup", zh: "鴨血粉絲湯", en: "Duck Blood Vermicelli Soup", food: [9, 0.7], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("duck_blood")], [KC("raw_noodles")], [r("large_bone"), r("chicken_frame")]],
    look: ["bowl", [200, 170, 130]],
  },
  {
    id: "spicy_tripe", zh: "麻辣牛肚", en: "Spicy Beef Tripe", food: [8, 0.7], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("cleaned_tripe")], [KC("red_chili")], [KC("green_chili")]],
    look: ["bowl", [200, 70, 40]],
  },
  {
    id: "braised_gizzard", zh: "滷雞胗", en: "Braised Chicken Gizzards", food: [7, 0.7], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("chicken_gizzard")], [r("chicken_gizzard")], ["minecraft:sugar"]],
    look: ["bowl", [130, 80, 50]],
  },
  {
    id: "pate_toast", zh: "鵝肝醬吐司", en: "Pâté Toast", food: [9, 0.8], station: "crafting", carrier: "",
    slots: [["minecraft:bread"], [r("foie_gras_pate")]],
    look: ["plate", [214, 170, 120]],
  },

  // --- 1.1 蛋奶線 ----------------------------------------------------------------
  // Condensed milk and milk skin are simmered in Cookery's stockpot; they are
  // ingredients first, but can be eaten as they are.
  {
    id: "condensed_milk", zh: "煉乳", en: "Condensed Milk", food: [4, 0.5], station: "stockpot", carrier: "minecraft:glass_bottle", time: 600,
    slots: [ANY_MILK, ANY_MILK, ["minecraft:sugar"]],
    look: ["bottle", [244, 226, 180]],
  },
  {
    id: "milk_skin", zh: "奶皮", en: "Milk Skin", food: [4, 0.5], station: "stockpot", carrier: "", time: 600,
    slots: [ANY_MILK, ANY_MILK],
    look: ["plate", [246, 236, 200]],
  },
  {
    id: "condensed_milk_toast", zh: "煉乳吐司", en: "Condensed Milk Toast", food: [9, 0.7], station: "crafting", carrier: "",
    slots: [["minecraft:bread"], [r("condensed_milk")]],
    look: ["plate", [236, 206, 150]],
  },
  {
    id: "milk_skin_tea", zh: "奶皮子奶茶", en: "Milk Skin Tea", food: [6, 0.6], station: "stockpot", carrier: "minecraft:glass_bottle", time: 300,
    slots: [[KC("dried_tea_leaves")], [r("milk_skin")], ANY_MILK],
    look: ["bottle", [210, 176, 130]],
  },
  {
    id: "double_skin_milk", zh: "雙皮奶", en: "Double-skin Milk Pudding", food: [6, 0.6], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("milk_skin")], ANY_MILK, ["minecraft:sugar"]],
    look: ["bowl", [250, 246, 230]],
  },
  {
    id: "egg_pudding", zh: "雞蛋布丁", en: "Egg Pudding", food: [6, 0.6], station: "steamer", carrier: BOWL, time: 300,
    input: r("custard"),
    look: ["bowl", [246, 214, 120]],
  },
  {
    id: "egg_tart", zh: "蛋塔", en: "Egg Tart", food: [6, 0.7], station: "furnace", carrier: "",
    input: r("raw_egg_tart"),
    look: ["plate", [240, 190, 80]],
  },
  {
    id: "truffle_eggs", zh: "松露炒蛋", en: "Truffle Scrambled Eggs", food: [9, 0.85], station: "wok", carrier: "", time: 200,
    slots: [[r("truffle")], ["minecraft:egg"]],
    look: ["plate", [240, 210, 110]],
  },
  // 1.1 追加 新動物的料理 (docs/1.1_追加企劃書.md 三)
  {
    id: "tea_quail_eggs", zh: "茶葉鵪鶉蛋", en: "Tea Quail Eggs", food: [4, 0.6], station: "stockpot", carrier: BOWL, time: 300,
    slots: [[r("quail_egg")], [r("quail_egg")], [KC("dried_tea_leaves")]],
    look: ["bowl", [150, 104, 70]],
  },
  {
    id: "tomato_quail_eggs", zh: "番茄炒鵪鶉蛋", en: "Tomato and Quail Egg Stir-fry", food: [6, 0.6], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("quail_egg")], [r("quail_egg")], [KC("tomato")]],
    look: ["bowl", [220, 110, 70]],
  },
  {
    id: "quail_egg_shumai", zh: "鵪鶉蛋燒賣", en: "Quail Egg Shumai", food: [7, 0.7], station: "steamer", carrier: "", time: 300,
    input: r("raw_shumai"),
    look: ["plate", [240, 220, 170]],
  },
  {
    id: "pan_fried_quail", zh: "香煎鵪鶉", en: "Pan-fried Quail", food: [7, 0.7], station: "wok", carrier: "", time: 200,
    slots: [[r("quail_meat")], [r("quail_meat")]],
    look: ["plate", [176, 112, 64]],
  },
  {
    id: "roast_turkey", zh: "烤全火雞", en: "Roast Turkey", food: [12, 0.85], station: "furnace", carrier: "",
    input: r("whole_turkey"),
    look: ["plate", [196, 120, 60]],
  },
  {
    id: "turkey_leg_stew", zh: "火雞腿燉菜", en: "Turkey Leg Stew", food: [10, 0.8], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("turkey_leg")], ["minecraft:potato"], ["minecraft:carrot"]],
    look: ["bowl", [190, 130, 80]],
  },
  {
    id: "turkey_breast_sandwich", zh: "火雞胸三明治", en: "Turkey Breast Sandwich", food: [14, 0.75], station: "crafting", carrier: "",
    slots: [[r("cooked_turkey_breast")], ["minecraft:bread"], [KC("lettuce")]],
    look: ["plate", [226, 190, 130]],
  },
  {
    id: "alpaca_risotto", zh: "羊駝肉燉飯", en: "Alpaca Meat Risotto", food: [9, 0.8], station: "wok", carrier: BOWL, time: 300,
    slots: [[r("alpaca_meat")], [KC("cooked_rice")]],
    look: ["bowl", [210, 180, 140]],
  },

  // --- 1.1 起司線 ----------------------------------------------------------------
  {
    id: "cheese_fondue", zh: "起司火鍋", en: "Cheese Fondue", food: [11, 0.85], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("vintage_cheese_slice")], [r("vintage_cheese_slice")], ["minecraft:bread"]],
    look: ["bowl", [244, 206, 100]],
  },
  {
    id: "margherita_pizza", zh: "瑪格麗特披薩", en: "Margherita Pizza", food: [12, 0.85], station: "furnace", carrier: "",
    input: r("raw_pizza"),
    look: ["plate", [220, 110, 70]],
  },
  {
    id: "ricotta_pancakes", zh: "瑞可塔鬆餅", en: "Ricotta Pancakes", food: [8, 0.75], station: "wok", carrier: "", time: 200,
    slots: [[r("ricotta")], [KC("flour")], ["minecraft:egg"]],
    look: ["plate", [232, 196, 130]],
  },
  {
    id: "smoked_cheese_sandwich", zh: "煙燻起司三明治", en: "Smoked Cheese Sandwich", food: [8, 0.75], station: "crafting", carrier: "",
    slots: [["minecraft:bread"], [r("smoked_cheese_slice")]],
    look: ["plate", [200, 150, 80]],
  },
  {
    id: "goat_cheese_salad", zh: "山羊乳酪沙拉", en: "Goat Cheese Salad", food: [8, 0.7], station: "crafting", carrier: BOWL,
    slots: [[r("aged_goat_cheese")], [KC("lettuce")], [KC("tomato")], [BOWL]],
    look: ["bowl", [150, 190, 90]],
  },
  {
    id: "truffle_gratin", zh: "松露乳酪焗烤", en: "Truffle Cheese Gratin", food: [12, 0.85], station: "furnace", carrier: BOWL,
    input: r("raw_truffle_gratin"),
    look: ["bowl", [210, 170, 80]],
  },
  {
    id: "chhurpi_butter_tea", zh: "曲拉酥油茶", en: "Chhurpi Butter Tea", food: [6, 0.7], station: "stockpot", carrier: "minecraft:glass_bottle", time: 300,
    slots: [[r("chhurpi_block")], [r("ghee")], [KC("dried_tea_leaves")]],
    look: ["bottle", [214, 180, 120]],
  },

  // --- Spare cuts: ribs, wings, lamb leg and rabbit leg -------------------------------
  {
    id: "sweet_sour_ribs", zh: "糖醋排骨", en: "Sweet and Sour Spare Ribs", food: [10, 0.8], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("pork_ribs")], [r("pork_ribs")], ["minecraft:sugar"], [KC("tomato")]],
    look: ["bowl", [180, 60, 40]],
  },
  {
    id: "honey_chicken_wings", zh: "蜜汁雞翅", en: "Honey-glazed Chicken Wings", food: [8, 0.75], station: "wok", carrier: "", time: 200,
    slots: [[r("chicken_wing")], [r("chicken_wing")], ["minecraft:sugar"]],
    look: ["plate", [196, 120, 50]],
  },
  {
    id: "roast_lamb_leg", zh: "孜然烤羊腿", en: "Spiced Roast Lamb Leg", food: [12, 0.85], station: "furnace", carrier: "",
    input: r("seasoned_lamb_leg"),
    look: ["plate", [150, 80, 40]],
  },
  {
    id: "braised_rabbit_legs", zh: "紅燒兔腿", en: "Braised Rabbit Legs", food: [10, 0.8], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("rabbit_leg")], [r("rabbit_leg")], ["minecraft:carrot"], ["minecraft:sugar"]],
    look: ["bowl", [140, 70, 40]],
  },

  // --- 1.2 料理擴充: dishes for rarely used ingredients (docs/材料用量統計.md) ------------
  // Cooked meats of the Ranching animals: any three make a platter (tag cooked_meat, data/tags.js).
  {
    id: "turkey_rice", zh: "火雞肉飯", en: "Turkey Rice", food: [13, 0.75], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("cooked_turkey_meat")], [KC("cooked_rice")], [r("pork_fat")]],
    look: ["bowl", [236, 214, 170]],
  },
  {
    id: "goose_rice", zh: "鵝肉飯", en: "Goose Rice", food: [15, 0.75], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("cooked_goose_meat")], [KC("cooked_rice")], [KC("lettuce")]],
    look: ["bowl", [220, 190, 140]],
  },
  {
    id: "roast_duck_wrap", zh: "烤鴨捲餅", en: "Roast Duck Wrap", food: [13, 0.75], station: "crafting", carrier: "",
    slots: [[r("cooked_duck_meat")], ["minecraft:bread"], [KC("lettuce")]],
    look: ["plate", [210, 150, 90]],
  },
  {
    id: "roast_meat_platter", zh: "什錦燒肉拼盤", en: "Roast Meat Platter", food: [12, 0.8], station: "crafting", carrier: "",
    slots: [[{ tag: `${NS}:cooked_meat` }], [{ tag: `${NS}:cooked_meat` }], [{ tag: `${NS}:cooked_meat` }]],
    look: ["plate", [170, 100, 60]],
  },
  // Milk tofu
  {
    id: "candied_milk_tofu", zh: "拔絲奶豆腐", en: "Candied Milk Tofu", food: [7, 0.7], station: "wok", carrier: "", time: 200,
    slots: [[r("milk_tofu")], [r("milk_tofu")], ["minecraft:sugar"]],
    look: ["plate", [240, 200, 120]],
  },
  {
    id: "milk_tofu_eggs", zh: "奶豆腐炒蛋", en: "Milk Tofu Scrambled Eggs", food: [7, 0.7], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("milk_tofu")], ["minecraft:egg"]],
    look: ["bowl", [246, 226, 150]],
  },
  {
    id: "milk_tofu_tea", zh: "奶豆腐奶茶", en: "Milk Tofu Tea", food: [5, 0.6], station: "stockpot", carrier: "minecraft:glass_bottle", time: 300,
    slots: [[KC("dried_tea_leaves")], [r("milk_tofu")], ANY_MILK],
    look: ["bottle", [214, 184, 140]],
  },
  // Beef jerky
  {
    id: "jerky_fried_rice", zh: "牛肉乾炒飯", en: "Jerky Fried Rice", food: [10, 0.8], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("beef_jerky")], [KC("cooked_rice")], ["minecraft:egg"]],
    look: ["bowl", [210, 160, 100]],
  },
  {
    id: "jerky_stew", zh: "牛肉乾燉菜", en: "Jerky Stew", food: [12, 0.8], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("beef_jerky")], [r("beef_jerky")], ["minecraft:potato"], ["minecraft:carrot"]],
    look: ["bowl", [140, 80, 50]],
  },
  {
    id: "herder_rations", zh: "牧人乾糧", en: "Herder's Rations", food: [11, 0.8], station: "crafting", carrier: "",
    slots: [[r("beef_jerky")], ["minecraft:bread"], ["minecraft:sweet_berries"]],
    look: ["plate", [170, 110, 70]],
  },
  // Goose liver
  {
    id: "seared_foie_gras", zh: "香煎鵝肝", en: "Seared Foie Gras", food: [9, 0.85], station: "wok", carrier: "", time: 200,
    slots: [[r("goose_liver")], [r("butter")]],
    look: ["plate", [200, 140, 90]],
  },
  {
    id: "foie_gras_risotto", zh: "鵝肝燉飯", en: "Foie Gras Risotto", food: [11, 0.85], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("goose_liver")], [KC("rice")], [r("cream")]],
    look: ["bowl", [236, 210, 160]],
  },

  // --- 1.2 料理擴充: steamer dim sum (wrapped first, DISH_PREPS) ------------------------
  {
    id: "char_siu_bao", zh: "叉燒包", en: "Char Siu Bao", food: [8, 0.75], station: "steamer", carrier: "", time: 300,
    input: r("raw_char_siu_bao"),
    look: ["plate", [246, 238, 220]],
  },
  {
    id: "xiaolongbao", zh: "鮮肉小籠包", en: "Soup Dumplings", food: [8, 0.75], station: "steamer", carrier: "", time: 300,
    input: r("raw_xiaolongbao"),
    look: ["plate", [240, 232, 210]],
  },
  {
    id: "beef_shumai", zh: "牛肉燒賣", en: "Beef Shumai", food: [7, 0.7], station: "steamer", carrier: "", time: 300,
    input: r("raw_beef_shumai"),
    look: ["plate", [230, 200, 160]],
  },
  {
    id: "custard_bun", zh: "流沙包", en: "Salted Egg Custard Bun", food: [7, 0.7], station: "steamer", carrier: "", time: 300,
    input: r("raw_custard_bun"),
    look: ["plate", [250, 236, 200]],
  },
  {
    id: "steamed_rice_ribs", zh: "粉蒸排骨", en: "Steamed Ribs in Rice Powder", food: [10, 0.8], station: "steamer", carrier: BOWL, time: 400,
    input: r("raw_steamed_ribs"),
    look: ["bowl", [210, 150, 110]],
  },

  // --- 1.2 料理擴充: desserts and drinks -----------------------------------------------
  {
    id: "cheesecake", zh: "起司蛋糕", en: "Cheesecake", food: [12, 0.8], station: "furnace", carrier: "",
    input: r("raw_cheesecake"),
    look: ["plate", [246, 222, 160]],
  },
  {
    id: "creme_brulee", zh: "烤布蕾", en: "Crème Brûlée", food: [6, 0.7], station: "furnace", carrier: BOWL,
    input: r("raw_creme_brulee"),
    look: ["bowl", [214, 150, 70]],
  },
  {
    id: "butter_shortbread", zh: "奶油酥餅", en: "Butter Shortbread", food: [5, 0.6], station: "furnace", carrier: "",
    input: r("raw_shortbread"),
    look: ["plate", [236, 200, 130]],
  },
  {
    id: "panna_cotta", zh: "鮮奶酪", en: "Panna Cotta", food: [6, 0.6], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("cream")], ANY_MILK, ["minecraft:sugar"]],
    look: ["bowl", [252, 248, 236]],
  },
  {
    id: "ice_cream_sundae", zh: "冰淇淋聖代", en: "Ice Cream Sundae", food: [8, 0.6], station: "crafting", carrier: BOWL,
    slots: [[r("vanilla_ice_cream"), r("berry_ice_cream"), r("chocolate_ice_cream")], ["minecraft:sweet_berries"], [r("cream")], [BOWL]],
    look: ["bowl", [240, 180, 190]],
  },
  {
    id: "hot_cocoa", zh: "熱可可牛奶", en: "Hot Cocoa", food: [5, 0.6], station: "stockpot", carrier: "minecraft:glass_bottle", time: 300,
    slots: [ANY_MILK, ["minecraft:cocoa_beans"], ["minecraft:sugar"]],
    look: ["bottle", [130, 80, 50]],
  },

  // --- 1.2 料理擴充: Spanish and Latin American --------------------------------------
  {
    id: "spanish_omelette", zh: "西班牙馬鈴薯烘蛋", en: "Spanish Omelette", food: [9, 0.75], station: "wok", carrier: "", time: 200,
    slots: [["minecraft:egg"], ["minecraft:egg"], ["minecraft:potato"]],
    look: ["plate", [240, 204, 110]],
  },
  {
    id: "empanada", zh: "肉餡餡餅", en: "Empanada", food: [9, 0.75], station: "furnace", carrier: "",
    input: r("raw_empanada"),
    look: ["plate", [220, 160, 80]],
  },
  {
    id: "flan", zh: "焦糖布丁", en: "Flan", food: [7, 0.7], station: "steamer", carrier: "", time: 300,
    input: r("raw_flan"),
    look: ["plate", [230, 170, 80]],
  },
  {
    id: "dulce_de_leche", zh: "牛奶焦糖醬", en: "Dulce de Leche", food: [8, 0.6], station: "stockpot", carrier: "minecraft:glass_bottle", time: 600,
    slots: [[r("condensed_milk")], [r("condensed_milk")]],
    look: ["bottle", [176, 110, 60]],
  },
  {
    id: "dulce_de_leche_toast", zh: "焦糖醬吐司", en: "Dulce de Leche Toast", food: [13, 0.7], station: "crafting", carrier: "",
    slots: [["minecraft:bread"], [r("dulce_de_leche")]],
    look: ["plate", [200, 140, 80]],
  },
  {
    id: "chorizo_potato_stew", zh: "番茄臘腸燉馬鈴薯", en: "Sausage and Potato Stew", food: [11, 0.8], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("cured_sausage")], [KC("tomato")], ["minecraft:potato"], ["minecraft:potato"]],
    look: ["bowl", [196, 80, 50]],
  },
  {
    id: "quesadilla", zh: "起司餡餅", en: "Quesadilla", food: [10, 0.8], station: "wok", carrier: "", time: 200,
    slots: [[KC("raw_dough")], [r("mozzarella"), r("cheese_slice")], [r("beef_mince")]],
    look: ["plate", [236, 190, 100]],
  },
  {
    id: "paella", zh: "臘腸雞肉燉飯", en: "Paella", food: [12, 0.85], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[KC("rice")], ["minecraft:chicken", r("chicken_leg")], [r("cured_sausage")], [KC("tomato")]],
    look: ["bowl", [236, 180, 60]],
  },

  // --- 1.2 料理擴充: Western home cooking ----------------------------------------------
  {
    id: "pork_cutlet", zh: "炸豬排", en: "Pork Cutlet", food: [10, 0.8], station: "wok", carrier: "", time: 200,
    slots: [["minecraft:porkchop"], [KC("flour")], ["minecraft:egg"]],
    look: ["plate", [210, 150, 70]],
  },
  {
    id: "cheeseburger", zh: "起司牛肉漢堡", en: "Cheeseburger", food: [19, 0.85], station: "crafting", carrier: "",
    slots: [[r("hamburg_steak")], ["minecraft:bread"], [r("cheese_slice")], [KC("lettuce")]],
    look: ["plate", [190, 120, 60]],
  },
  {
    id: "mushroom_cream_soup", zh: "奶油蘑菇濃湯", en: "Cream of Mushroom Soup", food: [8, 0.7], station: "stockpot", carrier: BOWL, time: 400,
    slots: [[r("cream")], ["minecraft:brown_mushroom", "minecraft:red_mushroom"], ["minecraft:brown_mushroom", "minecraft:red_mushroom"]],
    look: ["bowl", [226, 210, 180]],
  },
  {
    id: "beef_stroganoff", zh: "酸奶燉牛肉", en: "Beef Stroganoff", food: [11, 0.8], station: "stockpot", carrier: BOWL, time: 600,
    slots: [[r("beef_sirloin"), "minecraft:beef"], [r("yogurt")], ["minecraft:brown_mushroom", "minecraft:red_mushroom"]],
    look: ["bowl", [180, 120, 80]],
  },
  {
    id: "lard_rice", zh: "豬油拌飯", en: "Lard Rice", food: [7, 0.7], station: "wok", carrier: BOWL, time: 200,
    slots: [[r("pork_fat")], [KC("cooked_rice")]],
    look: ["bowl", [240, 230, 200]],
  },
  {
    id: "whey_bread", zh: "乳清麵包", en: "Whey Bread", food: [6, 0.6], station: "furnace", carrier: "",
    input: r("raw_whey_bread"),
    look: ["plate", [220, 170, 100]],
  },

  // --- 1.2 料理擴充: the new animals -------------------------------------------------
  {
    id: "quail_egg_salad", zh: "鵪鶉蛋沙拉", en: "Quail Egg Salad", food: [6, 0.6], station: "crafting", carrier: BOWL,
    slots: [[r("quail_egg")], [r("quail_egg")], [KC("lettuce")], [r("yogurt")], [BOWL]],
    look: ["bowl", [180, 210, 130]],
  },
  {
    id: "turkey_breast_salad", zh: "火雞胸沙拉", en: "Turkey Breast Salad", food: [11, 0.7], station: "crafting", carrier: BOWL,
    slots: [[r("cooked_turkey_breast")], [KC("lettuce")], [KC("tomato")], [BOWL]],
    look: ["bowl", [170, 200, 120]],
  },
  {
    id: "alpaca_skewers", zh: "羊駝肉串燒", en: "Alpaca Skewers", food: [9, 0.75], station: "furnace", carrier: "",
    input: r("raw_alpaca_skewers"),
    look: ["plate", [160, 90, 50]],
  },
];

/**
 * Uncooked steps some dishes need first (crafting recipes), each made with any
 * milk or egg. `with` lists one slot per ingredient; a slot that is
 * a tag string accepts every item carrying that tag.
 */
export const DISH_PREPS = [
  {
    id: "egg_custard", zh: "生蛋液", en: "Egg Custard Mix",
    // ## No quail egg: four of them make one hen's egg (tools/gen_items.mjs), so one is not enough.
    makes: ["minecraft:egg", r("duck_egg"), r("goose_egg"), r("turkey_egg")].map((egg) => [egg, { tag: `${NS}:milk` }, BOWL]),
  },
  {
    id: "raw_cheese_gratin", zh: "焗烤生料", en: "Unbaked Cheese Gratin",
    makes: [["minecraft:potato", r("cheese_slice"), r("cream"), BOWL]],
  },
  // 1.1
  {
    id: "raw_egg_tart", zh: "蛋塔生料", en: "Unbaked Egg Tart",
    makes: [[r("custard"), KC("raw_dough")]],
  },
  // 1.1 追加: the steamer takes one input, so shumai is wrapped first
  {
    id: "raw_shumai", zh: "燒賣生料", en: "Unsteamed Shumai",
    makes: [[r("quail_egg"), r("pork_mince"), KC("raw_dough")]],
  },
  {
    id: "raw_pizza", zh: "披薩生料", en: "Unbaked Pizza",
    makes: [[KC("raw_dough"), KC("tomato"), r("mozzarella")]],
  },
  {
    id: "raw_truffle_gratin", zh: "松露焗烤生料", en: "Unbaked Truffle Gratin",
    makes: [[r("truffle"), r("cheese_slice"), "minecraft:potato", BOWL]],
  },
  // Spare cuts
  {
    id: "seasoned_lamb_leg", zh: "醃羊腿", en: "Seasoned Lamb Leg",
    makes: [[r("lamb_leg"), KC("red_chili")]],
    unlock: r("lamb_leg"), // shows in the recipe book once a lamb leg is held
  },

  // 1.2 料理擴充: wrapped or mixed first, as the steamer and the furnace take one input
  { id: "raw_char_siu_bao", zh: "叉燒包生料", en: "Unsteamed Char Siu Bao", makes: [[r("pork_belly"), "minecraft:sugar", KC("raw_dough")]] },
  { id: "raw_xiaolongbao", zh: "小籠包生料", en: "Unsteamed Soup Dumplings", makes: [[r("pork_mince"), r("large_bone"), KC("raw_dough")]] },
  { id: "raw_beef_shumai", zh: "牛肉燒賣生料", en: "Unsteamed Beef Shumai", makes: [[r("beef_mince"), KC("raw_dough")]] },
  { id: "raw_custard_bun", zh: "流沙包生料", en: "Unsteamed Custard Bun", makes: [[r("salted_duck_egg"), r("butter"), "minecraft:sugar", KC("raw_dough")]] },
  { id: "raw_steamed_ribs", zh: "粉蒸排骨生料", en: "Unsteamed Ribs in Rice Powder", makes: [[r("pork_ribs"), KC("rice")]] },
  { id: "raw_cheesecake", zh: "起司蛋糕生料", en: "Unbaked Cheesecake", makes: [
    [r("ricotta"), "minecraft:egg", "minecraft:sugar", KC("raw_dough")],
    [r("fresh_cheese"), "minecraft:egg", "minecraft:sugar", KC("raw_dough")],
  ] },
  { id: "raw_creme_brulee", zh: "烤布蕾生料", en: "Unbaked Crème Brûlée", makes: [[r("custard"), "minecraft:sugar", BOWL]] },
  { id: "raw_shortbread", zh: "酥餅生料", en: "Unbaked Shortbread", makes: [[r("butter"), KC("flour"), "minecraft:sugar"]] },
  { id: "raw_empanada", zh: "餡餅生料", en: "Unbaked Empanada", makes: [[r("beef_mince"), KC("raw_dough"), KC("tomato")]] },
  { id: "raw_flan", zh: "布丁生料", en: "Unsteamed Flan", makes: [["minecraft:egg", r("condensed_milk"), "minecraft:sugar"]] },
  { id: "raw_whey_bread", zh: "乳清麵團", en: "Whey Dough", makes: [[r("whey"), KC("flour"), KC("flour")]] },
  { id: "raw_alpaca_skewers", zh: "羊駝肉串", en: "Raw Alpaca Skewers", makes: [[r("alpaca_meat"), r("alpaca_meat"), "minecraft:stick"]] },
];

/** Dairy and egg products shown in the guidebook's dairy chapter. */
export const DAIRY_PRODUCTS = [
  "butter", "cream", "ghee", "yogurt", "fresh_cheese", "aged_cheese_wheel", "cheese_slice", "whey", "salted_duck_egg", "century_egg",
  // 1.1 蛋奶線與起司線
  "skim_milk", "vanilla_ice_cream", "berry_ice_cream", "chocolate_ice_cream", "custard", "truffle",
  "goat_cheese", "aged_goat_cheese", "mozzarella", "chhurpi", "chhurpi_block", "vintage_cheese_wheel", "vintage_cheese_slice",
  "smoked_cheese_wheel", "smoked_cheese_slice", "ricotta", "milk_tofu",
];

/** 1.1 meat and offal products shown in the guidebook's butchery chapter. */
export const MEAT_PRODUCTS = [
  "pork_mince", "beef_mince", "mutton_mince", "raw_sausage", "cured_sausage", "cured_pork_belly", "cured_duck_leg", "beef_jerky",
  "pork_liver", "pig_intestine", "chicken_gizzard", "duck_blood", "goose_liver", "beef_tripe", "cleaned_intestine", "cleaned_tripe",
  "sausage_casing", "foie_gras_pate",
];
