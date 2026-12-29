// ContextMenu — the app-wide right-click menu: a flat list of `CtxItem`s
// (action / `{ label: null }` separator / hover-expanding `submenu`), used by
// the game text, stream panels, PanelFrame tabs, character tabs, floating
// windows, the Debug panel and the launcher.
//
// Dumb and portaled: callers build the item list, the menu just renders it and
// calls `onClose` after any click (or on outside `mousedown` / Escape). It is
// portaled to `document.body`, so it escapes its opener's stacking context and
// must win on z-index alone — `.ctx-menu` (game.css) sits at 2100, ABOVE the
// modal tier, so a menu opened from inside a modal isn't painted under the
// scrim; any new modal must stay below that. The root clamps itself into the
// viewport before paint; a SubMenu opens to the right of its parent row and
// flips left / shifts up at the viewport edges.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export type CtxItem =
  /** `checked` (true OR false) reserves a tick column so the rows line up —
   *  for a menu that picks one value out of several (the Overview's target).
   *  Leave it undefined on an ordinary action menu. */
  | { label: string; onClick: () => void; disabled?: boolean; checked?: boolean }
  | { label: string; submenu: CtxItem[] }
  | { label: null }
  /** Rows still being fetched (the game's own link menu, DESIGN §58). The menu
   *  waits up to PENDING_WAIT_MS so they are there when it appears; later ones
   *  are added in this place. Top level only. */
  | { label: ''; pending: Promise<CtxItem[]> }

// Most answers take 0.1–0.3 s. Opening first and growing after would move rows
// under the pointer when the menu has to shift up to fit.
const PENDING_WAIT_MS = 300

interface Props {
  x: number
  y: number
  items: CtxItem[]
  onClose: () => void
  /** Move focus to the first enabled item on open — for a menu opened from
   *  the KEYBOARD, which would otherwise leave focus behind on the opener with
   *  no way into the portaled menu. Off by default: a right-click must not
   *  steal focus from the command bar. */
  focusFirst?: boolean
  /** Open UPWARD from `y` (the menu's bottom edge sits at y). For an opener at
   *  the bottom of the screen, like the Overview's input bar. */
  openUp?: boolean
}

/** `items` with its pending rows filled in, and whether to keep waiting. */
function usePendingRows(items: CtxItem[]): { rows: CtxItem[]; waiting: boolean } {
  const pending = items.flatMap(i => ('pending' in i ? [i.pending] : []))[0]
  const [loaded, setLoaded] = useState<{ from: Promise<CtxItem[]>; rows: CtxItem[] } | null>(null)
  const [waited, setWaited] = useState<Promise<CtxItem[]> | null>(null)
  useEffect(() => {
    if (!pending) return
    let live = true
    pending.then(rows => { if (live) setLoaded({ from: pending, rows }) }, () => { if (live) setLoaded({ from: pending, rows: [] }) })
    const t = setTimeout(() => setWaited(pending), PENDING_WAIT_MS)
    return () => { live = false; clearTimeout(t) }
  }, [pending])
  if (!pending) return { rows: items, waiting: false }
  const done = loaded?.from === pending ? loaded.rows : null
  return {
    rows: items.flatMap(i => ('pending' in i ? done ?? [] : [i])),
    waiting: !done && waited !== pending,
  }
}

export default function ContextMenu({ x, y, items: given, onClose, focusFirst, openUp }: Props) {
  const { rows: items, waiting } = usePendingRows(given)
  const menuRef = useRef<HTMLDivElement>(null)
  // Clamp the root menu into the viewport so a tall menu near a screen edge
  // doesn't overflow off-screen (measured before paint, so no flicker).
  const [pos, setPos] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el) return
    const m = 4
    const { width, height } = el.getBoundingClientRect()
    setPos({
      left: Math.max(m, Math.min(x, window.innerWidth - width - m)),
      top:  Math.max(m, Math.min(openUp ? y - height : y, window.innerHeight - height - m)),
    })
  }, [x, y, items.length, openUp])

  useEffect(() => {
    if (!focusFirst || waiting) return
    menuRef.current?.querySelector<HTMLButtonElement>('button.ctx-menu-item:not(:disabled)')?.focus()
  }, [focusFirst, waiting])

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) onClose()
    }
    function onKey(e: KeyboardEvent) {
      // preventDefault marks Esc as consumed, so the Esc-to-close hook leaves
      // the dialog this menu was opened from alone (B341).
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={menuRef}
      className={menuClass(items)}
      style={{ left: pos.left, top: pos.top, visibility: waiting ? 'hidden' : undefined }}
      // The menu is portaled, but React events still bubble up the React tree,
      // so an unhandled right-click here would reach the opener's own menu (a
      // floating window's Close menu) and open that on top of this one.
      onContextMenu={e => e.preventDefault()}
      // Space on a focused item: activate it ourselves. Left alone, the
      // type-anywhere handler (F60) sees a printable key on a plain button and
      // moves it into the command bar instead.
      onKeyDown={e => {
        if (e.key !== ' ') return
        const t = e.target as HTMLElement
        if (t instanceof HTMLButtonElement && t.classList.contains('ctx-menu-item')) { e.preventDefault(); t.click() }
      }}
    >
      <MenuRows items={items} onClose={onClose} />
    </div>,
    document.body
  )
}

/** A long menu scrolls, but only one with no submenus: scrolling clips them. */
function menuClass(items: CtxItem[]): string {
  return items.some(i => 'submenu' in i) ? 'ctx-menu' : 'ctx-menu ctx-menu--scroll'
}

// Renders one level of menu rows; a `submenu` item opens a nested menu on hover.
function MenuRows({ items, onClose }: { items: CtxItem[]; onClose: () => void }) {
  const [openIdx, setOpenIdx] = useState(-1)
  // B455: a submenu opens from the keyboard too (Enter / Space / →), with focus
  // in its first item; ← in it goes back to its parent row.
  const [keyOpened, setKeyOpened] = useState(false)
  const parentRefs = useRef(new Map<number, HTMLButtonElement>())
  const openByKey = (i: number) => { setKeyOpened(true); setOpenIdx(i) }
  return (
    <>
      {items.map((item, i) => {
        if (item.label === null) return <hr key={i} className="ctx-menu-sep" />
        if ('pending' in item) return null
        if ('submenu' in item) {
          return (
            <div
              key={i}
              className="ctx-sub"
              onMouseEnter={() => { setKeyOpened(false); setOpenIdx(i) }}
              onMouseLeave={() => setOpenIdx(prev => (prev === i ? -1 : prev))}
            >
              <button
                className="ctx-menu-item ctx-menu-item--parent"
                aria-haspopup="menu"
                aria-expanded={openIdx === i}
                ref={el => { if (el) parentRefs.current.set(i, el); else parentRefs.current.delete(i) }}
                onClick={() => openByKey(i)}
                onKeyDown={e => { if (e.key === 'ArrowRight') { e.preventDefault(); openByKey(i) } }}
              >
                {item.label}<span className="ctx-sub-arrow">▸</span>
              </button>
              {openIdx === i && (
                <SubMenu items={item.submenu} onClose={onClose} focusFirst={keyOpened}
                  onBack={() => { setOpenIdx(-1); parentRefs.current.get(i)?.focus() }} />
              )}
            </div>
          )
        }
        const it = item
        return (
          <button
            key={i}
            className="ctx-menu-item"
            disabled={it.disabled}
            onClick={() => { if (it.disabled) return; it.onClick(); onClose() }}
          >
            {it.checked !== undefined && <span className="ctx-menu-mark" aria-hidden="true">{it.checked ? '✓' : ''}</span>}
            {it.label}
          </button>
        )
      })}
    </>
  )
}

// A nested menu positioned to the right of its parent item, flipping to the
// left and shifting up if it would run off the viewport edges.
function SubMenu({ items, onClose, focusFirst, onBack }: { items: CtxItem[]; onClose: () => void; focusFirst: boolean; onBack: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusFirst) ref.current?.querySelector<HTMLButtonElement>(':scope > .ctx-menu-item:not(:disabled), :scope > .ctx-sub > .ctx-menu-item')?.focus()
  }, [focusFirst])
  const [adj, setAdj] = useState<{ left: boolean; up: number }>({ left: false, up: 0 })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const m = 4
    const r = el.getBoundingClientRect()
    setAdj({
      left: r.right > window.innerWidth - m,
      up:   r.bottom > window.innerHeight - m ? r.bottom - (window.innerHeight - m) : 0,
    })
  }, [items.length])

  return (
    <div
      ref={ref}
      className={`${menuClass(items)} ctx-submenu${adj.left ? ' ctx-submenu--left' : ''}`}
      style={{ marginTop: -adj.up }}
      onKeyDown={e => {
        if (e.key !== 'ArrowLeft') return
        e.preventDefault()
        e.stopPropagation()   // only the nearest submenu goes back
        onBack()
      }}
    >
      <MenuRows items={items} onClose={onClose} />
    </div>
  )
}
