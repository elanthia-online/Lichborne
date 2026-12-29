// SagePopup — Sage's chat as a popup attached to its app-bar button (v2.0.0, DESIGN §10).
//
// The app-bar button opens THIS, not the Experience window (Sekmeht,
// 2026-12-25): the Experience stays a thing you place yourself (the shelf, or
// a panel's + menu). Both show the same conversation, because the chat lives
// in sage/sageStore.ts keyed by the character.
//
// It is app-level chrome showing the ACTIVE character's chat: the app bar
// can't read a session's state (pitfall #57), and doesn't need to, since the
// store is reachable from anywhere in the window.
//
// What must hold:
//   - It is NOT a dialog. It never joins the Esc stack (useEscapeClose), so
//     macros and type-anywhere keep working with it open, and it stays open
//     while you play: only its button, its ✕, or Esc pressed inside it close it.
//   - It sits above the game area and BELOW every dialog (z 90: floating
//     windows are ≤ 61, the Overview 65, the app bar 70, dialogs ≥ 100).
//   - Placed in the viewport from its button's real position, re-placed on a
//     resize, and never taller or wider than the window (pitfall #109).
//   - Sized in em off the game font, like the bar it hangs from.
//   - SageBadge (below) is the mark on the app-bar button while the popup is
//     closed. It is a leaf that subscribes on its own, so the app bar never
//     re-renders as an answer streams (pitfall #140's reasoning).
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { CharacterProvider } from '../CharacterContext'
import { SageChat, SageMark } from './experiences/SageExperience'
import { useSageChat, useSageCharacters, SAGE_OVERVIEW } from '../sage/sageStore'
import { useOverviewTarget } from '../overviewStore'
import '../styles/experiences.css'

// ── The mark on the app-bar button ────────────────────────────────────────────
// You can ask, close the popup and go back to the game while a local model
// works. The button then shows a hollow ring while Sage is answering and a
// filled dot once an answer is waiting that you haven't seen. Both are still:
// fill, not motion, tells them apart.
//
// A leaf of its own, so the app bar itself never re-renders as an answer
// streams. What was last seen is kept per character at module level, because
// this leaf is re-keyed on a character switch: an answer that finished while
// you were on another tab is still noticed when you come back.
const wasBusy = new Map<string, boolean>()
const unseen = new Set<string>()

/** Whether a Sage conversation is on screen right now (the popup, a window or a showing tab). */
const sageOnScreen = (): boolean =>
  Array.from(document.querySelectorAll('.sage-log')).some(el => el.getClientRects().length > 0)

export function SageBadge({ profile, open }: { profile: string; open: boolean }) {
  const { busy } = useSageChat(profile)
  const [, bump] = useState(0)
  useEffect(() => {
    if (wasBusy.get(profile) && !busy && !open && !sageOnScreen()) { unseen.add(profile); bump(n => n + 1) }
    wasBusy.set(profile, busy)
  }, [profile, busy, open])
  useEffect(() => {
    if (open && unseen.delete(profile)) bump(n => n + 1)
  }, [profile, open])
  if (open) return null
  if (busy) return <span className="btn-sage-dot btn-sage-dot--busy" role="img" aria-label="Sage is answering" />
  if (unseen.has(profile)) return <span className="btn-sage-dot" role="img" aria-label="Sage has a new answer" />
  return null
}

interface Place { top: number; right: number; notch: number }

/** Whose conversation this is, beside the title. In the Overview it is the
 *  scope: every character, or the one whose card is selected. */
function PopupWho({ overview, character }: { overview: boolean; character: string }) {
  const chars = useSageCharacters()
  const target = useOverviewTarget()
  if (!overview) return <span className="sage-pop-who" title={`This is ${character}'s conversation. Each character has its own.`}>{character}</span>
  const picked = chars.find(c => c.characterId === target)
  return (
    <span className="sage-pop-who" title={picked
      ? `The Overview's conversation. ${picked.character}'s card is selected, so a question that names no one is about ${picked.character}. Click empty space in the Overview to ask about everyone again.`
      : 'The Overview\'s conversation, about every DragonRealms character in this window. Name a character in a question to ask about that one, or select its card.'}>
      {picked ? picked.character : chars.length > 1 ? 'All characters' : chars[0]?.character ?? 'Overview'}
    </span>
  )
}

export default function SagePopup({ profile, character, anchors, onClose }: {
  /** The active character's profile key and name; in the Overview, SAGE_OVERVIEW. */
  profile: string
  character: string
  /** Candidate anchors, first visible one wins (the Sage button, then the ⋯ button). */
  anchors: RefObject<HTMLElement | null>[]
  onClose: () => void
}) {
  const [place, setPlace] = useState<Place | null>(null)

  useLayoutEffect(() => {
    const measure = () => {
      const el = anchors.map(a => a.current).find(e => e && e.getClientRects().length > 0)
      if (!el) { setPlace(p => p ?? { top: 40, right: 8, notch: 24 }); return }
      const r = el.getBoundingClientRect()
      // Right edges line up, a little past the button, kept inside the window.
      const right = Math.max(8, Math.round(window.innerWidth - r.right - 12))
      const top = Math.round(r.bottom + 8)
      // The notch points at the middle of the button.
      const notch = Math.max(14, Math.round(window.innerWidth - right - (r.left + r.width / 2)))
      setPlace(p => p && p.top === top && p.right === right && p.notch === notch ? p : { top, right, notch })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [anchors])

  // Type straight away: the question box takes the focus when the popup opens.
  useEffect(() => {
    if (!place) return
    const t = requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.sage-pop .sage-input')?.focus())
    return () => cancelAnimationFrame(t)
  }, [!!place]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!place) return null
  return createPortal(
    <div
      className="sage-pop"
      role="dialog"
      aria-label="Sage"
      style={{ top: place.top, right: place.right, ['--sage-pop-top' as string]: `${place.top}px`, ['--sage-pop-notch' as string]: `${place.notch}px` }}
      onKeyDown={e => {
        // Esc pressed inside closes the popup. preventDefault: consumed here,
        // so a dialog underneath doesn't also close (B341).
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
      }}
    >
      <div className="sage-pop-head">
        <SageMark />
        <span className="sage-pop-title">Sage</span>
        <span className="sage-pop-badge" title="Sage is new. Tell us what it gets wrong.">Beta</span>
        <PopupWho overview={profile === SAGE_OVERVIEW} character={character} />
        <button type="button" className="sage-pop-close" onClick={onClose} title="Close" aria-label="Close">
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className="sage-pop-body">
        {/* Keyed by the character: switching tabs shows that character's chat. */}
        <CharacterProvider character={profile} key={profile}>
          <SageChat character={character} />
        </CharacterProvider>
      </div>
    </div>,
    document.body,
  )
}
