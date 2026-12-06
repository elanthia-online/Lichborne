// frontendCaps — the SET_FRONTEND_CAPS line: whether to ask Lich for
// DragonRealms' rich ("Saga") stream (v0.21.0, DESIGN §55.11) and, since
// v1.1.3, for the running-script list feed (DESIGN §30, Lich 5.24.0+).
//
// Lich 5.23.0 takes the rich stream from the game and, for a client that has
// declared nothing, rewrites it back into the legacy shape. One control line
// stops that for this client:
//   SET_FRONTEND_CAPS room_element game_links double_bold
// (lich-5 docs/frontends/capability-declaration.md; Knowledge.md §17). Lich
// consumes it; it never reaches the game or scripts. A Lich WITHOUT the
// feature forwards it to the game as a command, so it is only sent when we
// can see the Lich understands it, or when the player says to (`on`).
//
// The test for "understands it" is the FILE, not a version number: unreleased
// main read 5.22.0 while already carrying the feature, and the file exists
// exactly when the line is understood. For an attach the Lich may be on
// another machine, so `auto` only trusts the local install when the target is
// this machine.
//
// Electron-free (fs/path only) so a plain-node harness can drive it, like
// AttachConnection.

import * as fs from 'fs'
import * as path from 'path'
import { expandHome } from '../homePath'
import { RICH_STREAM_DEFAULT, type RichStreamMode } from '../../shared/types'

export const FRONTEND_CAPS_LINE = 'SET_FRONTEND_CAPS room_element game_links double_bold'

// The rich-stream rewrites (above) and, since Lich 5.24.0, FEEDS share the one
// line. `script_list` asks Lich to push the running-script list as a
// `<lichScripts>` tag whenever it changes (lich-5 script_list_feed.rb,
// Knowledge.md §17), which replaces the `;listall` poll. Lich resolves the two
// categories separately: a line that names only `script_list` leaves the
// rewrites as they were, so it is safe to send when the rich stream is off.
const RICH_NAMES = 'room_element game_links double_bold'
const SCRIPT_LIST_NAME = 'script_list'

export function frontendCapsLine(rich: boolean, scriptList: boolean): string | null {
  if (!rich && !scriptList) return null
  return 'SET_FRONTEND_CAPS ' + [rich ? RICH_NAMES : '', scriptList ? SCRIPT_LIST_NAME : ''].filter(Boolean).join(' ')
}

function lichHasFile(lichPath: string | undefined, file: string): boolean {
  if (!lichPath) return false
  try {
    const dir = path.dirname(expandHome(lichPath))
    return fs.existsSync(path.join(dir, 'lib', 'common', file))
  } catch {
    return false
  }
}

// Does the Lich install whose lich.rbw is at `lichPath` understand the line?
export function lichSupportsFrontendCaps(lichPath: string | undefined): boolean {
  return lichHasFile(lichPath, 'client_capabilities.rb')
}

// Does it have the script-list feed (5.24.0+)? A 5.23 Lich understands the
// line but not this name, and a line whose ONLY name is unknown declares the
// empty set (full legacy rewrite), so the feed is gated on its own file.
export function lichSupportsScriptList(lichPath: string | undefined): boolean {
  return lichHasFile(lichPath, 'script_list_feed.rb')
}

// Ask for the feed? Only when the install visibly has it; for an attach, only
// when that install is this machine's (we can't see a remote Lich's files).
// Without it the Lich Scripts panel keeps polling `;listall`, as before.
export function shouldDeclareScriptList(
  lichPath: string | undefined,
  attachHost?: string,
  supports: (p: string | undefined) => boolean = lichSupportsScriptList,
): boolean {
  if (attachHost !== undefined && !isLoopbackHost(attachHost)) return false
  return supports(lichPath)
}

export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, '')
  return h === 'localhost' || h === '::1' || /^127\.\d+\.\d+\.\d+$/.test(h)
}

// The decision, for a Lich we launch (`attachHost` undefined) or an attach.
export function shouldDeclareRichStream(
  mode: RichStreamMode | undefined,
  lichPath: string | undefined,
  attachHost?: string,
  supports: (p: string | undefined) => boolean = lichSupportsFrontendCaps,
): boolean {
  const m = mode ?? RICH_STREAM_DEFAULT   // absent = no choice made
  if (m === 'off') return false
  if (m === 'on') return true
  if (attachHost !== undefined && !isLoopbackHost(attachHost)) return false
  return supports(lichPath)
}
