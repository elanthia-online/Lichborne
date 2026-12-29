// CommandInjector — the `;command` vocabulary Lichborne sends to Lich (script control).
//
// A stateless formatter (the Ruby `frozen_string_literal` idea — pure command
// injection, no state of its own): each method builds one Lich console command
// (`;listall`, `;pause X`, `;unpause X`, `;kill X`, `;name [args]`) and hands
// it to the `send` callback it was constructed with. LichBridge (./index.ts)
// owns the one instance per session, bound to that session's connection send,
// so a command reaches the correct character's Lich process.
//
// Know before adding a method: whatever is sent here goes down the SAME socket
// as typed input, so Lich's scripts (upstream hooks) see it exactly as if the
// player typed it — there is no "synthetic" side channel. Don't add anything
// that would be injected unprompted; the auto-poll is gated for exactly this
// reason (see pollScriptList in ./index.ts and pitfall #76).
//
// THE COMMAND CHARACTER (v1.1.3): Lich's is `;` unless the player changed it,
// and with another one these commands would reach the game as plain text.
// Lich's script-list feed reports the real one (`char` on `<lichScripts>`), so
// LichBridge sets it here; without the feed nothing says, and `;` is used.
export const DEFAULT_LICH_CHAR = ';'

export class CommandInjector {
  private lichChar = DEFAULT_LICH_CHAR

  constructor(private send: (cmd: string) => void) {}

  setLichChar(c: string)                  { this.lichChar = c }

  pollScriptList()                        { this.send(`${this.lichChar}listall`) }
  pauseScript(name: string)               { this.send(`${this.lichChar}pause ${name}`) }
  resumeScript(name: string)              { this.send(`${this.lichChar}unpause ${name}`) }
  killScript(name: string)                { this.send(`${this.lichChar}kill ${name}`) }
  /** A quiet exec: no "active" / "has exited" lines. `ruby` is fixed text of ours, never input. */
  quietExec(ruby: string)                 { this.send(`${this.lichChar}eq ${ruby}`) }
  startScript(name: string, args?: string) {
    this.send(args ? `${this.lichChar}${name} ${args}` : `${this.lichChar}${name}`)
  }
}
