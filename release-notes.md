## v1.3.2

### The game wikis and your contacts, for GemStone and DragonRealms

- **Look anything up.** Right-click a creature, an item, a person or any word, and choose **Look up on the GemStone IV Wiki** (or **on Elanthipedia** for a DragonRealms character). The best page opens in your browser. If there's no page by that exact name, Lichborne opens the closest one and tells you which, or opens the wiki's search. You can also type `/wiki` and what you're after, like `/wiki agresh bear`.
- **Contacts read their character page.** Many players keep a page on their wiki. Contacts now have **Race**, **Gender**, **Guild** (or Profession), **Instance** and **Status** dropdowns, and adding someone looks up their page and fills them in. You can set any of them yourself: a check fills a blank field, or one that still says what the wiki said last time, and never changes one you picked. **Circle** and **Notes** stay yours. The rest of the page (relatives, and on GemStone their hometown, culture, religion and the rest of their profile) shows in the Contacts window. **Check all** in Contacts (or `/contact wiki`) does your whole list at once.
- **Their PROFILE, too** (DragonRealms). Right-click a player and choose **Profile *Name***, or click **Profile** on a contact's card, and the game's reply fills in their spouse and their roleplay and PvP stances (and their race, guild and circle if they show them). Typing `profile Name` yourself works the same way.
- **Contact cards are easier to read.** One line for who they are ("Human Cleric · Circle 200"), with *Retired* or *Dead* only when that's so, then labelled rows: spouse and stances, last seen, encounters. The wiki link, **Profile** and **Edit contact** sit along the bottom. When you right-click a player, their contact card and Profile now come first; edit or delete a contact from its card.
- **GemStone contacts speak GemStone.** A GemStone character's contacts have a **Profession** (the ten professions) and a **Level**, not a DragonRealms guild and circle.

### Teams and tabs

- **Choose the order your team logs in.** In Team Login, drag an account by its ⠿ handle, or use the ↑ ↓ buttons, and each account shows its place in line. The login follows that order, and a team you save keeps it. Until now a team always went alphabetically by account. Thanks to **Qij** for asking.
- **Move your character tabs.** Drag a tab to a new spot, or right-click it and choose **Move tab left** or **Move tab right**. Ctrl+1–9, Ctrl+Tab and the Overview follow your order, and so does **Reconnect Last** next time.

### Map

- **A better Find on the Graph map.** A name found in many towns is one line now ("Gemshop · 17 towns"): pick it to light them all, or open it with ▸ to pick one town, with your map's first. Typing a town as well ("gemshop crossing") goes straight to that one. Results on the map you're on come first, the letters you typed are in bold, "wolf" finds wolves, "bank" finds the deposit and "healer" the empaths, and a typo like "jadise" shows jadice. With nothing typed, the box offers your recent finds.
- **Lighter with several characters on.** Find's search is shared by all your characters, a keystroke takes a fraction of the time it did, and a character whose map you can't see no longer works out the nearest room each time they stop.
- **Rooms Lich doesn't know get a description.** In the Graph map, a "?" room (one not matched to Lich's map) now shows its description in the side panel, taken from the map itself and marked "from Da'Maps" or "from Genie Maps". Thanks to **Damiza**, whose idea this was.
- **Switching floors on Damiza's maps no longer lands on an empty screen.** Changing floors still keeps your zoom and position, but if none of the new floor's rooms would be on screen, the map slides over to them. Also Damiza's idea.
- **The maps keep your room number when the game's room-number setting is off.** A room line without a number no longer erased the number the game had just sent, so the Lich Map matches you by number on every move.
- **The Lich Map's tooltip and "location unknown" text follow your font size** and Large Print, like the rest of the map.

### Injuries Doll

- **A Rakash in moonskin now looks like one.** The doll reads your coat from a LOOK at yourself ("a grey and white coat", "… with grey masking"). It used to miss it, so a Rakash who logged in already changed was drawn in human form. The fur, markings and face masking are all drawn in your own colours.
- **A werewolf, not a hamster.** The moonskin face is redrawn: pointed wolf's ears, a snout with a black nose, a snarl with fangs, an angry brow and shaggy cheek fur.
- **A little more polish on every figure:** laced boots, thumbs, a belted tunic that gathers and pleats, and a glint in the eyes of the races with larger eyes.

### Look and feel

- **Dialogs look more consistent.** Section and field labels share one look, readable on every theme; the connect and quit dialogs use the standard buttons; previews show your game text size on the game window's background; and Lich Setup marks a bad path with ✗ rather than a close ✕.
- **Menus work from the keyboard.** The Group and Mode pickers take focus, move with the arrow keys and give it back when closed; right-click submenus open with Enter or →, and ← goes back; the Lich Map search opens a result with Enter and moves through results with the arrow keys.
- **The ⚙ list on an Experience opens in full**, even from a one-row Spell Monitor strip, above or below its button, whichever has room.
- **A menu item no longer opens a window hidden behind another one.** It asks you to close the open window first.
- **Symbols like ⚙ ⚠ ♥ stay plain on a Mac** instead of turning into colour emoji.

### Fixes

- **Deleting files now retries when Windows refuses for a moment.** On some PCs (likely depending on antivirus), deleting a file occasionally fails with "EBADF: bad file descriptor". That made **Update maps** fail the first time, filled the log with errors when old session logs were compressed or pruned, and could leave a character you removed on the launcher. Lichborne now tries again, which works.
- **Reconnect Last and teams no longer skip a same-named character in the other game.** With DR Sekmeht online, a GemStone Sekmeht in your last session or team was treated as already on. Now each game's character counts on its own.
- **Saving a Lich profile in the Lich Dashboard checks it first.** A file with a YAML mistake isn't saved (you're told the line), and the save can no longer leave a half-written file if something goes wrong partway.
- **An alias that also sends your original input now shows and logs it**, like everything else you send.
- **The Overview's "idle" counts only the game's main-window text.** Chat channels such as thoughts and LNet no longer change it, whether or not you have a panel open for them.
- **An attached session keeps up with a game stream change.** After `/richstream` or Lich Setup, a session attached to a running Lich uses the new setting the next time it re-attaches by itself.
- **No more empty space under the Injuries Doll's wound list.** The list kept room for two rows of wounds even with one row, or none. It is now one row, growing to two when your wounds need it.
- **Transfer doesn't offer empty categories** ("Mutes 0" after deleting your last mute).
- **The Debug panel's raw XML** is sent in batches, so it costs less during a busy fight.
