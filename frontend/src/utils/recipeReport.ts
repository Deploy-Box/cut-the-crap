function safeSource(sourceUrl?: string): string {
  try {
    const url = new URL(sourceUrl ?? '');
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch {
    // Omit an unavailable or invalid source link from the report.
  }
  return 'Unavailable';
}

export function buildRecipeReportMessage({
  category,
  details,
  recipeTitle,
  sourceUrl,
}: {
  category: string;
  details: string;
  recipeTitle: string;
  sourceUrl?: string;
}): string {
  return [
    'Recipe report',
    `Category: ${category}`,
    `Recipe: ${recipeTitle}`,
    `Source: ${safeSource(sourceUrl)}`,
    details.trim() ? `More information: ${details.trim()}` : '',
  ].filter(Boolean).join('\n');
}
