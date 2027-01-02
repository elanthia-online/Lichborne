# AI: local models, Catch Me Up and Sage

Lichborne has two AI helpers: **Catch Me Up**, which tells you what you missed, and **Sage**, which you can ask questions. Both are optional, and both can run on your own computer.

**The ground rules (they never change):**

- **Off by default, completely optional.** Nothing happens until you turn on **Enable AI features** in **Settings → AI** (or type `/ai on`).
- **AI advises and summarizes. It never plays the game.** It **cannot** send a command to the game, ever. A command Sage suggests is typed into your command bar for you to read and send.
- **Your private info is protected.** Your account **PIN / identification numbers, passwords, and account username** are scrubbed from the text about you before a model sees it, while your log on disk stays untouched. Full details in **[AI and your privacy](../pages/ai-privacy.md)** (also linked in Help → About). Every piece of data Sage can read, and every question that reads it, is listed in the **[AI data catalog](../pages/ai-data-catalog.md)**.
- **AI helps; it is never required.** Everything it does has a way to do it without AI.

## Setting AI up

**Settings → AI → AI runs on** has two choices:

- **Ollama on this computer (recommended).** [Ollama](https://ollama.com) is a free program for Windows, macOS and Linux that runs AI models on your own computer. Nothing you play is sent anywhere, and there is nothing to pay.
  1. Install Ollama from [ollama.com/download](https://ollama.com/download) (the page has it for Windows, macOS and Linux) and run it. On Windows it sits in the system tray, on a Mac in the menu bar; on Linux start it with `ollama serve`, or `sudo systemctl start ollama` when it is set up as a service.
  2. Get a model: open a terminal and run `ollama pull gemma3:4b` (about 3.3 GB). **gemma3:4b is the model Lichborne recommends and is tested with**; it runs on most graphics cards and on Apple-silicon Macs, and Settings marks it "(recommended)" in the list. Any other chat model you install in Ollama works too.
  3. In **Settings → AI**, press **Refresh**, pick the model from the list, and press **Test**. It tells you that it works and how fast.
  - **No Ollama yet?** Nothing breaks and nothing waits. Settings → AI says Ollama wasn't found and shows the download link and the model command, and Sage's footer shows **Set up…**, which opens that page. Until a model is ready, Sage's picked questions still answer from your data.
  - **Port** is where Ollama answers on this computer: 11434 unless you changed it (Ollama's `OLLAMA_HOST` setting). Lichborne never talks to Ollama on another computer.
  - **Context size** is how much the model reads at once. 8k is the default; a bigger size reads more but needs more memory.
  - A model has to load into memory before its first answer, which takes several seconds (longer for a big model). Sage and Catch Me Up say **Loading the model…** while that happens. Answers arrive faster with a recent graphics card or an Apple-silicon Mac. With no graphics card Ollama can use (an Intel Mac, for one), the model runs on the processor: it works, but a long Catch Me Up can take many minutes.
  - **Keep the model loaded** (off by default). Ollama normally unloads a model after about five idle minutes, so a question now and then waits for the load each time. Turn this on and Lichborne asks Ollama to keep the model for 30 minutes after each use, and loads it when you click into Sage, so answers start sooner. A loaded model holds several GB of memory (graphics memory, where there is a graphics card), so leave it off if you need that memory for something else.
  - Either way, Lichborne unloads the model it loaded when you turn AI off, choose another model, or close Lichborne.
  - Lichborne only ever talks to Ollama on this computer. It does not install Ollama or download models for you.
  - If you sign Ollama in to an ollama.com account it may also list **cloud models** (names ending in `:cloud`). Those run on Ollama's servers, so Lichborne leaves them out and won't use them.
- **Claude API key (advanced).** Plug in *your own* Anthropic API key, stored **encrypted on your machine** (never in your profile files, never sent to any Lichborne server, because there isn't one). Pick your model there too: **Haiku 4.5** (fast and cheap, the default), **Sonnet 5**, **Opus 4.8**, or **Fable 5**; higher tiers cost more per request, billed to your key. Each feature asks once before it sends anything to Anthropic.

If you already had a Claude key saved, Lichborne keeps using it until you choose otherwise.

## Catch Me Up

Wandered off and came back? Type **`/ai catchup`** and it fills you in like a companion sitting in your client.

- **Ask for any window.** Bare `/ai catchup` covers the **last 30 minutes**; or give it a span: `/ai catchup 27m`, `1.5h`, `2.5h`, `7d`, even `1y` (units: `m` minutes · `h` hours · `d` days · `mo` months · `y` years).
- **It reads your session log** for that character across the exact window you asked for, and pays attention to what you care about coming back: **ranks and skills gained, what was attacking you and any wounds, deaths, who spoke to you and how it went, work orders finished, and money earned or banked.**
- **It tunes itself to the window**: a quick "what did I miss" for 30 minutes, a proper retrospective for a year. It shows a **"Working on it…"** note while it reads, then writes the recap. It always says honestly what it covered.
- **On a local model, long windows are read in parts.** A model on your computer reads less at once than a cloud one, so Lichborne reads the log a part at a time ("part 3 of 7"), then writes the recap from the exact totals and its notes. A long window takes a few minutes.
- **Logging off? It still works.** It falls back to summarizing what's on your screen, and tells you it did.
- **Give it a personality (optional).** Set a **Response voice** in Settings → AI, such as *a 90s TV news anchor* or *a salty pirate*, and your recaps are delivered in that voice. It changes only *how* the summary reads, never the facts.
- **It tells you how it was made.** Every recap header gives the **start–end time** it covered, tidy counts, the **model** that wrote it, and the **voice** if you set one.
- **Give it a home.** Add the **`lbAI`** stream to any panel or window and recaps go there while it is showing, so they stay out of your game scroll.

## Sage

**Sage** is a helper you can ask in plain words. Click the **chat icon** in the app bar, or type `/sage`. It is for DragonRealms characters for now.

Ask it things like:

- *How do I make a highlight?* · *How do I log in my whole team at once?*
- *What just happened?* · *Am I bleeding?* · *Who is here with me?*
- *How many ranks do I have in Evasion?* · *How much money is in my banks?* (through Lich)
- *Where is the nearest bank?* · *Where can I forage for jadice flowers?*
- *What's on F5?* · *Why didn't my lava drake highlight fire?*

**Two ways to ask.** Sage opens on **Pick a question**: choose a topic, then a question.

| Topic | For example |
|---|---|
| My character | *What guild and circle am I?* · *Am I hurt, and where?* · *What heals my wounds, and where do I get it?* · *How much money do I have in the bank?* · *What have I done in the last day?* (exact counts from your session log) |
| Skills | *Which skills are mind locked?* · *What have I gained this session?* |
| Hunting | *What should I hunt next?* · *What is in this fight, and what is on me?* |
| Here and now | *Where am I?* · *What just happened?* · *What am I doing right now?* · *What have I done in the last hour?* · *What trap or lock is this?* · *What is the weather, the time, and which moons are up?* |
| Find a place | *What does this town have, and what coin does it use?* · *Where is the nearest bank?* · *Where is my guild leader?* · *Where can I sell skins and hides?* (each with a Walk button) |
| Train and craft | *Where can I practice climbing?* · *Where is the nearest forge?* · *Where is the Engineering Society?* · *What can I steal at my ranks?* · *Which anatomy charts can I study?* |
| People | *Who here do I know?* · *Who is in my group?* · *Who has been talking near me?* · *How are my other characters doing?* |
| My setup | *What macros do I have?* · *Which rule groups are on?* · *Which rules fire most, and which never fire?* · *What Lich scripts are running?* · *What settings do my running scripts read?* |
| Lichborne help | *How do I make a highlight?* · *How do I set up Lich and connect?* · *What slash commands are there?* · *What is new in this version?* |

Each question's button says where its answer is read from (**Lich**, **Game**, **dr-scripts**, **Lich map**, **Lichborne**), and Lichborne reads exactly that when you click. After an answer, **Next** offers questions that follow on. A question that only Lich can answer is greyed out on a character that isn't connected through Lich.

Some answers are already a list when Lichborne reads them: which rule groups are on, the slash commands, the counts from your session log, who has been talking near you. Those are shown exactly as read, at once, and the model isn't asked.

**Free chat** is the other tab: type anything in your own words. Lichborne then works out from your wording what to gather, which usually works and can miss. The answer itself is written by the AI model you run, so free chat is only as good as that model. Lichborne is built and tested with **gemma3:4b**; any model can misread the facts in front of it, and a bigger one can do better (the [Ollama library](https://ollama.com/library) lists what you can run). A note says this the first time you open Free chat. If a typed question gets a poor answer, look for it under **Pick a question**. `/sage mode pick` or `/sage mode chat` sets which one Sage starts in.

**How it answers.** For each question Lichborne gathers the facts itself and hands them to the model: the matching parts of this guide and the slash commands, your character right now, what Lich knows about your character, the map data, your own rules, and your session log. From the log it reads the last 5 minutes for a question about what is happening ("What am I doing?", "What just happened?"), and exact counts for the last hour or day ("What have I done today?"); with session logging off it uses what is on screen. Asking Sage to "catch me up" gives you the Catch Me Up command on buttons, since a recap is that feature's job. Sage only reads what your question needs, and nothing while it sits idle. It first works out what the question is about: one about Lichborne gets the guide, one about your character or what just happened gets the game's own facts, and Lich is asked only when it holds the answer.

Some answers come straight from Lichborne, with no model involved, and are tagged **Answered by Lichborne**. Ask it to make a rule and name every part, with the text to match in quotes, and Lichborne writes the command itself and gives you a button for it. Ask about game lore it doesn't hold, and it says so and offers the wiki.

It does best with plain, direct questions. "Why am I bleeding?", "Which of my weapon skills is lowest?", "What is about to wear off?", "Which drake is on me?" and "What do I know about Qij?" are all things it can answer from what is in front of it. It does not know game lore (what a creature is weak to, what a spell does); for those it points you to the wiki. The model can't look anything up itself, so it can't wander off and make things up about your character.

**Acting on an answer.**

- A command in an answer has a small button. A **play** button runs a Lichborne command that only opens or shows something (the guide, a list of your highlights). A **return-arrow** button types the command into your command bar and stops: you press Enter. Every game command and Lich script is typed, never sent.
- Under an answer there may be buttons made from the data: **Walk to** a place (types `;go2` and the room), **Guide:** a section (opens it in your browser), **All /highlight commands**, **Open "…" in the editor**, or **Look up … on the wiki**.
- A command Lichborne doesn't have, one that won't run as written, or a room number Sage was never given, is marked with a warning triangle and gets no button. Every Lichborne command in an answer is run through the real command reader first, so `regex` is shown as `mode=regex`.
- **Ask it to build a rule.** "Build me a trigger for "the dove" and send it to Discord" gets the **Webhook** action and a button that opens the trigger editor with it chosen; "send "stand" when I see "You fall"" gets the one-line **Command** trigger. Sage knows every trigger action and every `$variable` a trigger, macro or alias can use.

**Checking an answer.** Sage can be wrong. **Sources** under each answer lists what it was given, and clicking a guide or command source opens it. **Show what Sage was given** shows the exact text the model saw.

**Where it lives.** The app-bar icon opens a popup that stays open while you play. Sage is also a [Lichborne Experience](experiences.md): open it from the Experiences shelf as a floating window, or add it to a panel from the **+** menu. All of them show the same conversation. Each character has its own, kept between sessions (the last 40 messages); **New question** (**New chat** in free chat) starts over and forgets it.

**In the Overview: ask about any of your characters.** In Session view Sage answers about the character whose tab you are on, and each character keeps its own conversation. Open the [Overview](views.md) and the same button opens one conversation about **all** your DragonRealms characters in that window:

- **Name a character** ("What is Agan holding?") and the answer is about that one, read from that character's own data, Lich and map included.
- **Select a card** and questions that name no one are about that character, the same way the Overview's input bar aims at it. Click empty space to go back to everyone.
- **Otherwise it is about everyone.** "Is anyone hurt?", "Who is free to act?", "Where is everyone?" are answered from every character's state side by side, and Lichborne works out the comparing itself (who is hurt, who is in roundtime, who is in the same room).
- A question that only makes sense for one character, like the nearest bank or what to hunt, asks you to name one.
- In **Pick a question**, choose **Everyone** or a name first, then the question.
- A button under an answer goes to the character the answer was about: a command to type lands in the Overview's input bar, aimed at that character.

The quiet line under each answer says who it was about. GemStone characters are left out for now.

**The light at the bottom left** shows whether your model is ready: **green** when it is loaded in memory and will answer at once, **yellow** while it is loading, **red** when it is not loaded (your next question loads it first, which takes a little while) or when Ollama is not running. With a Claude key there is nothing to load, so it is green whenever the key is set up. Turn on **Keep the model loaded** in **Settings → AI** if you want it to stay green.

**Finding a place.** Ask where something is ("Where is the Barbarian guild?", "Where can I repair my armor?") and Sage names the nearest one first, by Lich's own routes from the room you are in, then the others. Each room is listed once, with its walk command.

**What to hunt.** Ask "What should I hunt next?" and Sage compares your weapon and defence ranks with the rank range dr-scripts lists for each hunting ground. It names the best fits, says which of your skills each one suits, passes on any note about the place ("Estate Holder Only"), and gives each ground its own walk command (`;go2` to the first room dr-scripts lists for it) with a Walk button for each. "What should I hunt at 400 ranks?" lists the grounds whose range holds that number the same way. "Can I hunt lava drakes?" and "Am I too strong for lava drakes?" are answered the same way. Through Lich it uses your whole skill list; without Lich it uses the skills your Experience window is showing, so type `EXP ALL` first. The ranges are a guide to where your skills still learn, not a promise that a fight is safe.

**What dr-scripts knows.** dr-scripts (the script collection most Lich players use) keeps data files in Lich's `scripts/data` folder, and Sage looks things up in them. The files only have to be on this computer; walk commands and your full skill list still need a character connected through Lich.

- **Your town**: its coin, the money exchange and its fee, and every service with its room.
- **Healing**: the herb for each wounded or scarred part, and the nearest shop that sells it.
- **Script settings**: what a dr-scripts setting does when you ask by its name (`safe_room`), or which settings a script reads.
- **Recipes**: what an item takes to craft, the chapter of the craft book it is in, and where its parts are sold. Ask by the item: "What do I need to make a broadsword?"
- **Spells and abilities**: guild, skill, mana type, spellbook, and whether it is cyclic or a ritual.
- **Your ranks against the lists**: what your Thievery lets you steal, which anatomy charts your Scholarship reaches, and what a Moon Mage of your circle can observe.
- **Immortals**: an Immortal's aspect and the favor altars to it, nearest first.
- **The box in front of you**: which kind of trap the game just described, and how hard it said the lock is.

These files hold what scripts need, so they don't say everything. A spell's entry has its guild and skill, not what the spell does; Sage says so and offers the wiki. Some entries can be out of date. The files are read each time you ask, so after a dr-scripts update the next answer has the new data, with no restart. An answer that is already a list appears at once: it is shown as read, without asking the model. Under Lichborne help, the picked question about dr-scripts data files lists every file and what is taken from it.

**Good to know.**

- **Enter** asks; **Shift+Enter** starts a new line. The **up arrow** in an empty box brings back your earlier questions.
- A question you were typing is still there when you close the popup and come back.
- Scroll up to read and a **Latest** button appears; it reads **New below** when more has been written since.
- You can ask, close the popup and keep playing. The app-bar icon shows a **ring** while Sage is answering and a **dot** when an answer is waiting.
- **Ask again** appears under an answer you stopped, or one the guide gave because the model couldn't be reached.
- Point at an answer to get its **copy** button. Point at its time for the date.

**Without a model.** If AI is on but no model is ready, a picked question shows the data it read, as it is, and free chat answers with the matching parts of this guide. The footer says so and shows **Set up…**, which opens Settings → AI. The light there is green when your model is loaded, yellow while it loads, and red when it isn't loaded or Ollama isn't running. If AI is off, Sage isn't there at all.

**Slash commands:** `/ai` (status) · `/ai on` / `/ai off` · `/ai key` (where to set AI up) · `/ai catchup [window]` · `/ai stop` · `/sage` (open or close) · `/sage ask <question>` · `/sage clear` · `/sage mode pick` / `/sage mode chat`.
