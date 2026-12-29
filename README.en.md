<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="112" alt="VNGedi icon" />

# VNGedi

**A free, open-source save editor for visual novels & indie games** — top up your money, raise affection, unlock story flags,
save the file, and get back to the story.

[![Release](https://img.shields.io/github/v/release/lswqwsl/VNGedi?style=flat-square)](https://github.com/lswqwsl/VNGedi/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/lswqwsl/VNGedi/total?style=flat-square)](https://github.com/lswqwsl/VNGedi/releases)
[![License](https://img.shields.io/github/license/lswqwsl/VNGedi?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white)](#install)
[![Stars](https://img.shields.io/github/stars/lswqwsl/VNGedi?style=flat-square)](https://github.com/lswqwsl/VNGedi/stargazers)

[Download](#install) · [Features](#features) · [Supported engines](#supported-engines) · [Documentation](docs/USAGE.md) · [中文](README.md) · [Website](https://lswqwsl.github.io/VNGedi/)

</div>

---

VNGedi is a desktop save editor focused on visual novels (plus popular indie and RPG engines). It opens Ren'Py,
TyranoScript, KiriKiri Z / KAG, Naninovel, Unity (Easy Save / single-byte XOR / plain JSON), Twine/SugarCube
(including pasted save codes), GameMaker / Godot (`INI` / `ConfigFile`), and Unreal Engine 4/5 (`GVAS`) saves,
and writes your edits back without disturbing anything you did not touch. It runs **entirely offline** — no uploads,
no telemetry, no background network calls.

> The application interface is currently in Simplified Chinese. The editor itself is engine-agnostic, so
> save files of any language work the same way.

![VNGedi's key-values page: money, affection and stats for every character, with the Chinese name next to each variable name](docs/screenshots/key-values.png)

## Features

- 🎯 **Key values at a glance** — the first page picks the values players actually want to change: money,
  affection per character, corruption/obedience, stats, day/chapter progress, arranged by *who + what*.
- ⭐ **Pin any variable** — click **☆** in the Variables page to pin unrecognized variables onto the Key-values page.
- 🧩 **Slot values** — short lists (`mc.stats.charisma = [3, 0]`) render as one row with `[0]` / `[1]` inputs.
- 🖼 **Unlock galleries, CGs and achievements** — edit Ren'Py `persistent` directly with search + select-all + batch editing.
- 📋 **Paste & edit save codes** — decode SugarCube LZString, Base64, Hex, URL-encoded or plain JSON save strings in memory, edit them, and copy the updated code back to the clipboard.
- 🛡 **Round-trip protection & rolling backups** — automatic `.bak`, `.original.bak`, and up to 15 timestamped snapshots under `.vngedi-backups/` with a one-click restore dialog. Formats that implement `roundTripCheck` automatically switch to read-only protection if lossless re-serialization fails.
- 🔁 **Detects external changes** — checks file size & mtime on window focus and every 5 seconds; auto-refreshes when clean, prompts when dirty.
- 🔍 **Search, compare & quick jump** — regex, numeric ranges (`>1000`, `100..200`), path patterns (`party.@gold`), explicit **Compare With…** save picker, and `Ctrl+K` quick jump across pages and variables.
- 📦 **Batch editing with math ops** — assign values or apply relative `+` / `-` / `×` transforms across selected rows (including multi-slot rows).
- 🧭 **Where is my save?** — built-in directory guide on the home screen with one-click folder opening and Windows FUSE/virtual-drive compatibility.

## Supported engines

### Visual novels (primary support)

| Engine | Save files |
|---|---|
| **Ren'Py 7 / 8** | `1-1-LT1.save`, `auto-1-LT1.save`, `quick-1-LT1.save`… (zip saves; variables listed by name) |
| **Ren'Py persistent data** | `persistent` (gallery, CG and achievement unlock state) |
| **HTML visual novels (Twine / SugarCube 2)** | `<game>-<date>.save`, plus pasted save codes |
| **TyranoScript / TyranoBuilder** | `.sav` (URL-encoded, plain JSON, or Base64; `f.*` / `sf.*` variables & thumbnails) |
| **KiriKiri2 / KiriKiri Z / KAG** | `.ksd` (plaintext UTF-16LE/UTF-8 and Mode 0 / 1 / 2 zlib-compressed TJS2 dicts) |
| **Naninovel (Unity)** | `GameSave001.json` / `.nson`, `GameQuickSave001`, `GameAutoSave001`, `GlobalSave` |
| **Unity Easy Save & plain JSON** | `SaveFile.es3` (password-encrypted & single-byte XOR auto-detection), `save.json`, `slot1.json`… |

### Additional engines

| Engine | Save files |
|---|---|
| **GameMaker / Godot ConfigFile** | `.ini` / `.cfg` (preserves comments, quotes, CRLF/LF, and Godot Variant literals) |
| **Unreal Engine 4 / 5 (GVAS)** | `.sav` (lossless scalar/string/struct patching with integer bounds checks) |
| **RPG Maker MZ / MV** | `file1.rmmzsave`, `file1.rpgsave`… |
| **RPG Maker VX Ace / VX / XP** | `Save01.rvdata2`, `Save1.rvdata`, `Save1.rxdata` |
| **RPG Maker 2000 / 2003** | `Save01.lsd`… |
| **Wolf RPG Editor** (up to 3.279) | `SaveData01.sav`, `SaveData02.sav`… |

The **Advanced** page works with *any* supported format: browse and edit values like a tree even when no dedicated mapping exists.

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

1. **Open** — press `Ctrl+O`, drag a save file onto the window, or click **粘贴存档码** (Paste Save Code).
2. **Edit** — change values on the Key-values, Variables or Advanced page; edited cells are highlighted.
3. **Save** — press `Ctrl+S` (or `Ctrl+Shift+S` for Save As).
4. **Load** the save in your game.

| Shortcut | Action |
|---|---|
| `Ctrl+O` | Open a save |
| `Ctrl+S` | Save changes |
| `Ctrl+Shift+S` | Save As |
| `Ctrl+R` | Reload from disk (discard edits) |
| `Ctrl+K` | Quick jump to pages or variables |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Enter` / `Shift+Enter` | Move to next / previous row in a table |

### Where are the save files?

| Engine | Location |
|---|---|
| Ren'Py | `game/saves/` and `%APPDATA%\RenPy\<game folder>\` |
| TyranoScript / TyranoBuilder | `data/savedata/` in the game folder or user directory (`.sav`) |
| KiriKiri / KiriKiri Z / KAG | `savedata/` in the game folder (`.ksd`) |
| HTML / SugarCube | **Saves → Save to Disk** in the game, or paste save code |
| Naninovel | its `Saves` folder, under the game directory or `%APPDATA%` |
| Unity Easy Save | `%USERPROFILE%\AppData\LocalLow\<studio>\<game>` |
| Godot (ConfigFile) | `%APPDATA%\Godot\app_userdata\<game>\` |
| Unreal Engine (GVAS) | `%LOCALAPPDATA%\<game>\Saved\SaveGames\` |
| GameMaker (INI) | `%LOCALAPPDATA%\<game>\` |
| RPG Maker | MZ: `save/`, MV: `www/save/`, others: the game's main folder |
| Wolf RPG | `Save/` in the game folder |

Full Chinese user guide: **[docs/USAGE.md](docs/USAGE.md)**.

## Notes on safety

- **Offline**: nothing about you or your saves is collected, sent or uploaded.
- **No background network access**: the updater is disabled by default; links open in your browser only when clicked.
- **Automatic backups & restore**: `xxx.save.bak`, `xxx.save.original.bak`, and rolling snapshots under `.vngedi-backups/` (up to 15), restorable from the header dialog.
- **Lossless writes & read-only guard**: untouched bytes, JSON indentation, GVAS unknown properties, INI comments and Ren'Py rollback data are preserved; failed round-trip checks lock overwriting.
- **Virtual drive compatibility**: custom async Rust `fs_ops` replaces `tauri-plugin-fs` so FUSE/virtual drives (e.g. `Z:\` where `canonicalize()` fails with OS error 1005) work cleanly.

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

- Contribution workflow & release checklist: **[CONTRIBUTING.md](CONTRIBUTING.md)**
- Project architecture, FUSE/fs_ops design & maintainer handover: **[docs/HANDOVER.md](docs/HANDOVER.md)**
- Adding a new save engine: **[docs/vng-format.md](docs/vng-format.md)**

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
