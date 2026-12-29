## v1.3.3

### Hold commands during roundtime

- **Type during roundtime, and it goes when the roundtime ends.** Turn on **Settings → Behavior → Hold commands typed during roundtime** (or type `/queue on`). A command you type while in roundtime waits instead of the game telling you to wait: the game window shows `>command` and a line saying it was added to the queue (and which slot, like "1 of 3"), and a **Queued** chip on the command bar shows it until it goes. Press **Esc then Q** (or the chip's ✕) to drop it. Up to five can wait. Good for slipping in a tend or an appraise while a script runs. Off unless you turn it on. Thanks to **Qij** for the idea (hence the Q).

### The game's own menus on clicked names

- **Click a name in GemStone IV and see everything the game lets you do with it.** Under Lichborne's own items (Look, Get, contacts, the wiki) the menu now lists the game's verbs for that exact creature, item or person, the same list Wrayth shows: inspect, read, wave, give, your combat maneuvers, roleplay verbs and so on, grouped when there are many. The first click may take a moment longer while Lichborne fetches the game's verb list; after that it's kept on your computer.
- **DragonRealms is ready for it.** Nothing changes there today: Lichborne sends nothing extra and the menus are the same. When the DragonRealms server starts offering menus, they appear by themselves. To try early, type `/gamemenus on` and click a name.
- **Settings → Behavior → Game menus on clicked names** (or `/gamemenus auto`, `on`, `off`) controls it for all characters.

### Teams

- **Your saved teams are in File → Team Login.** They're listed at the top, and one click logs in everyone on the team who isn't on yet, in the team's order. **Edit** loads a team into the list below to change it. Thanks to **Qij**.
- **A team's tabs line up in team order.** After a team logs in (from Team Login or the launcher's Teams), its tabs are put in the team's order; your other tabs stay where they are. When the whole team is already on, the button says **Order tabs** and just does that. Also Qij's idea.

### Fixes

- **A direct connection notices a dropped network.** If your internet drops without the connection closing (a phone hotspot going away), a character connected directly (without Lich) used to stay "connected" until you disconnected it by hand. Lichborne now checks the connection every 30 seconds and shows the drop. Thanks to **Qij**.
- **Reconnect works on a character that still looks connected.** If your connection dies but Lichborne still shows the character as connected, right-click its tab (or Overview card) and choose **Reconnect**. It logs the character out and back in, in one step; before, you had to choose Disconnect first. The "no reply from the game" line now shows after 15 seconds of silence instead of 20, and points you there. Thanks to **Qij**.
- **The icon bar shows when you're stunned, even while bleeding.** Stunned used to share a spot with Bleeding, and Bleeding won, so a trap or a beating that stunned you and drew blood (nearly always both) only ever said Bleeding. Stunned now has its own spot next to it. Thanks to **Qij** for spotting it.
