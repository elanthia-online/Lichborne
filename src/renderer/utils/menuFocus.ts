// menuFocus — keyboard reach for a small portaled popover menu (B455, v1.3.2).
//
// A menu portaled to the end of <body> is, to the keyboard, somewhere else
// entirely: Tab from its opener walks on through the form behind it. So when
// one opens from a button, focus goes INTO it (its first enabled button), ↑/↓
// move between its buttons, and closing it from the keyboard (Esc, or picking
// an item) puts focus back on the opener. ColorField and the Macros "$" menu
// already did this; GroupPicker and ModeSwitcher use these.

import { useEffect, type KeyboardEvent, type RefObject } from 'react'

const ITEMS = 'button:not(:disabled)'

/** Focus the menu's first item when it opens. */
export function useFocusMenuOnOpen(open: boolean, menuRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>(ITEMS)?.focus()
  }, [open, menuRef])
}

/** ↑/↓ (and Home/End) between the menu's buttons; for the menu's onKeyDown. */
export function menuArrowKeys(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEMS)]
  if (!items.length) return
  e.preventDefault()
  const at = items.indexOf(document.activeElement as HTMLElement)
  const n = items.length
  const next = e.key === 'Home' ? 0
    : e.key === 'End' ? n - 1
    : e.key === 'ArrowDown' ? (at + 1) % n
    : (at <= 0 ? n - 1 : at - 1)
  items[next].focus()
}

/** After a keyboard close: back to the opener, unless focus has already moved
 *  somewhere real (a pick that opened something else). */
export function returnFocus(opener: RefObject<HTMLElement | null>): void {
  requestAnimationFrame(() => {
    const a = document.activeElement
    if (!a || a === document.body) opener.current?.focus()
  })
}
