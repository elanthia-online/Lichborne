// InfoTip — the small (i) beside a label that shows the longer explanation (v2.0.0, UX #12).
//
// A shared primitive (styles: `.ui-info` / `.ui-info-pop` in ui.css). It exists
// so a dialog can keep ONE short line under each control and still explain it
// in full: the short line is always on screen, the rest is here (Sekmeht,
// 2026-12-29, for Settings). Use it wherever a description runs past a line or
// two; don't write a second tooltip component.
//
// What must hold:
//   - Hover OR keyboard focus opens it, a click pins it, and a second click
//     (or Esc) closes it even though the button still has the focus: `shut`
//     holds it closed until the pointer comes back or the focus moves on.
//     Only one bubble shows at a time (`current`): pointing at another (i)
//     while one is pinned closes the pinned one.
//     (A click focuses the button, so "open while focused" alone made a second
//     click do nothing.) A native `title` shows on hover only, never on focus, and
//     can't be read by a keyboard user; that is why this is not a `title`.
//   - The (i) is a real <button>, so Tab reaches it. Inside a <label> it must
//     never become the label's target: the click is swallowed here, and a host
//     label must point at its own control with `htmlFor` (Settings' Toggle does).
//   - Esc closes an open tip and is CONSUMED (preventDefault), so the dialog
//     under it stays open (pitfall #141b). With no tip open, Esc passes through.
//   - The bubble is portaled to <body> and placed in the viewport from the
//     button's real position: under it, above it when there is no room, and
//     shifted sideways to stay on screen (pitfall #109's placement rule). It
//     takes no pointer events, so it can never sit between the pointer and the
//     control it describes; that is also why it holds text only, never a link.
//   - It sits at z 2090: above every dialog that can host it and the confirm
//     tier, below context menus (pitfall #118's tier map).
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** How long the pointer rests on the (i) before the bubble opens. */
const OPEN_DELAY_MS = 120
/** Kept clear of the window's edges. */
const EDGE = 8
/** Closes the bubble that is showing, so a second one never opens over it. */
let current: (() => void) | null = null

export default function InfoTip({ label, children }: {
  /** What this is about, for the button's accessible name ("More about <label>"). */
  label: string
  /** The explanation. Text, <strong>, <code>: nothing that needs a click. */
  children: ReactNode
}) {
  const id = useId()
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const [pinned, setPinned] = useState(false)
  // Closed by a second click or Esc while the button still has the focus.
  const [shut, setShut] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const open = !shut && (hover || focus || pinned)
  const close = useCallback(() => { setPinned(false); setShut(true) }, [])
  useEffect(() => {
    if (!open) return
    if (current && current !== close) current()
    current = close
    return () => { if (current === close) current = null }
  }, [open, close])

  const place = useCallback(() => {
    const btn = btnRef.current, pop = popRef.current
    if (!btn || !pop) return
    const r = btn.getBoundingClientRect()
    const w = pop.offsetWidth, h = pop.offsetHeight
    const vw = window.innerWidth, vh = window.innerHeight
    // Under the button; above it when that doesn't fit and above does.
    const below = r.bottom + 6
    const want = below + h <= vh - EDGE || r.top - 6 - h < EDGE ? below : r.top - 6 - h
    const top = Math.max(EDGE, Math.min(want, vh - EDGE - h))
    const left = Math.max(EDGE, Math.min(r.left - 10, vw - EDGE - w))
    setPos(p => p && p.left === left && p.top === top ? p : { left, top })
  }, [])

  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    place()
    // A scrolling dialog body or a resized window would leave it stranded.
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  return (
    <>
      {/* A no-break space inside a nowrap span, not a margin: together they
          keep the (i) on the same line as the last word of its label. With a
          margin, or the space alone, the (i) wrapped by itself under the label. */}
      <span className="ui-info-wrap">{'\u00A0'}
      <button
        ref={btnRef}
        type="button"
        className={`ui-info${open ? ' ui-info--open' : ''}`}
        aria-label={`More about ${label}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => { clearTimeout(timer.current); timer.current = setTimeout(() => { setShut(false); setHover(true) }, OPEN_DELAY_MS) }}
        onMouseLeave={() => { clearTimeout(timer.current); setHover(false) }}
        onFocus={() => { setShut(false); setFocus(true) }}
        onBlur={() => { setFocus(false); setPinned(false); setShut(false) }}
        onClick={e => {
          // Never the label's click (a Toggle row is a <label>), and never a
          // form submit.
          e.preventDefault()
          e.stopPropagation()
          // The press that led to this click has already focused the button,
          // so "open" alone can't tell a first click from a second.
          if (pinned && !shut) close()
          else { setShut(false); setPinned(true) }
        }}
        onKeyDown={e => {
          if (e.key === 'Escape' && open) {
            e.preventDefault()
            e.stopPropagation()
            close()
          }
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
          <path d="M8 7.3v4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      </span>
      {open && createPortal(
        <div
          ref={popRef}
          id={id}
          role="tooltip"
          className="ui-info-pop"
          style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  )
}
