import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

/** A text box with a dropdown of suggestions.
 *  - click a suggestion, or use ↑ ↓ then Enter, to choose it (onPick)
 *  - Enter with nothing highlighted, or the "Add “…”" row, adds what was typed (onEnter), so custom items still work
 *  - Escape or a click outside closes the dropdown */
export function AutoInput({ value, onChange, suggestions, onPick, onEnter, allowCustom, placeholder, ariaLabel, inputClassName, icon, className = '' }: {
  value: string; onChange: (v: string) => void; suggestions: string[]
  onPick: (v: string) => void; onEnter?: () => void; allowCustom?: boolean
  placeholder?: string; ariaLabel: string; inputClassName: string; icon?: ReactNode; className?: string
}) {
  const [open, setOpen] = useState(false); const [hi, setHi] = useState(-1)
  const box = useRef<HTMLDivElement>(null); const id = useId()
  const typed = value.trim()
  const showCustom = !!allowCustom && typed.length > 0 && !suggestions.includes(typed.toLowerCase())
  const rows = suggestions.length + (showCustom ? 1 : 0)
  const visible = open && typed.length > 0 && rows > 0

  useEffect(() => { // close when the user taps or clicks anywhere else
    if (!open) return
    const outside = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const pick = (v: string) => { setOpen(false); setHi(-1); onPick(v) }
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && rows > 0) { e.preventDefault(); setOpen(true); setHi((h) => (h + 1) % rows) }
    else if (e.key === 'ArrowUp' && rows > 0) { e.preventDefault(); setHi((h) => (h <= 0 ? rows - 1 : h - 1)) }
    else if (e.key === 'Escape' && visible) { e.preventDefault(); e.nativeEvent.stopPropagation(); setOpen(false); setHi(-1) } // only the dropdown closes, not the drawer
    else if (e.key === 'Enter') {
      if (visible && hi >= 0 && hi < suggestions.length) { e.preventDefault(); pick(suggestions[hi]) }
      else if (onEnter) { e.preventDefault(); setOpen(false); setHi(-1); onEnter() }
    }
  }
  const row = 'w-full min-h-11 px-4 text-left font-bold hover:bg-[#FFE2A8]'

  return (
    <div ref={box} className={`relative min-w-0 ${className}`}>
      {icon && <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#0B1F3A] pointer-events-none">{icon}</span>}
      <input value={value} onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(-1) }} onFocus={() => setOpen(true)} onKeyDown={onKey}
        placeholder={placeholder} aria-label={ariaLabel} autoComplete="off" className={inputClassName}
        role="combobox" aria-expanded={visible} aria-autocomplete="list" aria-controls={id} aria-activedescendant={hi >= 0 ? `${id}-${hi}` : undefined} />
      {visible && (
        <ul id={id} role="listbox" className="absolute z-30 mt-2 w-full max-h-72 overflow-auto bg-white text-[#0B1F3A] border-2 border-ink rounded-2xl shadow-[4px_4px_0_var(--sh)]">
          {suggestions.map((s, i) => (
            <li key={s} id={`${id}-${i}`} role="option" aria-selected={hi === i}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)} className={`${row} capitalize ${hi === i ? 'bg-[#FFE2A8]' : ''}`}>{s}</button>
            </li>))}
          {showCustom && (
            <li id={`${id}-${suggestions.length}`} role="option" aria-selected={hi === suggestions.length}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onEnter?.() }} className={`${row} font-extrabold ${hi === suggestions.length ? 'bg-[#FFE2A8]' : ''}`}>Add “{typed}”</button>
            </li>)}
        </ul>)}
    </div>
  )
}
