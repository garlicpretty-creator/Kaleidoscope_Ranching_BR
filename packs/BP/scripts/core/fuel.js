// What a firebox was fed (the steam boiler, the smokehouse), so that breaking it gives the unburnt
// fuel back.
//
// ## The stock is a list of { item, count, passes } in the order the kinds went in, saved beside the
// ## passes of fire left. The kind that went in first burns first, and the item on the fire is gone
// ## from the stock, so its fuel never adds up to more than is left to burn.

/** Clock passes to a charcoal when only passes are known. A coal block is 160 passes and nine coal:
 *  at 16 it would come back as ten. */
const REST_PASSES = 18;

const worth = (stock) => stock.reduce((sum, { count, passes }) => sum + count * passes, 0);

/** `count` of `item` go in, each good for `passes`. Returns the new stock. */
export function stockFuel(stock, item, count, passes) {
  const next = (stock ?? []).map((entry) => ({ ...entry }));
  const same = next.find((entry) => entry.item === item);
  if (same) same.count += count;
  else next.push({ item, count, passes });
  return next;
}

/** The stock once only `left` passes of fire remain. */
export function burnStock(stock, left) {
  const kept = [];
  let burnt = worth(stock ?? []) - left;
  for (const entry of stock ?? []) {
    const gone = burnt > 0 ? Math.min(entry.count, Math.ceil(burnt / entry.passes)) : 0;
    burnt -= gone * entry.passes;
    if (entry.count > gone) kept.push({ ...entry, count: entry.count - gone });
  }
  return kept;
}

/** What a broken firebox gives back: the items not burnt yet, and charcoal for what is left of the
 *  one on the fire (and for the fuel of worlds saved before the stock was kept). */
export function unburntFuel(stock, left = 0) {
  const kept = burnStock(stock, left);
  const back = kept.map(({ item, count }) => ({ item, count }));
  const charcoal = Math.floor((left - worth(kept)) / REST_PASSES);
  if (charcoal > 0) back.push({ item: "minecraft:charcoal", count: charcoal });
  return back;
}
