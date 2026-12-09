import { buildRecipeReportMessage } from './recipeReport';

describe('buildRecipeReportMessage', () => {
  it('includes the recipe details, source, and optional report information', () => {
    expect(buildRecipeReportMessage({
      category: 'Incorrect ingredients',
      details: '  Missing salt.  ',
      recipeTitle: 'Tomato soup',
      sourceUrl: 'https://example.com/soup',
    })).toBe([
      'Recipe report',
      'Category: Incorrect ingredients',
      'Recipe: Tomato soup',
      'Source: https://example.com/soup',
      'More information: Missing salt.',
    ].join('\n'));
  });

  it('marks invalid sources unavailable and omits blank details', () => {
    expect(buildRecipeReportMessage({
      category: 'Other',
      details: '  ',
      recipeTitle: 'Tomato soup',
      sourceUrl: 'javascript:alert(1)',
    })).toBe([
      'Recipe report',
      'Category: Other',
      'Recipe: Tomato soup',
      'Source: Unavailable',
    ].join('\n'));
  });
});
