# Lifelines

*by PrimeCrew Software*

*Some walk with you for a while… Others stay in your sky forever.*

## What it is

Lifelines is a private, offline-first browser app that turns your **family tree**, friends, pets, and loved ones into an animated night-sky **timeline** and **memorial constellation**. Each person is a glowing lifeline rising through the years: when someone passes away, their line becomes a star that stays in the sky, and when someone drifts apart, their line leaves the field. At the end, the stars join together with optional ambient music and your own closing words. Export the result as a PNG image, an MP4 or WebM video (via WebCodecs), or a frames-and-ffmpeg package to share—built with plain HTML5 Canvas and vanilla JavaScript, with zero dependencies.

It runs entirely in your browser. There's no account, no server and no upload: **nothing leaves your browser.**

![The whole sky (example family)](docs/v12-d-whole-sky-1080x1920.png)

*All screenshots use the built-in, clearly labelled example family. They are not real people.*

**Version 2.0.0** · **Publisher:** PrimeCrew Software · full history in [CHANGELOG.md](CHANGELOG.md)

## What it does

1. You add people: family, partners, friends, first loves, pets and others, with the years they were born, joined your life, passed away or drifted apart.
2. The app arranges them as a family tree around you (Mom's side on one side, Dad's on the other, partner, kids and pets close by, friends in the outer lanes).
3. It plays the story year by year as a glowing animation, with optional music, and ends with the whole sky and a caption.
4. You export it as a PNG, an MP4/WebM video, or a frames + ffmpeg package.

## Features

**Story and people**
- Lifelines for family, partners, friends, acquaintances, first loves, pets and others, with a family-tree layout (or a manual order).
- Endings: still in my life, passed away (a star rises), drifted apart (the line leaves the field and moves out of the frame), and reconnected (they sweep back in).
- **Parents' lines join**: a child's line grows out of both parents' lines at a birth (a 0–1 slider, default 0.3).
- **Kinship lines**: faint dashed lines join family among the stars, children to parents and partners to each other. **Pets are family**: each pet is joined to its owner in the closing constellation.
- **Whose story**: retell the whole sky from someone else's point of view.
- **Imagined future**: optionally draw the years after today as dashed, fainter lines.
- Friends and first loves fly in from the side; partners' families can be kept apart with "Related through".
- **Sway**: lines weave gently around their lane (off with Reduce motion).
- Auto pacing slows the story around births, passings and returns, or fit the story to a set length.

**Look, sound and words**
- Themes (Neon night, Pastel dawn, Gold & blue, Monochrome), glow, background stars, name size, trail length, an age ruler and its brightness.
- **Built-in ambient music and chimes** generated in your browser, or upload your own music (offset, fade in/out, loop, end point).
- **Closing words**: eight ready-made title + line pairs, fully editable, plus a styled caption (font, color, position, shadow/glow, after-fade timing).

**Export**
- PNG stills and video: frame by frame with WebCodecs (H.264 MP4 / VP9 WebM, best quality) or real time with MediaRecorder.
- An **Export** button (⤓, or the E key) in the playback bar, and export progress in an overlay that stays visible with the panel closed. Leaving the page during an export asks first.
- Size presets including **vertical 9:16** for phones, 16:9, 4K, 21:9, 4:5, 1:1 and custom sizes, at 24/30/60 fps.
- A frames + audio + ffmpeg script package (.zip) for encoding with your own ffmpeg.

**Privacy**
- Your family is saved only in this browser (`localStorage`, music in IndexedDB). The panel header shows **Saved on this device · Back up**; Back up downloads a JSON copy, and a gentle, once-per-session reminder suggests it after a few edits.
- **Check for updates**: About (and *How this works*) shows the version you have, e.g. *You have v2.0.0 · Check for updates on GitHub*. It is a plain link to the [releases page](https://github.com/primecrew/Lifelines/releases) that opens in a new tab; the app itself never checks online or makes any network call.
- **Undo for big changes**: Import, Start fresh and Load example keep a full snapshot (people and settings). An Undo button stays at the top of the panel until the next such change, even after a reload, and Undo can be redone. Importing over your own family asks first, with a Back up button.

**Guided setup (2.0)**
- A step-by-step guide walks you through nine short steps: **Welcome** (start fresh, see the clearly labelled example, or import a file), **You**, **Family** (quick-add buttons for Mom, Dad, Partner, Child, Sibling, Grandparent, Pet and Friend; type and side are set for you), **Connections** (only asked when the sky can't work it out: a child's other parent, whose pet, the year Mom and Dad got together), **Life events** (Still here, Passed away, Drifted apart, Reconnected), **Look & feel**, **Music & words**, **Preview** (with *Tell it from…*) and **Export** (image, 16:9 or 9:16 video, quality, JSON backup; advanced options tucked away).
- The sky updates live beside the guide. On phones the guide is a bottom sheet with the sky peeking above it.
- Opening the app again (or importing a file) shows a **summary**: one card per step with counts and ⚠ warnings, e.g. “Family · 9 people ⚠1”. Click a card to jump to that step.
- Every step has **Advanced · Open full editor**, which opens the full panel with every setting. ✦ (or the G key) brings the guide back. Back/Next, Alt+←/→ and Esc work from the keyboard.
- The guide edits the same family file as the full editor. The file format is unchanged, older files load as before, and fields the app doesn't know are kept when you save.
- Problems are shown right under the field (red border, read out by screen readers), with a ⚠ on the person's card.
- No build step, no dependencies, no backend, no CDN: plain HTML, Canvas 2D and JavaScript.

## Run it

- **Double-click `index.html`.** It works straight from disk (the scripts are classic, not ES modules, for that reason).
- Or serve the folder: run `serve.sh` / `serve.bat`, or `python3 -m http.server 8000`, then open <http://localhost:8000>.
- The app opens with the **guided setup** over the labelled example family: start with yourself, look at the example, or import a file. Add `?editor=1` to the address to go straight to the full editor.

## Recent changes

- **2.0.0**: guided setup in nine steps, a summary page when you come back, a phone bottom sheet, unknown fields kept in your file, and a *Check for updates* link in About.
- **1.6.3**: Get started card (now part of the guided setup), Undo/Redo for Import, Start fresh and Load example, import confirmation, save status and Back up, Export button and progress overlay, errors shown next to each field, birth years in Whose story, plainer labels, and a calmer whole-sky ending.
- **1.6.2**: PrimeCrew Software branding (footer, About, page metadata, export tags), and a short copyright notice.
- **1.6.1**: a gentler parents' join (now a slider), people who drift apart leave the field, pets in the kinship constellation.
- **1.6.0**: kinship lines, Whose story, imagined future, built-in ambient music and chimes, closing words, vertical 9:16, parents' lines join, sway, "How this works" help.
- **1.5.0**: line persistence and side scale opacity sliders; friends and first loves fly in from the side.

See [CHANGELOG.md](CHANGELOG.md) for every version back to 1.0.

## Using it

1. **People in your sky.** Each person has a name, a role, a **type** (Family, Partner, Friend, Acquaintance, Pet, Other) and a **side** (Auto, Mom's, Dad's, Partner's, Friends). Years:
   - **Born**: optional for anyone except *Me*. If it's missing, no age is shown.
   - **Joined my sky** (labelled **Marriage / met year** for partners): the year their line starts rising. Use it for anyone who isn't family by birth.
   - **How it ended**:
     - *Still in my life*.
     - *Passed away*: the line stops and a star rises. Enter the year **or** the age at passing.
     - *Drifted apart*: from the "Left my sky" year, the line thins and moves steadily sideways, away from you and out of the frame, fading as it goes (about 3.5 story years). There is no star, and the name leaves with the line.
     - *Reconnected*: drifts out, then gently fades back in at the "Back in my sky" year. That year is optional; if it's empty, they're back now.
   - Years are checked gently: no joining before birth, no leaving before joining, no years in the future, and so on. A problem shows right under its field, and the card gets a ⚠ until it's fixed.
   - **Other parent** (children's cards): before a birth both parents' lines lean together, and the child's line grows out of the point where they meet. *Automatic* = the partner in your sky in the birth year. Me, siblings, Mom and Dad grow out of their parents' lines the same way.
   - **Whose story** (top of the list): retells the sky from anyone with a birth year (listed with it, e.g. “Wife, b. 1966”). They move to the centered "Me" line, ages count from their birth, and everyone else gets a role relative to them. Names are kept; unnamed people show that relative role, and the original Me shows as "You".
   - A short **How this works** section under the list explains all of this.
2. **Layout:**
   - *Family tree (auto, default)*: Me in the center. Partner and kids sit right beside you. Mom's side goes to the left and Dad's side to the right, with parents and then grandparents further out. Friends go in the outermost lanes, drawn with a slimmer, softer, sparkling line.
   - *Manual*: the list order is left → right (use the ← → buttons, which only appear in this layout).
   - **Show friends** (Look & feel) hides or shows all friends and acquaintances.
3. **Playback bar:** play/pause (Space), replay (R), scrub (← →), speed 0.2×–2.0× (default 1.0×), and **Export** (⤓ or E) to jump to image and video export. `P` toggles the panel, `G` the guided setup.
4. **Story & timing:**
   - First year (auto) and today (the present year).
   - **End year**: defaults to now and can go up to 60 years ahead. The story slows gently to a stop there.
   - **Fit to a total length** (10–300 s): the total includes the pull-back, fade and caption.
   - Optional pull-back to the whole sky.
   - **Fade-out**: color (default black) and length (0.5–10 s).
   - Layout choice.
5. **Closing words & caption:**
   - **Closing words**: eight ready-made title + line pairs that fill the editable **Closing title** (large serif, optional) and **Closing line** (the caption).
   - Your own text, multi-line (or *None*).
   - Font, weight, italic, color, size, alignment, vertical position, and shadow or glow.
   - Show it **over the sky at the end**, **always**, or **after the fade-out**. After the fade, it has its own fade in (1.5 s), hold (4 s) and fade out (1.5 s), and that time is added to the video.
   - PNG and video show the caption exactly as the preview does.
6. **Look & feel:**
   - Palettes: Neon night, Pastel dawn, Gold & blue, Monochrome.
   - Glow, background stars, name size, trail length and age ruler brightness.
   - Toggles: names, ages & years under names, age ruler, shooting stars, show friends, reduce motion, **kinship lines** (faint dashed lines between family among the stars, pets joined to you or to the person they are related through; at the end they also reach the living), **parents' lines join** (a 0–1 slider, default 0.3: how far the parents' lines lean toward each other at a birth; 0 = off).
   - **Show years after today as imagined**: dashed, fainter lines after the present year (off by default).
   - **Sway**: lines weave gently around their lane, livelier for friends and kids. There's no sway with reduce motion.
7. **Music:**
   - **Sound**: None, **Built-in ambient** (a soft pad generated with WebAudio, no file), or your own file. **Chimes on star appearance** can be added to any of them. The built-in sound is rendered into exported videos too.
   - Choose an MP3/M4A/WAV file. It plays in sync and goes into exported videos.
   - Options: **start at** (offset into the track), **fade in**, **fade out**, and **Music ends**: *at the very end* (default; the last frame is silent) or *when the sky has faded* (silent during an after-fade caption).
   - Longer tracks are trimmed. Shorter tracks loop (optional) or end with their own short fade.
   - The file stays in IndexedDB on this device.
8. **Render size & export:**
   - **Shape**: Landscape (16:9) or Vertical 9:16 (1080×1920, or 720×1280 for lighter files).
   - One size control for image and video, previewed as a letterboxed frame (what you see is what's exported).
   - Presets: 16:9 1920×1080 ★, 1280×720, 4K, 21:9, 4:3, 9:16 1080×1920 ★, 4:5 ★, 3:4, 1:1 ★, Match window, Custom (320–3840).
   - Frame rate 24/30/60 and quality L/M/H.
   - **Video method: Frame by frame (WebCodecs, best quality, default where supported)**: renders every frame offline with exact fps and duration, and works in a background tab. Output is H.264 MP4 or VP9 WebM, yuv420p limited range.
   - **Real time (MediaRecorder)** is the fallback. It records at playback speed and needs the tab visible.
   - A short note appears when the browser can only put Opus audio in an MP4.
   - **Advanced → Native ffmpeg**: options, presets and a copyable command, plus **Export frames + audio + ffmpeg script (.zip)**.
9. **Your data:**
   - Load the example family (clearly labelled as example data) or start fresh. Both, and Import, can be undone from the top of the panel.
   - Export/import JSON (family + settings); importing over your own family asks first and offers a backup. The schema is versioned (v2); v1 files still import.
   - Settings-only files can be saved as .json or .ini.

## How it works

| File | Role |
|---|---|
| `js/util.js` | math, easing, seeded PRNG, colors, download helper |
| `js/themes.js` | palette presets |
| `js/layout.js` | roles, types, sides, endings; automatic family-tree lane layout |
| `js/kin.js` | family ties from the roles (parents, partners), births where parents' lines join, "Whose story" retelling |
| `js/model.js` | data model (schema v2 + v1 migration), validation, localStorage, JSON import/export, story timeline (speed / fit-to-duration, eased stop, fade, caption segment) |
| `js/sky.js` | pre-rendered gradient/nebula, 3 parallax star layers with twinkle, shooting stars |
| `js/renderer.js` | camera, lifelines (layered additive strokes for glow), friend style, drift/reconnect, tip sparkles, rings, rising stars, side scale, label collision avoidance, fade + caption |
| `js/audio.js` | music: IndexedDB, envelope (offset, fade in/out, end point), live + offline render; built-in ambient pad + chimes (generated offline with WebAudio) |
| `js/exporter.js` | sizes, PNG, WebCodecs + MediaRecorder video, frames zip |
| `js/ffmpegcmd.js`, `js/zip.js` | native ffmpeg command builder, zip writer |
| `js/ui.js` | side panel |
| `js/wizard.js` | the guided setup (steps, summary) over the same state |
| `js/main.js` | state, playback loop, high-DPI sizing, shortcuts |

The camera keeps "now" at a fixed height and scrolls the sky down as years pass, so the lines rise; at the end it eases back to show every life at once.

## file:// vs http://

| Feature | Double-click (file://) | Served (http://localhost or any host) |
|---|---|---|
| App, editing, saving | ✓ | ✓ |
| PNG, Real-time & Frame-exact video, frames zip | ✓ (tested) | ✓ |
| Music | ✓ | ✓ |

`serve.sh` / `serve.bat` start a local server (`python3 -m http.server 8000`) if you prefer http.

## Hosting

It's a static folder — drop it on any static host:

- Vendored libraries (MIT): `vendor/mp4-muxer.js` 5.2.2, `vendor/webm-muxer.js` 5.1.4 (~140 KB total). No CDN.
- **GitHub Pages:** push this folder to a repo → Settings → Pages → deploy from branch (root).
- Netlify / Cloudflare Pages / Vercel: drag-and-drop the folder, no build command.

## Publisher

Lifelines is by **PrimeCrew Software**.

If a stand-alone Windows installer or shortcut is added later, it will use Publisher = PrimeCrew Software, and the shortcut will go in a Start menu folder named "PrimeCrew Software".

## Tests

```bash
python3 -m venv .venv && .venv/bin/pip install playwright && .venv/bin/playwright install chromium
python3 -m http.server 8765 &   # from the project root
.venv/bin/python tests/test_app.py    # 28 end-to-end checks (v1)
.venv/bin/python tests/test_v11.py    # 36 checks: music trim/fade/loop (ffmpeg volumedetect), sizes (ffprobe), encoders, fps, settings files, file://
.venv/bin/python tests/test_v12.py    # 56 checks: layout, joined/drift/reconnect, friends, pacing, end year, fade colour, caption, music options, schema v2
.venv/bin/python tests/test_v14.py    # 8 checks: parents meeting, auto pacing
.venv/bin/python tests/test_v16.py    # kinship lines, whose story, imagined future, built-in sound in export, closing words, vertical, parents' lines join, sway
.venv/bin/python tests/test_v161.py   # 1.6.1: subtler parents' join (+ old boolean files), drifting lines leave the field, pets in the constellation (+ tests/out/v161-*.png)
.venv/bin/python tests/test_v162.py   # 1.6.2: PrimeCrew Software branding (footer, About, metadata, JSON publisher, old imports, PNG tEXt, ffmpeg tags)
.venv/bin/python tests/test_v163.py   # 1.6.3: first run, Undo/Redo + import confirm, save status + backup nudge, export button/overlay, field errors, Whose story years, labels, calmer ending (+ tests/out/v163-*.png)
.venv/bin/python tests/test_v20.py    # 2.0: guided setup (every step), summary page, keyboard/aria, import + undo, unknown fields kept, Check for updates link (no network calls), phone bottom sheet (+ tests/out/v20-*.png)
.venv/bin/python tests/make_docs.py   # regenerates docs/ screenshots + sample video from the example family (needs ffmpeg)
```

The 1.6 tests load a fictional example family from `tests/fixtures/example-family-tests.json`. Set `FL_FAMILY=/path/to/file.json` to run them against another export. The older suites open the app with `?editor=1` (full editor, no guide).

## Known limitations

- Real-time recording needs the tab visible. Use Frame by frame if you want to switch tabs.
- Chromium on Linux has no AAC encoder in WebCodecs/MediaRecorder, so audio there is Opus-in-MP4. That plays in browsers, VLC and most editors, but older QuickTime/iOS may not play it. Use the frames package and native ffmpeg for AAC. MediaRecorder output is full-range (yuvj420p), which we can't change.
- Caption fonts are system fonts (no web fonts, so it stays offline). "Script" and "Rounded" fall back to similar fonts on systems that don't have them.
- Fonts use the system stack (Inter/Segoe/SF, Georgia-style serif for the caption) to stay offline; looks vary slightly per OS.

© 2026 PrimeCrew Software. All rights reserved.
