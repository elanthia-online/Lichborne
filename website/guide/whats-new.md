# What's New in the Latest Version

**v2.0.0**

- **AI on your own computer.** AI can now run on a model installed in [Ollama](https://ollama.com) on your computer (Windows, macOS or Linux): free, and nothing you play is sent anywhere. Pick it in **Settings → AI**. A Claude API key still works if you prefer one. See [Setting AI up](ai.md#setting-ai-up).
- **Sage, a helper you can ask.** Click the chat icon in the app bar (or type `/sage`) and ask in plain words: how something in Lichborne works, what is going on with your character, where the nearest bank is, what's on F5, why a highlight didn't fire. It opens on **Pick a question** (topics, then questions, each read from exactly the data it needs), with **Free chat** one click away. It answers from the guide, your character, Lich, the map data and your own rules, and its answers come with buttons you can act on. For DragonRealms characters for now. See [Sage](ai.md#sage).
- **Sage in the Overview answers about all your characters.** "Is anyone hurt?" or "What is Agan holding?" from one place. See [Sage](ai.md#sage).
- **Sage reads your session log.** "What am I doing?" looks at the last 5 minutes, newest first; "What have I done in the last hour?" shows exact counts (deaths, ranks gained, hits taken, who spoke).
- **gemma3:4b is the recommended model.** It is what Lichborne is built and tested with, and Settings → AI shows the one command that gets it. See [Setting AI up](ai.md#setting-ai-up).
- **Everything Sage can read is listed** in the [AI data catalog](../pages/ai-data-catalog.md), generated from the code.
- **Sage builds rules and finds places.** Ask for a trigger that posts to Discord and it picks the Webhook action and opens the editor on it. Ask what to hunt and each hunting ground comes with its own walk command. Ask where something is and the nearest one is named first.
- **Sage knows what dr-scripts knows.** With Lich's dr-scripts on this computer, Sage looks things up in their data files: what heals your wounds and where the herb is sold, what a recipe takes, what a script setting does, your town's coin and services, what your ranks let you steal or study. See [Sage](ai.md#sage).
- **`/trigger new "text" action=webhook`** opens the trigger editor on a new trigger with any action already chosen. And a value only one option has can be typed alone: `/highlight add "dove" regex`.
- **Catch Me Up works on a local model.** A long window is read in parts and then written up. See [Catch Me Up](ai.md#catch-me-up).
- **Keep the model loaded** (optional, off by default) makes a local model answer sooner; Sage and Catch Me Up say when a model is loading. See [Setting AI up](ai.md#setting-ai-up).
- **`/guide [topic]`** opens this guide in your browser at the section you name.
- **The game's own menus on clicked names** (GemStone IV today): clicking a name also lists what the game lets you do with that exact thing. **Settings → Behavior**, or `/gamemenus`.
- **Linux: a `.deb` and an `.rpm`** beside the AppImage. See [Install](getting-started.md#1-install).

Earlier versions are on the [releases page](https://github.com/elanthia-online/Lichborne/releases).
