# The game stream: rich or legacy

DragonRealms has two versions of its game stream: the **legacy** one every client has always read, and a newer **rich** one, made for the Saga client. Lich 5.23.0 takes the rich one from the game. Lichborne reads both, and with Lich 5.23.0 or later it asks Lich to pass the rich one through.

**What the rich stream adds:**
- **Clickable names.** Click a creature, an item or a player in game text (main window, stream panels, the Room panel) for a small menu: **Look** and **Face** for creatures, **Look** and **Get** for items, and for players **View contact card** (or **Add as a contact**) and **Profile *Name*** first, then **Say to…**, **Whisper to…** and **Look** (plus **Touch** for empaths). Edit and delete a contact from their card. On the rich stream a contact's name opens this menu too; on the older stream it opens the contact card, as before. Each one targets exactly what you clicked, even with several identical creatures in the room. Right-click a name for the same items above the usual text menu. Names stay their usual colour; a dotted underline appears on hover.
- **Creatures matched by the game's own id**, so the Living Tableau and the Room panel always know which creature is dead, asleep or engaged.
- **Creature names in bold** in combat and action lines.
- **Room descriptions follow your `FLAG DESCRIPTION` setting**, handled by Lichborne.

Room views, the compass, click-to-walk, the maps, your highlights, mutes, substitutes and triggers all work the same on either stream.

**Choosing it:** **Lich Setup → Game stream** (the ⚙ on the launcher, or **Settings → Lich Setup → Open Lich Setup…**):
- **Rich (Saga) stream (default)**: on whenever your Lich is 5.23.0 or later; an older Lich keeps the legacy stream. The line under the setting says whether yours supports it.
- **Legacy stream**: the older stream, as before v0.21.0. Pick this if you want to switch back.
- **Rich (Saga) always**: also for an attach to a Lich on another machine, which Lichborne can't check. On an older Lich the game answers the request once as an unknown command.

A change applies from your next connect, a manual **Reconnect**, or the next time an attached session re-attaches by itself. **`/richstream`** shows the setting and which stream your current session is getting; `/richstream auto|on|off|default` changes it. Direct connections (no Lich) always use the legacy stream for now.
