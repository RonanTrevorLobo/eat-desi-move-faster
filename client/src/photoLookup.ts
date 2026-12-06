// Finds a photo for a dish by its NAME using Wikipedia (free, no key, allows requests from the browser).
// Results are remembered in memory AND in localStorage, so a dish is looked up only once (a miss is retried after 7 days).
// Order used by the app: the recipe's own photo -> this lookup -> a stock photo of the same kind of dish -> a themed placeholder.

const STOP = new Set(['with', 'and', 'the', 'for', 'style', 'recipe', 'indian', 'fresh', 'mixed', 'plain', 'home', 'homemade', 'made'])
export const sigWords = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w))

/** "Almond biscuit (Badam ke biscuit)" -> ["Almond biscuit", "Badam ke biscuit"] */
export function dishQueries(name: string): string[] {
  const base = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const alt = (name.match(/\(([^)]*)\)/)?.[1] ?? '').trim()
  return [base, alt].filter(Boolean)
}

/** Is this Wikipedia page about the same dish? At least 60% of the dish's main words must be in the page title. */
export function titleMatches(dish: string, title: string): boolean {
  const d = sigWords(dish)
  if (d.length === 0) return false
  const t = new Set(sigWords(title))
  return d.filter((w) => t.has(w)).length / d.length >= 0.6
}

type Entry = { url: string | null; t: number }
const KEY = 'recipePhotos.v1', DAY = 86_400_000
const memory = new Map<string, string | null>()
const running = new Map<string, Promise<string | null>>()
let store: Record<string, Entry> | null = null
const load = () => { if (!store) { try { store = JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { store = {} } } return store as Record<string, Entry> }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)) } catch { /* storage full or blocked: the memory cache still works */ } }
const keyOf = (name: string) => name.trim().toLowerCase()

/** What we already know without a network call. string = photo, null = looked up, none found, undefined = never looked up. */
export function peekPhoto(name: string): string | null | undefined {
  const k = keyOf(name)
  if (memory.has(k)) return memory.get(k)
  const e = load()[k]
  if (e && Date.now() - e.t < (e.url ? 30 : 7) * DAY) { memory.set(k, e.url); return e.url }
  return undefined
}

async function wikipedia(query: string): Promise<string | null> {
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${query} food`, gsrlimit: '5',
    prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '640', pilimit: '5',
  })
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { signal: AbortSignal.timeout(6000) })
  if (!res.ok) throw new Error('lookup failed')
  const data = await res.json()
  const pages = Object.values(data?.query?.pages ?? {}) as { title: string; index?: number; thumbnail?: { source: string } }[]
  pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99)) // best search result first
  return pages.find((p) => p.thumbnail?.source && titleMatches(query, p.title))?.thumbnail?.source ?? null
}

/** Photo URL for a dish name, or null if Wikipedia has none. The same name always gives the same answer (cached). */
export function findPhoto(name: string): Promise<string | null> {
  const known = peekPhoto(name)
  if (known !== undefined) return Promise.resolve(known)
  const k = keyOf(name)
  const again = running.get(k)
  if (again) return again
  const job = (async () => {
    let url: string | null = null, failed = 0
    const queries = dishQueries(name)
    for (const q of queries) {
      try { url = await wikipedia(q) } catch { failed++ }
      if (url) break
    }
    if (!url && failed === queries.length) return null // network problem: do NOT remember it as "no photo"
    memory.set(k, url); load()[k] = { url, t: Date.now() }; save()
    return url
  })().finally(() => running.delete(k))
  running.set(k, job)
  return job
}
