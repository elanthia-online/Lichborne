# Coming from another client

Switching from **Genie**, **Frostbite**, or **Wrayth**? The **import wizard** brings your setup with you. Open it from **Automations → ⋯ → "Import from another client…"** (the ⋯ sits beside the ✕), pick your old client, and point it at that client's config files.

**What maps to what:**

| From your old client | Becomes in Lichborne |
|---|---|
| Text **highlights** (with their colors) | [Highlights](automations.md) |
| Your **name list** | [Contacts](contacts.md) — each name-color becomes a reusable **template** you can rename ("Friends," "Enemies") so recoloring a whole group is one edit |
| **Macros** / key bindings | [Macros](automations.md) (all of Wrayth's macro sets, not just the default one) |
| **Aliases** *(Genie)* | [Aliases](automations.md) |
| **Triggers** *(Genie)* | [Triggers](automations.md) |
| **Gags / ignores** | [Mutes](mutes.md) (hide lines) |
| **Substitutions** | [Substitutes](mutes.md) (rewrite text) |
| **Color presets** | a ready-made custom **theme** |

**Which files to point it at:**

- **Genie** — the `.cfg` files (`highlights.cfg`, `names.cfg`, `macros.cfg`, `aliases.cfg`, `triggers.cfg`, `presets.cfg`, `gags.cfg`, `substitutes.cfg`).
- **Frostbite** — the `.ini` files (`highlights.ini`, `macros.ini`, `ignores.ini`, `substitutes.ini`, `general.ini`).
- **Wrayth** — your Wrayth XML export.

**The workflow:** a **preview screen** shows exactly what will import — with real color **swatches** — so there are no surprises. Anything that really belongs in Lich (like variables) is **counted and flagged** rather than imported. Choose **Append** (add alongside what you have, skipping duplicates) or **Replace** (swap in the imported set), and you're done. You can re-run it any time.

*(Moving a setup between two **Lichborne** characters instead? That's [Transfer](transfer.md), on its own page — not this wizard.)*
