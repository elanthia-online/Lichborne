// Credits shown in Help → About Lichborne (the themed AboutModal). SINGLE
// source of truth — edit the lists here as the pool grows. Two tiers (Sekmeht):
// CONTRIBUTORS have filed logged reports/fixes; TESTERS are the rest of the
// pool (no logged reports yet). Both ordered by logged contribution volume
// (count BUGS.md mentions, combining aliases — see CLAUDE.md's About-credits
// rule). Identity notes honored here: Rakkor≡TheTargonian; Illiahanna is the
// renamed JadedSoul (≡ Jaded — one person, counts combined; BUGS.md still says
// "JadedSoul"/"Jaded", so count those toward Illiahanna);
// Elore is the renamed Aubrey AND ≡ Cherisse (one person, combined count → 3rd);
// Tysong ≡ Horibu (GitHub mrhoribu; history logs "Horibu", so count those
// toward Tysong; listed once, as Tysong — Sekmeht, v1.0.0);
// Binu is a co-CREATOR (in DEVELOPERS, never a credits list).
export const DEVELOPERS = ['Sekmeht', 'Binu']

export const CONTRIBUTORS = [
  'Rakkor', 'Illiahanna', 'Elore', 'Morress', 'Legiro', 'Rhorgul', 'Thanator', 'Mahtra',
  // Zithri ≡ ohbeanz on Discord — first macOS tester, B238 ("Lichborne is
  // damaged and can't be opened"), the report that got Mac builds ad-hoc
  // signed. BUGS.md / Tracker.md log it under the Discord handle, so count
  // "ohbeanz" mentions toward Zithri (same convention as JadedSoul→Illiahanna).
  // Newest logged report, so last in the volume ordering.
  'Zithri',
  // Promoted from TESTERS in v0.19.1 (Sekmeht). Logged item: F82, the app-wide
  // command-history minimum length (v0.18.3). One logged report, so the tail of
  // the volume ordering.
  'Qij',
  // First EXTERNAL code contribution (PR #2, v0.19.4): attach to an
  // already-running detachable Lich session — a whole third connection mode,
  // researched against lich-5 source and verified in live play. GitHub handle
  // kahlen-tech; the PR's own commits are authored 'Claude' (AI-assisted), so
  // the human attribution lives in the merge commit and here.
  'Kahlen',
  // v0.20.4 (Sekmeht): a documentation review that caught the User Guide's
  // one-time setup command printed as `SET PROMPT STATUS` instead of
  // `SET STATUSPROMPT` (B524). One logged item, so the tail.
  'Vaddon',
  // v1.3.0 (Sekmeht): reported that the spell list a guildleader gives for
  // ASK ABOUT MAGIC wasn't usable, which led to B662 (a highlighted command
  // link couldn't be clicked). One logged item, so with the one-item tail.
  'Arriend',
  // Promoted from TESTERS in v0.20.4 (Sekmeht). No item logged in BUGS.md
  // under this name yet, so the tail of the volume ordering.
  'Crobin',
  // Promoted from TESTERS in v1.0.2 (Sekmeht). No item logged in BUGS.md under
  // this name yet, so beside Crobin at the tail of the volume ordering.
  'Damiza',
  // Tysong ≡ Horibu (see the identity notes above). Listed as a DEVELOPER in
  // the README's credits and as a contributor here, by Sekmeht's choice
  // (v1.0.0): keep both when re-sorting.
  'Tysong',
]

// All still at zero logged reports, so alphabetical is the stable order here —
// there is no volume to sort by until someone files something.
export const TESTERS = [
  'Cirostar', 'Tirost', 'Wilhellm',
]

// The project's home at the Elanthia-Online org (v0.20.4, Sekmeht). Used only by
// Help → About. Done early; the rest of the move (publish owner, app-update.yml,
// the release scripts, the Help-menu links) came with the Phase-3 cut-over,
// DESIGN §18.4.1. The updater's feeds still list both homes on purpose.
export const REPO_URL = 'https://github.com/elanthia-online/Lichborne'
// The players' website: the guide, downloads and the AI notice (website/). Also
// hardcoded in main.ts's Help → User Guide menu item.
export const SITE_URL = 'https://lichborne.elanthia.online'
// The AI Processing & Privacy notice (website/pages/ai-privacy.md). Builds up to
// v2.0.0 open AINOTICE.md at the repo root instead, so that file stays there and
// points at this page (see CLAUDE.md's Documentation discipline).
export const AI_NOTICE_URL = `${SITE_URL}/ai-privacy/`
// Discord invite — ALSO hardcoded in main.ts's Help → Discord menu item; keep
// the two in sync and rotate BOTH per major version (see CLAUDE.md's Discord
// rotation rule).
export const DISCORD_URL = 'https://discord.gg/ZDkXCeR72J'

// The community blurb — one paragraph; the modal wraps it with CSS, so no
// manual line breaks (unlike the old native message box).
export const ABOUT_BLURB =
  'Lichborne was created with the Simutronics DragonRealms community in mind. ' +
  "It's been a joy to work directly with folks from all walks to build a game " +
  'client rooted in a love for DragonRealms — for the GMs and staff who make it ' +
  'such a wonderful game, and for the vibrant Lich community.'

// Whose work the maps stand on (v1.1.0, the Graph map). The room layouts are
// the Genie maps team's; room knowledge is Lich's map and the dr-scripts data
// files; the world's layout follows Elanthipedia's Zone map and Travel map and
// the Ranik maps they index. No map picture is bundled with Lichborne.
export const MAP_CREDITS =
  'The maps stand on the work of the Genie maps team, the Lich and dr-scripts ' +
  "map keepers, and Elanthipedia's Zone map, Travel map and Ranik maps."
