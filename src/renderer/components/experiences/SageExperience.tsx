// SageExperience — Sage's chat window: Experience #5 (v2.0.0, DESIGN §10 / §34.9).
//
// A chat column over sage/sageStore.ts. `SageChat` is the column itself, shown
// in two places: here as an Experience (a window you place, or a panel tab),
// and in the popup attached to the app-bar button (SagePopup.tsx). The conversation, the streaming and the
// ask pipeline all live in that store, keyed by this character's profile key,
// so this component is only a view: it can unmount on a tab switch mid-answer
// and a floating window and a docked tab show the same conversation. It takes
// almost nothing from ExperienceProps on purpose (pitfall #140): the chat
// reaches it through useSageChat, never through the shared prop list.
//
// What must hold:
//   - Sage never sends a game command. A command in an answer, a button under
//     it and a clickable source all go through sageDoCommand: a Lichborne
//     command that only opens or shows something runs on the click (a play
//     icon); anything else is TYPED into the command bar and stops there (a
//     return-arrow icon). sage/sageActions.ts decides which.
//   - Answers are built as React nodes from a tiny markup (bold, code, lists):
//     never raw HTML, whatever the model writes.
//   - Keys typed in the question box stop here, so a macro key types a letter
//     instead of firing (the room-notes editor's rule).
//   - The log stays pinned to the newest text unless the player scrolled up;
//     then a "Latest" button over a fade offers the way back, and says when
//     more has been written since.
//   - A question typed but not asked is kept per character in memory (`drafts`),
//     because this column unmounts whenever the popup closes or a tab hides.
//   - Up / Down step through earlier questions only from an empty box, or while
//     the box still holds the one stepped to; otherwise they move the caret.
//   - Only messages that arrive while the column is mounted ease in (`seenRef`),
//     so opening the popup doesn't replay the whole conversation.
//   - Starting over is ONE button beside the two ways to ask, named for the
//     way in use (Sekmeht): "New question" while picking, "New chat" in free
//     chat. It asks first only when the conversation holds a typed question;
//     picked answers are one click away, so those are dropped at once.
//   - "Ask again" is offered only where asking again could go differently
//     (`canAgain`): after a failed or stopped answer, with a model set up.
//     Not under a normal answer, and not while no model is set up, when it
//     would only return the same guide text.
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ExperienceProps } from '../../experiences'
import { useCharacter } from '../../CharacterContext'
import { useOverviewTarget } from '../../overviewStore'
import { SAGE_OVERVIEW, SAGE_EVERYONE, useSageCharacters } from '../../sage/sageStore'
import { useSageChat, sageAsk, sageAskGuided, sageStop, sageClear, sageModelState, sageDoCommand, sageGiven, sageUsesLich, useSageMode, setSageMode, useSageChatNoteSeen, dismissSageChatNote, type SageMessage } from '../../sage/sageStore'
import { SAGE_TOPICS, SAGE_GUIDED, guidedQuestion, guidedNeedsLich, guidedOrigins } from '../../sage/sageCatalog'
import { checkCommand } from '../../sage/sageVerify'
import { commandKind, commandTip } from '../../sage/sageActions'
import { dayDividers } from '../../sage/sageDays'
import { confirmAction } from '../../confirm'
import { showToast } from '../../toasts'
import { AI_CONFIG_EVENT, RECOMMENDED_OLLAMA_MODEL, ollamaStartHint } from '../../aiConfig'
import { warmLocalModel, refreshLocalModelLight } from '../../ai/aiClient'
import { useLocalModelLight } from '../../ai/useLocalModelLight'
import '../../styles/experiences.css'

// A mouse press on a Sage button leaves the focus where it was (the question
// box, or the game's command bar); the button still works, and Tab reaches it.
const noFocus = (e: { preventDefault: () => void }) => e.preventDefault()

// Two about Lichborne, two about the game: the range of what Sage answers.
const STARTERS = [
  'How do I make a highlight?',
  'What just happened?',
  'Who is here with me?',
  'How do I log in my whole team at once?',
]

// The topic left open in the question picker, per character. Kept like the
// draft below: the column unmounts whenever the popup closes.
const openTopics = new Map<string, string>()

// A question typed but not asked yet, per character. The popup closes, a panel
// tab unmounts and a character switch remounts the column, and none of those
// should throw away half a sentence. Memory only: it is not a setting.
const drafts = new Map<string, string>()

// Icons are shapes, never text characters: a glyph depends on the fonts a
// machine has and can come out as a colour emoji (pitfalls #125, #204). All
// draw in currentColor, so they follow the theme.
const SparkIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M8 1.5l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="currentColor" />
    <path d="M12.6 10.6l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6z" fill="currentColor" opacity="0.7" />
  </svg>
)
const SendIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M8 13V3.5M3.8 7.4L8 3.2l4.2 4.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
const StopIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="4.2" y="4.2" width="7.6" height="7.6" rx="1.4" fill="currentColor" /></svg>
)
// A warning triangle: this command didn't pass Lichborne's own check.
const WarnIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M8 2.2 14.3 13.4H1.7Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M8 6.4v3.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="8" cy="11.6" r="0.85" fill="currentColor" />
  </svg>
)
const PutIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M12.5 3.5v4a2 2 0 0 1-2 2H4M6.6 6.8L3.8 9.5l2.8 2.7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

// "Run this now": a Lichborne command that only opens or shows something.
const RunIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M5.2 3.4v9.2a.5.5 0 0 0 .77.42l7-4.6a.5.5 0 0 0 0-.84l-7-4.6a.5.5 0 0 0-.77.42z" fill="currentColor" />
  </svg>
)

const CopyIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
)

const CheckIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M3.4 8.4l3 3 6.2-6.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
const DownIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M8 3v9.5M3.8 8.6L8 12.8l4.2-4.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
const PlusIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M8 3.2v9.6M3.2 8h9.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
)
const AgainIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M12.6 8a4.6 4.6 0 1 1-1.5-3.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M11.4 1.9v2.9H8.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** Sage's round mark, for the popup's header too. */
export const SageMark = () => <span className="sage-mark" aria-hidden="true"><SparkIcon /></span>

// 24-hour HH:MM, the same form the game window's own time stamps use.
function clock(ts: number): string {
  if (!(ts > 0)) return ''
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// A source chip shows the section's own name; the whole path is its tooltip.
function sourceName(label: string): string {
  const i = label.lastIndexOf(' › ')
  return i === -1 ? label : label.slice(i + 3)
}

// ── A tiny, safe markup: **bold**, `code`, "- " lists, paragraphs ────────────
type CommandCheck = (cmd: string) => string | null

function inline(text: string, onType: ((cmd: string) => void) | undefined, key: string, check?: CommandCheck): ReactNode[] {
  const out: ReactNode[] = []
  const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*/g
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[1] !== undefined) {
      const cmd = m[1].trim()
      // A command Lichborne can show is wrong (no such slash command, a room
      // number Sage was never given) is marked, and can't be put in the bar.
      const warn = cmd && check ? check(cmd) : null
      const id = `${key}c${n++}`
      const chip = (
        <span className={`sage-code${warn ? ' sage-code--warn' : ''}`} key={id} title={warn ?? undefined}>
          <code>{m[1]}</code>
          {warn && <span className="sage-code-warn" role="img" aria-label={`Check this before using it. ${warn}`}><WarnIcon /></span>}
          {!warn && onType && cmd && (commandKind(cmd) === 'run'
            ? <button type="button" className="sage-code-put sage-code-put--run" onMouseDown={noFocus} onClick={() => onType(cmd)}
                      title={commandTip(cmd)} aria-label={`Run ${cmd}`}><RunIcon /></button>
            : <button type="button" className="sage-code-put" onMouseDown={noFocus} onClick={() => onType(cmd)}
                      title={commandTip(cmd)} aria-label={`Put ${cmd} in the command bar`}><PutIcon /></button>
          )}
        </span>
      )
      // A full stop or comma right after a command stays on the command's
      // line: a chip is a box, and a line may break after a box, which left
      // ", and…" starting the next line.
      const tail = /^[.,;:!?)]{1,2}(?=\s|$)/.exec(text.slice(m.index + m[0].length))?.[0] ?? ''
      out.push(tail ? <span className="sage-nb" key={`${id}n`}>{chip}{tail}</span> : chip)
      last = m.index + m[0].length + tail.length
      continue
    } else {
      out.push(<strong key={`${key}b${n++}`}>{m[2]}</strong>)
    }
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function renderMarkup(text: string, onType: ((cmd: string) => void) | undefined, check?: CommandCheck): ReactNode[] {
  const blocks: ReactNode[] = []
  let para: string[] = []
  let items: string[] = []
  let k = 0
  const flushPara = () => {
    if (!para.length) return
    const id = `p${k++}`
    blocks.push(<p className="sage-p" key={id}>{inline(para.join('\n'), onType, id, check)}</p>)
    para = []
  }
  const flushList = () => {
    if (!items.length) return
    const id = `l${k++}`
    blocks.push(<ul className="sage-list" key={id}>{items.map((it, i) => <li key={i}>{inline(it, onType, `${id}i${i}`, check)}</li>)}</ul>)
    items = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line)
    if (bullet) { flushPara(); items.push(bullet[1]); continue }
    if (!line.trim()) { flushPara(); flushList(); continue }
    flushList()
    // A model sometimes writes a heading anyway: show it as a bold line.
    const head = /^#{1,6}\s+(.*)$/.exec(line)
    para.push(head ? `**${head[1].replace(/\*\*/g, '')}**` : line)
  }
  flushPara(); flushList()
  return blocks
}

const SOURCE_WORD: Record<string, string> = { help: 'Guide', command: 'Command', character: 'Live', setup: 'Yours', world: 'Map data', log: 'Log' }

const Message = memo(function Message({ msg, showSources, onType: onTypeFor, writing, status, rooms, fresh, onAgain }: {
  msg: SageMessage
  /** Every room number Sage has been given in this conversation. */
  rooms: ReadonlySet<number>
  showSources: boolean
  /** A click on a command. `about` is the character the answer was about
   *  (the Overview's Sage), so the command goes to that character. */
  onType?: (cmd: string, about?: string) => void
  /** Text is arriving for this message. */
  writing: boolean
  /** Shown in place of the text while nothing has arrived yet ('' = not waiting). */
  status: string
  /** Arrived while this column was on screen: it eases in. */
  fresh: boolean
  /** Ask the question behind this answer again. Given only for the newest
   *  answer, and only when a model would answer it now and didn't before. */
  onAgain?: () => void
}) {
  // Before the early return below: hooks run in the same order for every message.
  const [showGiven, setShowGiven] = useState(false)
  // Copy answers in place (a tick for a moment) instead of raising a toast.
  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(copiedTimer.current), [])
  const freshClass = fresh ? ' sage-msg--fresh' : ''
  if (msg.role === 'user') {
    return <div className={`sage-msg sage-msg--user${freshClass}`}><div className="sage-bubble">{msg.text}</div></div>
  }
  // 'guide' and 'facts' were written by Lichborne, not a model: the guide's
  // own words, or a picked question's data as it is.
  const guide = msg.kind === 'guide' || msg.kind === 'facts' || msg.kind === 'direct'
  const time = clock(msg.ts)
  const copy = () => {
    window.api.writeClipboard(msg.text)
    setCopied(true)
    clearTimeout(copiedTimer.current)
    copiedTimer.current = setTimeout(() => setCopied(false), 1600)
  }
  // The guide's own words need no checking. A model's do: slash commands
  // always, room numbers once the answer has its list of rooms (an answer
  // saved before rooms were recorded has none, and is left alone).
  const check: CommandCheck | undefined = guide ? undefined : cmd => checkCommand(cmd, msg.rooms ? rooms : null)
  // What the model was sent, shown on request. Kept in memory for the newest
  // answers only, so the button is there only while it can show something.
  const givenText = !status && !writing && !guide ? sageGiven(msg.id) : undefined
  // Buttons built from what was gathered for this answer. One whose command
  // Lichborne no longer has (a chat saved by an older version) is left out.
  const about = msg.about
  const onType = useMemo(() => onTypeFor ? (cmd: string) => onTypeFor(cmd, about) : undefined, [onTypeFor, about])
  const actions = !status && !writing && onType ? (msg.actions ?? []).filter(a => checkCommand(a.command, null) === null) : []
  return (
    <div className={`sage-msg sage-msg--sage${guide ? ' sage-msg--guide' : ''}${freshClass}`}>
      <div className="sage-mark" aria-hidden="true"><SparkIcon /></div>
      <div className="sage-turn">
        <div className="sage-who">
          <span className="sage-name">Sage</span>
          {guide && !status && (msg.kind === 'direct'
            ? <span className="sage-tag" title="No AI model wrote this. Lichborne answered it itself: a command your question named every part of (written and checked by Lichborne's own command reader), or a plain statement that it doesn't hold what was asked.">Answered by Lichborne</span>
            : msg.kind === 'facts'
            ? <span className="sage-tag" title="No AI model wrote this. This is the data Lichborne read for the question, as it is, each part under where it came from.">The data as it is</span>
            : <span className="sage-tag" title="No AI model wrote this. These are the matching parts of Lichborne's guide, in the guide's own words.">From the guide</span>
          )}
          <span className="sage-who-end">
            {!status && !writing && msg.text && (
              <button type="button" className={`sage-copy${copied ? ' sage-copy--done' : ''}`} onMouseDown={noFocus} onClick={copy}
                      title={copied ? 'Copied' : 'Copy this answer'} aria-label={copied ? 'Copied' : 'Copy this answer'}>
                {copied ? <CheckIcon /> : <CopyIcon />}
              </button>
            )}
            {time && <span className="sage-time" title={new Date(msg.ts).toLocaleString()}>{time}</span>}
          </span>
        </div>
        {status
          ? <div className="sage-status"><span className="sage-dots" aria-hidden="true"><i /><i /><i /></span>{status}</div>
          : (
            // The writing caret is drawn by CSS after the LAST piece of text,
            // so it sits at the end of the sentence, not on a line of its own.
            <div className={`sage-body${writing ? ' sage-body--writing' : ''}`}>
              {renderMarkup(msg.text, onType, check)}
            </div>
          )}
        {(actions.length > 0 || onAgain) && !status && !writing && (
          <div className="sage-actions">
            {onAgain && (
              <button type="button" className="sage-action sage-action--again" onMouseDown={noFocus} onClick={onAgain}
                      title="Ask this question again">
                <span className="sage-action-icon" aria-hidden="true"><AgainIcon /></span>
                <span className="sage-action-label">Ask again</span>
              </button>
            )}
            {actions.map((a, i) => {
              const run = commandKind(a.command) === 'run'
              return (
                <button type="button" className="sage-action" key={i} onMouseDown={noFocus} onClick={() => onType!(a.command)}
                        title={`${a.hint ? `${a.hint}\n` : ''}${a.command}\n${commandTip(a.command)}`}>
                  <span className="sage-action-icon" aria-hidden="true">{run ? <RunIcon /> : <PutIcon />}</span>
                  <span className="sage-action-label">{a.label}</span>
                </button>
              )
            })}
          </div>
        )}
        {showSources && !status && !!msg.sources?.length && (
          <div className="sage-sources" title="What Sage was given to answer from. It was given only these, so this is what to check when an answer looks wrong.">
            <span className="sage-sources-label">Sources</span>
            {msg.sources.map((s, i) => s.command && onType && checkCommand(s.command, null) === null
              // A source that names where it came from is a button: the guide
              // section in the browser, a command's full help in the game window.
              ? <button type="button" className={`sage-source sage-source--${s.kind} sage-source--link`} key={i} onMouseDown={noFocus}
                        onClick={() => onType(s.command!)} title={`${s.label}\n${s.command}\n${commandTip(s.command)}`}>
                  {s.from ?? SOURCE_WORD[s.kind] ?? s.kind}: {sourceName(s.label)}
                </button>
              : <span className={`sage-source sage-source--${s.kind}`} key={i} title={s.from ? `${s.label}\nRead from: ${s.from}` : s.label}>{s.from ?? SOURCE_WORD[s.kind] ?? s.kind}: {sourceName(s.label)}</span>)}
            {givenText && (
              <button type="button" className={`sage-given-btn${showGiven ? ' sage-given-btn--on' : ''}`} onMouseDown={noFocus}
                      aria-expanded={showGiven} onClick={() => setShowGiven(v => !v)}
                      title="The exact text Sage was sent for this answer: the reference text Lichborne gathered, then your question. If an answer is wrong, this shows whether Sage was told the right thing.">
                {showGiven ? 'Hide what Sage was given' : 'Show what Sage was given'}
              </button>
            )}
          </div>
        )}
        {showSources && showGiven && givenText && (
          <div className="sage-given">
            {/* The Copy button has a row of its own: over the text it covered the first line. */}
            <div className="sage-given-head">
              <span className="sage-sources-label">Sent to the model</span>
              <button type="button" className="sage-given-copy" onMouseDown={noFocus}
                      onClick={() => { window.api.writeClipboard(givenText); showToast({ key: 'sage-copied', message: 'Copied what Sage was given.' }) }}>
                Copy
              </button>
            </div>
            <pre className="sage-given-text" tabIndex={0}>{givenText}</pre>
          </div>
        )}
        {msg.note && !status && <div className="sage-note">{msg.note}</div>}
      </div>
    </div>
  )
})

/** The Experience: the chat column, with its ⚙ layer choices. */
export default memo(function SageExperience({ character, hidden }: ExperienceProps) {
  return <SageChat character={character} hidden={hidden} />
})

/**
 * "What do you want to know?": topics, then the questions under one. Every
 * question here names its own data (sageCatalog.ts), so nothing is guessed
 * from wording. A question only Lich can answer is greyed out, with why, for
 * a character that isn't connected through Lich.
 */
const SagePicker = memo(function SagePicker({ profile, character, busy, nextOf, onPick }: {
  profile: string
  character: string
  busy: boolean
  /** The picked question the newest answer belongs to: its follow-ups are offered first. */
  nextOf: string
  onPick: (id: string) => void
}) {
  // The topic last used stays marked; its list of questions is open only
  // while you are choosing, so an answer gets the room once you have picked.
  const [topic, setTopicState] = useState(() => openTopics.get(profile) ?? '')
  const [open, setOpen] = useState(false)
  const setTopic = (id: string) => {
    if (id === topic) { setOpen(o => !o); return }
    setTopicState(id); setOpen(true); openTopics.set(profile, id)
  }
  const choose = (id: string) => { setOpen(false); onPick(id) }
  const lich = sageUsesLich(profile)
  const next = (guidedQuestion(nextOf)?.next ?? []).map(guidedQuestion).filter((g): g is NonNullable<typeof g> => !!g)
  const list = SAGE_GUIDED.filter(g => g.topic === topic)
  const button = (g: (typeof SAGE_GUIDED)[number], chip: boolean) => {
    const blocked = lich === false && guidedNeedsLich(g)
    const from = guidedOrigins(g)
    return (
      <button type="button" key={g.id} className={chip ? 'sage-next' : 'sage-question'} disabled={busy || blocked} onMouseDown={noFocus} onClick={() => choose(g.id)}
              title={blocked ? `This is read from Lich's memory, and ${character} is not connected through Lich.`
                : busy ? 'Wait for the answer, or stop it first.'
                : `Answered from: ${from.join(', ')}.`}>
        <span className="sage-question-text">{g.ask}</span>
        {!chip && <span className="sage-question-from">{blocked ? 'Needs Lich' : from.join(' · ')}</span>}
      </button>
    )
  }
  return (
    <div className="sage-pick">
      {next.length > 0 && !open && (
        <div className="sage-nexts">
          <span className="sage-label">Next</span>
          {next.map(g => button(g, true))}
        </div>
      )}
      <div className="sage-topics" role="tablist" aria-label="Topics">
        {SAGE_TOPICS.map(t => (
          <button type="button" key={t.id} role="tab" aria-selected={open && t.id === topic} aria-expanded={open && t.id === topic}
                  className={`sage-topic${t.id === topic ? (open ? ' sage-topic--on' : ' sage-topic--last') : ''}`} onMouseDown={noFocus}
                  onClick={() => setTopic(t.id)} title={t.hint}>{t.label}</button>
        ))}
      </div>
      {open && topic
        ? <div className="sage-questions" role="tabpanel">{list.map(g => button(g, false))}</div>
        : !nextOf && <div className="sage-pick-hint">Pick a topic, then a question. Each answer is read fresh from where it lives.</div>}
    </div>
  )
})

// What the Overview's Sage offers about everyone at once. Each is asked as
// written, with the scope set to all characters (sageStore's Overview route).
const EVERYONE_QUESTIONS = [
  'How is everyone doing?',
  'What is everyone doing right now?',
  'Is anyone hurt or in trouble?',
  'Where is everyone?',
  'Who is in roundtime, and who is free to act?',
  'What is everyone holding?',
  'What is active on everyone, and what runs out first?',
  'Which Lich scripts is everyone running?',
]

/**
 * The Overview's picker: first who the question is about (everyone, or one of
 * the characters in this window), then the questions. It follows the card
 * selected in the Overview, and a chip here changes it for the next question.
 */
const OverviewPicker = memo(function OverviewPicker({ busy, nextOf, nextAbout, onPick, onAskAll }: {
  busy: boolean
  nextOf: string
  /** Who the newest answer was about: its follow-ups are offered for that one. */
  nextAbout: string
  onPick: (id: string, target: string) => void
  onAskAll: (question: string) => void
}) {
  const chars = useSageCharacters()
  const target = useOverviewTarget()
  const fromTarget = () => chars.find(c => c.characterId === target)?.profile ?? SAGE_EVERYONE
  const [who, setWho] = useState(fromTarget)
  const [open, setOpen] = useState(false)
  // Selecting a card (or clearing the selection) moves the scope with it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setWho(fromTarget()) }, [target])
  const one = chars.find(c => c.profile === who)
  const everyone = !one && chars.length > 1
  const shown = one ?? (chars.length === 1 ? chars[0] : undefined)
  if (chars.length === 0) return <div className="sage-pick"><div className="sage-pick-hint">No DragonRealms character is open in this window.</div></div>
  return (
    <div className="sage-pick-scope">
      {chars.length > 1 && (
        <div className="sage-topics sage-who" role="tablist" aria-label="Who the question is about">
          <span className="sage-label">About</span>
          <button type="button" role="tab" aria-selected={everyone} className={`sage-topic${everyone ? (open ? ' sage-topic--on' : ' sage-topic--last') : ''}`} onMouseDown={noFocus}
                  onClick={() => { if (everyone) setOpen(o => !o); else { setWho(SAGE_EVERYONE); setOpen(true) } }}
                  title="Questions about all of your characters at once: who is hurt, who is free to act, where everyone is.">Everyone</button>
          {chars.map(c => (
            <button type="button" key={c.profile} role="tab" aria-selected={c.profile === who} className={`sage-topic${c.profile === who ? ' sage-topic--last' : ''}`} onMouseDown={noFocus}
                    onClick={() => { setWho(c.profile); setOpen(false) }} title={`Questions about ${c.character}, read from ${c.character}'s own data.`}>{c.character}</button>
          ))}
        </div>
      )}
      {shown
        ? <SagePicker key={shown.profile} profile={shown.profile} character={shown.character} busy={busy}
                      nextOf={nextAbout === shown.profile ? nextOf : ''} onPick={id => onPick(id, shown.profile)} />
        : open
          ? <div className="sage-questions" role="tabpanel">
              {EVERYONE_QUESTIONS.map(q => (
                <button type="button" key={q} className="sage-question" disabled={busy} onMouseDown={noFocus} onClick={() => { setOpen(false); onAskAll(q) }}
                        title={busy ? 'Wait for the answer, or stop it first.' : 'Answered from every character\'s state right now, side by side.'}>
                  <span className="sage-question-text">{q}</span>
                  <span className="sage-question-from">All characters · live</span>
                </button>
              ))}
            </div>
          : <div className="sage-pick-hint">Pick <b>Everyone</b> for questions across all your characters, or a name for questions about one.</div>}
    </div>
  )
})

// Where a player can see which models Ollama offers. Opened in the browser.
const OLLAMA_LIBRARY = 'https://ollama.com/library'
const FREE_CHAT_TIP = 'Ask in your own words. Lichborne works out from the wording which data to gather, and your AI model writes the answer, '
  + 'so how good it is depends on that model. For answers read straight from your data, use Pick a question.'

/** The chat column for the character the surrounding CharacterProvider names. */
export const SageChat = memo(function SageChat({ character, hidden }: { character: string; hidden?: Record<string, boolean> }) {
  const profile = useCharacter()
  // Stable, so a streaming answer re-renders only the message being written.
  // The Overview's Sage: one conversation about every character in the window.
  const overview = profile === SAGE_OVERVIEW
  const onTypeCommand = useCallback((cmd: string, about?: string) => sageDoCommand(profile, cmd, about), [profile])
  const chat = useSageChat(profile)
  // Pick a question (the default) or type one. One choice for this computer.
  const mode = useSageMode()
  const chatNoteSeen = useSageChatNoteSeen()
  const [draft, setDraftState] = useState(() => drafts.get(profile) ?? '')
  const setDraft = (text: string) => {
    setDraftState(text)
    if (text) drafts.set(profile, text); else drafts.delete(profile)
  }
  const logRef = useRef<HTMLDivElement>(null)
  const pinnedRef = useRef(true)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // Scrolled up to read: a button offers the way back to the newest text.
  // `awayMark` is how much there was when you left, so the button can say
  // that more has arrived since.
  const [away, setAway] = useState(false)
  const awayMark = useRef('')
  // The messages already here when this column appeared. Anything that comes
  // later eases in; what was already here doesn't replay on every open.
  const seenRef = useRef<Set<string> | null>(null)
  if (!seenRef.current) seenRef.current = new Set(chat.messages.map(m => m.id))
  // The whole-at-once answer whose top was last brought into view (above).
  const topShownRef = useRef(chat.messages[chat.messages.length - 1]?.id ?? '')
  // Up / Down in an empty box step through the questions already asked, the
  // way the game's command bar does. -1 = not stepping.
  const recallRef = useRef(-1)

  const showSources = hidden?.sources !== true
  const showStarters = hidden?.starters !== true

  // Keep the newest text in view unless the player scrolled up to read.
  useLayoutEffect(() => {
    const el = logRef.current
    if (!el) return
    // An empty conversation shows the introduction, which reads from its top;
    // only a conversation follows its newest line.
    if (chat.messages.length === 0) { el.scrollTop = 0; return }
    if (!pinnedRef.current) return
    // An answer that arrived whole (a picked question's data, the guide's own
    // words) and is taller than the window is read from its top: following
    // its last line would open a list at its end.
    const tail = chat.messages[chat.messages.length - 1]
    if (!chat.busy && tail.role === 'sage' && (tail.kind === 'facts' || tail.kind === 'guide') && topShownRef.current !== tail.id) {
      topShownRef.current = tail.id
      const node = el.querySelector<HTMLElement>('.sage-msg--sage:last-of-type')
      if (node && node.offsetHeight > el.clientHeight) {
        el.scrollTop = Math.max(0, el.scrollTop + node.getBoundingClientRect().top - el.getBoundingClientRect().top - 6)
        pinnedRef.current = false
        awayMark.current = `${chat.messages.length}:${tail.text.length}`
        setAway(true)
        return
      }
    }
    el.scrollTop = el.scrollHeight
  }, [chat])
  const mark = () => {
    const tail = chat.messages[chat.messages.length - 1]
    return `${chat.messages.length}:${tail ? tail.text.length : 0}`
  }
  const onScroll = () => {
    const el = logRef.current
    if (!el) return
    const pinned = el.scrollHeight - el.scrollTop - el.clientHeight < 24
    if (!pinned && pinnedRef.current) awayMark.current = mark()
    pinnedRef.current = pinned
    setAway(!pinned)
  }
  const toLatest = () => {
    const el = logRef.current
    if (!el) return
    pinnedRef.current = true
    el.scrollTop = el.scrollHeight
    setAway(false)
  }

  // Read once per render: it follows Settings the next time the chat changes
  // or the window is clicked into, which is when it matters.
  const [, bump] = useState(0)
  useEffect(() => {
    // Also a fresh look at whether the model is in memory (the footer light).
    const again = () => { bump(n => n + 1); refreshLocalModelLight() }
    refreshLocalModelLight()
    window.addEventListener('focus', again)
    document.addEventListener('lichborne:ai-key-changed', again)
    // A model or provider picked in Settings (same window, so no focus event).
    document.addEventListener(AI_CONFIG_EVENT, again)
    return () => {
      window.removeEventListener('focus', again)
      document.removeEventListener('lichborne:ai-key-changed', again)
      document.removeEventListener(AI_CONFIG_EVENT, again)
    }
  }, [])
  const model = sageModelState()

  // The footer light (Sekmeht): green = the model is in memory and ready,
  // amber = it is loading, red = it isn't loaded (or no model can answer). A
  // Claude key has nothing to load, so it is green whenever it is set up. The
  // state lives in aiClient.ts, which hears every request start and end; for
  // the first moment, before Ollama has answered, the light is a plain ring.
  const memory = useLocalModelLight()
  const light: 'ready' | 'loading' | 'off' | 'unknown' =
    !model.ready ? 'off'
    : !model.local ? 'ready'
    : memory === 'ready' || memory === 'loading' || memory === 'unknown' ? memory
    : 'off'
  const lightText =
    !model.ready ? 'Guide only, no AI model'
    : light === 'loading' ? `Loading ${model.label}…`
    : light === 'off' ? (memory === 'offline' ? 'Ollama is not running' : `${model.label}, not loaded`)
    : model.label
  const needsSetup = !model.ready || (light === 'off' && memory === 'offline')
  const lightTitle =
    !model.ready ? `${model.why} Until then a picked question shows its data as it is, and free chat answers with the matching parts of the guide.`
    : light === 'loading' ? `Ollama is loading ${model.label} into memory. You can ask now; the answer starts when it is ready.`
    : light === 'off' && memory === 'offline' ? `Nothing is answering where Ollama should be. Start Ollama (${ollamaStartHint(window.api.platform)}), then ask again. Until then answers come from the guide and your data as they are.`
    : light === 'off' ? `${model.label} is not in memory. Your next question loads it first, which can take a little while. "Keep the model loaded" in Settings → AI keeps it ready.`
    : model.local ? `${model.label} is in memory and ready. Answers are written by it, from the text Lichborne gathers for each question.`
    : `Answers are written by ${model.label}, from the text Lichborne gathers for each question.`

  // With "Keep the model loaded" on (Settings → AI), clicking into the box asks
  // Ollama to load the model, or to keep it longer, so the first answer doesn't
  // wait for it. The light turns amber only when that takes a moment. With the
  // setting off this does nothing.
  const warm = useCallback(() => { void warmLocalModel() }, [])

  const ask = (text: string) => {
    if (!text.trim() || chat.busy) return
    pinnedRef.current = true
    setAway(false)
    recallRef.current = -1
    if (sageAsk(profile, text)) setDraft('')
  }
  // The questions already asked, newest first, without immediate repeats.
  // Keyed on the newest question, not the array (a streaming answer replaces
  // the array many times a second) and not the count alone (a full
  // conversation drops its oldest pair as it gains a new one).
  let newestAsked = ''
  for (let i = chat.messages.length - 1; i >= 0; i--) {
    if (chat.messages[i].role === 'user') { newestAsked = chat.messages[i].id; break }
  }
  const asked = useMemo(() => {
    const out: string[] = []
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      const m = chat.messages[i]
      if (m.role === 'user' && m.text && out[out.length - 1] !== m.text) out.push(m.text)
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestAsked, chat.messages.length])
  // Returns true when the key was used to step through them.
  const recall = (dir: 1 | -1): boolean => {
    const at = recallRef.current
    // Only from an empty box, or while the box still holds the question last
    // stepped to: an arrow key inside something you are typing moves the caret.
    if (draft !== '' && !(at >= 0 && draft === asked[at])) return false
    const next = at + dir
    if (next >= asked.length) return true
    if (next < 0) { if (at < 0) return false; recallRef.current = -1; setDraft(''); return true }
    recallRef.current = next
    setDraft(asked[next])
    return true
  }
  // "New question" / "New chat": start over. A conversation made only of
  // picked questions is dropped at once, since each of those answers is one
  // click away. One that holds a typed question asks first: that wording and
  // its answers can't be clicked back.
  const startOver = async () => {
    const newLabel = mode === 'guided' ? 'New question' : 'New chat'
    // The Overview's all-character questions are picked from a list too.
    if (chat.messages.some(m => m.role === 'user' && !m.guided && !EVERYONE_QUESTIONS.includes(m.text))) {
      const ok = await confirmAction({
        title: mode === 'guided' ? 'Start a new question?' : 'Start a new chat?',
        message: overview ? 'Sage forgets everything said here in the Overview. Each character\'s own conversation is kept.' : `Sage forgets everything said with ${character}.`,
        detail: "This can't be undone.",
        confirmLabel: newLabel,
        danger: true,
      })
      if (!ok) return
    }
    sageClear(profile)
    pinnedRef.current = true
    setAway(false)
    recallRef.current = -1
  }

  const last = chat.messages[chat.messages.length - 1]
  const empty = chat.messages.length === 0
  // "Ask again" under the newest answer, only where asking again could go
  // differently: the guide answered (the model failed, couldn't be reached,
  // was stopped, or wasn't set up then) and a model is set up now, or a
  // model's answer was stopped part-way.
  const againRef = useRef({ text: '', guided: '', about: '' })
  let lastAskedMsg: SageMessage | undefined
  for (let i = chat.messages.length - 1; i >= 0; i--) if (chat.messages[i].role === 'user') { lastAskedMsg = chat.messages[i]; break }
  againRef.current = { text: asked[0] ?? '', guided: lastAskedMsg?.guided ?? '', about: lastAskedMsg?.about ?? '' }
  const askAgain = useCallback(() => {
    const { text, guided, about } = againRef.current
    if (!text) return
    pinnedRef.current = true
    // A picked question is asked again as picked, from its own data (and, in
    // the Overview, about the same character).
    if (!(guided && sageAskGuided(profile, guided, about || undefined))) sageAsk(profile, text, about || undefined)
  }, [profile])
  const pick = useCallback((id: string, target?: string) => {
    pinnedRef.current = true
    setAway(false)
    sageAskGuided(profile, id, target)
  }, [profile])
  const askAll = useCallback((question: string) => {
    pinnedRef.current = true
    setAway(false)
    sageAsk(profile, question, SAGE_EVERYONE)
  }, [profile])
  const canAgain = !chat.busy && model.ready && !!last && last.role === 'sage' && !!asked[0]
    && (last.kind === 'guide' || last.kind === 'facts' ? !!last.note : /\bstopped$/.test(last.note ?? ''))
  // Day dividers, keyed like `rooms` below so a streaming answer doesn't
  // rebuild them. "Today" is worked out when the conversation changes.
  const daysKey = chat.messages.map(m => `${m.id}:${m.ts}`).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const days = useMemo(() => dayDividers(chat.messages, Date.now()), [daysKey])
  const moreBelow = away && !empty && mark() !== awayMark.current
  // Every room number Sage was given, across the conversation. Keyed on the
  // numbers themselves, so a streaming answer (a new messages array on every
  // update) doesn't hand every message a new set and re-render them all.
  const roomsKey = chat.messages.map(m => m.rooms ? m.rooms.join(',') : '').join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rooms = useMemo(() => new Set(chat.messages.flatMap(m => m.rooms ?? [])), [roomsKey])

  return (
    <div className="sage-scene">
      <div className={`sage-log-wrap${away && !empty ? ' sage-log-wrap--away' : ''}`}>
      <div className="sage-log" ref={logRef} onScroll={onScroll} role="log" aria-live="polite" aria-busy={chat.busy} aria-label="Conversation with Sage">
        {empty && (
          <div className="sage-intro">
            <div className="sage-mark sage-mark--big" aria-hidden="true"><SparkIcon /></div>
            <div className="sage-intro-title">{mode === 'guided' ? 'What do you want to know?' : 'Ask Sage'}</div>
            <p className="sage-intro-text">
              {mode === 'guided'
                ? overview
                  ? <>Pick <b>Everyone</b> or one of your characters below, then a question. Or switch to <b>Free chat</b> and ask in your own words.</>
                  : <>Pick a topic below, then a question about {character}. Or switch to <b>Free chat</b> and ask in your own words.</>
                : overview
                  ? <>Ask about any of your characters, or all of them at once. Name a character to ask about that one; select a card to keep asking about it.</>
                  : <>Ask how something in Lichborne works, or what is going on with {character} right now.</>}
            </p>
            {showStarters && mode === 'chat' && <>
              <div className="sage-label">Try asking</div>
              <div className="sage-starters">
                {(overview ? EVERYONE_QUESTIONS.slice(0, 4) : STARTERS).map(q => (
                  <button type="button" className="sage-starter" key={q} onMouseDown={noFocus} onClick={() => ask(q)}>{q}</button>
                ))}
              </div>
            </>}
            <p className="sage-intro-fine">
              Sage reads Lichborne&rsquo;s guide and your game window on this computer.
              It can be wrong, and it never sends a command to the game.
              {mode === 'chat' && model.ready && chatNoteSeen && <> In free chat the answer is written by {model.local ? 'the AI model you run on this computer' : 'Claude, on your own key'}, so it is only as good as that model.</>}
            </p>
          </div>
        )}
        {chat.messages.map(m => {
          const day = days.get(m.id)
          return (
            <Fragment key={m.id}>
              {day && <div className="sage-day" role="separator"><span>{day}</span></div>}
              <Message msg={m} rooms={rooms} showSources={showSources} onType={onTypeCommand}
                       fresh={!seenRef.current!.has(m.id)}
                       onAgain={canAgain && m === last ? askAgain : undefined}
                       writing={chat.busy && m === last && m.role === 'sage' && !!m.text}
                       status={chat.busy && m === last && m.role === 'sage' && !m.text ? (chat.status || 'Thinking…') : ''} />
            </Fragment>
          )
        })}
      </div>
      {away && !empty && (
        <button type="button" className={`sage-latest${moreBelow ? ' sage-latest--more' : ''}`} onMouseDown={noFocus} onClick={toLatest}
                title={moreBelow ? 'More has been written below. Go to the newest text.' : 'Go to the newest text'}>
          <DownIcon /><span>{moreBelow ? 'New below' : 'Latest'}</span>
        </button>
      )}
      </div>

      <form className="sage-form" onSubmit={e => { e.preventDefault(); if (mode === 'chat') ask(draft) }}>
        <div className="sage-modes">
          <div className="sage-modes-tabs" role="tablist" aria-label="How to ask">
            <button type="button" role="tab" aria-selected={mode === 'guided'} className={`sage-mode${mode === 'guided' ? ' sage-mode--on' : ''}`} onMouseDown={noFocus}
                    onClick={() => setSageMode('guided')}
                    title="Pick from a list of questions. Lichborne knows exactly which data each one needs, so nothing is guessed.">Pick a question</button>
            <button type="button" role="tab" aria-selected={mode === 'chat'} className={`sage-mode${mode === 'chat' ? ' sage-mode--on' : ''}`} onMouseDown={noFocus}
                    onClick={() => setSageMode('chat')}
                    title={FREE_CHAT_TIP}>Free chat</button>
          </div>
          {/* One slot at the row's end: Stop while a picked question is being
              answered, otherwise the way to start over. Disabled in place when
              there is nothing to start over from, so the row never shifts. */}
          {mode === 'guided' && chat.busy
            ? <button key="stop" type="button" className="sage-mode-stop" onMouseDown={noFocus} onClick={() => sageStop(profile)} title="Stop this answer"><StopIcon /><span>Stop</span></button>
            : <button key="new" type="button" className="sage-new" disabled={empty || chat.busy} onMouseDown={noFocus} onClick={() => { void startOver() }}
                      aria-label={mode === 'guided' ? 'New question' : 'New chat'}
                      title={empty ? (mode === 'guided' ? 'Nothing asked yet. Pick a topic below.' : 'Nothing asked yet.')
                        : chat.busy ? 'Wait for the answer, or stop it first.'
                        : mode === 'guided' ? 'Clear the answers here and start with a new question.'
                        : 'Start a new chat. Sage forgets this conversation, so your next question stands on its own.'}>
                <PlusIcon /><span>{mode === 'guided' ? 'New question' : 'New chat'}</span>
              </button>}
        </div>
        {mode === 'guided' && (overview
          ? <OverviewPicker busy={chat.busy} nextOf={last?.role === 'sage' ? last.guided ?? '' : ''} nextAbout={last?.role === 'sage' ? last.about ?? '' : ''} onPick={pick} onAskAll={askAll} />
          : <SagePicker profile={profile} character={character} busy={chat.busy} nextOf={last?.role === 'sage' ? last.guided ?? '' : ''} onPick={pick} />)}
        {mode === 'chat' && model.ready && !chatNoteSeen && (
          <div className="sage-notice" role="note">
            <div className="sage-notice-text">
              <b>Free chat is only as good as your model.</b>{' '}
              Lichborne gathers the facts it thinks your question needs, and {model.local ? 'the AI model on this computer' : 'Claude, on your own key,'} writes
              the answer. {model.local ? `Lichborne is built and tested with ${RECOMMENDED_OLLAMA_MODEL}. Any model can get an answer wrong, and a bigger one can do better` : 'It can still get things wrong'}
              {model.local && <>{' '}(the{' '}
                <a href={OLLAMA_LIBRARY} onClick={e => { e.preventDefault(); window.api.openUrl(OLLAMA_LIBRARY) }}>Ollama library</a>{' '}
                lists what you can run)</>}.
              {' '}For answers read straight from your data, use <b>Pick a question</b>.
            </div>
            <button type="button" className="sage-notice-ok" onMouseDown={noFocus} onClick={dismissSageChatNote}
                    title="Hide this note. The Free chat tab's tooltip keeps the short version.">Got it</button>
          </div>
        )}
        {mode === 'chat' && <div className="sage-composer" onClick={e => { if (e.target === e.currentTarget) inputRef.current?.focus() }}>
          <textarea
            ref={inputRef}
            className="sage-input"
            rows={1}
            value={draft}
            placeholder="Ask Sage…"
            aria-label="Your question for Sage"
            maxLength={2000}
            onChange={e => { recallRef.current = -1; setDraft(e.target.value) }}
            onFocus={warm}
            onKeyDown={e => {
              // Plain keys stay in this box: a macro on a letter, a number-pad
              // key or PageUp must type or move the caret here, not act on the
              // game. Chords with Ctrl / Alt / Cmd and the F-keys type nothing,
              // so they pass through and keep working (Ctrl+Tab, a macro on F5).
              // Esc passes too: it closes the popup when Sage is shown in one.
              if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key !== 'Escape' && !/^F\d+$/.test(e.key)) e.stopPropagation()
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(draft) }
              else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey
                       && recall(e.key === 'ArrowUp' ? 1 : -1)) e.preventDefault()
            }}
          />
          {chat.busy
            // Separate keys, and no focus on a mouse press: otherwise React
            // reuses one button for both, a clicked Ask keeps the focus as it
            // turns into Stop, and the next Enter stops the answer (pitfall #165).
            ? <button key="stop" type="button" className="sage-send sage-send--stop" onMouseDown={noFocus} onClick={() => sageStop(profile)}
                      title="Stop this answer" aria-label="Stop this answer"><StopIcon /></button>
            : <button key="ask" type="submit" className="sage-send" disabled={!draft.trim()} onMouseDown={noFocus}
                      title={draft.trim() ? 'Ask Sage (Enter). Shift+Enter starts a new line.' : 'Type a question first. The up arrow brings back your last one.'} aria-label="Ask Sage"><SendIcon /></button>}
        </div>}
        <div className="sage-foot">
          <span className={`sage-model${light === 'ready' ? ' sage-model--on' : light === 'loading' ? ' sage-model--loading' : light === 'off' ? ' sage-model--off' : ''}`}
                title={lightTitle} onMouseEnter={refreshLocalModelLight}>
            <span className="sage-model-dot" aria-hidden="true" />
            <span className="sage-model-name">{lightText}</span>
            {/* No model yet, or Ollama isn't answering: the next step is in
                Settings → AI, one click away (the active game window opens it). */}
            {needsSetup && <button type="button" className="sage-setup" onMouseDown={noFocus}
                                   onClick={() => document.dispatchEvent(new CustomEvent('lichborne:open-settings', { detail: { section: 'AI' } }))}
                                   title="Open Settings → AI, which shows the next step: install or start Ollama, get the recommended model, and pick it.">Set up…</button>}
          </span>
        </div>
      </form>
    </div>
  )
})
