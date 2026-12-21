// professions — GemStone IV's professions, shared by Edit Profile and Contacts
// (moved here from CharacterNotesEditor in v1.3.2 so the two can't drift).
//
// GemStone IV's professions (DESIGN §56.7.2). Savant is listed on the
// GemStone wiki but marked not yet implemented (checked 2026-12-20), so it's
// left out. A GS4 profile keeps them in the
// same `guild` field, and its level in `circle`; only the list and the labels
// change. Alphabetical by label, like GUILDS.
export const GS4_PROFESSIONS: { key: string; label: string }[] = [
  { key: 'bard',     label: 'Bard'     },
  { key: 'cleric',   label: 'Cleric'   },
  { key: 'empath',   label: 'Empath'   },
  { key: 'monk',     label: 'Monk'     },
  { key: 'paladin',  label: 'Paladin'  },
  { key: 'ranger',   label: 'Ranger'   },
  { key: 'rogue',    label: 'Rogue'    },
  { key: 'sorcerer', label: 'Sorcerer' },
  { key: 'warrior',  label: 'Warrior'  },
  { key: 'wizard',   label: 'Wizard'   },
]

/** The labels alone, for a select of contacts' professions. */
export const GS4_PROFESSION_LABELS: string[] = GS4_PROFESSIONS.map(p => p.label)
