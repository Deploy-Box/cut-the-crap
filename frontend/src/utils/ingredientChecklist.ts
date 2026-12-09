export function toggleCheckedIngredient(
  checkedIngredients: ReadonlySet<number>,
  index: number,
): Set<number> {
  const next = new Set(checkedIngredients);
  if (next.has(index)) next.delete(index);
  else next.add(index);
  return next;
}
