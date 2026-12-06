// Autocomplete helpers. Pure functions (no React) so they are easy to test.

/** Unique ingredient names from ALL recipes in the database, most common first.
 *  Built in the browser from the recipes that are already loaded: no extra API call is needed. */
export function buildIngredientIndex(recipes: { ing: [string, string, string][] }[]): string[] {
  const count = new Map<string, number>()
  for (const r of recipes) {
    for (const [raw] of r.ing) {
      const n = raw.toLowerCase().replace(/\s+/g, ' ').trim()
      if (n.length < 2 || n.length > 40 || /[\d()[\]]/.test(n)) continue // skip odd entries like "2 cups (200 g)"
      count.set(n, (count.get(n) ?? 0) + 1)
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n)
}

/** Up to `max` suggestions for what the user typed: names that START with it first,
 *  then names with a word that starts with it, then names that contain it. `all` must be sorted by popularity. */
export function rankSuggestions(all: string[], typed: string, exclude: string[] = [], max = 8): string[] {
  const q = typed.trim().toLowerCase()
  if (!q) return []
  const skip = new Set(exclude.map((x) => x.toLowerCase()))
  const starts: string[] = [], words: string[] = [], inside: string[] = []
  for (const n of all) {
    if (skip.has(n)) continue
    if (n.startsWith(q)) { starts.push(n); if (starts.length >= max) break }
    else if (n.includes(' ' + q)) words.push(n)
    else if (n.includes(q)) inside.push(n)
  }
  return [...starts, ...words, ...inside].slice(0, max)
}
