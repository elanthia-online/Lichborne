// tools/gen-ai-datacatalog.mjs — writes website/pages/ai-data-catalog.md from the code.
//
// The catalog of what Lichborne's AI features may read lives in
// src/renderer/sage/sageCatalog.ts (SAGE_DATA, SAGE_GUIDED, SAGE_TOPICS) and
// src/renderer/sage/sageSources.ts (the free-chat sources); the dr-scripts data
// files are listed in src/shared/lichKnowledge.ts (LICH_DATA_FILES) and read by
// the books in src/renderer/sage/sageKnowledge.ts; Catch Me Up's tiers
// are in src/renderer/ai/catchupPrompt.ts. This script bundles
// those modules, reads the lists, and writes them out as one document a person
// can audit. The document is GENERATED: change the code, then run this.
//
//   node tools/gen-ai-datacatalog.mjs           write the file
//   node tools/gen-ai-datacatalog.mjs --check   exit 1 if the file is out of date
import { build } from 'esbuild'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(root, 'website', 'pages', 'ai-data-catalog.md')

// The renderer modules touch a few browser globals when they load.
const banner = `
const __store = new Map();
globalThis.localStorage = { getItem: k => __store.has(k) ? __store.get(k) : null, setItem: (k, v) => { __store.set(k, String(v)) }, removeItem: k => { __store.delete(k) }, clear: () => __store.clear(), key: i => [...__store.keys()][i] ?? null, get length() { return __store.size } };
globalThis.document = globalThis.document ?? { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {}, documentElement: { style: { setProperty() {} }, dataset: {} } };
globalThis.window = globalThis.window ?? { addEventListener: () => {}, removeEventListener: () => {}, api: {} };
globalThis.CustomEvent = globalThis.CustomEvent ?? class { constructor(type, o) { this.type = type; this.detail = o && o.detail } };
`
const entry = `
import { SAGE_DATA, SAGE_GUIDED, SAGE_TOPICS, ORIGIN, FRESH, guidedNeedsLich } from './src/renderer/sage/sageCatalog'
import { sageSourceList } from './src/renderer/sage/sageSources'
import { SUBJECT_WORDS, STATE_SUBJECTS } from './src/renderer/sage/sageSubjects'
import { RECOMMENDED_OLLAMA_MODEL } from './src/renderer/aiConfig'
import { CATCHUP_TIERS } from './src/renderer/ai/catchupPrompt'
import { LICH_DATA_FILES } from './src/shared/lichKnowledge'
import { SAGE_BOOKS } from './src/renderer/sage/sageKnowledge'
export const catalog = {
  origins: ORIGIN, fresh: FRESH, model: RECOMMENDED_OLLAMA_MODEL,
  data: SAGE_DATA.map(p => ({ id: p.id, label: p.label, from: p.from, about: p.about, fresh: p.fresh, returns: p.returns, fetch: p.fetch ?? [], needsLich: !!p.needsLich, personal: p.personal })),
  topics: SAGE_TOPICS,
  guided: SAGE_GUIDED.map(g => ({ id: g.id, topic: g.topic, ask: g.ask, points: g.points, query: g.query ?? '', direct: !!g.direct, needsLich: guidedNeedsLich(g) })),
  sources: sageSourceList(),
  subjects: SUBJECT_WORDS, stateSubjects: STATE_SUBJECTS,
  files: LICH_DATA_FILES, books: SAGE_BOOKS.map(b => ({ id: b.id, label: b.label, returns: b.returns, joins: b.joins, examples: b.examples, places: !!b.places })),
  tiers: CATCHUP_TIERS.map(t => ({ maxMinutes: t.maxMinutes, id: t.tier.id, maxChars: t.tier.maxChars, words: t.tier.words, maxTokens: t.tier.maxTokens })),
}
`
const tmp = path.join(os.tmpdir(), `lb-ai-datacatalog-${process.pid}.mjs`)
await build({
  stdin: { contents: entry, resolveDir: root, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: tmp, logLevel: 'error',
  loader: { '.css': 'empty', '.md': 'text', '.png': 'empty', '.svg': 'empty', '.mid': 'empty' },
  jsx: 'automatic', banner: { js: banner },
})
const { catalog: c } = await import(pathToFileURL(tmp).href)
fs.rmSync(tmp, { force: true })

const esc = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ')
const yes = b => b ? 'yes' : 'no'
const FETCH = { logtext: 'the last few minutes of the session log, read on this computer (its newest lines are handed over)', log: 'the session log for that stretch, read and counted on this computer (no log text is handed over)', lich: 'one read-only query to Lich', know: "dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk", world: "Lich's map and dr-scripts' data files, loaded from disk", app: "Lichborne's version and platform", rules: 'your rules, read from this character\'s setup' }
const span = m => m === Infinity ? 'longer (up to a year)' : m < 60 ? `up to ${m} minutes` : m < 1440 * 2 ? `up to ${Math.round(m / 60)} hours` : `up to ${Math.round(m / 1440)} days`
const PART_LABEL = { who: 'who you are', room: 'the room', vitals: 'vitals', status: 'posture and conditions', hands: 'hands', timers: 'roundtime and held commands', spells: 'active spells', injuries: 'wounds and scars' }
const usedBy = id => c.guided.filter(g => g.points.includes(id)).length
const lines = []
const p = (...l) => lines.push(...l)

p('# Lichborne AI data catalog', '',
  '> **Generated file.** Written by `node tools/gen-ai-datacatalog.mjs` from the code: the data points and picked questions (`sageCatalog.ts`), the free-chat sources (`sageSources.ts`), the subject words (`sageSubjects.ts`), the dr-scripts files and the books that read them (`shared/lichKnowledge.ts`, `sageKnowledge.ts`), and Catch Me Up\'s limits (`catchupPrompt.ts`). Do not edit it by hand: change the code and run the script. `--check` reports whether this file is out of date.', '',
  'This is the full list of what Lichborne\'s AI features can read, written so it can be audited: every piece of data the helper **Sage** can read, and what **Catch Me Up** reads. Each entry says where the data lives, how current it is, whether it is about you (and so cleaned of account details before a model sees it), and what must be fetched to read it. For the privacy side (what is sent where, and the consent steps), see [AI and your privacy](ai-privacy.md).', '',
  `Counts: **${c.data.length} data points**, **${c.guided.length} picked questions** in **${c.topics.length} topics**, **${c.sources.length} free-chat sources**, **${c.files.filter(f => f.places || f.book).length} of ${c.files.length} dr-scripts data files** read. Sage is for DragonRealms characters only for now.`, '',
  '## Rules that hold for every entry', '',
  '- **AI is off until you turn it on** (Settings → AI). With it off, nothing here is read.',
  '- **Nothing is read until you ask.** No data point is gathered, parsed or stored while Sage is idle.',
  '- **Sage never sends a command to the game and never changes a file.** A command in an answer is typed into your command bar for you to send, or, when it only opens or shows something in Lichborne, run on your click.',
  '- **Lichborne gathers; the model only words it.** The model is given the text below and nothing else. It calls no tools and has no access to your files, the game, or the network.',
  `- **A local model stays on this computer.** With Ollama, Lichborne talks only to \`127.0.0.1\`. The model Lichborne recommends and is tested with is \`${c.model}\`. With a Claude key, the gathered text goes to Anthropic after you agree to it once per feature.`,
  '- **Personal data is cleaned first.** Entries marked "about you" pass through Lichborne\'s redaction (account names, passwords and PIN output are removed) before any model sees them. Guide text and map data ship with Lichborne or Lich and are sent as they are.',
  '- **Every fact is stated, "none" and "not read yet" included.** A data point that can\'t be read says so with the reason (no Lich, no map data) instead of returning nothing.',
  '- **Comparisons are made in code.** Which skill is lowest, which spell runs out first, which hunting ground fits, whether a character is busy or idle: Lichborne works these out and states the answer, so a small model is not asked to compare numbers.', '',
  '## Where data comes from', '',
  '| Origin | What it is |', '|---|---|',
  ...Object.entries(c.origins).map(([, o]) => `| **${esc(o.short)}** | ${esc(o.long)} |`), '',
  '## How current it is', '',
  '| Freshness | Meaning |', '|---|---|',
  ...Object.entries(c.fresh).map(([k, v]) => `| \`${k}\` | ${esc(v)} |`), '')

p('## Data points', '',
  'One entry per named thing Sage can read. "Used by" counts the picked questions that read it.', '')
const groups = new Map()
for (const d of c.data) { const key = d.from.map(o => c.origins[o].short).join(' + '); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(d) }
for (const [origin, list] of groups) {
  p(`### From: ${origin}`, '',
    '| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |',
    '|---|---|---|---|---|---|---|---|---|',
    ...list.map(d => `| \`${d.id}\` | ${esc(d.label)} | ${esc(d.returns)} | ${d.about.join(', ')} | \`${d.fresh}\` | ${yes(d.personal)} | ${yes(d.needsLich)} | ${d.fetch.length ? d.fetch.map(f => FETCH[f] ?? f).join('; ') : 'nothing (already in memory)'} | ${usedBy(d.id)} |`), '')
}

p('## dr-scripts data files', '',
  'dr-scripts keeps what its scripts know in `base-*.yaml` files in Lich\'s `scripts/data` folder. This is every one of them: what it holds, whether it is read, and what is left out. A file is read two ways. As **places** it gives a name and its rooms to the Graph map\'s Find and to Sage\'s place search. As **knowledge** it is read by one of the books below, which looks up what a question names and states it; a file is never handed to a model whole. Lichborne only reads these files, on this computer, when a question or a map needs them. They are public game data and hold nothing about you.', '',
  '**Nothing from these files is written into Lichborne.** Each time a question needs them, Lichborne checks every file\'s size and modified time and reads them again when any changed, so a dr-scripts update shows in the next answer with no restart. An entry dr-scripts adds to a file that is read (a new town service, a new spell) is found without a change to Lichborne. What IS fixed in Lichborne: which files are read (the table below), which fields of an entry are taken (the "Left out" column), and how an answer is laid out. A new file, or a new field on an entry, is not read until Lichborne is taught it.', '',
  '| File | What it holds | Read as places | Knowledge book | Left out |', '|---|---|---|---|---|',
  ...c.files.map(f => `| \`${f.file}\` | ${esc(f.holds)} | ${yes(f.places)} | ${f.book ? `\`ds.${f.book}\`` : 'none'} | ${esc(f.leftOut ?? '')} |`), '',
  '### The knowledge books', '',
  'Each book is one data point (`ds.<id>`, listed above under dr-scripts) and one part of the free-chat source "dr-scripts\' data files". What it joins with is fetched only for a question the book might be for.', '',
  'In free chat a book is reached in two steps. First its words are looked for in the question, loosely, before any file is read. Then the book itself decides: it gives a reading only when the question names something it holds (a herb, a recipe, a spell, a setting, an Immortal) or is plainly about its subject, and otherwise says nothing. "What is the bank for?" matches the remedy book\'s words and gets no reading from it. A picked question always gets the book\'s default reading. At most two books answer one question.', '',
  '| Book | Files | What it gives | Joined with | Names rooms itself | Typed questions that reach it, for example |', '|---|---|---|---|---|---|',
  ...c.books.map(b => `| ${esc(b.label)} (\`ds.${b.id}\`) | ${c.files.filter(f => f.book === b.id).map(f => `\`${f.file}\``).join(', ')} | ${esc(b.returns)} | ${esc(b.joins)} | ${yes(b.places)} | ${b.examples.map(q => `"${esc(q)}"`).join('; ')} |`), '',
  'A game-lore question ("what does X do") that names a spell, a herb or a remedy is answered with what these files hold on it, shown as read with no model, and a button that looks the rest up on the game\'s wiki.', '')

p('## Pick a question', '',
  'The default way to ask. Each question names the data points that answer it, so nothing is guessed from wording. "Shown as read" questions are never sent to a model: their data is already a list. That is why their answers appear at once. The data is still read from its source at the moment of the click, never from an answer stored in Lichborne. A question that needs Lich is greyed out, with the reason, for a character not connected through Lich. With no model set up, or when the model fails, every picked question shows its data as it is.', '')
const label = id => c.data.find(d => d.id === id)?.label ?? id
for (const t of c.topics) {
  const qs = c.guided.filter(g => g.topic === t.id)
  p(`### ${t.label}`, '', `*${t.hint}*`, '',
    '| Question | Reads | Search words | Shown as read (no model) | Needs Lich |', '|---|---|---|---|---|',
    ...qs.map(g => `| ${esc(g.ask)} | ${g.points.map(id => `${esc(label(id))} (\`${id}\`)`).join('; ')} | ${g.query ? esc(g.query) : ''} | ${yes(g.direct)} | ${yes(g.needsLich)} |`), '')
}

p('## Free chat', '',
  'A typed question is sorted once in code (about Lichborne, about your character, about what is happening, about a place, small talk, or a general game question), and each source below then decides from that whether it applies. The same builders write the text as for picked questions, so the two modes state a fact the same way. In the Overview, a question that names no character is answered from every open DragonRealms character\'s live state (the "Your character right now" data, one block per character); a named character is answered exactly as that character\'s own Sage would.', '',
  '| Source | What it reads | About you (redacted) |', '|---|---|---|',
  ...c.sources.map(s => `| ${esc(s.label)} | ${esc(s.reads)} | ${yes(s.personal)} |`), '',
  '### How the sources stay out of each other\'s way', '',
  'Each source gathers only for its own kind of question, even when another source had the same data fetched:', '',
  '- The **dr-scripts books** are read first. What a book answered also says what the question is about, which narrows the parts of **Your character right now** that are sent.',
  '- **Recent game text** is left out beside a book\'s answer, unless the question is about what is happening or the book itself reads that text (the trap on the box).',
  '- **Map data** (the general place search) is left out only when a book named the rooms itself: the wound\'s herb with its nearest shop, the town\'s bank and exchange, what can be stolen and where. A book that named no room leaves the place search in.',
  '- **Lich (DRInfomon)** sends the sheet and skills only for a question about the character, never because a book needed a rank from it.',
  '- **Lichborne\'s guide** is left out when a dr-scripts script setting was named: "setting" sorts the question as one about Lichborne, and the guide\'s pages on Lichborne\'s own Settings do not belong beside it.', '',
  '### Typed questions that never reach a model', '',
  '| Question | What Lichborne does |', '|---|---|',
  '| A highlight, mute or trigger to be made, with the text in quotes and every part named | Writes the whole command itself, checks it with its own command reader, and shows it with a button. Tagged "Answered by Lichborne". |',
  '| Game lore that names a spell, a herb or a remedy in dr-scripts\' data | Shows what the data holds on it (a spell\'s guild, skill and spellbook; what a herb treats), says the rest is not in the data, and offers the wiki button. |',
  '| Other game lore (what a creature is weak to, what an ability does, what a thing is) | Says Lichborne does not hold that, and offers a button that looks it up on the game\'s wiki. A dr-scripts setting ("what does safe_room do") is not lore: it goes to the model with the setting\'s own description. |',
  '| "Catch me up", "what did I miss" | Shows the Catch Me Up command on buttons. |',
  '| "How many ranks did I gain today?" and the like | Shows the exact counts from the session log. |', '',
  '### Subjects: how a typed question is matched to the data', '',
  'Every data point above is tagged with the subjects it is about (the "About" column). A typed question is matched to those same subjects by its words, and by the character\'s own names: an active spell, a player or creature in the room, or a contact named in the question names its subject. Of **Your character right now**, only the parts tagged with a subject the question named are sent, plus the line saying who the character is. A question that names no subject gets every part. A question about Lichborne itself gets none of the character\'s state.', '',
  'In the word lists, `*` stands for any ending, `?` makes the letter before it optional, and `(a|b)` means either.', '',
  '| Subject | Words that name it | Parts of the character\'s state it brings |', '|---|---|---|',
  ...Object.entries(c.subjects).map(([sub, words]) => {
    const parts = Object.entries(c.stateSubjects).filter(([, subs]) => subs.includes(sub)).map(([sec]) => PART_LABEL[sec] ?? sec)
    const shown = words.length ? words.map(w => '`' + w.replace(/\\w[*+]/g, '*').replace(/\(\?[:!]/g, m => m === '(?:' ? '(' : '(not ').replace(/\\/g, '') + '`').join(', ') : '*decided by the question sorter or the place search, not by a word list*'
    return `| ${sub} | ${esc(shown)} | ${parts.join(', ') || (sub === 'places' || sub === 'hunting' ? 'the room' : sub === 'moment' ? 'every part, when no other subject is named' : 'none (other data points carry it)')} |`
  }), '',
  '## Catch Me Up', '',
  'The other AI feature, `/ai catchup <length>` (30 minutes when no length is given). It writes a recap of what happened to ONE character over the time you name. It runs only when you type the command; a "catch me up" typed to Sage is answered with the command on buttons, never by a model guessing.', '',
  '| What | Detail |', '|---|---|',
  '| Where the text comes from | This character\'s **session log** for the time range, read on this computer. With session logging off, or when the log can\'t be read, what is on screen (the game window and the open stream windows) is used instead, and the recap\'s header says so. |',
  '| Left out | Lichborne\'s own notices, earlier AI output (a recap is never summarized again), and windows that hold a table and not events: experience, inventory, spells, active spells, the moon window, the Lich scripts list, debug and raw. |',
  '| Counted in code, before any model | Ranks gained (from the game\'s own "gained a new rank" line), hits taken by attacker and body part, deaths, things said to you, work orders handed in, and money in and out of the bank. These exact tallies are given to the model beside the text, so numbers are not left to it. |',
  '| Shortened how | Repeated lines are collapsed (after counting). If the text is still over the limit for its length of time, the most recent part is kept and the header says so. |',
  '| Cleaned | The text passes through the same redaction as Sage\'s: account names, passwords and PIN output are removed before a model sees it. The log on disk is not changed. |',
  '| On a local model | A long log is read in parts (at most 12), each fitted to the model\'s context size; the recap is then written from the tallies and the notes on each part. |',
  '| Where the recap goes | The game window, or the lbAI panel when that tab is showing. It is not written to the session log. |',
  '| Your "response voice" | If you set one in Settings → AI, it is sent with the request. It changes how the recap is worded, not what it says. |', '',
  'The limit for each length of time. The model is asked for the length in the third column; the cap in the fourth is only a backstop, about twice as long. A recap that still reaches the cap is ended at its last whole sentence, and says so.', '',
  '| Time asked for | Most text given to the model | Recap length asked for | Hard cap on the recap |', '|---|---|---|---|',
  ...c.tiers.map(t => `| ${span(t.maxMinutes)} | ${t.maxChars.toLocaleString('en-US')} characters | about ${t.words} words | ${t.maxTokens} tokens |`), '',
  'Code: `buildCatchupDigest` in [sessionLog.ts](../../src/main/sessionLog.ts) (the reading and counting, in the main process), [catchupPrompt.ts](../../src/renderer/ai/catchupPrompt.ts) (the limits and wording), [stagedSummary.ts](../../src/renderer/ai/stagedSummary.ts) (reading in parts). [AI and your privacy](ai-privacy.md) has the privacy side.', '',
  '## Auditing this file', '',
  '- The data points are `SAGE_DATA`, the questions `SAGE_GUIDED`, the topics `SAGE_TOPICS` in [sageCatalog.ts](../../src/renderer/sage/sageCatalog.ts). The free-chat sources are `SAGE_SOURCES` in [sageSources.ts](../../src/renderer/sage/sageSources.ts).',
  '- The dr-scripts files are `LICH_DATA_FILES` in [lichKnowledge.ts](../../src/shared/lichKnowledge.ts); they are read by [lichKnowledge.ts](../../src/main/lichKnowledge.ts) and [lichMapData.ts](../../src/main/lichMapData.ts) in the main process, and turned into answers by the books in [sageKnowledge.ts](../../src/renderer/sage/sageKnowledge.ts). The picked question "Which dr-scripts data files does Sage read?" prints the list with whether each file could be read just now.',
  '- In the app, **Sources** under each answer names what was read, and **Show what Sage was given** shows the exact text the model received.',
  '- The picked question "What can Sage read?" (Lichborne help) prints the data-point list from the same code.', '')

const text = lines.join('\n')
if (process.argv.includes('--check')) {
  const have = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : ''
  if (have !== text) { console.error('website/pages/ai-data-catalog.md is out of date. Run: node tools/gen-ai-datacatalog.mjs'); process.exit(1) }
  console.log('website/pages/ai-data-catalog.md is up to date.')
} else {
  fs.writeFileSync(OUT, text)
  console.log(`wrote ${path.relative(root, OUT)}: ${c.data.length} data points, ${c.guided.length} questions, ${c.sources.length} sources`)
}
