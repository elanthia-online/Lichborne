// Team Login picker — the one-shot modal that picks ONE character per account
// and hands the list back for a sequential connect (v0.8.0 F21; named sets +
// per-account exclude v0.18.3 F85). The feature history and the rename from
// "Bulk Connect" are in the block below the imports — read that first.
//
// What it owns: the per-account `picks` map + a separate `excluded` set
// (separate so re-ticking an account restores your choice), and the saved
// TEAMS (`BulkSet`s via loadBulkSets/saveBulkSets, flushed to `_shared.yaml`
// with `exportSharedProfile`). What it does NOT own: the connects — Confirm
// returns `(picks, separateWindows)` and App.tsx walks them in order.
// Two invariants worth keeping: `setMembership()` (what a SET saves) is
// deliberately NOT `currentSelection()` (what CONNECT sends) — an already-
// connected account contributes its live character to the roster but nothing
// to the connect list; and `applySet` REPLACES the whole selection, so the
// `initialSetName` preload runs mount-only. The "own window" checkbox is the
// app-wide `bulkConnectSeparateWindows` preference (v0.11.0).
//
// LOGIN ORDER (Qij, v1.3.2): the accounts are listed in an order the player
// can change (drag the ⠿ handle, or ↑ ↓), and both the connect and a saved
// team follow it. It starts A→Z by account, and loading a saved team puts its
// members first, in the team's order. Before this a team could only ever be
// saved alphabetically, so it always logged in alphabetically.
//
// SAVED TEAMS (Qij, B692): listed at the top, each with the launcher's own
// team button (`teamButton`): one click logs in whoever isn't on yet, through
// the launcher's team path (`onConnectTeam` → App's handleReconnectLast, so
// the skips and the Keep/Switch chooser are the same), and puts the team's
// tabs in team order. Edit loads a team into the list below. v0.18.4 had moved
// teams to the launcher and left this picker with nowhere to start one.

import { useEffect, useId, useRef, useState } from 'react'
import { backdropHandlers } from "../utils/backdropClose"
import { useEscapeClose } from '../hooks/useEscapeClose'
import { createPortal } from 'react-dom'
import type { LauncherCharacter } from './Launcher'
import { exportSharedProfile } from '../profile'
import { loadBulkSets, saveBulkSets, upsertBulkSet, teamConnectOrder, teamButton, BULK_SET_NAME_MAX, BULK_SETS_KEY, BULK_SETS_CHANGED_EVENT, type BulkSet } from '../bulkSets'
import '../styles/character-notes-editor.css'
import { profileNameOf } from '../../shared/profileKey'

// App-wide preference persisted in _shared.yaml (via buildSharedProfile /
// importSharedProfile). Default false (disabled).
const SEPARATE_WINDOWS_KEY = 'lichborne.bulkConnectSeparateWindows'

// TEAM LOGIN picker (v0.8.0, F21; renamed from "Bulk Connect" in v0.18.3 at
// Sekmeht's ask — the feature is about logging in a TEAM, and "bulk" described
// the mechanism rather than the point of it). The rename is DISPLAY ONLY: the
// filename, the `bulk-connect` menu action, `bulkConnectSeparateWindows` and
// `bulkSets` are all unchanged, because they are contracts rather than labels
// (ids are data, labels are display — the same split as the Layout rename).
//
// One-shot modal that lets the user
// log in one character per account in a single click sequence. DR enforces
// one active character per account, so the model is "pick one per account";
// the sequential connect logic in App.tsx walks the picks in order.
//
// Per-account defaults: first favorited character if any, else first
// alphabetical. Accounts whose only connectable character is already in an
// active session are skipped (their dropdown is disabled with a note).
//
// Confirming returns the chosen-character list (one per account) to the
// caller; the sequential connect machinery lives in App.tsx where the
// existing runConnect / handleCardConnect plumbing is.
//
// v0.18.3 (F85, Binu) added two things this modal was missing:
//   - EXCLUDE an account. Every account was always in, so "log in one from
//     every account you have saved" was the only mode available.
//   - NAMED SETS. A team you launch together — Binu: "let's say I want to spend
//     the day farming, I have a set named farm that logs in my best farming
//     character from whichever accounts I want". Sets are one-character-per-
//     account BY CONSTRUCTION, because that is the only shape this picker can
//     express, which is also DR's rule.

interface AccountGroup {
  account: string
  candidates: LauncherCharacter[]   // connectable (non-hidden) characters
  alreadyConnected: string | null   // profile key of the active char on this account, or null
}

interface Props {
  groups: AccountGroup[]
  /** Preload this saved team on open — the launcher's Teams row ⋯ → Edit, so
   *  "edit a team" lands on the surface that built it rather than a second
   *  editor. Null for a normal Team Login (nothing preselected). */
  initialSetName?: string | null
  onCancel: () => void
  onConfirm: (picks: LauncherCharacter[], separateWindows: boolean) => void
  /** Profile keys of everyone logged in, in any window (App's roster). */
  connectedKeys?: string[]
  /** Log in a saved team (its members in team order) and order its tabs. */
  onConnectTeam?: (picks: LauncherCharacter[], teamName: string) => void
}

export default function BulkConnectPicker({ groups, initialSetName = null, onCancel, onConfirm, connectedKeys = [], onConnectTeam }: Props) {
  // Per-account selection. Default: first favorited if any, else first
  // alphabetical. Accounts that are already connected get null (skipped).
  const [picks, setPicks] = useState<Map<string, string>>(() => {
    const m = new Map<string, string>()
    for (const g of groups) {
      if (g.alreadyConnected) continue
      if (g.candidates.length === 0) continue
      const favorite = g.candidates.find(c => c.favorite)
      m.set(g.account, (favorite ?? g.candidates[0]).profile)
    }
    return m
  })

  // Accounts the user has ticked OFF. Kept SEPARATE from `picks` (rather than
  // deleting the pick) so unticking and re-ticking an account restores the
  // character you had chosen instead of snapping back to the default.
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const isIncluded = (g: AccountGroup) => !g.alreadyConnected && g.candidates.length > 0 && !excluded.has(g.account)
  function toggleAccount(account: string, include: boolean) {
    setExcluded(prev => {
      const next = new Set(prev)
      if (include) next.delete(account); else next.add(account)
      return next
    })
  }

  // ── Login order (Qij, v1.3.2) ─────────────────────────────────────────────
  // Accounts in the order the rows show and the characters log in. Starts as
  // the order App passes (A→Z). `groups` is rebuilt on every App render, so a
  // newly offered account joins at the end and a vanished one drops out.
  const [order, setOrder] = useState<string[]>(() => groups.map(g => g.account))
  const ordered: AccountGroup[] = [
    ...order.map(a => groups.find(g => g.account === a)).filter((g): g is AccountGroup => !!g),
    ...groups.filter(g => !order.includes(g.account)),
  ]
  function moveAccount(account: string, to: number) {
    setOrder(() => {
      const list = ordered.map(g => g.account)
      const from = list.indexOf(account)
      if (from < 0) return list
      const at = Math.max(0, Math.min(list.length - 1, to))
      list.splice(from, 1)
      list.splice(at, 0, account)
      return list
    })
  }
  // Drag: tracked locally, like the character tabs. `dropAt` is the index the
  // dragged row would be inserted BEFORE (ordered.length = the end).
  const [dragAccount, setDragAccount] = useState<string | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  function endRowDrag() { setDragAccount(null); setDropAt(null) }
  function dropRow() {
    if (dragAccount != null && dropAt != null) {
      const from = ordered.findIndex(g => g.account === dragAccount)
      moveAccount(dragAccount, dropAt > from ? dropAt - 1 : dropAt)
    }
    endRowDrag()
  }
  // Where the drop marker shows: not next to the dragged row (no move there).
  function markerAt(i: number): boolean {
    if (dragAccount == null || dropAt !== i) return false
    const from = ordered.findIndex(g => g.account === dragAccount)
    return i !== from && i !== from + 1
  }

  // ── Named sets (F85) ──────────────────────────────────────────────────────
  const [sets, setSets] = useState<BulkSet[]>(() => loadBulkSets())
  // A team renamed, deleted or saved elsewhere shows here at once: this
  // window's writers fire BULK_SETS_CHANGED_EVENT, another window's a `storage`
  // event (the launcher's Teams section listens the same way).
  useEffect(() => {
    const reload = () => setSets(loadBulkSets())
    const onStorage = (e: StorageEvent) => { if (e.key === BULK_SETS_KEY) reload() }
    document.addEventListener(BULK_SETS_CHANGED_EVENT, reload)
    window.addEventListener('storage', onStorage)
    return () => {
      document.removeEventListener(BULK_SETS_CHANGED_EVENT, reload)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  // Saving is OPT-IN (Sekmeht): unticked this modal is honestly just a
  // multi-character login and shows no team vocabulary at all. Pre-ticked when
  // editing an existing team, since that is the whole reason you opened it.
  const [saveAsTeam, setSaveAsTeam] = useState(!!initialSetName)
  const [setName, setSetName] = useState(initialSetName ?? '')

  function persistSets(next: BulkSet[]) {
    setSets(next)
    saveBulkSets(next)
    exportSharedProfile().catch(console.error)
  }

  // What CONNECT sends: ticked accounts that can actually take a login.
  function currentSelection(): LauncherCharacter[] {
    const chosen: LauncherCharacter[] = []
    for (const g of ordered) {
      if (!isIncluded(g)) continue
      const key = picks.get(g.account)
      const c = key ? g.candidates.find(x => x.profile === key) : undefined
      if (c) chosen.push(c)
    }
    return chosen
  }

  // What a SET saves — deliberately NOT `currentSelection()`.
  //
  // A set is a TEAM ROSTER; `currentSelection()` is a connect list, and the two
  // differ for an account that is ALREADY CONNECTED. Building your "farm" set
  // while the farmer is logged in is the normal way you would do it, and using
  // the connect list would silently save the set WITHOUT them — you would only
  // find out tomorrow when the team came back one short. So an already-
  // connected account contributes its live character to the roster even though
  // it contributes nothing to connect.
  function setMembership(): string[] {
    const names: string[] = []
    for (const g of ordered) {
      if (excluded.has(g.account)) continue
      if (g.alreadyConnected) { names.push(g.alreadyConnected); continue }
      if (g.candidates.length === 0) continue
      const n = picks.get(g.account)
      if (n) names.push(n)
    }
    return names
  }

  // Applying a set REPLACES the whole selection: an account the set doesn't
  // mention is ticked off, not left as it was. A set is a team, so loading one
  // should give you exactly that team and nothing else.
  function applySet(name: string) {
    if (!name) return
    const set = sets.find(x => x.name === name)
    if (!set) return
    const wanted = new Set(set.characters.map(n => n.toLowerCase()))
    const nextPicks = new Map(picks)
    const nextExcluded = new Set<string>()
    for (const g of groups) {
      // First match wins if a hand-edited set names two on one account — DR
      // allows one, and the picker can only express one.
      const hit = g.candidates.find(c => wanted.has(c.profile.toLowerCase()))
      if (hit) nextPicks.set(g.account, hit.profile)
      else nextExcluded.add(g.account)
    }
    setPicks(nextPicks)
    setExcluded(nextExcluded)
    // The team's members first, in the TEAM's order (that is the order it
    // logs in from the launcher too), then everyone else as they were.
    const teamAccounts: string[] = []
    for (const key of set.characters) {
      const g = groups.find(x => x.candidates.some(c => c.profile.toLowerCase() === key.toLowerCase())
        || x.alreadyConnected?.toLowerCase() === key.toLowerCase())
      if (g && !teamAccounts.includes(g.account)) teamAccounts.push(g.account)
    }
    setOrder([...teamAccounts, ...ordered.map(g => g.account).filter(a => !teamAccounts.includes(a))])
  }

  // Preload on open (Teams row → Edit). Mount-only by design: `applySet`
  // REPLACES the whole selection, so re-running it on a later render would
  // discard edits the user had just made.
  const preloadedRef = useRef(false)
  useEffect(() => {
    if (preloadedRef.current || !initialSetName) return
    preloadedRef.current = true
    applySet(initialSetName)
  }, [initialSetName])

  function commitSetName() {
    const name = setName.trim().slice(0, BULK_SET_NAME_MAX)
    const chars = setMembership()
    if (!name || chars.length === 0) return
    persistSets(upsertBulkSet(sets, { name, characters: chars }))
  }

  /** Would saving overwrite a team that already exists under this name? */
  const isReplacing = sets.some(x => x.name.trim().toLowerCase() === setName.trim().toLowerCase())

  // ── Saved teams (B692) ────────────────────────────────────────────────────
  // Members are profile keys; each is ON (logged in anywhere), READY (a tile
  // we can log in) or MISSING (archived or removed), as on the launcher.
  const connected = new Set(connectedKeys.map(k => k.toLowerCase()))
  const allCandidates = groups.flatMap(g => g.candidates)
  const known = new Set(allCandidates.map(c => c.profile.toLowerCase()))
  const teamRows = sets.map(set => {
    const members = set.characters.map(key => {
      const k = key.toLowerCase()
      // Same order as the launcher's rows: a member no longer here is MISSING
      // even if logged in, since a team connect can't reach them either.
      const state = !known.has(k) ? 'missing' as const : connected.has(k) ? 'on' as const : 'ready' as const
      return { key, name: profileNameOf(key), state }
    })
    return {
      set,
      members,
      button: teamButton(members.filter(m => m.state === 'ready').length, members.filter(m => m.state === 'on').length),
    }
  })
  function connectTeam(set: BulkSet) {
    const picks = teamConnectOrder(set.characters, allCandidates)
    if (picks.length > 0) onConnectTeam?.(picks, set.name)
  }
  // Edit: the team in the list below, ready to change and re-save.
  function editTeam(name: string) {
    applySet(name)
    setSaveAsTeam(true)
    setSetName(name)
  }

  // Deletion moved to the launcher's Teams row ⋯ along with the load
  // dropdown — one place to manage a team, one place to build one.

  // v0.11.0: optionally open each connected character in its own window (the
  // first stays in this window; the rest are decoupled into new windows).
  // Persisted app-wide in _shared.yaml; defaults off.
  const [separateWindows, setSeparateWindows] = useState(() => localStorage.getItem(SEPARATE_WINDOWS_KEY) === 'true')
  function toggleSeparateWindows(next: boolean) {
    setSeparateWindows(next)
    localStorage.setItem(SEPARATE_WINDOWS_KEY, String(next))
    exportSharedProfile().catch(console.error)
  }

  // Esc to cancel, through the shared topmost-dialog hook (B341).
  useEscapeClose(onCancel)
  const titleId = useId()

  function setPick(account: string, name: string) {
    setPicks(prev => {
      const next = new Map(prev)
      next.set(account, name)
      return next
    })
  }

  function handleConfirm() {
    // Ticked → this connect ALSO saves. One decision (the checkbox), one
    // click; requiring Save-then-Connect would be two buttons for one intent.
    if (saveAsTeam && setName.trim() && setMembership().length > 0) commitSetName()
    onConfirm(currentSelection(), separateWindows)
  }

  const pickableCount = currentSelection().length
  // Roster size — what "Save as…" would store. Differs from pickableCount
  // whenever an account is already connected (see setMembership).
  const membershipCount = setMembership().length

  // LAYOUT (Sekmeht's review, v0.18.3). Three labelled zones instead of a flat
  // stack of rows: LOAD a set · choose ACCOUNTS · SAVE what you chose. The old
  // body opened with ~100 words of prose and put the Save control ABOVE the
  // list it summarises, so the copy pointed down at controls that were up.
  //  - loading stays on top (it rewrites everything below it),
  //  - saving moved BELOW the list (it is a consequence of the list),
  //  - the sets explanation moved onto the save row — taught at the point of
  //    use rather than as a preamble you re-read every time (standard #1).
  return createPortal(
    <div className="cne-backdrop" {...backdropHandlers(() => onCancel())}>
      <div className="cne-modal tl-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="cne-header">
          <span className="cne-title" id={titleId}>Team Login</span>
          <button type="button" className="ui-close" onClick={onCancel} title="Close" aria-label="Close">✕</button>
        </div>

        <div
          className="cne-body"
          // A drop in the gap between two account rows lands where the marker
          // shows, rather than doing nothing.
          onDragOver={e => { if (dragAccount != null) e.preventDefault() }}
          onDrop={e => { if (dragAccount != null) { e.preventDefault(); dropRow() } }}
        >
          {/* ── SAVED TEAMS (B692) ───────────────────────────────────────── */}
          {onConnectTeam && teamRows.length > 0 && (
            <>
              <div className="tl-section">
                <span
                  className="ui-section-label"
                  title="One click logs in everyone on the team who isn't on yet, in the team's order, then puts the team's tabs in that order."
                >Saved teams</span>
                <span className="tl-section-count">{teamRows.length}</span>
              </div>
              <div className="launcher-teams tl-teams">
                {teamRows.map(({ set, members, button }) => (
                  <div key={set.name} className="launcher-team">
                    <div className="launcher-team-main">
                      <div className="launcher-team-name">{set.name}</div>
                      <div className="launcher-team-members">
                        {members.map(m => (
                          <span
                            key={m.key}
                            className={`launcher-team-member launcher-team-member--${m.state}`}
                            title={m.state === 'on' ? `${m.name} is already logged in, so Connect skips them`
                                 : m.state === 'missing' ? `${m.name} is no longer on this machine (archived or removed)`
                                 : m.name}
                          >{m.name}</span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ui-btn ui-btn--sm ui-btn--ghost"
                      onClick={() => editTeam(set.name)}
                      title={`Load ${set.name} into the list below to change who's on it or its order`}
                    >Edit</button>
                    <button
                      type="button"
                      className="launcher-card-connect launcher-team-connect"
                      disabled={button.disabled}
                      onClick={() => connectTeam(set)}
                      title={button.title}
                    >{button.label}</button>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ── ACCOUNTS ─────────────────────────────────────────────────── */}
          <div className="tl-section">
            <span className="ui-section-label">Accounts</span>
            <span className="tl-section-count">
              {pickableCount} of {groups.length} selected
            </span>
          </div>
          {/* Under its own heading since the saved teams moved in above (B692):
              this explains the account list, not the dialog. */}
          <p className="ui-hint">
            Pick one character from each account you want to bring. An account can have one
            character on at a time, so anyone already logged in is skipped. They log in
            from the top down: drag <span aria-hidden="true">⠿</span> or use ↑ ↓ to change the order.
          </p>

          {ordered.map((g, i) => {
            const on = isIncluded(g)
            const locked = !!g.alreadyConnected || g.candidates.length === 0
            // Login position among the accounts that will actually connect.
            const position = on ? ordered.slice(0, i + 1).filter(isIncluded).length : 0
            return (
              <div
                key={g.account}
                className={`tl-account-row${dragAccount === g.account ? ' tl-account-row--dragging' : ''}${markerAt(i) ? ' tl-account-row--drop' : ''}${i === ordered.length - 1 && markerAt(ordered.length) ? ' tl-account-row--drop-after' : ''}`}
                onDragOver={e => {
                  if (dragAccount == null) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  const r = e.currentTarget.getBoundingClientRect()
                  const at = e.clientY < r.top + r.height / 2 ? i : i + 1
                  if (at !== dropAt) setDropAt(at)
                }}
                onDrop={e => { if (dragAccount == null) return; e.preventDefault(); e.stopPropagation(); dropRow() }}
              >
                <span
                  className="tl-grip"
                  draggable
                  aria-hidden="true"
                  title="Drag to change the login order"
                  onDragStart={e => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('application/x-lichborne-team-row', g.account)
                    // Show the whole row as the drag image, not just the handle.
                    const row = e.currentTarget.parentElement
                    if (row) e.dataTransfer.setDragImage(row, 12, 12)
                    setDragAccount(g.account)
                  }}
                  onDragEnd={endRowDrag}
                >⠿</span>
              <label className={`tl-account${on ? '' : ' tl-account--off'}`}>
                <span className="tl-account-head">
                  {/* Disabled rather than hidden when the account can't take
                      part — the row keeps its place (standard #2). */}
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={locked}
                    onChange={e => toggleAccount(g.account, e.target.checked)}
                    title={g.alreadyConnected ? `${profileNameOf(g.alreadyConnected)} is already connected on this account`
                         : g.candidates.length === 0 ? 'This account has no characters to log in'
                         : on ? 'Untick to leave this account out' : 'Tick to bring a character from this account'}
                  />
                  <span className="tl-account-name">{g.account}</span>
                  {g.alreadyConnected && (
                    <span className="tl-account-note">{profileNameOf(g.alreadyConnected)} already connected — skipped</span>
                  )}
                  {g.candidates.length === 0 && (
                    <span className="tl-account-note">no characters</span>
                  )}
                </span>
                <select
                  value={picks.get(g.account) ?? ''}
                  onChange={e => setPick(g.account, e.target.value)}
                  disabled={!on}
                  className="cne-input"
                >
                  {g.candidates.length === 0 && <option value="">No characters</option>}
                  {g.candidates.map(c => (
                    <option key={c.profile} value={c.profile}>
                      {c.name} ({c.game}){c.favorite ? ' ♥' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <span className="tl-move">
                <span
                  className={`tl-position${position ? '' : ' tl-position--none'}`}
                  title={position ? `Logs in ${ordinal(position)}` : undefined}
                >{position || ''}</span>
                <button
                  type="button"
                  className="ui-btn ui-btn--sm ui-btn--ghost tl-move-btn"
                  onClick={() => moveAccount(g.account, i - 1)}
                  disabled={i === 0}
                  title={i === 0 ? 'Already first' : `Move ${g.account} up`}
                  aria-label={`Move ${g.account} up`}
                >↑</button>
                <button
                  type="button"
                  className="ui-btn ui-btn--sm ui-btn--ghost tl-move-btn"
                  onClick={() => moveAccount(g.account, i + 1)}
                  disabled={i === ordered.length - 1}
                  title={i === ordered.length - 1 ? 'Already last' : `Move ${g.account} down`}
                  aria-label={`Move ${g.account} down`}
                >↓</button>
              </span>
              </div>
            )
          })}

          {/* ── SAVE (opt-in) ───────────────────────────────────────────────
              Saving is a MODIFIER on what you were already doing, not its own
              zone with its own workflow (Sekmeht). Unticked there is no team
              vocabulary in the way at all and this is honestly just a
              multi-character login; ticked, it also remembers the line-up.
              That matches the order people actually decide in — you build the
              selection first and only then decide it is worth keeping. */}
          <label className="tl-option tl-saveteam">
            <input
              type="checkbox"
              checked={saveAsTeam}
              disabled={membershipCount === 0}
              onChange={e => setSaveAsTeam(e.target.checked)}
            />
            Save this line-up as a team
          </label>
          {saveAsTeam && (
            <>
              <div className="tl-row tl-saverow">
                <input
                  className="cne-input tl-grow"
                  autoFocus
                  maxLength={BULK_SET_NAME_MAX}
                  placeholder="Name this team…"
                  value={setName}
                  onChange={e => setSetName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); commitSetName() }
                    // Esc unticks rather than closing the modal — without
                    // preventDefault the Esc-to-close hook would cancel
                    // everything.
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSaveAsTeam(false) }
                  }}
                />
                {/* Save WITHOUT connecting — you are defining a roster for
                    later. Connect saves too (see handleConfirm), so this is
                    the "not right now" path, not the only way to save. */}
                <button
                  type="button"
                  className="ui-btn"
                  onClick={commitSetName}
                  disabled={!setName.trim()}
                  title={setName.trim()
                    ? `Save these ${membershipCount} characters as a team without logging in`
                    : 'Name the team first'}
                >
                  {isReplacing ? 'Replace team' : 'Save team'}
                </button>
              </div>
              <p className="ui-hint">
                Saved teams appear in the <strong>Teams</strong> section on the logon
                screen, where one click logs the whole team in.
              </p>
            </>
          )}

          {/* Connect OPTIONS belong with the connect action, and inside the
              body — this used to sit between the body and the footer with a
              hardcoded 16px inset against the body's 14px, 2px out of line
              with everything above it. */}
          {pickableCount >= 2 && (
            <label className="tl-option">
              <input type="checkbox" checked={separateWindows} onChange={e => toggleSeparateWindows(e.target.checked)} />
              Open each character in its own window
            </label>
          )}
        </div>

        <div className="cne-footer">
          <button type="button" className="ui-btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="ui-btn ui-btn--primary"
            onClick={handleConfirm}
            disabled={pickableCount === 0}
            title={pickableCount === 0
              ? 'Tick at least one account that isn\'t already connected'
              : undefined}
          >
            {pickableCount === 0
              ? 'Nothing to connect'
              : `Connect ${pickableCount} ${pickableCount === 1 ? 'character' : 'characters'}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** 1 → "first", 2 → "second" … for the login-position tooltip. */
function ordinal(n: number): string {
  const words = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
  return words[n - 1] ?? `${n}th`
}
