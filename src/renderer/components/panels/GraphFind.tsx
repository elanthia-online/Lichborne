// GraphFind — the Graph map's Find box and its result list (v1.3.2).
//
// Its own component so a keystroke redraws the box and its list, never the
// whole Graph map (it used to hold its text in GraphMapView). The search is
// `findRows` in graphAtlas.ts, over an index shared by every character (one per
// atlas object), so typing costs the same with one character on or ten.
//
// What it shows:
//   - one row per name ("Gemshop · 17 towns"); ▸ opens a group to pick one
//     town (your map's first), → and ← do the same from the keyboard;
//   - the typed letters in bold, so it's clear why a row matched;
//   - with nothing typed, your recent finds (per character, from the parent);
//   - when nothing matches, the nearest spelling's results, said so.
// Picking hands a find KEY to the parent (an entry's id, or `name:<key>` for a
// group), which resolveFind turns into rooms. Esc clears, then lets the dialog
// behind it have Esc (pitfall #141).

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CATEGORY_LABEL, findRows, groupMembersOrdered, matchSpans, type Atlas, type FindRow, type Thing } from '../../graphAtlas'

export interface RecentFind { key: string; thing: Thing }

interface Props {
  atlas:       Atlas | null
  disabled:    boolean
  placeholder: string
  title:       string
  /** Whether a row has a room on the map you are on (ranks it first). */
  onMyMap?:    (rooms: number[]) => boolean
  recent:      RecentFind[]
  onPick:      (key: string) => void
  /** The box was focused: build what Find needs (aliases), check for new data. */
  onOpen:      () => void
  /** The Graph map's root, to keep the list inside its right edge. */
  boundsRef:   React.RefObject<HTMLDivElement | null>
}

/** One line of the list: a row, a group's entry, or a recent find. */
type Item =
  | { kind: 'row'; row: FindRow; open: boolean }
  | { kind: 'member'; thing: Thing; parent: string }
  | { kind: 'recent'; key: string; thing: Thing }

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** The name with the typed letters in bold. */
function Marked({ text, query }: { text: string; query: string }) {
  const spans = query ? matchSpans(text, query) : []
  if (!spans.length) return <>{text}</>
  const out: React.ReactNode[] = []
  let at = 0
  spans.forEach(([s, e], i) => {
    if (s > at) out.push(text.slice(at, s))
    out.push(<b key={i} className="gx-find-mark">{text.slice(s, e)}</b>)
    at = e
  })
  if (at < text.length) out.push(text.slice(at))
  return <>{out}</>
}

export default function GraphFind({ atlas, disabled, placeholder, title, onMyMap, recent, onPick, onOpen, boundsRef }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const boxRef = useRef<HTMLSpanElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  const typed = query.trim()
  const result = useMemo(() => (open && atlas && typed ? findRows(atlas, typed, { limit: 14, onMyMap }) : null), [open, atlas, typed, onMyMap])

  // The lines shown, flattened: rows with any opened group's entries under them.
  const items: Item[] = useMemo(() => {
    if (!typed) return recent.map(r => ({ kind: 'recent' as const, key: r.key, thing: r.thing }))
    const out: Item[] = []
    for (const row of result?.rows ?? []) {
      const isOpen = row.members.length > 1 && expanded.has(row.key)
      out.push({ kind: 'row', row, open: isOpen })
      if (isOpen) for (const t of groupMembersOrdered(row.members, onMyMap)) out.push({ kind: 'member', thing: t, parent: row.key })
    }
    return out
  }, [typed, recent, result, expanded, onMyMap])

  const listShown = open && !disabled && (!!typed || items.length > 0)

  // The list is a fixed width, but never wider than the room to the map's
  // right edge: in a narrow panel it would run off the side and be cut off.
  const [listMax, setListMax] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (!listShown) return
    const root = boundsRef.current, box = boxRef.current
    if (!root || !box) return
    const room = Math.floor(root.getBoundingClientRect().right - box.getBoundingClientRect().left - 6)
    setListMax(m => (room > 0 && room !== m ? room : m))
  }, [listShown, boundsRef])

  // ↓ / ↑ past the visible rows scrolls the list to keep the highlighted row
  // in view. The list's own scrollTop, never scrollIntoView, which would also
  // scroll the app's root (pitfall #109).
  useEffect(() => {
    const list = listRef.current
    const row = list?.querySelectorAll<HTMLElement>('.gx-find-row')[cursor]
    if (!list || !row) return
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight
  }, [cursor, items])

  const keyOf = (it: Item) => (it.kind === 'row' ? it.row.key : it.kind === 'member' ? it.thing.id : it.key)
  const pick = (it: Item) => {
    onPick(keyOf(it))
    setQuery(''); setOpen(false); setExpanded(new Set()); setCursor(0)
  }
  const toggle = (key: string, on?: boolean) => setExpanded(prev => {
    const next = new Set(prev)
    if (on ?? !next.has(key)) next.add(key); else next.delete(key)
    return next
  })

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const it = items[cursor]
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(items.length - 1, c + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(0, c - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (it) pick(it) }
    // → opens a group, ← closes it (from one of its entries too). Only while
    // the caret is at the end of what's typed, so they still move the caret.
    else if (e.key === 'ArrowRight' && it?.kind === 'row' && it.row.members.length > 1 && !it.open
      && e.currentTarget.selectionStart === query.length) { e.preventDefault(); toggle(it.row.key, true) }
    else if (e.key === 'ArrowLeft' && it && (it.kind === 'member' || (it.kind === 'row' && it.open))
      && e.currentTarget.selectionStart === query.length) {
      e.preventDefault()
      const parent = it.kind === 'member' ? it.parent : it.row.key
      toggle(parent, false)
      setCursor(items.findIndex(x => x.kind === 'row' && x.row.key === parent))
    }
    else if (e.key === 'Escape' && (open || query)) { e.preventDefault(); e.stopPropagation(); setOpen(false); setQuery('') }
  }

  const line = (it: Item, i: number) => {
    const on = i === cursor
    let name: string, detail: string, kind: string, rooms: number, extra: React.ReactNode = null, cls = ''
    if (it.kind === 'row') {
      const r = it.row
      name = r.name; detail = r.detail; kind = CATEGORY_LABEL[r.category]; rooms = r.rooms
      if (r.members.length > 1) {
        extra = (
          <span className="gx-find-open" role="button" aria-label={it.open ? `Close the list of ${r.name}` : `List each ${r.name}`}
            title={it.open ? 'Close this list (←)' : `Pick one of the ${r.members.length} (→). Picking the row lights them all.`}
            onMouseDown={e => { e.preventDefault(); e.stopPropagation(); toggle(r.key); setCursor(i) }}>{it.open ? '▾' : '▸'}</span>
        )
      }
    } else if (it.kind === 'member') {
      const t = it.thing
      name = t.name; detail = [t.town, t.note].filter(Boolean).join(' · '); kind = CATEGORY_LABEL[t.category]; rooms = t.rooms.length
      cls = ' gx-find-row--member'
    } else {
      const t = it.thing
      name = t.name; detail = it.key.startsWith('name:') || it.key.startsWith('svc:') ? 'everywhere' : [t.town, t.note].filter(Boolean).join(' · ')
      kind = CATEGORY_LABEL[t.category]; rooms = t.rooms.length
    }
    const roomsText = plural(rooms, 'room')
    return (
      <div key={`${it.kind}:${keyOf(it)}:${i}`} role="option" aria-selected={on} className={`gx-find-row${on ? ' gx-find-row--on' : ''}${cls}`}
        title={[name, detail, kind, roomsText].filter(Boolean).join(' · ')}
        onMouseDown={e => { e.preventDefault(); pick(it) }} onMouseEnter={() => setCursor(i)}>
        <span className="gx-find-name">{extra}<Marked text={name} query={result?.didYouMean ?? typed} /></span>
        <span className="gx-find-detail">{detail}</span>
        <span className="gx-find-kind">{kind}</span>
        <span className="gx-find-count">{rooms}</span>
      </div>
    )
  }

  return (
    <span className="gx-find" ref={boxRef}>
      {/* A magnifier says "search box" before anyone reads the hint
          (Sekmeht); drawn, not a text glyph, so it takes the theme's colour. */}
      <svg className="gx-find-icon" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="6.5" cy="6.5" r="4.5" />
        <path d="M10 10l4 4" />
      </svg>
      <input className="gx-find-input" type="text" value={query} ref={inputRef} placeholder={placeholder} disabled={disabled}
        title={title} aria-label="Find things on the map" spellCheck={false}
        role="combobox" aria-expanded={listShown} aria-autocomplete="list"
        onChange={e => { setQuery(e.target.value); setOpen(true); setCursor(0); setExpanded(new Set()) }}
        onFocus={() => { setOpen(true); setCursor(0); onOpen() }} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey} />
      {/* Clear what's typed (Esc does the same). */}
      {query && (
        <button type="button" className="gx-find-clear" aria-label="Clear the search" title="Clear the search (Esc)"
          onMouseDown={e => e.preventDefault()} onClick={() => { setQuery(''); setCursor(0); inputRef.current?.focus() }}>✕</button>
      )}
      {listShown && (
        <div className="gx-find-list gx-find-results" role="listbox" ref={listRef} style={listMax ? { maxWidth: listMax } : undefined}>
          {!typed && <div className="gx-find-head">Recent</div>}
          {typed && result?.didYouMean && (
            <div className="gx-find-head">Nothing matched “{typed}”. Showing “{result.didYouMean}”</div>
          )}
          {typed && items.length === 0 && <div className="gx-find-none">Nothing by that name</div>}
          {/* Four fixed columns (name · detail · kind · rooms) so every row
              lines up; anything too long is trimmed and the row's tooltip
              carries the whole of it. */}
          {items.map(line)}
        </div>
      )}
    </span>
  )
}
