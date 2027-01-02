# Lichborne

A game client for DragonRealms and GemStone IV: Electron, React and TypeScript, for Windows, macOS and Linux.

[![Latest release](https://img.shields.io/github/v/release/elanthia-online/Lichborne?label=download&color=2ea043)](https://github.com/elanthia-online/Lichborne/releases/latest)
[![CI](https://github.com/elanthia-online/Lichborne/actions/workflows/ci.yml/badge.svg)](https://github.com/elanthia-online/Lichborne/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-lightgrey)](LICENSE)
[![Discord](https://img.shields.io/badge/Discord-join%20for%20help-5865F2?logo=discord&logoColor=white)](https://discord.gg/ZDkXCeR72J)

> [!NOTE]
> **Here to play?** Go to **[lichborne.elanthia.online](https://lichborne.elanthia.online/)** for [downloads](https://lichborne.elanthia.online/download/) and the [user guide](https://lichborne.elanthia.online/guide/). The rest of this page is for people working on the code.

[![Lichborne playing DragonRealms](website/public/img/shots/hero-small.webp)](https://lichborne.elanthia.online/)

Lichborne is a display and configuration layer over [Lich](https://github.com/elanthia-online/lich-5), not a replacement for it: Lich owns scripting, and Lichborne owns how the game looks and is set up. Everything also has to work, or step down gracefully, on a direct connection without Lich.

## Run it from source

You need Node 24 or newer.

```bash
npm install
npm start
```

| Command | What it does |
|---|---|
| `npm start` | Build everything and launch the app |
| `npm run build` | Build only (`build:main` with esbuild, `build:renderer` with Vite) |
| `npm run dev:renderer` | Vite dev server for the renderer |
| `npm test` | Unit tests (Vitest) |
| `npx tsc --noEmit` | Type-check the renderer; add `-p tsconfig.main.json` for main, `-p tsconfig.test.json` for the tests |
| `npm run check:lock` | Check that CI's `npm ci` will accept the lockfile |
| `npm run site:serve` | Build the website and serve it at http://127.0.0.1:8080 |

Before you open a pull request, both builds, all three type-checks and `npm test` should pass. CI runs them on Windows and Ubuntu.

A build run from source keeps its profiles in `profiles/` in this folder. Settings and saved passwords are shared with an installed Lichborne.

## Where things are

| Path | What's in it |
|---|---|
| `src/main/` | The main process: connections, the game stream parser, Lich, files |
| `src/renderer/` | The React interface. It talks to main only through `window.api` |
| `src/shared/` | Types and logic both sides use |
| `test/` | Unit tests |
| `website/` | The players' website and user guide. The app also reads the guide: Sage answers from it and `/guide` opens it |
| `tools/`, `build/` | Generators and packaging files |

Every source file starts with a short comment on what it owns and what not to break.

## Documentation

| File | For |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Conventions, pitfalls, and the checks before a merge. Read this first |
| [docs/DESIGN.md](docs/DESIGN.md) | How each part works, and why |
| [docs/Knowledge.md](docs/Knowledge.md) | Verified facts about Lich and the games' protocols |
| [docs/BUGS.md](docs/BUGS.md) | Bugs, causes and fixes |
| [docs/Tracker.md](docs/Tracker.md) | What went into each version |
| [website/README.md](website/README.md) | Editing the website and retaking its screenshots |

## Releases

Releases are built by the manual **Release** workflow, which runs the tests, builds for all three systems and leaves a draft to publish. **Test build** makes installers from any branch without releasing. The details are in [CLAUDE.md](CLAUDE.md#commands) and [DESIGN.md](docs/DESIGN.md).

## Help and contact

Questions are welcome on [Discord](https://discord.gg/ZDkXCeR72J). Report bugs in [Issues](https://github.com/elanthia-online/Lichborne/issues).

## License

[BSD 3-Clause](LICENSE), the same as Lich. Copyright © 2026 Sekmeht and Binu. [Everyone who helped](https://lichborne.elanthia.online/credits/).

DragonRealms, GemStone IV and Wrayth are trademarks of Simutronics Corp. Lichborne is an independent community project, not affiliated with or endorsed by Simutronics.
