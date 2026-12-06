import { useEffect, useRef, useState } from 'react'
import type { Recipe } from './data'
import { findPhoto, peekPhoto } from './photoLookup'

const isUrl = (s?: string) => !!s && (/^https?:\/\//.test(s) || s.startsWith('data:image/'))

/** The ONE place that decides which picture a recipe shows, so the card, the recipe sheet and the Chef AI card always match.
 *  Order: the recipe's own photo -> a photo found by dish name -> a stock photo of that kind of dish -> a themed placeholder.
 *  Fills its (positioned) parent. */
export function RecipeImg({ r, alt = '' }: { r: Recipe; alt?: string }) {
  const own = isUrl(r.rawImg) ? r.rawImg! : r.img?.startsWith('data:image/') ? r.img : '' // stored photo, or a photo just picked in the form
  const stock = own || !isUrl(r.img) ? '' : r.img! // data.ts gives dishes without a photo a stock picture of the same kind of dish
  const start = (): string | null => {
    if (own) return own
    const known = peekPhoto(r.name)
    if (typeof known === 'string') return known
    return known === null ? stock || null : null // null = not looked up yet: the placeholder shows for a moment
  }
  const [src, setSrc] = useState<string | null>(start)
  const failed = useRef(new Set<string>()); const box = useRef<HTMLDivElement>(null)

  useEffect(() => { failed.current = new Set(); setSrc(start()) }, [r.id, r.name, own]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // look the dish up only when the card is (almost) on screen
    if (own || peekPhoto(r.name) !== undefined) return
    let alive = true
    const go = () => { findPhoto(r.name).then((url) => { if (alive) setSrc(url || stock || null) }) }
    const el = box.current
    if (!el || typeof IntersectionObserver === 'undefined') { go(); return () => { alive = false } }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { io.disconnect(); go() } }, { rootMargin: '300px' })
    io.observe(el)
    return () => { alive = false; io.disconnect() }
  }, [r.id, r.name, own, stock])

  const onError = () => { // a broken link: try the stock photo once, then the placeholder
    if (src) failed.current.add(src)
    setSrc(stock && !failed.current.has(stock) ? stock : null)
  }
  return (
    <div ref={box} className="absolute inset-0">
      {src ? <img key={src} src={src} alt={alt} loading="lazy" decoding="async" onError={onError} className="absolute inset-0 size-full object-cover" /> : <Placeholder r={r} />}
    </div>
  )
}

function Placeholder({ r }: { r: Recipe }) {
  const emoji = r.zone === 'Desserts' ? '🍮' : r.zone === 'Street Food' ? '🥙' : r.meal === 'Breakfast' ? '🍳' : r.meal === 'Snack' ? '🥪' : '🍛'
  return (
    <div className="absolute inset-0 grid place-items-center overflow-hidden bg-gradient-to-br from-ac2 to-ac text-ac2fg">
      <span className="absolute font-display text-[9rem] leading-none opacity-15 select-none" aria-hidden>{r.name[0]}</span>
      <span className="relative text-5xl" aria-hidden>{emoji}</span>
    </div>
  )
}
