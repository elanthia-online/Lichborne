// ContactPopover — the card that opens when you click a contact's name in the
// game text: tag + name in the template's colours, one identity line (race from
// the wiki page, guild once, circle), labelled rows for last seen (+ room) and
// the F34 Encounters / Time encountered counters, notes, and a footer with the
// wiki link and "Edit contact".
//
// Pure display over one `Contact` + its `ContactTemplate`. GameWindow mounts it
// from `contactPopover` state, resolving the contact from the LIVE `contacts`
// list at render time — so the presence stats it shows are fresh, unlike the
// render-keyed copy the text rows paint from. Portaled to `document.body` at a
// fixed position (`.cpop`, contact-popover.css — z 500 is deliberate: it only
// ever opens over the game area), clamped into the viewport before first paint
// (flips above the click if it would run off the bottom); outside `mousedown`
// or Escape closes it.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ContactRun } from '../utils/contactStyle'
import { createPortal } from 'react-dom'
import type { Contact, ContactTemplate } from '../contacts'
import { formatLastSeen, formatDuration } from '../contacts'
import { contactIdentity, contactStatusNote, wikiDate } from '../contactWiki'
import { wikiInstance } from '../../shared/wikis'
import { gameFamilyFromCode } from '../../shared/types'
import '../styles/contact-popover.css'

interface Props {
  contact: Contact
  template: ContactTemplate | null
  x: number
  y: number
  onClose: () => void
  onEdit: () => void
  /** The character's game: a GemStone contact's circle reads as Level (v1.3.2). */
  gameCode?: string
  /** Send PROFILE for them (v1.3.2, DragonRealms); the reply fills the card. */
  onProfile?: () => void
}

export default function ContactPopover({ contact, template, x, y, onClose, onEdit, gameCode, onProfile }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })

  // Clamp to viewport after first render
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const MARGIN = 8
    // Below the click, or above it when it would run off the bottom; then clamp
    // BOTH axes into the window (B332). The flip alone had no floor, so a click
    // near the top of a short window put the card's top edge off-screen. The CSS
    // max-height guarantees the box fits, so the clamp always has room.
    const top = y + 4 + height > vh - MARGIN ? y - height - 4 : y + 4
    setPos({
      left: Math.max(MARGIN, Math.min(x, vw - width - MARGIN)),
      top:  Math.max(MARGIN, Math.min(top, vh - height - MARGIN)),
    })
  }, [x, y])

  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    function onKey(e: KeyboardEvent) {
      // preventDefault so a dialog's Esc handler (useEscapeClose) leaves the key alone.
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const circleWord = gameFamilyFromCode(gameCode ?? 'DR') === 'GS4' ? 'Level' : 'Circle'
  // ONE identity line (Sekmeht, v1.3.2: the card said "Barbarian", then
  // "Gor'Tog Barbarian · Prime · Active" under it, cut off), from the contact's
  // own fields, which a wiki check and PROFILE fill: race and guild once, the
  // circle, the instance only when it isn't yours. Active is the normal state;
  // only Dead / Retired is news. Every page field is in the tooltip.
  const page = contact.wiki?.person
  const identity = contactIdentity(contact, circleWord, wikiInstance(gameCode ?? 'DR'))
  const status = contactStatusNote(contact)
  // PROFILE's stances, one row: "Roleplay Medium · PvP Guarded".
  const stance = [contact.roleplay && `Roleplay ${contact.roleplay}`, contact.pvp && `PvP ${contact.pvp}`].filter(Boolean).join(' · ')
  const profileTip = contact.profileAt ? `From PROFILE, ${wikiDate(contact.profileAt)}` : undefined
  const pageTip = page && contact.wiki
    ? `${page.fields.map(f => `${f.label}: ${f.value}`).join('\n')}\n\nFrom ${contact.wiki.wiki}, checked ${wikiDate(contact.wiki.checkedAt)}`
    : undefined

  const popover = (
    <div ref={ref} className="cpop" style={{ left: pos.left, top: pos.top }}>
      <div className="cpop-header">
        <div className="cpop-name-line">
          {/* The SHARED painter, like the game text and the Contacts previews.
              Hand-rolled here, this showed a flat textColor for a rainbow
              template (which the game deliberately does not apply), ignored the
              tag's bold entirely, and pinned bold at a hard 700 — the weight
              B113 routes through --ui-bold-weight so it tracks the user's text
              setting. */}
          {template?.tagText && (
            <span className="cpop-tag"><ContactRun text={template.tagText} {...{
              color: template.tagColor,
              bgColor: template.tagBgColor,
              bold: template.tagBold,
              effect: template.tagEffect,
              glowColor: template.tagGlowColor,
            }} />{' '}</span>
          )}
          <span className="cpop-name">
            <ContactRun text={contact.name} {...{
              color: template?.textColor ?? 'var(--text-primary)',
              bgColor: template?.bgColor,
              bold: template?.bold,
              effect: template?.effect,
              glowColor: template?.glowColor,
            }} />
          </span>
        </div>
        <button className="cpop-close" onClick={onClose} title="Close" aria-label="Close">✕</button>
      </div>

      {(identity || status) && (
        <div className="cpop-who" title={pageTip}>
          {identity}
          {status && <span className="cpop-status">{identity ? ' · ' : ''}{status}</span>}
        </div>
      )}

      {/* Labelled rows, the Contacts panel's own labels. F34 (v0.8.6): the
          counters are always shown, even at zero, so the feature is
          discoverable for a fresh contact; formatDuration renders 0 as a dash. */}
      <dl className="cpop-facts">
        {/* From the game's PROFILE (v1.3.2); shown once read. */}
        {contact.spouse && <><dt title={profileTip}>Spouse</dt><dd>{contact.spouse}</dd></>}
        {stance && <><dt title={profileTip}>Stance</dt><dd>{stance}</dd></>}
        <dt>Last seen</dt>
        <dd>
          {contact.lastSeen
            ? <>{formatLastSeen(contact.lastSeen)}{contact.lastRoom && <span className="cpop-room"> — {contact.lastRoom}</span>}</>
            : 'never'}
        </dd>
        <dt>Encounters</dt>
        <dd>{contact.encounterCount ?? 0}</dd>
        <dt>Time encountered</dt>
        <dd>{formatDuration(contact.timeSpentMs ?? 0)}</dd>
      </dl>

      {contact.notes && (
        <>
          <div className="cpop-divider" />
          <div className="cpop-notes">{contact.notes}</div>
        </>
      )}

      <div className="cpop-actions">
        {/* Their character page, in the footer so it never cuts a line short.
            "Wiki" (the tooltip names it) keeps the footer one line beside two buttons. */}
        {page && contact.wiki && (
          <button type="button" className="cpop-wiki-link" onClick={() => window.api.openUrl(page.url)}
            title={`Open ${page.title} on ${contact.wiki.wiki} (checked ${wikiDate(contact.wiki.checkedAt)})`}>Wiki ↗</button>
        )}
        <span className="cpop-actions-end">
          {onProfile && (
            <button type="button" className="cpop-profile-btn" onClick={onProfile}
              title={`Send PROFILE ${contact.name.trim()}: the game's reply fills their spouse and stances here`}>Profile</button>
          )}
          <button className="cpop-edit-btn" onClick={onEdit}>Edit contact</button>
        </span>
      </div>
    </div>
  )

  return createPortal(popover, document.body)
}
