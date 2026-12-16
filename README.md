# Chimefall

**Draw a string. Drop a marble. Hear the bounce.**

Chimefall turns a drawing into a four-bar music box. Every glowing marble is
following the path that created the music. Tilt a string while the loop plays:
the next ricochet might find a note you didn't know was there.

[**Download the ZIP**](https://github.com/stubblefedoras3k/chimefall/archive/refs/heads/main.zip)
· Extract it, open **`index.html`** in a modern browser and press **Play**.
No installation, build step, account or internet connection required.

![Afterglow playing in Chimefall: three luminous streams bounce across seven pitched strings, with the notes laid out on a four-bar timeline.](docs/afterglow.jpg)

## Make your first variation

1. Start **Afterglow**. Drag the end of the top-left string. With **Paths** on,
   the white dashed line predicts the new route before you let go.
2. Click a string to pluck it. Change **Pitch** in the inspector, or tap
   **Tune** on a small screen. Pick **Velvet** for a softer attack.
3. Choose **Drop** and tap above a string. Set **Every** to eight beats, then
   shift **Offset** to hear the new phrase answer the old one.
4. Drag across the timeline to hear a different part of the loop. Try changing
   **Gravity** instead of **Tempo**: one changes the collisions, the other
   changes how fast you hear them.

The scene picker has four starting points: **Afterglow**, **Looking Glass**,
**Low Orbit** and **Paper Kites**. The trash button gives you a blank board.
Undo works across edits, clears, scene switches and imports.

## Keep the result

| If you want… | Use… |
| --- | --- |
| A loop that sounds like the board | **Export → WAV audio**. Stereo, 32 kHz, 16-bit PCM; tails wrap into bar one. |
| Notes to rearrange in a DAW | **Export → MIDI notes**. Type 0, tempo and velocity included. Your instrument supplies the sound. |
| An editable drawing | **Share → Save .chime**. Open the file later in **Share → Open score**. |
| A quick handoff | **Share → Copy code**. On an HTTP(S) host you get a link instead; recipients need access to that same host. |

**Switched scenes and lost your edits?** Click the scene title → **Recent drafts**.
Choose a preview to reopen the drawing with its original reset point. When you
switch, import, clear or reset a scene, Chimefall remembers up to four non-empty
custom scenes, newest first. Untouched starter scenes don't take up slots.
**Clear recent drafts** removes the backups, not the scene you're working on.

The app saves the current scene and drafts only in this browser, when available.
File storage varies between browsers, so keep a `.chime` file for anything
important. If another tab has changed the autosave, save a file in the older
tab before reloading it. Only the current session keeps undo history.
Codes and link fragments contain only the current title and drawing in plain,
reversible form, never your drafts. Chimefall doesn't send them anywhere.

## Keyboard

| Keys | Action |
| --- | --- |
| Space · R · M | Play or pause · rewind · mute |
| D · B · V · E | Draw · drop · move · erase |
| T · ? | Toggle flight paths · open the guide |
| Ctrl/Cmd + Z · Ctrl/Cmd + Shift + Z | Undo · redo |
| Escape · Delete | Cancel or deselect · remove selection |
| Arrows · Shift + arrows | Move a selected object · adjust a string's second end |

For keyboard-only editing, use the two insertion buttons in **Selection**.
Choose an object from the list, then **Position** to focus the board. Native
form controls keep their normal keyboard behavior. Reduced motion removes the
impact particles and wobble and shortens the trails.

## Inside the instrument

The simulation runs in musical time. Each emitter traces one flight; its
collisions become a periodic score. A bank of damped oscillators synthesizes
those events into a circular stereo buffer. The animation follows the Web Audio
clock, not the other way around. There are no recorded samples or runtime
dependencies.

[Physics, synthesis and file format](docs/engine.md) ·
[Collision engine PR](https://github.com/stubblefedoras3k/chimefall/pull/1)

### Optional developer commands

With **Node.js 20+**, from the repository root:

```sh
node --test
node tools/pack.js
```

The second command writes **`dist/Chimefall.html`**, a portable document with
all scripts, styles and the icon embedded. Open that one file on its own.

For the browser acceptance suite, build that document first, then run the
following in a Python 3 environment:

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser_smoke.py
```

Set `CHROME_BIN` to use an existing Chromium executable instead of installing
one through Playwright. The tests exercise real offline file launches, keyboard
and pointer editing, touch layouts, downloads and a simulated HTTPS origin.
They never require a public server.
