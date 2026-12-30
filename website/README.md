# The website

[lichborne.elanthia.online](https://lichborne.elanthia.online/) is built from this folder. A push to `main` that changes it publishes it ([website.yml](../.github/workflows/website.yml)); a pull request only builds it.

```bash
npm run site:serve    # from the repo root, then open http://127.0.0.1:8080
```

| Path | What's in it |
|---|---|
| `guide/` | The user guide, one file per page. `pages.json` sets the order, the side list and each page's title |
| `pages/` | Download, credits, AI privacy, and the AI data catalog (generated: run `node tools/gen-ai-datacatalog.mjs`) |
| `templates.mjs` | The front page, and the HTML round every page |
| `public/` | Styles, script and pictures, copied as they are |
| `build.mjs` | Turns all of it into `dist/` |
| `screenshots/` | Takes the screenshots |

## Editing the guide

**The app uses these files too.** Sage answers from the guide, and `/guide maps` opens it at a heading, so:

- Link to another page by its file: `[Maps](maps.md)`, `[Moons](experiences.md#moons)`. The build turns these into addresses and fails if one leads nowhere.
- A page's first line is its name in the app. A different name for the side list goes in `pages.json`.
- If you rename a heading or a page, fix its link in [docs/Lichborne-User-Guide.md](../docs/Lichborne-User-Guide.md). Lichborne 2.0.0 opens that file, and `npm test` fails if a link in it is dead.
- The site follows `main`, so a change about an unreleased feature goes live when it merges, before the release.

## Screenshots

They are the real app, attached to a made-up game (`screenshots/demo-game.mjs`). Retake them after the interface changes:

```bash
npm run build
npm run site:shots                     # all of them
npm run site:shots -- hero overview    # only these
```

This needs a display and ImageMagick (`convert`). On a server or in WSL, put `xvfb-run -a -s "-screen 0 3000x2000x24"` in front. The map shot downloads the maps. The time of day in Moons and the Living Tableau follows the clock.

Never paste a real log into the demo: logs hold other players' names.
