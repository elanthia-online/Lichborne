// Theme Editor — the portaled modal that edits a custom theme's CSS-variable
// map, opened by ThemePicker on "Customize…" / "Edit".
//
// The editable surface is the declarative `TABS` schema below (Surfaces ·
// Game Text · Vitals · HUD · Room & Exp): every row is a Color / Gradient /
// Rgba / Preset field keyed by the `--var` it paints, with a `desc` that
// becomes the row's hover tooltip (B112). A var NOT listed there is simply not
// reachable from this editor — add a field to expose one. Every edit
// live-applies through `applyCustomTheme(next)` as you type, so the whole app
// previews the change; Save hands `{ ...theme, name, vars }` up via `onSave`
// and Cancel is the PARENT's job to undo (ThemePicker restores the previous
// theme). Persistence is not here either — the parent owns `myThemes`.
// Color text fields accept named colors resolved on commit (blur/Enter,
// v0.14.6) but theme vars always STORE hex; a theme must never depend on the
// named palette existing. Rendered on top of the picker at document.body.
// Closing (✕, Cancel, backdrop, Esc) asks first when the draft differs from
// the theme as it was when the editor opened (B368).

import { useState, useCallback, useEffect, useMemo, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useEscapeClose } from '../hooks/useEscapeClose'
import { differs, useReportUnsaved } from '../hooks/useUnsaved'
import { confirmDiscard } from '../confirm'
import { backdropHandlers } from '../utils/backdropClose'
import { applyCustomTheme, type ThemeVars } from '../themes'
import type { CustomTheme } from '../myThemes'
import { THEME_COLOR_INPUT_TITLE } from '../colors'
import ColorField from './ColorField'
import NumberField from './NumberField'
import '../styles/theme-editor.css'

// ── Field type definitions ─────────────────────────────────────────────────

// `desc` is the hover-tooltip identifying WHERE in the UI this var paints
// (B112). Surfaced via `title` on the row label so the tester can hover to
// learn what a row drives without having to bind, save, and visually hunt.
type ColorRowField = { type: 'color';    key: string; label: string; desc?: string }
type GradientField = { type: 'gradient'; label: string; startKey: string; endKey: string; desc?: string }
type RgbaField     = { type: 'rgba';     key: string;  label: string; desc?: string }
type PresetField   = { type: 'preset';   label: string; fgKey: string; bgKey: string; desc?: string }
type Field = ColorRowField | GradientField | RgbaField | PresetField

interface FieldGroup { label: string; fields: Field[] }
interface EditorTab  { id: string; label: string; groups: FieldGroup[] }

const c  = (key: string, label: string, desc?: string): ColorRowField => ({ type: 'color',    key, label, desc })
const g  = (label: string, s: string, e: string, desc?: string): GradientField => ({ type: 'gradient', label, startKey: s, endKey: e, desc })
const r  = (key: string, label: string, desc?: string): RgbaField     => ({ type: 'rgba',     key, label, desc })
const p  = (label: string, fgKey: string, bgKey: string, desc?: string): PresetField => ({ type: 'preset', label, fgKey, bgKey, desc })

const TABS: EditorTab[] = [
  {
    id: 'surfaces', label: 'Surfaces',
    groups: [
      { label: 'Backgrounds', fields: [
        c('--bg-app',    'App background',     'Behind the whole window — the game text scroll, map canvas, and any empty space.'),
        c('--bg-base',   'Panel background',   'Body of each panel (Room, Exp, Conversations, etc.) — sits on top of App background.'),
        c('--bg-raised', 'Toolbar / header',   'Top toolbar buttons (Debug / Logs / Panels…), title bar strip, panel headers.'),
        c('--bg-sunken', 'Tab bars / sunken',  'Tab strips inside panels, status bar, recessed surfaces.'),
        c('--bg-input',  'Input fields',       'Command bar background and every text input (Settings, Theme Editor, modals).'),
        c('--bg-hover',  'Hover state',        'Background tint when you hover a button, menu item, or list row.'),
        c('--bg-btn',    'Buttons',            'Default fill for clickable buttons.'),
      ]},
      { label: 'Text', fields: [
        c('--text-primary',   'Game text',         'Body text in the main game scroll AND most panel bodies (Room / Exp / Hands) — cascade default.'),
        c('--text-secondary', 'Labels',            'Section headings inside panels (e.g. "Players", "Objects") and form labels.'),
        c('--text-muted',     'Muted text',        'Secondary information that should read quieter than body text.'),
        c('--text-dim',       'Dim text',          'Even quieter — timestamps, hints, captions inside panels.'),
        c('--text-faint',     'Faint / decorative','Almost-disappearing text — empty-state placeholders, watermark-style cues.'),
      ]},
      { label: 'Scrollbars', fields: [
        c('--scrollbar-track',       'Track',        'The rail behind the scrollbar thumb.'),
        c('--scrollbar-thumb',       'Thumb',        'The draggable indicator inside the track.'),
        c('--scrollbar-thumb-hover', 'Thumb hover',  'Thumb color when you hover or grab it.'),
      ]},
      { label: 'Borders', fields: [
        c('--border',        'Border',         'Standard 1px panel/input borders.'),
        c('--border-subtle', 'Subtle border',  'Quieter dividers between rows inside a panel.'),
        c('--border-faint',  'Faint border',   'Barely-there separators (e.g. row dividers inside Settings).'),
      ]},
      { label: 'Accent', fields: [
        c('--accent',     'Accent',             'Brand accent color — active tab underline, primary buttons, links in chrome.'),
        c('--accent-dim', 'Accent dim',         'Quieter accent — hover hints, inactive accent state.'),
        c('--accent-bg',  'Accent background',  'Soft accent tint behind active surfaces.'),
      ]},
      { label: 'Semantic', fields: [
        c('--color-danger',        'Danger',           'Disconnect button text, destructive action color, error messages.'),
        c('--color-danger-dim',    'Danger dim',       'Quieter danger color for less urgent warnings.'),
        c('--color-danger-bg',     'Danger background','Soft red tint behind error banners.'),
        c('--color-danger-border', 'Danger border',    'Error/warning banner borders.'),
        c('--color-success',       'Success',          'Green success messages, "Connected" status, confirmation cues.'),
        c('--color-warning',       'Warning',          'Amber cautions that are not errors — "legacy" and "stale" chips, heads-up notes.'),
      ]},
    ],
  },
  {
    id: 'gametext', label: 'Game text',
    groups: [
      { label: 'Text presets', fields: [
        p('Speech',           '--preset-speech',   '--preset-speech-bg',   'Quoted speech and emotes that the game tags as speech.'),
        p('Whisper',          '--preset-whisper',  '--preset-whisper-bg',  'Whispered text directed at you.'),
        p('Thought',          '--preset-thought',  '--preset-thought-bg',  'Thought-channel ([General] [Newbie] etc.) and ESP messages.'),
        p('Room name',        '--preset-roomname', '--preset-roomname-bg', 'Room title line that appears on each look or move.'),
        p('Room description', '--preset-roomdesc', '--preset-roomdesc-bg', 'Room description body (the multi-sentence paragraph after the title).'),
        p('Bold text',        '--preset-bold',     '--preset-bold-bg',     'Anything the game emits with <b> tags — emphasised words, item names in some output.'),
        p('Expiry / warning', '--preset-expiry',   '--preset-expiry-bg',   'Spell-expiry warnings, fading buff cues.'),
        p('Store / item',     '--preset-store',    '--preset-store-bg',    'Shop merchandise lines, pawn / dye / etc.'),
        p('Command echo',     '--preset-cmd',      '--preset-cmd-bg',      'The ">command" line shown when you type a command and press Enter.'),
      ]},
      { label: 'Links', fields: [
        c('--link-color',     'URL link color',     'External http/https links auto-detected in game text.'),
        c('--cmd-link-color', 'Command link color', 'Clickable command links (e.g. <d>south</d> directions, store-item links).'),
      ]},
    ],
  },
  {
    id: 'vitals', label: 'Vitals',
    groups: [
      { label: 'Health', fields: [
        g('OK  (≥ 80%)',  '--vital-health-ok-start',   '--vital-health-ok-end',   'Health bar gradient when you are at 80% or higher.'),
        g('Mid (50–80%)', '--vital-health-mid-start',  '--vital-health-mid-end',  'Health bar gradient at 50–80%.'),
        g('Low (30–50%)', '--vital-health-low-start',  '--vital-health-low-end',  'Health bar gradient at 30–50%.'),
        g('Crit (< 30%)', '--vital-health-crit-start', '--vital-health-crit-end', 'Health bar gradient under 30% — usually the most urgent red.'),
      ]},
      { label: 'Other vitals', fields: [
        g('Mana',          '--vital-mana-start',    '--vital-mana-end',    'Mana bar gradient at the top of the game window.'),
        g('Concentration', '--vital-conc-start',    '--vital-conc-end',    'Concentration bar gradient.'),
        g('Stamina',       '--vital-stamina-start', '--vital-stamina-end', 'Stamina bar gradient.'),
        g('Spirit',        '--vital-spirit-start',  '--vital-spirit-end',  'Spirit bar gradient.'),
      ]},
    ],
  },
  {
    id: 'hud', label: 'HUD',
    groups: [
      { label: 'Roundtime (RT)', fields: [
        g('RT bar',  '--rt-start', '--rt-end',  'Roundtime countdown bar shown under the game text after combat actions.'),
        r('--rt-glow', 'RT glow', 'Soft halo behind the RT bar / chip.'),
      ]},
      { label: 'Cast time (CT)', fields: [
        g('CT bar',  '--ct-start', '--ct-end', 'Cast-time countdown bar shown when preparing a spell.'),
        r('--ct-glow', 'CT glow', 'Soft halo behind the CT bar / chip.'),
      ]},
      { label: 'Aim timer', fields: [
        g('Aim bar', '--aim-start', '--aim-end', 'Aim Timer countdown (DR firingTimer), stacked UNDER the Cast Time bar/chips in the same spot — only shows past CT when the aim timer is longer.'),
        r('--aim-glow', 'Aim glow', 'Soft halo behind the Aim Timer bar / chip.'),
      ]},
      { label: 'Stance', fields: [
        c('--stance-standing-color',  'Standing text',       'Stance chip text in the top status strip when standing.'),
        c('--stance-standing-border', 'Standing border',     'Stance chip border while standing.'),
        c('--stance-standing-bg',     'Standing background', 'Stance chip background while standing.'),
        c('--stance-kneeling-color',  'Kneeling text',       'Stance chip text while kneeling.'),
        c('--stance-kneeling-border', 'Kneeling border',     'Stance chip border while kneeling.'),
        c('--stance-kneeling-bg',     'Kneeling background', 'Stance chip background while kneeling.'),
        c('--stance-prone-color',     'Prone text',          'Stance chip text while prone.'),
        c('--stance-prone-border',    'Prone border',        'Stance chip border while prone.'),
        c('--stance-prone-bg',        'Prone background',    'Stance chip background while prone.'),
        c('--stance-sitting-color',   'Sitting text',        'Stance chip text while sitting.'),
        c('--stance-sitting-border',  'Sitting border',      'Stance chip border while sitting.'),
        c('--stance-sitting-bg',      'Sitting background',  'Stance chip background while sitting.'),
      ]},
      { label: 'Indicators (active)', fields: [
        c('--ind-dead-color',      'Dead text',      'Indicator chip text when you are dead.'),      r('--ind-dead-glow',      'Dead glow',      'Glow halo behind the DEAD indicator.'),
        c('--ind-stunned-color',   'Stunned text',   'Indicator chip text when stunned.'),           r('--ind-stunned-glow',   'Stunned glow',   'Glow behind the STUNNED indicator.'),
        c('--ind-bleeding-color',  'Bleeding text',  'Indicator chip text when bleeding.'),          r('--ind-bleeding-glow',  'Bleeding glow',  'Glow behind the BLEEDING indicator.'),
        c('--ind-webbed-color',    'Webbed text',    'Indicator chip text when webbed.'),            r('--ind-webbed-glow',    'Webbed glow',    'Glow behind the WEBBED indicator.'),
        c('--ind-invisible-color', 'Invisible text', 'Indicator chip text when invisible.'),         r('--ind-invisible-glow', 'Invisible glow', 'Glow behind the INVISIBLE indicator.'),
        c('--ind-hidden-color',    'Hidden text',    'Indicator chip text when hidden.'),            r('--ind-hidden-glow',    'Hidden glow',    'Glow behind the HIDDEN indicator.'),
        c('--ind-joined-color',    'Joined text',    'Indicator chip text when joined to a group.'), r('--ind-joined-glow',    'Joined glow',    'Glow behind the JOINED indicator.'),
      ]},
    ],
  },
  {
    id: 'room', label: 'Room & Exp',
    groups: [
      // v0.14.7 prose redesign: the section-label and exit-BUTTON controls
      // were retired with the labeled sections + buttons (a control with no
      // consumer is the B188 bug class). --exit-text/--exit-text-hover live
      // on as the "Obvious paths:" link colors.
      { label: 'Room text', fields: [
        c('--room-title-color',   'Room title',       'Heading at the top of the Room panel (e.g. "[Tower of Shadows, Air Gallery]").'),
        c('--room-desc-color',    'Room description', 'The descriptive paragraph at the top of the Room panel.'),
        c('--room-content-color', 'Content text',     'The room’s prose lines ("You also see …", "Also here: …"). Falls back to --text-muted if unset.'),
      ]},
      { label: 'Exits', fields: [
        c('--exit-text',         'Exit links',       'The clickable direction words on the "Obvious paths:" line (click to walk).'),
        c('--exit-text-hover',   'Exit link hover',  'Direction word color while hovered.'),
      ]},
      { label: 'Compass', fields: [
        c('--compass-active-text',     'Active direction text',   'Arrow color in the floating compass when that direction IS a valid exit from the current room.'),
        r('--compass-active-glow',     'Active direction glow',   'Soft glow halo behind active arrows.'),
        c('--compass-inactive-text',   'Inactive direction text', 'Arrow color when that direction is NOT a valid exit (dimmer).'),
      ]},
      { label: 'Hands & spell', fields: [
        c('--hand-label-color',   'Hand label',        '"L" / "R" / "SPELL" labels in the top status strip. Falls back to --text-dim if unset.'),
        c('--hand-empty-color',   'Empty hand',        '"Empty" text when a hand is not holding anything. Falls back to --text-muted.'),
        c('--hand-held-color',    'Held item',         'Name of the item currently in your hand (kept as a vivid accent so held items pop).'),
        c('--spell-empty-color',  'No spell prepared', '"None" text in the SPELL slot when no spell is prepared. Falls back to --text-muted.'),
        c('--spell-active-color', 'Active spell',      'Name of the currently-prepared spell in the SPELL slot.'),
        r('--spell-active-glow',  'Spell glow',        'Soft glow behind the prepared spell name.'),
      ]},
      { label: 'Spell Monitor — countdown', fields: [
        c('--spell-band-ok',   'Full',   'Spell Monitor cell bar/border while an effect still has plenty of time left.'),
        c('--spell-band-mid',  'Midway', 'Spell Monitor cell bar/border once an effect passes its halfway mark (or drops under five minutes).'),
        c('--spell-band-crit', 'Ending', 'Spell Monitor cell bar/border in an effect\'s last stretch — also the colour of the countdown text and the expiry pulse.'),
      ]},
      { label: 'Spell Monitor — badges', fields: [
        c('--spell-badge-a', 'Augmentation [A]',   'Badge chip for Augmentation spells in the Spell Monitor.'),
        c('--spell-badge-u', 'Utility [U]',        'Badge chip for Utility spells.'),
        c('--spell-badge-t', 'Targeted Magic [T]', 'Badge chip for Targeted Magic spells.'),
        c('--spell-badge-d', 'Debilitation [D]',   'Badge chip for Debilitation spells.'),
        c('--spell-badge-w', 'Warding [W]',        'Badge chip for Warding spells.'),
        c('--spell-badge-c', 'Cantrip [C]',        'Badge chip for cantrips.'),
        c('--spell-badge-x', 'Metamagic [X]',      'Badge chip for metamagic feats. (X rather than M — M is already Meditation.)'),
        c('--spell-badge-f', 'Form [F]',           'Badge chip for Barbarian forms.'),
        c('--spell-badge-b', 'Berserk [B]',        'Badge chip for Barbarian berserks.'),
        c('--spell-badge-m', 'Meditation [M]',     'Badge chip for Barbarian meditations.'),
        c('--spell-badge-r', 'Roar [R]',           'Badge chip for Barbarian roars.'),
        c('--spell-badge-s', 'Scream [S]',         'Badge chip for Bardic screams.'),
      ]},
      { label: 'Experience', fields: [
        c('--exp-skill-color',     'Skill name',           'Skill name on each row of the Exp panel. Falls back to --text-secondary.'),
        c('--exp-rank-color',      'Rank number',          'The numeric rank value next to each skill.'),
        c('--exp-pct-color',       'Percent',              'The "%" learning-progress value next to each skill.'),
        c('--exp-mindstate-color', 'Mindstate',            'Mindstate name (dabbling / learning / focused / etc.). Falls back to --text-dim.'),
        c('--exp-rate-color',      'Rate',                 'Mindstate index fraction (e.g. "(12/34)"). Falls back to --text-dim.'),
        c('--exp-bar-bg',          'Bar background',       'Track behind each skill’s progress bar.'),
        c('--exp-locked-skill',    'Mind-locked skill',    'Skill name when that skill has reached mind-lock state.'),
        c('--exp-locked-mind',     'Mind-locked mindstate','Mindstate label color for locked skills.'),
        c('--exp-locked-rate',     'Mind-locked rate',     'Mindstate fraction color for locked skills.'),
      ]},
    ],
  },
]

// ── RGBA helpers ───────────────────────────────────────────────────────────

function rgbaToHex(rgba: string): string {
  const m = rgba.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!m) return '#000000'
  return '#' + [m[1], m[2], m[3]].map(n => parseInt(n).toString(16).padStart(2, '0')).join('')
}

function rgbaToOpacity(rgba: string): number {
  const m = rgba.match(/rgba?\([^,]+,[^,]+,[^,]+,\s*([\d.]+)/)
  return m ? parseFloat(m[1]) : 1
}

function hexOpacityToRgba(hex: string, opacity: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${Math.round(opacity * 100) / 100})`
}

// ── Field row components ───────────────────────────────────────────────────

const HEX6 = /^#[0-9a-fA-F]{6}$/

/**
 * The hex to SHOW for a stored theme value.
 *
 * A theme var does not always hold a literal: `darkBase` deliberately stores
 * cascading expressions — `var(--text-dim)` so a var follows its parent, and
 * `color-mix(… var(--text-primary))` so a fixed hue self-corrects per theme
 * (pitfall #34/#63). `createCustomThemeFrom` copies the whole of darkBase into a
 * new custom theme, so those expressions land in the editor verbatim — and
 * `<input type="color">` silently falls back to **black** on anything that is
 * not `#rrggbb`. Every such row therefore displayed a black swatch that
 * misrepresented what the app was actually painting.
 *
 * Resolving through a probe element asks the BROWSER what the expression
 * currently evaluates to, which is the only correct answer (it depends on the
 * live theme). Literal hex values — the large majority — skip all of this and
 * take exactly the path they always did. Nothing here touches the COMMIT path:
 * an edit still writes a plain hex, so a theme never comes to depend on the
 * expression form.
 */
function resolveDisplayHex(value: string): string {
  if (HEX6.test(value)) return value
  try {
    const probe = document.createElement('span')
    probe.style.display = 'none'
    // The property SETTER, not cssText — it validates and cannot be escaped by a
    // stray `;` in a hand-edited theme file. `display:none` is fine here because
    // `color` resolves without layout.
    probe.style.color = value
    document.body.appendChild(probe)
    const rgb = getComputedStyle(probe).color
    document.body.removeChild(probe)
    const m = rgb.match(/(\d+(?:\.\d+)?)/g)
    if (!m || m.length < 3) return '#000000'
    const hx = (n: string) => Math.max(0, Math.min(255, Math.round(parseFloat(n)))).toString(16).padStart(2, '0')
    return '#' + hx(m[0]) + hx(m[1]) + hx(m[2])
  } catch {
    // A probe can fail in an odd document state; black is the old behaviour, so
    // this degrades to exactly what it did before rather than throwing.
    return '#000000'
  }
}

/**
 * One colour row. The control is the SHARED ColorField (UX #12) — swatch,
 * typable box with type-ahead, and the popover offering your colours and the
 * built-ins — rather than a native picker plus a private text input.
 *
 * Two props carry the difference between a theme and a rule:
 *   allowLink={false}  a theme COPIES the hex, so it never depends on a palette
 *                      entry its recipient doesn't have (DESIGN §37.2, §49).
 *   commitTyped        this onChange repaints the app live, so half-typed text
 *                      must not be applied (B387).
 */
function ColorRow({ field, vars, onChange }: { field: ColorRowField; vars: ThemeVars; onChange: (k: string, v: string) => void }) {
  const stored = vars[field.key] ?? '#000000'
  // Recomputed only when the stored value changes — the probe touches the DOM,
  // and this editor re-renders on every keystroke.
  const value = useMemo(() => resolveDisplayHex(stored), [stored])
  return (
    <div className="te-row">
      <span className="te-row-label" title={field.desc}>{field.label}{field.desc && <span className="te-row-info" aria-hidden> ⓘ</span>}</span>
      <div className="te-row-inputs">
        <ColorField
          label={field.label}
          value={value}
          onChange={v => onChange(field.key, v)}
          allowLink={false}
          commitTyped
          title={THEME_COLOR_INPUT_TITLE}
        />
      </div>
    </div>
  )
}

function GradientRow({ field, vars, onChange }: { field: GradientField; vars: ThemeVars; onChange: (k: string, v: string) => void }) {
  // resolveDisplayHex on BOTH ends: every gradient value is a literal hex today,
  // but a value stored as var() / color-mix() would otherwise render a black
  // swatch here — the hole B314 closed for ColorRow and PresetRow and left open
  // on this one.
  // Keyed on the stored STRINGS, never the `vars` object: that object gets a new
  // identity on every keystroke, so depending on it would re-run the DOM probe
  // for both ends of every gradient row on every character typed (the reason
  // ColorRow memoizes the same way).
  const svStored = vars[field.startKey] ?? '#000000'
  const evStored = vars[field.endKey]   ?? '#000000'
  const sv = useMemo(() => resolveDisplayHex(svStored), [svStored])
  const ev = useMemo(() => resolveDisplayHex(evStored), [evStored])
  return (
    <div className="te-row">
      <span className="te-row-label" title={field.desc}>{field.label}{field.desc && <span className="te-row-info" aria-hidden> ⓘ</span>}</span>
      <div className="te-row-inputs te-row-inputs--gradient">
        <ColorField
          label={`${field.label} start`}
          value={sv}
          onChange={v => onChange(field.startKey, v)}
          allowLink={false}
          commitTyped
          title={THEME_COLOR_INPUT_TITLE}
        />
        <span className="te-arrow">→</span>
        <ColorField
          label={`${field.label} end`}
          value={ev}
          onChange={v => onChange(field.endKey, v)}
          allowLink={false}
          commitTyped
          title={THEME_COLOR_INPUT_TITLE}
        />
        <div className="te-gradient-preview" style={{ background: `linear-gradient(90deg, ${sv}, ${ev})` }} />
      </div>
    </div>
  )
}

function RgbaRow({ field, vars, onChange }: { field: RgbaField; vars: ThemeVars; onChange: (k: string, v: string) => void }) {
  const rgba    = vars[field.key] ?? 'rgba(0,0,0,0.5)'
  const hex     = rgbaToHex(rgba)
  const opacity = rgbaToOpacity(rgba)
  return (
    <div className="te-row">
      <span className="te-row-label" title={field.desc}>{field.label}{field.desc && <span className="te-row-info" aria-hidden> ⓘ</span>}</span>
      <div className="te-row-inputs">
        <input
          type="color" value={hex}
          onChange={e => onChange(field.key, hexOpacityToRgba(e.target.value, opacity))}
          className="te-color-swatch"
        />
        <NumberField
          live value={opacity} min={0} max={1} step={0.05} decimals={2}
          onCommit={n => onChange(field.key, hexOpacityToRgba(hex, n))}
          className="te-opacity-input" aria-label={`${field.label} opacity`}
        />
        <span className="te-opacity-label">opacity</span>
      </div>
    </div>
  )
}

function PresetRow({ field, vars, onChange }: { field: PresetField; vars: ThemeVars; onChange: (k: string, v: string) => void }) {
  const fgStored = vars[field.fgKey] ?? '#ffffff'
  const bg = vars[field.bgKey] ?? 'transparent'
  const hasHighlight = bg !== 'transparent'
  // Shown through the same resolver as ColorRow, so a cascading value copied
  // from darkBase doesn't read as a black swatch (B314). Display only — every
  // edit still commits plain hex.
  const fg = useMemo(() => resolveDisplayHex(fgStored), [fgStored])
  const bgHex = useMemo(() => (hasHighlight ? resolveDisplayHex(bg) : ''), [bg, hasHighlight])
  return (
    <div className="te-row">
      <span className="te-row-label" title={field.desc}>{field.label}{field.desc && <span className="te-row-info" aria-hidden> ⓘ</span>}</span>
      <div className="te-row-inputs te-row-inputs--preset">
        <ColorField
          label={`${field.label} text color`}
          value={fg}
          onChange={v => onChange(field.fgKey, v)}
          allowLink={false}
          commitTyped
          title={THEME_COLOR_INPUT_TITLE}
        />
        <span className="te-preset-divider">·</span>
        <ColorField
          label={`${field.label} highlight color`}
          value={bgHex}
          onChange={v => onChange(field.bgKey, v)}
          allowLink={false}
          commitTyped
          placeholder="none"
          none={{ value: 'transparent', label: 'No highlight' }}
          title={`${THEME_COLOR_INPUT_TITLE} Leave it empty for no highlight.`}
        />
      </div>
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────────

interface Props {
  theme: CustomTheme
  isNew: boolean
  onSave: (theme: CustomTheme) => void
  onCancel: () => void
  /** Opened over another dialog (the Theme Picker) whose scrim already dims
   *  the app — draw no second scrim (B405). */
  nested?: boolean
}

export default function ThemeEditor({ theme, isNew, onSave, onCancel, nested }: Props) {
  const [name, setName]       = useState(theme.name)
  const [vars, setVars]       = useState<ThemeVars>({ ...theme.vars })
  const [activeTab, setActiveTab] = useState('surfaces')
  const titleId = useId()
  const nameRef = useRef<HTMLInputElement>(null)

  // B368: the theme as it was when the editor opened (or last saved). Every
  // way out — ✕, Cancel, the backdrop, Esc — asks before throwing away a draft
  // that differs from it. Cancel itself stays the PARENT's job (it restores
  // the theme that was active before), so the guard only wraps it.
  const [baseline, setBaseline] = useState(() => ({ name: theme.name, vars: { ...theme.vars } }))
  const dirty = useMemo(
    () => name !== baseline.name || differs(vars, baseline.vars),
    [name, vars, baseline],
  )
  const requestClose = () => confirmDiscard(dirty, onCancel, 'this theme')
  useEscapeClose(requestClose)
  // …and report it upward, so the Theme Picker can guard ITS close too (the
  // app-bar Theme button toggles the picker shut with the editor still open).
  useReportUnsaved(dirty)

  // B397: open with focus inside — on the name, the editor's first field —
  // not left on the picker button it covers.
  useEffect(() => { nameRef.current?.focus({ preventScroll: true }) }, [])

  const handleChange = useCallback((key: string, value: string) => {
    setVars(prev => {
      const next = { ...prev, [key]: value }
      applyCustomTheme(next)
      return next
    })
  }, [])

  function handleSave() {
    onSave({ ...theme, name: name.trim() || theme.name, vars })
    // Save leaves nothing pending, even if the parent keeps us mounted.
    setBaseline({ name, vars })
  }

  const currentTab = TABS.find(t => t.id === activeTab) ?? TABS[0]
  // An unedited existing theme has nothing to save; a new one is a copy that
  // doesn't exist yet, so saving it untouched is still meaningful.
  const canSave = isNew || dirty

  return createPortal(
    <div
      className={`te-backdrop ui-modal-backdrop${nested ? ' te-backdrop--nested' : ''}`}
      {...backdropHandlers(requestClose)}
    >
      <div className="te-modal ui-modal ui-modal--standard" role="dialog" aria-modal="true" aria-labelledby={titleId}>

        <div className="ui-modal-head">
          <span className="ui-modal-title" id={titleId}>{isNew ? 'New theme' : 'Edit theme'}</span>
          <input
            ref={nameRef}
            className="ui-field te-name-input"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Theme name"
            aria-label="Theme name"
            maxLength={40}
          />
          <button type="button" className="ui-close" onClick={requestClose} title="Close" aria-label="Close">✕</button>
        </div>

        <div className="te-tabs ui-tabs" role="tablist" aria-label="Theme areas">
          {TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`ui-tab${activeTab === tab.id ? ' ui-tab--active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >{tab.label}</button>
          ))}
        </div>

        <div className="te-body">
          {currentTab.groups.map(group => (
            <div key={group.label} className="te-group">
              <div className="ui-section-label te-group-label">{group.label}</div>
              {group.fields.map((field, i) => {
                if (field.type === 'color')    return <ColorRow    key={i} field={field} vars={vars} onChange={handleChange} />
                if (field.type === 'gradient') return <GradientRow key={i} field={field} vars={vars} onChange={handleChange} />
                if (field.type === 'rgba')     return <RgbaRow     key={i} field={field} vars={vars} onChange={handleChange} />
                if (field.type === 'preset')   return <PresetRow   key={i} field={field} vars={vars} onChange={handleChange} />
                return null
              })}
            </div>
          ))}
        </div>

        {/* B387: the footer rail, in the house order — [Cancel] [Save], Save
            primary. It used to be Save-then-Cancel in the header, with a
            Cancel that turned red on hover. */}
        <div className="ui-modal-foot">
          <button type="button" className="ui-btn" onClick={requestClose}>
            {dirty || isNew ? 'Cancel' : 'Close'}
          </button>
          <button
            type="button"
            className="ui-btn ui-btn--primary"
            onClick={handleSave}
            disabled={!canSave}
            title={canSave ? undefined : 'Nothing has changed yet'}
          >
            {isNew ? 'Save theme' : 'Save changes'}
          </button>
        </div>

      </div>
    </div>,
    document.body,
  )
}
