# Changelog

## 2.0.0 — 2026-11-18
- **Guided setup:** a nine-step guide beside the live sky: Welcome (start fresh, the clearly labelled example, or import; “Everything stays on this device”), You (name, birth year, today's year), Family (quick-add Mom, Dad, Partner, Child, Sibling, Grandparent, Pet, Friend with name, role and year; type and side are set automatically), Connections (only when needed: a child's other parent, a partner's relatives, whose pet, the year Mom and Dad got together), Life events (Still here / Passed away / Drifted apart / Reconnected, with years), Look & feel (four moods plus glow, sway and name size), Music & words (none, built-in ambient or your file; chimes; closing words), Preview (with *Tell it from…*) and Export (image, 16:9 or 9:16 video, quality, JSON backup; advanced options tucked away).
- **Summary when you come back:** reopening a saved sky or importing a file shows one card per step with counts and warnings (“Family · 9 people ⚠1”); a card jumps to its step.
- **The full editor stays:** every step has *Advanced · Open full editor*. ✦ in the playback bar, *✦ Guided setup* in the panel, or the G key reopens the guide. `?editor=1` opens straight to the editor.
- **Keyboard and screen readers:** Back/Next, Alt+←/→, Esc; each step's heading gets focus; steps, cards and fields have labels; problems are marked under their field. Space/Enter on a focused button now presses it instead of toggling playback.
- **Phones:** the guide is a bottom sheet with a peek of the sky above it.
- 1.6.3's Undo for big changes, the import confirmation, save status and the backup reminder all work inside the guide.
- **Check for updates:** About and *How this works* show the version you have (“You have v2.0.0 · Check for updates on GitHub”). It is a plain link to the releases page that opens in a new tab (`target="_blank"`, `rel="noopener noreferrer"`); the app itself never checks online.
- The page no longer shifts when a long guide step scrolls a field into view.
- **No schema change:** older files load unchanged, and fields this version doesn't know (in the file, a person or the settings) are kept when you save.

## 1.6.3 — 2026-11-18
- **Get started:** on first launch a small card offers *Start with me*, *See the example* (clearly labelled example data) or *Import a file*. On phones the preview starts in 9:16 so the sky fills the screen.
- **Undo for big changes:** Import JSON, Start fresh and Load example keep a full snapshot of your people and settings. An *Undo* button stays at the top of the panel until the next such change (it survives a reload), and Undo can be redone. Importing over your own family first asks “Replace your current sky? Back it up first.” with a *Back up* button.
- **Saved on this device · Back up:** the panel header shows where your sky is saved, with a one-click JSON backup. After edits to a few people, a gentle reminder suggests a backup (once per session, dismissible, never for the example).
- **Export button** (⤓, or the E key) in the playback bar opens the panel at *Render size & export*. Export progress now shows in an overlay that stays visible with the panel closed, and leaving the page during an export asks first.
- **Clearer checks:** a problem shows right under its field with a red border (and `aria-invalid` for screen readers), and the person's card shows a ⚠ even when collapsed.
- **Whose story** lists birth years (“Wife, b. 1966”), so people with the same role are easy to tell apart.
- **Plainer words:** Age ruler (was Side scale), Ruler brightness (Side scale opacity), Trail length (Line persistence), Background stars, Name size, First year, Today (year); the video *Encoder* is now *Video method*: “Frame by frame (best quality)” or “Real time (keep this tab open)”, in a wider list so the names aren't cut off. Settings keys in JSON are unchanged.
- The ←/→ order buttons only appear in Manual layout (fewer tab stops). Messages no longer cover the panel title (on phones they appear near the bottom), and the Color field in *Closing words* lines up with Font and Weight on phones.
- **Calmer whole-sky ending:** as the camera pulls back, sideways moves (parents leaning in at a birth, a child easing out, friends flying in, drift-away traces) relax into each lane, so the final constellation no longer shows hard horizontal steps.
- No schema change: older files load as before.

## 1.6.2 — 2026-11-13
- **PrimeCrew Software branding:** the footer reads “Lifelines v1.6.2 · PrimeCrew Software”, with a short About section (app name, version, “by PrimeCrew Software”, one line on what it does, “Nothing leaves your browser”, and © 2026 PrimeCrew Software). The page title is “Lifelines · PrimeCrew Software”, with author, publisher and application-name metadata.
- Exported JSON includes `app: "Lifelines"` and `publisher: "PrimeCrew Software"` (ignored on import; older files still load). PNG stills get Software and Author tEXt tags, and the ffmpeg frames command sets matching `comment` and `encoder` metadata.
- README names the publisher, notes that a future Windows installer or shortcut would use a “PrimeCrew Software” Start menu folder, and a `LICENSE` file states “© 2026 PrimeCrew Software. All rights reserved.”

## 1.6.1 — 2026-10-28
- **A gentler join when a child is born:** Mom's and Dad's lines now lean only a little toward each other before a birth, and for a shorter time, so they stay two clearly separate lines. The child's line still grows out from between them (it starts at the midpoint of the two parents' lines in the birth year). "Parents’ lines join" in Look is now a slider from 0 to 1 (default 0.3, 0 turns it off). Older files keep working: on becomes 0.3, off becomes 0.
- **Drifting apart leaves the field:** when someone drifts apart (or before a reconnection), their line no longer hangs in place. After the year they left it moves steadily sideways, away from you and out of the frame, speeding up as it goes and fading, within about three and a half story years. Their name travels with it and leaves with it, and the trail of the way out fades afterwards. Someone who reconnects sweeps back in from the same side.
- **Pets are family:** pets are part of the kinship lines. A faint dashed line joins each pet to you, or to the person it is related through, so a pet who has passed shines in the closing constellation with its own name, and a living pet joins it at the end too. "Whose story" keeps pets as pets, in their own place.

## 1.6.0 — 2026-10-28
- **A child grows out of both parents' lines:** before a birth, both parents' lines lean toward each other and meet. The child's line starts at that point and eases out into its own lane, a soft Y shape. Your own line grows out of Mom's and Dad's the same way, and so do siblings, and Mom and Dad from the grandparents. A child's card has a new **Other parent** field: *Automatic* (the partner in your sky in the birth year), a chosen partner, or *Not in this sky*. Checkbox "Parents' lines join" (Look, on by default).
- **Kinship lines:** faint dashed lines join stars who were family, children to both parents and partners to each other. In the closing they also reach the living, so the family ends as one constellation. Checkbox "Kinship lines" (Look, on by default).
- **Whose story:** retells the whole sky from someone else's point of view. That person moves to the centered "Me" line with its arrival ripple, and ages count from their birth year. Everyone is placed around them as parents, partner, children, grandchildren, in-laws and so on. Names are kept; unnamed people show their role relative to the storyteller, and the original Me shows as "You". Saved in the JSON. The default stays Me.
- **Imagined future:** an option to draw years after today (the present year) as dashed, fainter lines. Off by default.
- **Built-in sound, made in your browser:** Sound = None / Built-in ambient (a soft generated pad) / My own audio file, plus "Chimes on star appearance". Both are generated with WebAudio (no files), follow the volume and fades, and are mixed into exported video (frame-exact and real time) and the frames package's audio.wav.
- **Closing words:** eight ready-made title + line pairs fill the new editable **Closing title** (large serif) and the **Closing line**, which is the caption. They use the caption's timing (over the sky, after the fade, hold, fades). If the title is left empty, everything looks as before.
- **Vertical 9:16:** a Shape choice (Landscape / Vertical 9:16) for image and video, plus a lighter 720×1280 vertical size. The preview frame follows.
- **Sway:** lines weave gently around their lane, a little more for friends and children and only subtly for family. Sway slider in Look; no sway with "Reduce motion".
- **How this works:** a short help section in the people panel, plus hints next to the new controls.
- JSON schema stays v2; the new fields are optional and older files load with the defaults.

## 1.5.0 — 2026-10-27
- **Line persistence** slider (Look): lines stay bright farther below the present. At 0 it looks as before.
- **Side scale opacity** slider (Look): 100% is the original look; 0% hides it, up to 200% strengthens it.
- **Friends fly in from the side:** friends, acquaintances and the new **First love** role sweep in from the edge of the sky into their lane when they join (checkbox "Friends fly in from the side", on by default).
- Label size already scales every name, including Mom, Dad and Me.

## 1.4.2 — 2026-10-27
- Names of neighboring lines now nudge sideways to sit side by side instead of one jumping above its dot; they only stack upward when there is no room.

## 1.4.1 — 2026-10-27
- Mom and Dad stay beside Me until about age 17, then drift out gradually (ending around 27) instead of leaving early.
- Me's arrival ripple now also plays when "Reduce motion" is on (two soft rings instead of three).
- Partners, kids and pets sit closer to Me (tighter spacing than the wider family).
- Pets weave from the year they joined (not their birth year), and very dark custom colors are lightened so a line can't vanish in the night sky.

## 1.4.0 — 2026-10-27
- **Parents meeting:** an optional "Got together / married (year)" on Mom's or Dad's card. Their lines drift toward the center, run side by side, and (once Me is born) ease back out to their own sides as the family grows. Left blank, nothing changes.
- **Auto pacing** (on by default): the timeline slows around births, passings and returns, and moves faster through quiet years.
- **Speed slider** in the Story panel, active when "Fit to a total length" is off.
- **Pets** sit right beside Me, and a new pet weaves around Me's line once before settling in place.
- **Related through:** with two or more partners, a partner's relatives can be assigned to a specific partner and get their own block, so an ex's family and a current partner's family stay separate.

## 1.3.0 — 2026-10-27
- **Fix:** a "Present year" earlier than someone's years (e.g. 1900) no longer hides people. The story always runs to the latest year entered.
- People appear in the sky as soon as their start year is valid; an unfinished ending shows them as "still here" until completed. The empty-sky message now says when people only need a year.
- The story now opens one year before the earliest person (a parent or grandparent), unless "Story begins" is set.
- Soft ripples spread outward from the sky when "Me" arrives.
- The example family is now 6 people (Me, Wife, Son, Mom, Dad, Maternal Grandma). Use `?sample=full` for the full example.
- Clearer year labels ("birth or met year"), and browser autofill is off for the year fields.

## 1.2.0 — 2026-10-27
- **People beyond blood family:**
  - Type (Family, Partner, Friend, Acquaintance, Pet, Other) and Side (Auto, Mom's, Dad's, Partner's, Friends).
  - **Joined my sky** year ("Marriage / met year" for partners); birth year is optional, and age is hidden when it's unknown.
- **How it ended:**
  - Still in my life.
  - Passed away (star).
  - **Drifted apart**: the line thins, dims and drifts outward, with no star and a faint name left behind.
  - **Reconnected**: the line fades back in.
  - Gentle year validation.
- **Family-tree layout (default):** Me centered; partner and kids beside you; Mom's side left and Dad's side right, oldest generations outermost; friends in the outer lanes with a subtler, sparkling line. There is also a manual mode and a "Show friends" toggle.
- **Playback:**
  - Speed 0.2–2.0× (default 1.0×), or fit to a total length of 10–300 s.
  - End year up to 60 years ahead, with an eased stop.
  - Fade-out color and length.
- **Caption:**
  - Custom multi-line text, font, weight, italic, color, size, alignment, position, and shadow/glow.
  - Can show after the fade-out, with its own fade in, hold and fade out. This time is included in the duration, the music and the exports.
- **Music:** start offset, fade in, fade out, and an end point (very end by default, so the final frame is silent, or at the sky fade).
- **Video:**
  - Frame-exact (WebCodecs) is the default where supported.
  - A gentle hint appears when only Opus-in-MP4 audio is available.
- New 13-person example family, clearly labelled as an example.
- JSON schema v2 (`version: 2`), with v1 files migrated automatically.

## 1.1.0 — 2026-10-27
- Music with trim, fade and loop, synced to playback and exports.
- Render size presets, custom size, live preview frame, fps and quality.
- Frame-exact WebCodecs encoder (H.264/VP9; yuv420p limited) next to real-time MediaRecorder.
- Advanced native-ffmpeg panel, plus a frames + audio + script zip.
- Settings files (.json/.ini).

## 1.0.0 — 2026-10-27
- First release: glowing lifelines, stars for those who passed, age/year scale, caption, themes, localStorage, JSON import/export, PNG and video export.
