// What a rule can be made to do — pure, harnessed (v2.0.0, DESIGN §10.7).
//
// Sekmeht, 2026-12-27: "if someone says build me a trigger for 'the dove' and
// wants it sent to discord, the LLM should suggest the webhook action, or if it
// just wanted to type something, it should recommend command. Or any of the
// other actions", and "it should also understand the variables available".
//
// The reference text here is built from the SAME lists the editors show:
// TRIGGER_ACTIONS (the trigger editor's action picker) and the `$variable`
// lists behind the "$" menus. So Sage can't describe an action or a variable
// Lichborne doesn't have, and a new one reaches Sage with no edit here.
//
// Which action fits the question is worked out in code (actionAsked), not left
// to the model, and stated as a plain sentence with the command to use: the
// rule for every comparison Sage makes (CLAUDE.md, the Sage section).
import { TRIGGER_ACTIONS, INTERPOLATABLE_VARS, VAR_GROUPS, type ActionType } from '../triggers'
import { MACRO_VARS, ALIAS_VARS } from '../macros'
import type { SageAction } from './sageActions'

export type MakingKind = 'trigger' | 'macro' | 'alias'

// The question wants a rule MADE…
const MAKE = /\b(?:make|makes|making|create|build|add|set ?up|write|give me|want|need)\b/i
// Something only a trigger does, asked for outright ("post "the dove" to discord for me").
const ONLY_TRIGGER = /\b(?:discord|slack|web ?hooks?)\b/i
const isMaking = (question: string) => MAKE.test(question) || ONLY_TRIGGER.test(question)
// …or asks what one can do, or which variables it can use.
const ASKS_VARS = /\bvariables?\b|\$[a-z0-9]+/i
const ASKS_ACTIONS = /\bactions?\b|\bwhat can\b/i
// A rule that isn't doing its job is a question for the player's own rules
// (sageRules.ts), not for this list: "can you see why my trigger didn't fire".
/** The player wants the command sent at once, roundtime or not. */
const NO_WAIT = /\beven (?:during|in|while in|if (?:i'?m|i am) in) (?:a |my )?(?:roundtime|rt)\b|\bwithout waiting\b|\b(?:do not|don'?t|doesn'?t|not|never) wait\b|\b(?:right away|immediately|instantly|at once)\b|\bduring (?:a |my )?roundtime\b/i
const BROKEN = /\bwhy\b|\b(?:not|never|isn'?t|didn'?t|doesn'?t|won'?t|stopp?ed) (?:\w+ )?(?:fir|work|run|go|trigger|send)/i

// Words that mean one action. First match wins, so the specific ones come
// before the everyday ones ("post it to discord" is a webhook, not a command).
const ACTION_WORDS: [ActionType, RegExp][] = [
  ['webhook',  /\b(?:discord|slack|web ?hooks?)\b/i],
  ['toast',    /\btoasts?\b/i],
  ['notify',   /\b(?:desktop notifications?|notif(?:y|ies|ication|ications)|pop ?ups?)\b|\bwhile (?:i(?: a|')?m )?(?:away|afk|minimi[sz]ed|tabbed out|in the background)\b/i],
  ['log',      /\b(?:log (?:it|them|that|this|to|in|into)|to a (?:text )?file|write (?:it|them|that) (?:down|to))\b/i],
  ['flash',    /\b(?:flash(?:es|ing)?|task ?bar)\b/i],
  ['beep',     /\bbeeps?\b/i],
  ['sound',    /\b(?:sounds?|chimes?|alarms?|ding|ping|audio|wav)\b|\bplay (?:a|an|the|some)\b/i],
  ['variable', /\b(?:remember|store|keep track|counter|save (?:the|a|that) (?:value|name|number))\b/i],
  ['echo',     /\b(?:echo(?:es)?|shows? (?:me )?(?:a |the |some )?(?:message|text|line|note|reminder)|prints?|displays?|reminds? me)\b/i],
  // Not "do" or "say": "how do I…" and "when Qij says…" are neither.
  ['command',  /\b(?:sends?|types?|typed|runs?|casts?|command)\b/i],
]

/** The rule kinds a "make me one" question is about. */
export function makingKinds(question: string): MakingKind[] {
  const out: MakingKind[] = []
  // A trigger by name, or by one of the actions only a trigger has.
  if (/\btriggers?\b/i.test(question) || ONLY_TRIGGER.test(question)) out.push('trigger')
  if (/\bmacros?\b|\bhot ?keys?\b|\bkey ?binds?\b/i.test(question)) out.push('macro')
  if (/\balias(?:es)?\b/i.test(question)) out.push('alias')
  return out
}

/** Does this question need the lists of actions and variables? */
export function wantsMaking(question: string): boolean {
  if (BROKEN.test(question) || makingKinds(question).length === 0) return false
  return isMaking(question) || ASKS_VARS.test(question) || ASKS_ACTIONS.test(question)
}

/** The trigger action the question's own words call for, or null when it names none. */
export function actionAsked(question: string): ActionType | null {
  // Quoted text is the pattern or the command, not a description of the action.
  const plain = question.replace(/["“][^"”]*["”]/g, ' ')
  return ACTION_WORDS.find(([, re]) => re.test(plain))?.[0] ?? null
}

// The words just before a quoted text say what it is.
const BEFORE_COMMAND = /\b(?:sends?|types?|typed|runs?|casts?|do|does|command)\s+(?:the\s+)?(?:command\s+)?$/i
const BEFORE_PATTERN = /\b(?:when|whenever|if|for|on|sees?|seeing|says?|shows?|appears?|match(?:es|ing)?|text|line|words?|phrase|pattern)\b[^"“]*$/i

/**
 * The quoted texts in the question, by what they are: the game text to react
 * to, and the command to send. One quoted text is the pattern unless the words
 * before it say "send". Two are told apart by the words before each ("sends
 * "stand" when I see "You fall""); when those don't settle it, neither is
 * claimed, so no ready-made command is offered with them the wrong way round.
 */
export function quotedIn(question: string): { pattern?: string; command?: string } {
  const found = [...question.matchAll(/["“]([^"”]{1,80})["”]/g)]
    .map(m => ({ text: m[1].trim(), before: question.slice(0, m.index) }))
    .filter(x => x.text)
  if (found.length === 1) return BEFORE_COMMAND.test(found[0].before) ? { command: found[0].text } : { pattern: found[0].text }
  if (found.length !== 2) return {}
  const [a, b] = found
  const aCmd = BEFORE_COMMAND.test(a.before), bCmd = BEFORE_COMMAND.test(b.before)
  if (aCmd && !bCmd) return { pattern: b.text, command: a.text }
  if (bCmd && !aCmd) return { pattern: a.text, command: b.text }
  const aPat = BEFORE_PATTERN.test(a.before.slice(-40)), bPat = BEFORE_PATTERN.test(b.before.slice(a.before.length))
  if (aPat && !bPat) return { pattern: a.text, command: b.text }
  if (bPat && !aPat) return { pattern: b.text, command: a.text }
  return {}
}

const actionOf = (type: ActionType) => TRIGGER_ACTIONS.find(a => a.type === type)!
// A pattern inside a slash command's quotes.
const q = (text: string) => `"${text.replace(/"/g, '\\"')}"`

/** Every trigger action, one line each, in the editor's order. */
export function triggerActionsText(): string {
  return [
    'A trigger watches the game text for a pattern (or a variable for a change) and then runs its actions, in order. The actions a trigger can have:',
    ...TRIGGER_ACTIONS.map(a => `- ${a.name} (action=${a.type}): ${a.desc} In the editor you fill in: ${a.fill}.`),
    'How a trigger is made:',
    '- A Command trigger in one line: `/trigger add "pattern" do "command"`.',
    '- Any other action: `/trigger new "pattern" action=<name>` opens the trigger editor on a new trigger with that action already chosen. The player fills in the action there and clicks Save; nothing is saved before that. More actions, conditions and a cooldown are added in the same editor.',
  ].join('\n')
}

/** The `$variables` a rule of this kind can use, grouped the way the "$" menu shows them. */
export function variablesText(kind: MakingKind): string {
  if (kind === 'trigger') {
    const groups = VAR_GROUPS.map(g => {
      const vars = INTERPOLATABLE_VARS.filter(v => v.group === g.id && !/^[023]$/.test(v.name) && v.name !== 'name')
      return `- ${g.title}: ${vars.map(v => `$${v.name} (${v.desc})`).join(', ')}`
    })
    return ['Variables a trigger action\'s text can use. Each is replaced with its value when the trigger fires, in a command, a message, a webhook message or a log line:',
      ...groups,
      '- In a Regex pattern, a named group such as (?<who>\\w+) becomes $who. A name that is none of these is left as typed.'].join('\n')
  }
  const list = kind === 'macro' ? MACRO_VARS : ALIAS_VARS
  // Where each is made, said outright: with only the variables to go on, a
  // 12B model answered "bind F7 to attack" and never said where (2026-12-27).
  const how = kind === 'macro'
    ? 'A macro is a key that sends commands. It is made in the Automations window, on the Macros tab: click "+ New macro", click Record and press the key, then type the command to send. There is no slash command that makes a macro.'
    : 'An alias is a short word you type that sends longer commands. It is made with `/alias add "input" "commands"`, or in the Automations window on the Aliases tab.'
  return `${how}\nVariables ${kind === 'macro' ? 'a macro\'s commands' : 'an alias\'s commands'} can use, each replaced with its value when it runs: ${list.map(v => `$${v.name} (${v.desc})`).join(', ')}.`
}

export interface MakingPack { text: string; actions: SageAction[]; kinds: MakingKind[] }

/**
 * The reference text for a question about making a trigger, macro or alias:
 * the actions a trigger can have, which one this question calls for and the
 * command that starts it, and the variables the rule can use. Null when the
 * question isn't one of those.
 */
export function makingPack(question: string): MakingPack | null {
  if (!wantsMaking(question)) return null
  const kinds = makingKinds(question)
  const out: string[] = []
  const actions: SageAction[] = []
  // "What variables can a trigger use?" is answered by the variables alone;
  // the actions go with a trigger to be made, or a question about them.
  const making = isMaking(question)
  const listed = making || ASKS_ACTIONS.test(question)
  if (kinds.includes('trigger') && listed) {
    out.push(triggerActionsText())
    const type = making ? actionAsked(question) : null
    const { pattern, command: second } = quotedIn(question)
    if (!making) {
      // Asked what a trigger can do: the list is the answer.
    } else if (type) {
      const a = actionOf(type)
      const pat = pattern ? q(pattern) : '"<the game text to react to>"'
      if (type === 'command') {
        // "even during roundtime", "right away": the trigger must not wait.
        // Said in code: a 12B model given the option's hint still wrote the
        // plain command and called the default "sent even when busy".
        const now = NO_WAIT.test(question)
        const cmd = `/trigger add ${pat} do ${second ? q(second) : '"<the command to send>"'}${now ? ' rt=now' : ''}`
        out.push(`For this question the action is ${a.name}: the player wants something sent to the game. The command is \`${cmd}\`.`
          + (now ? ' It ends with rt=now because the player wants it sent even during roundtime. Without rt=now a trigger command waits until the roundtime is over (rt=wait, the default).' : ''))
        if (pattern && second) actions.push({ label: `Trigger: ${short(pattern)} → ${short(second)}`, command: cmd, hint: 'Puts this command in the command bar. Press Enter to make the trigger.' })
      } else {
        const cmd = `/trigger new ${pat} action=${type}`
        out.push(`For this question the action is ${a.name} (${a.desc.replace(/\.$/, '')}). The command is \`${cmd}\`: it opens the trigger editor with a ${a.name} action ready. There the player fills in ${a.fill}, then clicks Save.`)
        if (pattern) actions.push({ label: `New ${a.name} trigger for ${short(pattern)}`, command: cmd, hint: 'Opens the trigger editor on a new trigger. Nothing is saved until you click Save.' })
      }
    } else {
      out.push('The question doesn\'t say what the trigger should do. Ask the player which of the actions above they want, or suggest the one that fits.')
    }
  }
  for (const k of kinds) out.push(variablesText(k))
  return { text: out.join('\n'), actions, kinds }
}

/**
 * The whole trigger command, when the question names everything it needs: the
 * action (by its words), the game text in quotes, and for a Command trigger
 * the command in quotes too. Null otherwise. This is the same command
 * makingPack states; sageBuild.ts makes it the answer.
 */
export function builtTrigger(question: string): { command: string; pattern: string; noun: string; says: string; label: string; hint: string } | null {
  if (!wantsMaking(question) || !isMaking(question) || !makingKinds(question).includes('trigger')) return null
  const type = actionAsked(question)
  const { pattern, command: second } = quotedIn(question)
  if (!type || !pattern) return null
  const a = actionOf(type)
  if (type === 'command') {
    if (!second) return null
    const now = NO_WAIT.test(question)
    return {
      command: `/trigger add ${q(pattern)} do ${q(second)}${now ? ' rt=now' : ''}`, pattern, noun: 'trigger',
      says: `It makes a trigger: when the game shows ${q(pattern)}, Lichborne sends ${q(second)}`
        + (now ? ', at once, even during roundtime (that is what rt=now does). ' : ', once any roundtime is over (add rt=now to send it at once). ')
        + 'The button puts the command in your command bar; press Enter to make it.',
      label: `Trigger: ${short(pattern)} → ${short(second)}`, hint: 'Puts this command in the command bar. Press Enter to make the trigger.',
    }
  }
  return {
    command: `/trigger new ${q(pattern)} action=${type}`, pattern, noun: 'trigger',
    says: `It opens the trigger editor on a new trigger for ${q(pattern)} with a ${a.name} action ready (${a.desc.replace(/\.$/, '').replace(/^./, c => c.toLowerCase())}). `
      + `There you fill in: ${a.fill}. Then click Save; nothing is saved before that.`,
    label: `New ${a.name} trigger for ${short(pattern)}`, hint: 'Opens the trigger editor on a new trigger. Nothing is saved until you click Save.',
  }
}

function short(text: string, max = 22): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
