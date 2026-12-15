<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="112" alt="VNGedi icon" />

# VNGedi

**A free, open-source save editor for visual novels** — top up your money, raise affection, unlock story flags,
save the file, and get back to the story.

[![Release](https://img.shields.io/github/v/release/lswqwsl/VNGedi?style=flat-square)](https://github.com/lswqwsl/VNGedi/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/lswqwsl/VNGedi/total?style=flat-square)](https://github.com/lswqwsl/VNGedi/releases)
[![License](https://img.shields.io/github/license/lswqwsl/VNGedi?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white)](#install)
[![Stars](https://img.shields.io/github/stars/lswqwsl/VNGedi?style=flat-square)](https://github.com/lswqwsl/VNGedi/stargazers)

[Download](#install) · [Features](#features) · [Supported engines](#supported-engines) · [Documentation](docs/USAGE.md) · [中文](README.md) · [Website](https://lswqwsl.github.io/VNGedi/)

</div>

---

VNGedi is a desktop save editor for visual novels. It opens Ren'Py, Naninovel, Unity (Easy Save / plain JSON)
and Twine/SugarCube saves, shows you the values by name, and writes your edits back without disturbing
anything you did not touch. It runs **entirely offline** — no uploads, no telemetry, no network calls.

> The application interface is currently in Simplified Chinese. The editor itself is engine-agnostic, so
> save files of any language work the same way.

![VNGedi's key-values page: money, affection and stats for every character, with the Chinese name next to each variable name](docs/screenshots/key-values.png)

## Features

- 🎯 **Key values at a glance** — the first page picks the values players actually want to change: money,
  affection per character, corruption/obedience, stats, day/chapter progress, arranged by *who + what*.
- ⭐ **Pin any variable** — found the value the editor did not recognize? Click **☆** in the Variables page and it
  stays on the Key-values page for every save of that game.
- 🧩 **Slot values** — a value stored as a list (`mc.stats.charisma = [3, 0]`) is shown as one row with one input
  per slot, labelled `[0]` `[1]`.
- 🖼 **Unlock galleries, CGs and achievements** — Ren'Py's `persistent` file can be opened directly. Search
  `unlocked`, select all, batch-set to `1`, save.
- 🔁 **Detects external changes** — if the game rewrote the save while you were playing, VNGedi notices on window
  focus and every 5 seconds; it auto-refreshes only when you have no unsaved edits, otherwise it asks.
- 🔍 **Search anything** — exact text, regex, numeric comparisons (`>1000`, `100..200`) and path patterns
  (`party.@gold`, `actors.**.@hp`). Compare two saves and search for values that *changed*.
- 🛡 **Hard to break a save** — automatic `.bak` and `.original.bak` backups, byte-for-byte preservation of
  everything you did not edit, `Ctrl+Z` / `Ctrl+Y` undo and redo.
- 📦 **Batch editing** — select hundreds of rows and assign one value to all of them.
- 🌗 **Polished details** — dark/light themes, drag & drop, keyboard shortcuts, Chinese UI, modern look.

## Supported engines

### Visual novels (primary support)

| Engine | Save files |
|---|---|
| **Ren'Py 7 / 8** | `1-1-LT1.save`, `auto-1-LT1.save`, `quick-1-LT1.save`… (zip saves; variables listed by name) |
| **Ren'Py persistent data** | `persistent` (gallery, CG and achievement unlock state) |
| **HTML visual novels (Twine / SugarCube 2)** | `<game>-<date>.save`, exported via in-game **Saves → Save to Disk** |
| **Naninovel (Unity)** | `GameSave001.json` / `.nson`, `GameQuickSave001`, `GameAutoSave001`, `GlobalSave` |
| **Unity Easy Save & plain JSON** | `SaveFile.es3` (including password-encrypted), `save.json`, `slot1.json`…; plain JSON under a custom extension is detected by content |

### Additional formats (inherited, being phased out)

| Engine | Save files |
|---|---|
| **RPG Maker MZ / MV** | `file1.rmmzsave`, `file1.rpgsave`… |
| **RPG Maker VX Ace / VX / XP** | `Save01.rvdata2`, `Save1.rvdata`, `Save1.rxdata` |
| **RPG Maker 2000 / 2003** | `Save01.lsd`… |
| **Wolf RPG Editor** (up to 3.279) | `SaveData01.sav`, `SaveData02.sav`… |

The **Advanced** page works with *any* format: browse and edit every value like a file tree, even for engines
that have no dedicated mapping yet.

## Install

Download the latest build from **[Releases](https://github.com/lswqwsl/VNGedi/releases/latest)**:

| File | What it is |
|---|---|
| `VNGedi_x.y.z_x64-setup.exe` | **Installer (recommended)** — creates a Start-menu entry and an uninstaller. |
| `VNGedi-x.y.z-portable.zip` | **Portable** — extract and run `VNGedi.exe`; nothing is written to the registry. |

- Requires **Windows 10 / 11 (64-bit)**. On Windows 10 you may need the
  [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (bundled with Windows 11).
- Builds are **not code-signed**. If SmartScreen shows "Unknown publisher", choose **More info → Run anyway**.
- Uninstall from **Settings → Apps → Installed apps → VNGedi**. Your save files are never touched.

## Quick start

1. **Open** — press `Ctrl+O` or drag a save file onto the window.
2. **Edit** — change values on the Key-values, Variables or Advanced page; edited cells are highlighted.
3. **Save** — press `Ctrl+S`.
4. **Load** the save in your game.

| Shortcut | Action |
|---|---|
| `Ctrl+O` | Open a save |
| `Ctrl+S` | Save changes |
| `Ctrl+R` | Reload from disk (discard edits) |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Enter` / `Shift+Enter` | Move to next / previous row in a table |

### Where are the save files?

| Engine | Location |
|---|---|
| Ren'Py | `game/saves/` and `%APPDATA%\RenPy\<game folder>\` |
| HTML / SugarCube | **Saves → Save to Disk** in the game |
| Naninovel | its `Saves` folder, under the game directory or `%APPDATA%` |
| Unity Easy Save | `%USERPROFILE%\AppData\LocalLow\<studio>\<game>` |
| RPG Maker | MZ: `save/`, MV: `www/save/`, others: the game's main folder |
| Wolf RPG | `Save/` in the game folder |

The full guide — per-engine caveats, backups, external-change handling and troubleshooting — is in
**[docs/USAGE.md](docs/USAGE.md)** (Chinese).

## Notes on safety

- **Offline**: nothing about you or your saves is collected, sent or uploaded.
- **No background network access**: the updater is disabled by default; links open in your browser only when clicked.
- **Automatic backups**: `xxx.save.bak` (the previous version) and `xxx.save.original.bak` (the version before
  the first VNGedi edit, never overwritten).
- **Lossless writes**: untouched bytes, JSON indentation, numeric spelling and Ren'Py rollback data are preserved.

## Development

Built with [Tauri 2](https://tauri.app/) (Rust), [React](https://react.dev/) and TypeScript.

```bash
# Prerequisites: Node.js 20.19+ (22 LTS recommended), Rust 1.90+
npm install
npm run tauri dev     # run with hot reload
npm test              # unit tests (vitest)
npm run typecheck     # type check
npm run tauri build   # build the installer
```

See **[CONTRIBUTING.md](CONTRIBUTING.md)** for the contribution workflow, release steps and real-save regression
tests. Adding a new engine? Read the **[format integration guide](docs/vng-format.md)** — the acceptance criterion
is that an untouched save must round-trip byte-for-byte.

## License and credits

- Distributed under the **[Apache License 2.0](LICENSE)**.
- Based on **[RPG Save Editor](https://github.com/truongthang2211/RPGSaveEditor)** by truongthang2211 (Apache-2.0);
  modifications and the original copyright notices are recorded in [NOTICE](NOTICE).
- Third-party components: **WolfSave** (MIT) and **liblcf** (MIT).

VNGedi is an unofficial fan project, not affiliated with or endorsed by any game developer or publisher.
Engine and game names are trademarks of their respective owners.

<div align="center">

**[⬇ Download VNGedi](https://github.com/lswqwsl/VNGedi/releases/latest)** ·
**[⭐ Star the project](https://github.com/lswqwsl/VNGedi)** ·
**[🐛 Report an issue](https://github.com/lswqwsl/VNGedi/issues)**

</div>
