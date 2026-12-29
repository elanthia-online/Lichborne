## v2.0.0

### AI on your own computer

- **AI can now run on your own computer, free, with nothing sent anywhere.** Works on Windows, macOS and Linux. Install [Ollama](https://ollama.com/download), pull a model (`ollama pull gemma3:4b` is the one we recommend and test with, about 3.3 GB), and pick **Ollama on this computer** in **Settings → AI**. Lichborne lists the models you have installed, and **Test** shows that it works and how fast. Lichborne only ever talks to Ollama on this computer.
- **It tells you when the model is loading.** A model has to load into memory before its first answer, which can take several seconds. Sage and Catch Me Up now say "Loading the model…" for that stretch.
- **No Ollama yet? It tells you what to do.** Settings → AI says when Ollama isn't found and shows the download link and the model command; Sage's footer shows **Set up…**, which opens that page. Nothing waits or hangs while it's missing.
- **Keep the model loaded (optional, off by default).** Ollama normally unloads a model after about five idle minutes, so the next question waits for it again. Turn on **Settings → AI → Keep the model loaded** and Lichborne asks Ollama to keep it for 30 minutes after each use, and loads it when you click into Sage, so answers start sooner. A loaded model holds several GB of memory, which is why it's your choice.
- **Lichborne gives the memory back.** When you turn AI off, pick another model, or close Lichborne, it unloads the model it loaded.
- **Steadier answers.** Sage now asks the model for less randomness, so asking the same thing twice gives the same answer. Catch Me Up's recap keeps its usual voice.
- **A Claude API key still works** if you'd rather use one. If you already have a key saved, nothing changes for you.
- **AI is still off until you turn it on**, and it still never sends a command to the game.

### Sage, a helper you can ask

- **Pick a question, or type your own.** Sage now opens on **What do you want to know?**: choose a topic (My character, Skills, Hunting, Here and now, Find a place, People, My setup, Lichborne help), then a question. Each one knows exactly which data it needs, so nothing is guessed, and its button says where the answer is read from (Lich, the game, dr-scripts, Lichborne). **Free chat** is one click away for anything else; `/sage mode pick` or `/sage mode chat` sets which you start in. The first time you open Free chat, a short note says its answers are only as good as the AI model you run.
- **Ask Sage in plain words.** Click the chat icon in the app bar (or type `/sage`) and ask how something in Lichborne works, what is going on with your character, or where something is. `/sage ask <question>` asks from the command bar. DragonRealms characters only for now.
- **It answers from what Lichborne actually has**, gathered for each question:
  - the User Guide and every slash command;
  - your character right now: room, vitals, hands, spells, injuries, recent game text;
  - through Lich, your whole skill list, your character sheet, known spells and bank balances;
  - the map data: shops, services, hunting grounds, forage and crafting rooms. The nearest one is named first and said to be the nearest, and each room is listed once;
  - **what to hunt**: ask "What should I hunt next?" and Sage holds your weapon and defence ranks against the rank range dr-scripts gives each hunting ground, then names the best fits, each with its own walk command and Walk button. "What should I hunt at 400 ranks?" works the same way. "Can I hunt lava drakes?" and "Am I too strong for lava drakes?" work the same way;
  - your own rules: "what's on F5?", "why didn't my highlight fire?";
  - **what a character is doing**: "What is Sekmeht doing?" or "Is Agan idle?" gets the command it is on, what the game answered, the ones before it, and which Lich script is playing it. It reads the last 5 minutes of your session log, so it isn't limited to what is still on screen.
- **In the Overview, ask about any of your characters.** There the Sage button opens one conversation about all your DragonRealms characters: "Is anyone hurt?", "Who is free to act?", "What is Agan holding?". Name a character or select its card to ask about that one; otherwise the answer covers everyone, side by side. In Session view each character still has its own Sage.
- **Sage reads your session log.** "What have I done in the last hour?" (or the last day) shows exact counts: deaths, ranks gained, hits taken, work orders, bank changes, who spoke. "Am I hurt?" adds what hit you, and "Who has been talking near me?" lists who spoke. Questions about what is happening read the last 5 minutes of the log, so they aren't limited to what is on screen.
- **More questions to pick.** A new **Train and craft** topic (climbing, swimming, forges, the crafting societies), more places (locksmith, tannery, healing herbs), "How are my other characters doing?", "Which rules fire most, and which never fire?", "Catch me up on what I missed", and nine more help questions, including "What slash commands are there?" and "What is new in this version?".
- **Sage knows what dr-scripts knows.** With Lich's dr-scripts on your computer, Sage looks things up in their data files and joins them with your character:
  - **what heals you**: the herb for each of your wounds and scars, and the nearest shop that sells it, with a Walk button;
  - **your town**: its coin, the money exchange and its fee, and every service with its room;
  - **recipes**: "What do I need to make a broadsword?" gives the material, the parts, the chapter of the craft book, and where the parts are sold;
  - **script settings**: "What does safe_room do?" answers from dr-scripts' own help, and "What settings do my running scripts read?" lists them;
  - **your ranks against the lists**: what your Thievery lets you steal, which anatomy charts your Scholarship reaches, what a Moon Mage of your circle can observe;
  - **spells, Immortals and traps**: a spell's guild, skill and spellbook; an Immortal's aspect and altars; which kind of trap the game just described.

  Only the entries your question names are looked up, and the files are read each time you ask, so a dr-scripts update shows in the next answer. Where the data stops (it doesn't say what a spell does), Sage says so and offers the wiki. "Which dr-scripts data files does Sage read?" lists all 32 files and what is taken from each.
- **Lists are shown as read.** When the answer is already a list (which rule groups are on, the slash commands, counts from your session log, who has been talking near you), Sage shows it at once exactly as Lichborne read it, and the model isn't asked.
- **"Catch me up" in Sage hands you the command.** Sage can't see your whole log, so asking it for a recap shows the Catch Me Up buttons (30 minutes, 2 hours, a day) and never an invented summary.
- **A light that tells you if the model is ready.** Bottom left of Sage: green when your model is loaded, yellow while it loads, red when it isn't loaded or Ollama isn't running.
- **Ask it to build a rule.** "Build me a trigger for "the dove" and send it to Discord" gets the Webhook action and a button that opens the trigger editor with it already chosen. Sage knows every trigger action (command, echo, toast, notify, sound, flash, beep, log, webhook, variable) and every `$variable` a trigger, macro or alias can use.
- **Its commands are checked.** Every Lichborne command in an answer goes through the real command reader: `regex` is shown as `mode=regex`, and one that won't run is marked and gets no button.
- **Answers you can act on.** A command in an answer has a button. One that only opens or shows something runs on the click; anything else, including every game command and Lich script, is typed into your command bar for you to send. Under an answer you get buttons made from the data itself: **Walk to** a place, open the **Guide** section, list a command's forms, or look it up on the wiki.
- **It shows its work.** **Sources** under each answer says what Sage was given, and **Show what Sage was given** shows the exact text. A command Lichborne doesn't have, or a room number Sage was never given, is marked with a warning and gets no button.
- **It sends only what the question is about.** Ask what you are holding and the model gets your hands, not your whole character; ask how to make a highlight and it gets none of your character at all. A small model answers much better from a few lines than from a page.
- **It writes rule commands itself.** Ask for a highlight, mute or trigger and name every part ("Make a highlight for "lava drake" in red with a shimmer effect") and Lichborne writes the command, checks it, and shows it with a button. No model is involved, so it is right every time. Those answers are tagged **Answered by Lichborne**.
- **It says when it doesn't know.** Ask what a creature is weak to or what a spell does and Sage tells you Lichborne doesn't hold game lore, with a button that looks it up on the wiki.
- **Free chat got much better on a small model.** On our 103 test questions gemma3:4b went from 78 right to between 95 and 99.
- **It sorts your question first.** A question about Lichborne gets the guide; a question about your character or what just happened gets the game's own facts and no guide text; Lich is only asked when it holds the answer. Prompts are about half the size they were, which leaves a small model more room to get it right.
- **It knows the fight and the client.** Which creature is on you and at what range, what you have held until roundtime ends, which effect will wear off first, which skills are mind locked, how you are connected, and what version of Lichborne you are running.
- **It keeps the thread.** "And Evasion?" or "how do I get there?" is understood as a follow-up.
- **No model? It still helps.** With AI on but no model ready, a picked question shows its data as it is, and free chat shows you the matching parts of the guide.
- **Place it where you like.** The app-bar icon opens a popup; Sage is also a Lichborne Experience you can float or dock in a panel. Each character has its own conversation, kept between sessions. **New question** (or **New chat** in free chat), beside the two ways to ask, starts over.
- **Small comforts.**
  - A half-typed question is still there when you close the popup and open it again.
  - The **up arrow** in an empty box brings back your earlier questions.
  - Scroll up to read and a **Latest** button takes you back down; it says when more has been written.
  - A conversation kept overnight marks where each day starts.
  - The app-bar icon shows a ring while Sage is answering and a dot when an answer is waiting for you.
  - **Ask again** appears under an answer you stopped, or one the guide had to give because the model couldn't be reached.

### The game's own menus on clicked names

- **Click a name in GemStone IV and see everything the game lets you do with it.** Under Lichborne's own items (Look, Get, contacts, the wiki) the menu now lists the game's verbs for that exact creature, item or person, the same list Wrayth shows: inspect, read, wave, give, your combat maneuvers, roleplay verbs and so on, grouped when there are many. The first click may take a moment longer while Lichborne fetches the game's verb list; after that it's kept on your computer.
- **DragonRealms is ready for it.** Nothing changes there today: Lichborne sends nothing extra and the menus are the same. When the DragonRealms server starts offering menus, they appear by themselves. To try early, type `/gamemenus on` and click a name.
- **Settings → Behavior → Game menus on clicked names** (or `/gamemenus auto`, `on`, `off`) controls it for all characters.
- Built by **Horibu**. It has been checked against logged GemStone sessions, not yet on a live server, so tell us what you see.

### Catch Me Up

- **Works on a local model.** A long window is read in parts and then written up, so it fits a model running on your computer. The header says which model wrote it.
- **Recaps finish their last sentence.** A 30-minute recap could stop mid-sentence at its length limit. Recaps are now asked for a length and given more room, and one that still runs out ends at a whole sentence and says so.
- The recap now lands as the last thing in the window with a `>` under it, and it goes to the **lbAI** window when that one is showing.

### Settings

- **Shorter, with an (i) for the details.** Each setting now has one short line under it. Point at the small **(i)** beside its name (or Tab to it) to read the full explanation.
- **Response voice** now says it is for Catch Me Up only.
- **A simpler Layout Manager.** Shorter text with the same (i) for details, adding a window is one row of buttons, and each docked panel slot is a single checkbox.

### Commands

- **`/guide [topic]`** opens the User Guide in your browser at the section you name, such as `/guide maps`.
- **`/sage`**, **`/sage ask <question>`**, **`/sage clear`**.
- **`/trigger new "text" action=webhook`** opens the trigger editor on a new trigger with the action you name already chosen. Nothing is saved until you click Save.
- **Shorter options.** A value only one option has can be typed alone: `/highlight add "dove" regex` is the same as `mode=regex`.

### Linux

- **Install Lichborne like any other app.** Besides the AppImage there is now a `.deb` (Ubuntu, Debian, Mint) and an `.rpm` (Fedora). Either one puts Lichborne in your applications menu and updates from inside the app. Built by **Horibu**. These two are new and have not been through a full install, update and uninstall on a real system yet, so tell us how it goes.

### Fixes

- **Epilepsy safe mode now stops the map's room effects.** With Map animations on, the glints, ripples and heartbeats on the Graph map kept moving. They hold still now.
- **The roundtime queue only holds what the game refuses.** With **Hold commands refused during roundtime** on, Lichborne used to hold anything you typed during roundtime, so `exp` or `look` waited for nothing (and was turned away if a command was already waiting). Now every command is sent, and only one the game answers with "...wait N seconds." is held and sent again when your roundtime ends. If a script's command beats yours at the end of the roundtime, yours waits for the next opening. Thanks to Qij.

### Under the hood

- **Electron 45.8.2** (Chromium 156.0.8078.159), with its upstream browser fixes, and routine updates to the build tools.
- **Lichborne has its first automated unit tests**, run on every change and before every release. Built by **Horibu**.

### Saved passwords

- **Saved passwords and AI keys moved to the newer system storage calls**, ahead of the Electron release that removes the old ones. Nothing to do: what you already saved still works, and it is still encrypted by your operating system. On Linux with no keyring, a password is still not saved (and the wizard still says so) instead of being stored where anyone could read it. Built by **Horibu**.

### Privacy

- The [AI data catalog](https://github.com/elanthia-online/Lichborne/blob/main/docs/Lichborne-AI-Datacatalog.md) lists every piece of data Sage can read and every question that reads it, generated from the code so it can be audited.
- The [AI notice](https://github.com/elanthia-online/Lichborne/blob/main/AINOTICE.md) lists everything Sage and Catch Me Up may read, and when. With Ollama none of it leaves your computer.
