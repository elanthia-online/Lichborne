// ExpOptionsPopover — the Experience ⚙ list, portaled to <body> (B425, v1.3.2).
//
// The list used to be positioned INSIDE the Experience's window or panel, which
// clip their overflow, so in a strip-height window (a one-row Spell Monitor) it
// had a few pixels to show eleven options. Portaled, it is placed against the
// ⚙ button in the viewport: above it when that side has room for the whole
// list (or more room than below), else below, and capped to the room on the
// side it opens (it scrolls past that, pitfall #109). It is a game-area popover
// (z 500, pitfall #118(d)): above floating windows, below every dialog.
//
// The hosts keep their own open state and outside-click / Esc closing; the ref
// still lands on this element, and DOM `contains` works across a portal.
// Re-placed on a window resize; moving the host window is a mousedown outside
// the list, which closes it.

import { useLayoutEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

const GAP = 6
const MARGIN = 6

interface Props {
  anchor: HTMLElement | null
  popRef: RefObject<HTMLDivElement | null>
  children: ReactNode
}

export default function ExpOptionsPopover({ anchor, popRef, children }: Props) {
  const [place, setPlace] = useState<CSSProperties>({ visibility: 'hidden', top: 0, right: 0 })

  useLayoutEffect(() => {
    function measure() {
      const pop = popRef.current
      if (!anchor || !pop) return
      const r = anchor.getBoundingClientRect()
      const vh = window.innerHeight
      const vw = window.innerWidth
      const want = pop.scrollHeight
      const above = r.top - GAP - MARGIN
      const below = vh - r.bottom - GAP - MARGIN
      const up = want <= above || above >= below
      const right = Math.max(MARGIN, vw - r.right)
      setPlace(up
        ? { bottom: vh - r.top + GAP, right, maxHeight: Math.max(60, above) }
        : { top: r.bottom + GAP, right, maxHeight: Math.max(60, below) })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [anchor, popRef])

  return createPortal(
    // Portaled, but React events still bubble to the host window (pitfall
    // #164): a right-click here must not open the window's Close menu.
    <div className="exp-inst-options exp-inst-options--float" ref={popRef} style={place}
      onContextMenu={e => e.preventDefault()}>
      {children}
    </div>,
    document.body,
  )
}
