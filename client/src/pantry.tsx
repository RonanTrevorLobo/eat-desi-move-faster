import { useState } from 'react'
import { ALL_ING, CATALOG } from './data'
import { Button, CHIP_FIT, Chip, Icon, inputCls } from './ui'
import { AutoInput } from './autocomplete'
import { rankSuggestions } from './suggest'

const STICKER: Record<string, string> = { Vegetables: '#9BE7A8', 'Dals and Grains': '#FFD36B', Dairy: '#BFE0FF', Spices: '#FFA98A', Proteins: '#F6A9CB', Other: '#E4E4E4' }
const catKey = (n: string) => Object.keys(CATALOG).find((c) => CATALOG[c].includes(n)) ?? 'Other'
const tilt = (n: string) => ((n.length * 7) % 5) - 2

export function Sticker({ name, onRemove }: { name: string; onRemove?: () => void }) {
  return (
    <span className="pop inline-flex items-center gap-1 min-h-11 pl-3.5 pr-1.5 rounded-xl border-2 border-[#0B1F3A] text-[#0B1F3A] font-extrabold capitalize shadow-[2px_2px_0_#0B1F3A]" style={{ background: STICKER[catKey(name)], transform: `rotate(${tilt(name)}deg)` }}>
      {name}{onRemove && <button aria-label={`Remove ${name}`} onClick={onRemove} className="size-9 grid place-items-center rounded-full hover:bg-black/15"><Icon n="x" size={14} /></button>}
    </span>
  )
}

// suggestions = every ingredient in the recipe database (from App). Without it the small built-in list is used.
export function IngredientPicker({ items, setItems, emptyText = 'Your pantry is empty. Add items to get started.', suggestions }: { items: string[]; setItems: (f: (x: string[]) => string[]) => void; emptyText?: string; suggestions?: string[] }) {
  const [q, setQ] = useState(''); const [tab, setTab] = useState(Object.keys(CATALOG)[0])
  const add = (raw: string) => { const v = raw.trim().toLowerCase(); if (!v) return; setItems((x) => (x.includes(v) ? x : [...x, v])); setQ('') }
  const sugg = rankSuggestions(suggestions && suggestions.length ? suggestions : ALL_ING, q, items) // up to 8, best matches first
  return (
    <div className="space-y-4">
      <AutoInput value={q} onChange={setQ} suggestions={sugg} onPick={add} onEnter={() => add(q)} allowCustom
        placeholder="Add an ingredient…" ariaLabel="Add an ingredient" icon={<Icon n="search" size={18} />} inputClassName={`${inputCls} pl-11 rounded-full`} />
      <div className="flex items-center justify-between">
        <span className="font-display text-3xl leading-none">{items.length} <small className="text-sm tracking-widest">{items.length === 1 ? 'ITEM' : 'ITEMS'}</small></span>
        <Button variant="ghost" className="!px-3 underline" disabled={!items.length} onClick={() => setItems(() => [])}>Clear all</Button>
      </div>
      {items.length === 0
        ? <p className="font-bold text-smute border-2 border-dashed border-ink rounded-2xl px-4 py-6 text-center">{emptyText}</p>
        : <div className="flex flex-wrap gap-2.5">{items.map((i) => <Sticker key={i} name={i} onRemove={() => setItems((x) => x.filter((y) => y !== i))} />)}</div>}
      <div>
        <p className="text-xs font-extrabold uppercase tracking-[.16em] mb-2">Common items</p>
        <div className="flex flex-wrap gap-2 pb-2" role="tablist">{Object.keys(CATALOG).map((c) => <Chip key={c} className={CHIP_FIT} selected={tab === c} onClick={() => setTab(c)}>{c}</Chip>)}</div>
        <div className="flex flex-wrap gap-2 pb-2">
          {CATALOG[tab].filter((i) => !items.includes(i)).map((i) => (
            <button key={i} onClick={() => add(i)} className="min-h-10 px-[clamp(.6rem,2.6vw,1rem)] text-[length:clamp(.8rem,3vw,1rem)] rounded-xl border-2 border-dashed border-ink text-[#0B1F3A] font-bold capitalize active:scale-90 transition hover:-translate-y-0.5" style={{ background: STICKER[tab] }}>+ {i}</button>))}
          {CATALOG[tab].every((i) => items.includes(i)) && <span className="text-smute font-bold py-2">All added</span>}
        </div>
      </div>
    </div>
  )
}
