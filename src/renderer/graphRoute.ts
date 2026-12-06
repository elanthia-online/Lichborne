// graphRoute — walking to ANY room on the Graph map (v1.2.0, DESIGN §19.20)
//
// Lich's `;go2` reaches every room Lich knows; the Genie walker (genieWalk.ts)
// reaches any room the hand-drawn map joins to where you stand. A room Lich
// doesn't know (a "?" on the Graph map) needs both: `;go2` to the nearest room
// Lich does know, then the walker for the last steps. The idea, and the shape
// of the legs, are Damiza's, from the Da'Maps view of v1.1.2; here it runs
// on the Graph map's own data: the zone's arcs and the bridge's matches.
//
// Two halves, both free of React and of anything from the window:
//   planRoute    where to go2, where to walk. Pure; harnessed in
//                tmp-graph-map/route.ts.
//   RouteRunner  runs the legs one after the other. It lives in GameWindow
//                beside the walker, NOT in the map: the Maps window unmounts
//                when closed, and right-click-then-close is the normal use.
//
// INVARIANTS
//   - A go2 leg that is followed by another leg must be CONFIRMABLE: arrival
//     is seen as the game's room number, so its room must have one (a `uid`).
//     A final go2 leg needs none; Lich's walk is Lich's.
//   - `;go2` can't start from a room Lich doesn't know, so standing on a "?"
//     room the route first walks you out to one it does.
//   - Nothing here loosens what counts as a match (pitfall #202): a room is a
//     go2 target only when the bridge matched it.
//   - The moves are the map's own arc commands, handed to the walker, whose
//     step table decides what is sent. No script engine.

import type { GenieZone, LichRoom } from './components/panels/mapTypes'
import { lichTitle } from './components/panels/mapTypes'
import type { GraphBridge } from './graphBridge'
import { planGenieStep } from './genieWalk'

// ── Planning ──────────────────────────────────────────────────────────────────

export type RouteLeg =
  | { kind: 'go2'; lich: number; uids: number[]; label: string; /** What to send instead of the room number: a Lich tag (`;go2 bank`, the nearest room with it). */ target?: string }
  | { kind: 'walk'; moves: string[]; label: string }

export interface RoutePlan { legs: RouteLeg[]; label: string }
export type RouteResult = RoutePlan | { error: string }

export interface RouteSpot { zoneId: string; nodeId: number }

export interface RouteInput {
  zones:   Map<string, GenieZone>
  bridge:  GraphBridge
  lichDb:  Map<number, LichRoom>
  /** Your place on the map, as the map itself resolved it (so it is known on a
   *  "?" room too). Null: not found on any map. */
  here:    RouteSpot | null
  /** Your Lich room, when the game's room number gave one. */
  hereLich: number | null
  target:  RouteSpot
}

/** What one walked step costs, and what a `;go2` costs on top of its walk-in.
 *  Go2 is quicker and surer than our walker over a distance, so a route only
 *  walks the whole way when that is within a few steps of the go2 way. */
const STEP = 1
const GO2 = 6
/** A step the walker can't take by itself (it stops and says what to do). */
const MANUAL = 25

interface Edge { to: number; move: string; cost: number }
interface ZoneGraph { out: Map<number, Edge[]>; back: Map<number, Edge[]> }
const graphs = new WeakMap<GenieZone, ZoneGraph>()

/** The zone's walkable arcs, both ways round, built once per zone object. */
function zoneGraph(zone: GenieZone): ZoneGraph {
  const hit = graphs.get(zone)
  if (hit) return hit
  const ids = new Set(zone.nodes.map(n => n.id))
  const out = new Map<number, Edge[]>(), back = new Map<number, Edge[]>()
  const push = (m: Map<number, Edge[]>, k: number, e: Edge) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]) }
  for (const n of zone.nodes) {
    for (const a of n.arcs) {
      // Same rules as the Genie view's own path search: an arc with no command
      // or one that leaves the map is not a step.
      if (!a.move || !a.move.trim() || !ids.has(a.destination) || a.destination === n.id) continue
      const cost = 'manual' in planGenieStep(a.move) ? MANUAL : STEP
      push(out, n.id, { to: a.destination, move: a.move, cost })
      push(back, a.destination, { to: n.id, move: a.move, cost })
    }
  }
  const g = { out, back }
  graphs.set(zone, g)
  return g
}

/** Shortest costs from `start` over `edges`. `via[n]` is the edge that reaches
 *  n (its `to` is the node it came FROM). Stops early at `until`. */
function spread(edges: Map<number, Edge[]>, start: number, until?: (id: number) => boolean) {
  const dist = new Map<number, number>([[start, 0]])
  const via = new Map<number, Edge>()
  const done = new Set<number>()
  // A small binary heap of [cost, node].
  const heap: [number, number][] = [[0, start]]
  const pop = () => {
    const top = heap[0], last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === i) break
        ;[heap[i], heap[m]] = [heap[m], heap[i]]; i = m
      }
    }
    return top
  }
  const put = (e: [number, number]) => {
    heap.push(e)
    for (let i = heap.length - 1; i > 0;) {
      const p = (i - 1) >> 1
      if (heap[p][0] <= heap[i][0]) break
      ;[heap[i], heap[p]] = [heap[p], heap[i]]; i = p
    }
  }
  let found: number | null = null
  while (heap.length) {
    const [d, id] = pop()
    if (done.has(id)) continue
    done.add(id)
    if (until?.(id)) { found = id; break }
    for (const e of edges.get(id) ?? []) {
      const nd = d + e.cost
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); via.set(e.to, { to: id, move: e.move, cost: e.cost }); put([nd, e.to]) }
    }
  }
  return { dist, via, found }
}

const roomName = (zone: GenieZone, nodeId: number) => zone.nodes.find(n => n.id === nodeId)?.name || `room ${nodeId}`

/**
 * The legs that take you to a room on the map. Null: nothing for this module
 * to do (the target is where you stand), so the caller keeps its own handling.
 */
export function planRoute(inp: RouteInput): RouteResult | null {
  const { zones, bridge, lichDb, here, hereLich, target } = inp
  const tz = zones.get(target.zoneId)
  if (!tz || !tz.nodes.some(n => n.id === target.nodeId)) return { error: 'That room isn\'t on the map any more.' }
  if (here && here.zoneId === target.zoneId && here.nodeId === target.nodeId) return null
  const label = roomName(tz, target.nodeId)
  const matchOf = (s: RouteSpot) => bridge.zones.get(s.zoneId)?.matches.get(s.nodeId)
  const go2Leg = (lich: number): RouteLeg => {
    const room = lichDb.get(lich)
    return { kind: 'go2', lich, uids: (room?.uid ?? []).filter(u => typeof u === 'number' && u > 0), label: (room && lichTitle(room)) || `Lich room ${lich}` }
  }

  // Standing on a room the map knows and Lich doesn't: go2 can't start here,
  // so any go2 leg is preceded by a walk to the nearest room Lich knows.
  // (`here` unknown too: go2 is tried as it is, which is what a plain
  // right-click has always done.)
  const hz = here ? zones.get(here.zoneId) : undefined
  const stranded = !!here && !!hz && hereLich == null && !matchOf(here)
  const walkOut = (): { leg: RouteLeg; lich: number; cost: number } | null => {
    if (!stranded || !here || !hz) return null
    const zb = bridge.zones.get(hz.id)
    const s = spread(zoneGraph(hz).out, here.nodeId, id => id !== here.nodeId && !!zb?.matches.has(id))
    if (s.found == null) return null
    const moves: string[] = []
    for (let at = s.found; at !== here.nodeId;) { const e = s.via.get(at)!; moves.unshift(e.move); at = e.to }
    return { leg: { kind: 'walk', moves, label: roomName(hz, s.found) }, lich: zb!.matches.get(s.found)!.lichId, cost: s.dist.get(s.found)! }
  }

  // The common case first: a room Lich knows, from a room it knows. One go2,
  // and no search of the map (this runs for every room card drawn).
  const tm = matchOf(target)
  if (tm && tm.lichId === hereLich) return null
  if (tm && !stranded) return { legs: [go2Leg(tm.lichId)], label }

  // `back` spreads from the target against the arcs, so `via` holds each
  // room's next step toward it, and `dist` what walking there costs.
  const toTarget = spread(zoneGraph(tz).back, target.nodeId)
  const walkIn = (from: number): RouteLeg => {
    const moves: string[] = []
    for (let at = from; at !== target.nodeId;) { const e = toTarget.via.get(at)!; moves.push(e.move); at = e.to }
    return { kind: 'walk', moves, label }
  }
  // Walking the whole way, when you are on the target's map and the arcs join.
  const direct = here && here.zoneId === tz.id ? toTarget.dist.get(here.nodeId) : undefined

  if (tm) {
    // On a "?" room, walking is the only way off it. When that walk reaches
    // the target, or reaches it in a few more steps than the nearest known
    // room, the walk IS the route. `;go2` is for getting from one room Lich
    // knows to another (Sekmeht): leaving a "?" room for the room next door
    // used to walk you out and then go2 to the room you were standing in.
    const out = walkOut()
    if (direct != null && (!out || out.lich === tm.lichId || direct <= out.cost + GO2)) return { legs: [walkIn(here!.nodeId)], label }
    if (out && out.lich === tm.lichId) return { legs: [out.leg], label }
    return { legs: [...(out ? [out.leg] : []), go2Leg(tm.lichId)], label }
  }

  // A "?" room: walked into along the map's own arcs.
  const zb = bridge.zones.get(tz.id)
  // The room to go2 to: the matched room nearest the target that has a game
  // number (its arrival must be seen before the walk starts).
  let entry: { nodeId: number; lich: number; cost: number } | null = null
  for (const [nodeId, cost] of toTarget.dist) {
    if (nodeId === target.nodeId || (entry && cost >= entry.cost)) continue
    const m = zb?.matches.get(nodeId)
    if (m && (lichDb.get(m.lichId)?.uid ?? []).some(u => typeof u === 'number' && u > 0)) entry = { nodeId, lich: m.lichId, cost }
  }
  if (direct != null && (!entry || direct <= entry.cost + GO2)) return { legs: [walkIn(here!.nodeId)], label }
  if (entry) {
    // Already standing in the entry room (Lich knows it, the map didn't place
    // you): go2 would answer "you're already here" and never arrive.
    if (entry.lich === hereLich) return { legs: [walkIn(entry.nodeId)], label }
    const out = walkOut()
    // The walk out ends IN the entry room: no go2 between the two walks.
    if (out && out.lich === entry.lich) return { legs: [out.leg, walkIn(entry.nodeId)], label }
    return { legs: [...(out ? [out.leg] : []), go2Leg(entry.lich), walkIn(entry.nodeId)], label }
  }
  return { error: `The map has no way drawn from a room Lich knows to ${label}.` }
}

/** A plan in a few words, for the room card: "go2, then 3 steps". */
export function describeRoute(plan: RoutePlan): string {
  return plan.legs.map(l => l.kind === 'go2' ? `;go2 ${l.lich}` : `${l.moves.length} step${l.moves.length === 1 ? '' : 's'}`).join(', then ')
}

// ── Running ───────────────────────────────────────────────────────────────────

export interface RouteStatus {
  /** Where the route ends. */
  label: string
  /** The leg under way (1-based) and how many there are. */
  leg: number
  legs: number
  /** What that leg is doing, in a few words. */
  text: string
  /** Lich's go2 is finishing the trip on its own (the route's last leg, or a
   *  single go2): nothing of ours comes after, but ■ still stops it. */
  tail?: boolean
}

export interface RouteIO {
  /** Send a command the way a typed one goes (echoed and logged). */
  send(cmd: string): void
  say(text: string): void
  /** Hand a walk leg to the Genie walker. */
  walk(moves: string[], label: string, onEnd: (arrived: boolean) => void): void
  stopWalk(): void
  walking(): boolean
  status(s: RouteStatus | null): void
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(h: unknown): void
}

/** Lich's walk has this long to reach a go2 leg's room. */
export const GO2_LIMIT_MS = 10 * 60_000
/** After we send `;kill go2`, Lich's reply about that go2 ("was killed", or
 *  "does not appear to be running!") may land after the next route's go2 has
 *  started; a go2 end line this soon after a kill is taken as the old one's. */
export const KILL_ECHO_MS = 3000
/** A breath between legs, so go2 has finished before the walker's first step. */
export const LEG_GAP_MS = 400

export class RouteRunner {
  private run: { legs: RouteLeg[]; label: string; at: number } | null = null
  private waiting: { lich: number; uids: number[] } | null = null
  /** A route's LAST leg is Lich's to finish, so the route ends as it sends it,
   *  but Lich's go2 may still be walking. Remembered (until its room is seen,
   *  or for the go2 time limit) so the next route or walk stops it first:
   *  Lich refuses a second go2 while one runs (found in the v1.2.0 bug check). */
  private tail: { uids: number[]; at: number; label: string } | null = null
  /** Ends the tail's "Lich is walking" status at GO2_LIMIT_MS. */
  private tailTimer: unknown = null
  /** When we last sent `;kill go2`: Lich stops a script a moment after it is
   *  asked, so a new go2 or walk waits out the rest of LEG_GAP_MS. */
  private killedAt = 0
  /** Until when a go2 end line is the echo of our own `;kill go2` (KILL_ECHO_MS). */
  private killEchoUntil = 0
  private timer: unknown = null
  /** Bumped on every start and end, so a late callback from an old run is ignored. */
  private token = 0

  constructor(private io: RouteIO) {}

  get active(): boolean { return this.run !== null }
  /** A route, or a go2 of ours Lich is finishing: ■ has something to stop. */
  get stoppable(): boolean { return this.run !== null || this.tail !== null }

  /** Lich's go2 finishing the trip: shown with ■ until it is done. */
  private setTail(uids: number[], label: string): void {
    this.clearTail()
    this.tail = { uids, at: Date.now(), label }
    this.io.status({ label, leg: 1, legs: 1, text: "Lich's go2 is walking", tail: true })
    this.tailTimer = this.io.setTimeout(() => { this.tailTimer = null; this.clearTail() }, GO2_LIMIT_MS)
  }
  private clearTail(): void {
    if (this.tailTimer != null) { this.io.clearTimeout(this.tailTimer); this.tailTimer = null }
    if (!this.tail) return
    this.tail = null
    if (!this.run) this.io.status(null)
  }

  start(plan: RoutePlan): void {
    const wait = this.dropGo2()
    // Only one of them walks you: a Genie walk under way is stopped first.
    if (this.io.walking()) this.io.stopWalk()
    this.run = { legs: plan.legs, label: plan.label, at: 0 }
    if (!wait) { this.begin(); return }
    // Lich refuses to start a script that is already running, and stops one a
    // moment after it is asked to, so the new route's first leg waits a breath
    // (found in the v1.2.0 bug check: a second right-click during a go2 leg
    // left the old go2 walking and the new route waiting ten minutes).
    this.io.status({ label: plan.label, leg: 1, legs: plan.legs.length, text: 'stopping the last go2' })
    const token = this.token
    this.timer = this.io.setTimeout(() => {
      this.timer = null
      if (token === this.token && this.run) this.begin()
    }, wait)
  }

  /** Forget the route; when a go2 of ours may be walking (a leg being waited
   *  on, or a last leg sent a moment ago), stop it. Returns how long to wait
   *  before sending anything else: the rest of LEG_GAP_MS after the last
   *  `;kill go2`, so a second click during that breath waits too. */
  private dropGo2(): number {
    const now = Date.now()
    const live = !!this.waiting || (!!this.tail && now - this.tail.at < GO2_LIMIT_MS)
    this.abandon()
    if (live) { this.io.send(';kill go2'); this.killedAt = now; this.killEchoUntil = now + KILL_ECHO_MS }
    const left = this.killedAt + LEG_GAP_MS - now
    return left > 0 ? left : 0
  }

  /** Another walk is taking over (a Genie walk asked for on the map or by
   *  #goto). The route is forgotten, a go2 leg under way is stopped, and
   *  `then` runs once that has had a moment, or at once when there was none:
   *  otherwise go2 keeps walking and the walker counts its rooms as its own. */
  handOver(then: () => void): void {
    const wait = this.dropGo2()
    if (!wait) { then(); return }
    const token = this.token
    this.timer = this.io.setTimeout(() => {
      this.timer = null
      if (token === this.token) then()
    }, wait)
  }

  /** The player stopped it: Lich's walk or ours is stopped too. */
  stop(reason?: string): void {
    // A go2 we handed to Lich (no route of ours left): ■ stops it too.
    if (!this.run) {
      const t = this.tail
      if (!t) return
      this.clearTail()
      this.io.send(';kill go2')
      this.killEchoUntil = Date.now() + KILL_ECHO_MS
      if (reason) this.io.say(`Route to ${t.label} stopped: ${reason}.`)
      return
    }
    const label = this.run.label, wasGo2 = !!this.waiting
    this.abandon()
    if (wasGo2) { this.io.send(';kill go2'); this.killEchoUntil = Date.now() + KILL_ECHO_MS }
    else if (this.io.walking()) this.io.stopWalk()
    if (reason) this.io.say(`Route to ${label} stopped: ${reason}.`)
  }

  /** Forget the route without sending anything (the session is going away, or
   *  another walk is taking over). */
  abandon(): void {
    this.token++
    if (this.timer != null) { this.io.clearTimeout(this.timer); this.timer = null }
    this.waiting = null
    const hadTail = !!this.tail
    if (this.tailTimer != null) { this.io.clearTimeout(this.tailTimer); this.tailTimer = null }
    this.tail = null
    if (this.run) { this.run = null; this.io.status(null) }
    else if (hadTail) this.io.status(null)
  }

  /** The game reported a room number. */
  onArrival(roomId: number): void {
    // Lich's last go2 reached its room: nothing of ours is walking any more.
    if (this.tail?.uids.includes(roomId)) this.clearTail()
    const w = this.waiting
    // The game's own number only. `roomId` is never a Lich id (it comes from
    // `<nav rm>`), and a Lich id can equal ANOTHER room's game number (364
    // rooms on one map file), so accepting it could end the leg mid-go2.
    if (!this.run || !w || !w.uids.includes(roomId)) return
    this.waiting = null
    if (this.timer != null) { this.io.clearTimeout(this.timer); this.timer = null }
    this.next()
  }

  /** The player sent a movement command of their own. During a walk leg the
   *  walker hears it and ends the leg; during a go2 leg nothing else would. */
  onUserMove(): void {
    // A go2 leg, or the breath between two legs (a timer with no go2 waiting).
    if (!this.run || (!this.waiting && this.timer == null)) return
    const label = this.run.label
    this.abandon()
    this.io.say(`Route to ${label} stopped: you took a step yourself.`)
  }

  /** The player sent a Lich command. Stopping go2 themselves (`;k go2`,
   *  `;kill go`, `;stop go2`, `;ka`, `;kill all`, `;stop all`: Lich's own
   *  spellings, and it matches a script by the start of its name) ends a go2
   *  leg; without this the route would wait out its ten minutes. */
  onUserLich(cmd: string): void {
    const c = cmd.trim().toLowerCase().replace(/^;\s*/, '')
    const one = /^(?:k|kill|stop)\s+(\S+)/.exec(c)
    // Lich's builtins.rb: `;ka` / `;kill all` / `;stop all`, `;kd` (force), and a
    // bare `;k` / `;kill` / `;stop`, which stops the last script started: during
    // a go2 leg that is go2.
    const all = /^(?:ka|kd|k|kill|stop|kill\s?all|stop\s?all)$/.test(c)
    if (!all && !(one && 'go2'.startsWith(one[1]))) return
    // Lich's answer to this kill is about that go2, not one started after it.
    if (this.go2Live) this.killEchoUntil = Date.now() + KILL_ECHO_MS
    this.clearTail()
    if (!this.run || !this.waiting) return
    const label = this.run.label
    this.abandon()
    this.io.say(`Route to ${label} stopped: you stopped go2.`)
  }

  /** Whether a go2 of ours may be under way: GameWindow reads Lich's lines
   *  only while it is (one boolean check per line otherwise). */
  get go2Live(): boolean { return !!this.waiting || !!this.tail || Date.now() < this.killEchoUntil }

  /** Lich printed `--- Lich: go2 has exited.` or `… was killed.` (script.rb).
   *  Nothing of ours is walking any more, so the next walk needn't send
   *  `;kill go2` (Lich would answer "go2 does not appear to be running!"). A
   *  tag's go2 needs this most: it has no game number to see arriving. A leg
   *  still waiting means go2 stopped short (no path, or the player was stuck),
   *  so the route ends now instead of after ten minutes. Lich hands the
   *  arrival line to the front end before go2 can read it and exit, so a go2
   *  that arrived has always been seen arriving first.
   *  `notRunning`: Lich's "go2 does not appear to be running!", the answer to
   *  a kill of a go2 that had already finished. */
  onGo2End(notRunning = false): void {
    // The answer to our own kill: about the go2 we stopped, so it says nothing
    // about one started since (the next route's go2, or its tail).
    if (Date.now() < this.killEchoUntil) { this.killEchoUntil = 0; return }
    if (notRunning) return
    this.clearTail()
    const w = this.waiting
    if (!this.run || !w) return
    const label = this.run.label
    this.abandon()
    this.io.say(`Route to ${label} stopped: Lich's go2 ended before it got there.`)
  }

  private next(): void {
    const token = this.token
    this.timer = this.io.setTimeout(() => {
      this.timer = null
      if (token !== this.token || !this.run) return
      this.run.at++
      this.begin()
    }, LEG_GAP_MS)
  }

  private begin(): void {
    const run = this.run
    if (!run) return
    const leg = run.legs[run.at]
    if (!leg) { this.abandon(); return }
    const last = run.at === run.legs.length - 1
    const rest = run.legs.slice(run.at + 1)
    const then = rest.length ? `, then ${rest.map(l => l.kind === 'go2' ? 'go2' : `${l.moves.length} step${l.moves.length === 1 ? '' : 's'}`).join(', then ')}` : ''
    if (leg.kind === 'go2') {
      this.io.send(`;go2 ${leg.target ?? leg.lich}`)
      // The last leg is Lich's to finish: nothing of ours waits on it, but it
      // is remembered as possibly still walking (`tail`).
      if (last) { const label = run.label; this.abandon(); this.setTail(leg.uids, label); return }
      this.io.status({ label: run.label, leg: run.at + 1, legs: run.legs.length, text: `go2 to ${leg.label}${then}` })
      this.waiting = { lich: leg.lich, uids: leg.uids }
      const token = this.token
      this.timer = this.io.setTimeout(() => {
        this.timer = null
        if (token !== this.token || !this.run) return
        const label = this.run.label
        this.abandon()
        this.io.say(`Route to ${label} stopped: Lich's go2 didn't reach ${leg.label}.`)
      }, GO2_LIMIT_MS)
      return
    }
    this.io.status({ label: run.label, leg: run.at + 1, legs: run.legs.length, text: `walking to ${leg.label}${then}` })
    const token = this.token
    this.io.walk(leg.moves, leg.label, arrived => {
      if (token !== this.token || !this.run) return
      // The walker has already said why it stopped.
      if (!arrived) { this.abandon(); return }
      if (last) { this.abandon(); return }
      this.next()
    })
  }
}
