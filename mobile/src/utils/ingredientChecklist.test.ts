import { toggleCheckedIngredient } from './ingredientChecklist';

describe('toggleCheckedIngredient', () => {
  it('toggles an ingredient without mutating the existing checked set', () => {
    const checked = new Set([0]);
    const next = toggleCheckedIngredient(checked, 1);
    const unchecked = toggleCheckedIngredient(next, 0);

    expect([...checked]).toEqual([0]);
    expect([...next]).toEqual([0, 1]);
    expect([...unchecked]).toEqual([1]);
  });
});
