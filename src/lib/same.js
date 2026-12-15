// Shows the person said count as one item (`list.same`: [[id, id], ...]).

/** Every show that counts as one item with `id`, itself included, in the order they were linked. */
export const twinsOf = (list, id) => list.same?.find((g) => g.includes(id)) ?? [id];

/** id -> the group it is in, for looking up many ids. */
export function ringOf(same) {
  const ring = new Map();
  for (const g of same ?? []) for (const id of g) ring.set(id, g);
  return ring;
}
