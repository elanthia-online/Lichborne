## v1.2.0

### One map called Graph

The map bar is now just **Lich Map** and **Graph**. The **Genie Maps** and **Da'Maps** buttons are gone because Graph does what both did. If you used either, your character opens Graph.

- **Graph draws Da'Maps.** Once Damiza's maps are downloaded, Graph draws them: side maps are folded into their towns (the Crossing holds its temple, market plaza and pier), and the maps she has painted show their picture under the rooms. Turn **Paintings** off under ⚙ → Layers if you'd rather not have them. Floors work the way they did in Da'Maps: **Floor: Ground -1 +1**, a map opens on its ground floor, and switching floor keeps where you were looking. Prefer the Genie maps? Switch under ⚙ → Map data; the choice is per character.
- **Rooms stand out on a painted map.** On a floor Damiza has painted, each room gets a dark rim and a pale edge, so squares don't fade into the picture on light or dark themes. The painting is also tuned for your theme: brightened on a light one, and lifted and sharpened on a dark one so walls, roofs and brickwork are crisp instead of fading into the background. The sharpening is matched to your screen: full on a 1080p monitor, gentler on a 4K one, where the painting is drawn larger and full strength would outline every roof. The first time you open a painted floor that takes a few seconds.

- **Graph works without Lich.** With no Lich on your computer it's the hand-drawn map you had: it follows you, right-click walks you there step by step, and `#goto bank` still works. World and Find switch on once Lich's map is there.
- **Walk to any room.** Right-click a room Lich knows and Lich's `go2` takes you. Right-click a room it doesn't know and `go2` takes you to the nearest room it does, then Lichborne walks the last steps. It works from another map, and it keeps going if you close the Maps window. The idea is Damiza's, from Da'Maps.
- **"?" rooms.** A room that isn't matched to Lich's map now wears a dashed outline and a small "?", so you can see where Lich's knowledge stops.
- **A side panel for the room you click.** Left-click a room (or click the side panel button on the bar) and a panel opens beside the map. **Room** shows the room you clicked, or the one you're standing in: its name drawn the way your game window draws room names (your font, colours and highlights), its three numbers (**Lich**'s, the **Genie** room id and the **Game**'s; click one to copy it), a **Walk here** button, and its **Genie aliases**, which you can click to walk there. **Notes** is yours to type in. **Legend** explains the map. The tabs sit along the bottom, like every other Lichborne panel. It sits to the right of a wide map and under a narrow one, so it never covers the map. The quick hover card shows the same information as the panel, so you can see what's in a room without clicking it, and it no longer runs off the bottom of the map.
- **What's in a room, sorted.** The room card's long "Here" list is now one labelled row per kind: **Services** (banks, shops, healers, guild leaders, shrines), **Hunting** (with the ranks a ground suits), **Training** (in words: "Climb the oak tree (Athletics 30+)", "Attunement"), **Gathering**, **Forage** (from dr-scripts' forage list, which the community keeps up to date; counted, with **Show all** for the full list). Above them, **Lich tags** shows the room's own tags as Lich's mappers wrote them: the words `;go2` and dr-scripts know the room by, the way a Genie alias is the word Genie's `#goto` knows it by. Click a tag to `;go2` it: Lich walks you to the nearest room with that tag, which may be another one (even far away: go2 no longer stops to ask). **■** in the footer stops it. Genie aliases sit just under the Lich tags and look the same, as small chips, on the side panel and on the hover card. The line under the room name also says which maps you're looking at (Da'Maps or Genie Maps, whatever Graph settings' **Drawn from** is set to). Point at a row's name for where its entries come from. Every row comes from dr-scripts' data files, which the community keeps up to date; Lich's own room tags are listed as they are, under **Lich tags**.
- **More about each room, from dr-scripts' data.** A shop's card now has a **Sells** row: what it sells and the price it asks, in that province's coin. Crafting rooms have a **Crafting** row by craft ("Forging: anvil, grindstone", work orders with the NPC's name, where to buy supplies and tools). Art you can study is under Training ("Study the painting, statue… (Appraisal, Scholarship)"). Guild leaders show their name ("Barbarian guild leader: Stumara"), the town healer reads **Empath (healer)**, stat trainers read **Agility trainer**, and the side panel has the room's **Description**, folded until you open it.
- **Click anything on a room's card to find it everywhere.** Forage items, your finds, what a shop sells, services, hunting grounds, training and crafting places are links: click jadice flower and every room with it lights up, the forage AND every shop that sells it, and **Go** walks you to the nearest. The Find box also searches the maps' Genie aliases now (type "Mauriga" to find Mauriga's Botanicals), alongside Lich's room tags, which it already did.
- **Found and Places.** The side panel has two new tabs. **Found** lists every room of what you're looking for, by map (your map first, the nearest marked), each opening on the map with **Go ▸** beside it. Pick something in the Find box and the side panel opens on Found. **Places** lists every room you've written a note about, so your notes work as bookmarks.
- **■ for every walk.** When Lichborne hands a trip to Lich's go2 (right-click a room Lich knows, Find's Go, a Lich tag, Found and Places), the footer now says Lich is walking you there, with **■** to stop it, until you arrive.
- **Controls you can find.** The bar's three symbols are now drawn icons that say what they do: go to my room (and follow me), show the whole map, and the side panel. The map's **⚙** (layers, Update maps) is no longer faded into the corner.
- **A search box that looks like one.** The Find box at the bottom of the Graph map has a magnifier, a ✕ to clear what you typed, and a shorter hint.
- **Notes on any room.** Type what you want to remember about a room in the **Notes** tab. Your notes show on the room's card, are shared by all your characters, and travel with **Transfer** (Room Notes).
- **Forage notes.** What you forage in a room is remembered and listed on its card, as it was in Da'Maps; **Clear finds** is under the list in the side panel. Forage and your finds are bulleted lists, two columns where there's room, with **Show all** under them (thanks to Damiza for the feedback).
- **Indoors, Outdoors or Aboard ship.** A room's card says which, in an **Environment** row above its exits, as Da'Maps did. It's read from Lich's map, so a "?" room doesn't have one.
- **One bar in both views.** World now uses the same single row of controls as Zone: its **Elsewhere** list sits where the zone list goes, with ⊡ beside it, so the map gets its top strip back.
- **A legend that matches the map.** The legend (▤) names the maps being drawn and explains each layer you have switched on.
- **One Update button.** Point at the map, click the **⚙** in its corner, and **Update maps** downloads the newest Genie maps and Da'Maps in one go. The same list shows when each was last updated.

The settings rows are now called **Map animations** and **Map walking**.

On GemStone IV the map is the **Lich Map**, as before. Graph, with the Genie maps and Da'Maps it draws, stays DragonRealms-only: a GemStone IV character doesn't see its button, its settings rows or its map downloads, `#goto` says it's for DragonRealms, and moving a DragonRealms character's map settings onto a GemStone IV one with **Transfer** leaves them behind.

### The Lich Scripts panel listens to Lich

Lich 5.24 added a way to tell a front end whenever a script starts, stops, pauses or resumes. On Lich 5.24 or newer, the Lich Scripts panel now uses it, so it updates the moment something changes and its footer reads **live from Lich**.

It also means Lichborne no longer sends `;listall` behind your back every few seconds. Scripts that watch what you type (automap, for one) used to see those as if you'd typed them.

One difference to know: like `;list`, the panel now leaves out scripts that hide themselves, such as go2, lnet and log. Type `;listall` to see them, or `;kill go2` to stop a stuck walk. On an older Lich the panel works exactly as before.

If you changed Lich's command character from `;`, the panel's pause, resume and kill buttons now use yours (on Lich 5.24 or newer). They used to send `;` regardless, which reached the game as plain text.

### Maps: the right forge

Private forges reuse room numbers across towns, so standing in your town's private forge could put your map marker in another town's (Lich fixed the same thing in its own map in 5.24). The Lich Map and the Graph map now check the room's name before trusting its number.

### Under the hood

Lichborne now runs on Electron 45.5.0, which brings the latest security and stability fixes for the Chromium and Node it's built on. The scrollback, the database reader for Lich's variables and the build tools were updated to their newest fix releases too. Nothing should look or work differently.
