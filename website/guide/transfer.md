# Transfer a setup between your characters

Got one character configured just right and want your others to match? The **Transfer** button on the **launcher** does exactly that. It's one window with two tabs:

**Export** — pick **any** character (even one that's disconnected — it reads the saved setup, not the live session), tick the pieces you want to include, and Lichborne writes a portable **`.lb.yaml` bundle** into your `Exports\` folder.

**Import** — pick a bundle (from `Exports\`, or **Browse…** to anywhere), tick which pieces to apply, and tick **which of your characters** to apply them to — as many as you like at once.

**What you can transfer** (tick exactly what you want):

- **Display & Accessibility** — fonts, contrast, color-blind, large-print, epilepsy-safe
- **Panel Layout** + **Panel View Preferences** — your zones/windows, sizes, and per-panel view options
- **Theme** and **Named Colors**
- **Highlights · Triggers · Macros · Aliases · Mutes · Substitutes**
- **Groups & Modes**
- **Contacts** (and their templates)
- **Experiences** (your scene options)
- **Global Rules (All Characters)** — your whole-roster rules travel as their own category
- **Room Notes** — the notes you typed about rooms on the Graph map; importing adds them, and the newer note wins where both have one

**How the merge works:** choose **Append** (add alongside what the target already has, skipping duplicates — and listing any rule it skipped because the target already has a *different* rule with the same pattern) or **Replace** (overwrite that rule type on the target). Either way it's **non-destructive to identity** — a character's name, account, game, guild, favorites, and notes are *never* touched.

**When it takes effect:** connected characters update **live**; the rest pick it up the next time you open them.

*(This is the tool for moving a setup between your **Lichborne** characters. Coming from Genie/Frostbite/Wrayth instead? That's the [import wizard](import.md).)*
