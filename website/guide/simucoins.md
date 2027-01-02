# Free SimuCoins, claimed for you

Simutronics gives subscribers **free SimuCoins every month — but only if you claim them.** Lichborne can watch for them.

- **Turn it on per account**: **Settings → SimuCoins**, and flip the switch next to the account. Everything about setup lives there — which accounts are watched, Auto-claim, and each account's current status. (Only accounts whose password you've saved can be watched; there's nothing else to sign in with.)
- **When coins are waiting** the **coin** in the top bar lights up as **polished gold with a shine sweeping across it**, showing the count — click it, then **Collect available coins** to take them from every watched account at once. Prefer hands-off? Tick **Auto-claim** for that account and Lichborne claims them the next time it checks. (Epilepsy-safe mode keeps the gold and drops the shimmer.)
- **When there's nothing to claim** the coin sits **dull and quiet**, and the popover shows the store's own countdown to your next allotment.
- **By keyboard**: `/simucoin` (status), `/simucoin check`, `/simucoin claim` — or just `/sc`.
- **Checked once when you start the client**, plus whenever you press *Check now*. There's no background polling.

**What it does with your password:** nothing at all until you enable it for an account — and **Settings → SimuCoins** spells out exactly what will happen, right above the switch that does it. Once enabled, Lichborne signs in to **store.play.net** (Simutronics' own store) over HTTPS using the account password you already saved in Lichborne, reads your balance, claims if you asked it to, and signs out. Nothing goes anywhere else, and no store data is written to disk. You can turn any account back off in the same place. *(Thanks to Thires, whose [Genie SimuCoins plugin](https://github.com/Thires/SimuCoins) showed how this works.)*
