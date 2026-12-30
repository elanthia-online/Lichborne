# Views: Session and Overview

A **view** is the biggest switch in Lichborne — it decides what the whole window
shows. There are two, and you swap between them with the control in the top bar
next to the Lichborne wordmark (or `/view`, or **View → Session / Overview View**).

**Session** is the normal way to play, and the default: one character filling the
window, with the tabs along the top to move between them. Everything else in this
guide — panels, maps, automations, Experiences — lives here.

**Overview** replaces that with a grid of cards, one per character. It's built for
playing several characters at once, which in DragonRealms means several accounts.
Each card shows:

- **vitals** and a health percentage
- **what's wrong** — bleeding, stunned, poisoned, dead, webbed and so on
- **stance, hands and prepared spell**
- **roundtime and cast time**, ticking
- **the room** and who's in it with them
- **the worst active wound** (scars are healed history, so they aren't counted)
- **how the session has gone** — uptime, how long since anything happened, lines
  per minute, ranks gained, rooms visited, deaths, skills at mind lock
- **a live feed** of that character's game text — with your highlights, contacts
  and timestamps applied, exactly as the game window renders it

![The Overview: four characters as live cards with vitals, conditions, room and game text](../public/img/shots/overview.webp)

Every card also has a **showing** dropdown that changes which stream its feed
displays — the game window by default, or `conversation` to watch for somebody
talking to that character. It is per character, so a crafter can sit on the game
window while another watches conversation.

The grid sizes itself to how many characters you have: one fills the screen, two
split it, four go 2×2, and thirty stay readable (scrolling rather than shrinking
into illegibility). **Tile size** in Settings overrides that if you would rather
force them small or large.

Cards sit in **tab order** by default, matching the character tabs above them, so
they stay where you put them. `/view sort attention` reorders them instead so
whoever is worst off rises to the top — useful when things are busy, at the cost
of cards moving while you watch. Either way the Overview button carries a
**count** while you're in Session view, so you find out a character is in trouble
without having to be watching.

That number is **how many characters have something wrong** — not how many things
are wrong. A character who is both bleeding and stunned counts once. It counts
anything actually asking for you: Dead, Offline, Critical, Bleeding, Stunned,
Poisoned, Diseased, Hurt, Webbed, or Spoken to. **Idle** and **Mind locked** are
deliberately not counted — they are the normal states of a character you parked
and of one grinding a skill, and a number that is always lit is one you stop
reading. Both still show on the cards. It appears only while
you're in Session view — there is no point badging the view you are already
looking at — and only when the count is above zero, so a healthy roster shows no
badge at all. A character with nothing wrong reads a quiet **✓ calm** on its card
rather than a row of zeroes.

Clicking a card selects that character: the input bar aims at it and its tab
becomes the active one, while you stay in the Overview. Pick **All characters**
from the bar's **send to** button (it reads **All · 2 ▾** or the character's
name) or click empty space to aim at everyone again — every connected
card and tab lights up, so you can see exactly who a command will reach. **Double-clicking** a
card (or **Go to … 's game session** in its menu) opens that character
full-screen. Cards
are read-only on
purpose: to send a command to someone else, use **Quick Send**
(Ctrl/Cmd+Shift+Enter), which already does exactly that. While the Overview is up,
typing goes to the bar at the bottom, never to an invisible command line underneath.

**Macros in the Overview.** Macro keys do nothing here unless you turn them on,
one macro at a time: in Automations → Macros, tick **Works in the Overview**. That
key then goes to whoever the bar is sending to, one character or all of them, and
each character runs its own macro for it. Bind Num− to `exp` on all your
characters, tick the box, and one press in the Overview checks everyone's
experience. A macro with `@` types into the bar instead, so you can finish the
command before sending.

**Tuning it** — Settings → Overview, or `/view set`:

| Command | Does |
|---|---|
| `/view` | Switch back and forth |
| `/view status` | Every character and what's wrong with them, as text |
| `/view sort tab` | Stop the cards moving; keep them in tab order |
| `/view set feed=0` | Turn the text feed off (makes cards much shorter) |
| `/view set tiles=small` | Force small tiles (auto fills the space by default) |
| `/view stream conversation` | What THIS character's card shows |
| `/view set density=compact` | Tighter cards, more of them on screen |
| `/view set idle=120` | Seconds of quiet before a character reads as idle (only the game's main-window text counts; chat channels like thoughts and LNet don't, wherever they show) |

You can also hide any part of a card you don't want. One option is off by default
on purpose — **"flag when someone speaks to a character"** does a little extra
work for every connected character, so you opt into it rather than paying for it
unasked.

A couple of things worth knowing: the Overview shows the characters **in that
window**, so a character you've moved into its own window has its own switch over
there; and Lichborne always starts in Session view.
