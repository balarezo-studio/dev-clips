<!-- Balarezo Studio brand header: keep it on every rewrite. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://balarezostudio.com/t/images/studio/logo-oscuro-placa-roja-480.webp">
  <img src="https://balarezostudio.com/t/images/studio/logo-claro-placa-roja-480.webp" alt="Balarezo Studio" width="160">
</picture>

`BALAREZO STUDIO · TOOLS · README`

# Dev Clips

A free Windows app for game developers by **Balarezo Studio**: record your game, cut the clip, point at what matters, and paste it anywhere.

![Dev Clips](docs/screenshot.png)

## What it does
- **Record** a window or a full screen, with the computer sound and, if you want, your voice on its own track.
- **Save the last 30 or 60 seconds** with one key, for the bug that already happened.
- **Cut** pieces out of the middle. The rest closes up by itself.
- **Slow motion and fast forward** for one piece: a quarter, half, twice or four times the speed. **Turn off the sound** of one piece.
- **Join videos:** add another one at the end, or drop it on the window. It can have another size.
- **Transitions:** drag Fade, Fade to black or Slide between two pieces. The clip never gets shorter.
- **Zoom** each piece on its own: show the full picture in one and zoom in on a hand in the next.
- **Graphics** over the video while it plays: an arrow, a circle, a drawing or a text. Each one is a block under the video strip: drag it to move it, or an end to stretch it.
- **Note:** the same drawings, but the video stops on that frame for the seconds you choose, 2 or more, so people can read it.
- **Music:** nine complete songs in the app, or your own audio, imported or dropped on the window. It repeats, keeps going during a note and fades out at the end.
- **Tags for QA:** Bug (high, medium, low), Animation, Art, Design, Audio. Save every note as a **PDF list** with its picture.
- **Clip info:** project, build, who recorded it, computer, resolution and date, on an optional cover.
- **Frame counter** to measure an attack or a jump.
- **Any size of window:** maximized, half of the screen or small, down to 640 × 480.
- **Export** in five sizes, from Extra light (always under 10 MB) to Extra high. The file is copied, ready for Ctrl+V. **No sound** exports only the picture.

Everything stays on your computer. There is no account, no upload and no tracking. The app uses the internet only when you press **Check for updates** in Settings, and installs a new version only if you accept.

## Keys
| While you record | | In the editor | |
|---|---|---|---|
| Mark a moment, or save the last seconds | `F9` | Cut, Zoom, Graphics, Note, Transitions, Music | `C` `Z` `G` `N` `T` `M` |
| Mute the microphone | `F8` | Cut at the white line | `C` again |
| Stop | `F10` | Delete the piece, graphic or note | `Del` |
| | | Undo, redo | `Ctrl+Z` `Ctrl+Y` |
| | | One frame, ten frames | `←` `→`, with `Shift` |
| | | Play | `Space` |
| | | Speed, sound, join and delete | right click on a piece |

The recording keys can be changed in Settings.

## Download
Get the latest version from [Releases](https://github.com/balarezo-studio/dev-clips/releases/latest). If the page is empty, the first version is still being tested.

- **`DevClips-Setup.exe`**: the installer. Choose the folder; it adds a desktop icon.
- **`DevClips-Portable.exe`**: one file, nothing to install. It takes longer to open because it unpacks each time.

**Windows 10 or 11, 64-bit.** The files are not code-signed yet, so Windows SmartScreen warns on the first run: *More info → Run anyway*.

Your clips are in `Videos\Dev Clips`. The log, for bug reports, opens from Settings.

## Known limits
- A game in *exclusive* full screen can cover the recording bar. The keys still work. *Borderless window* avoids it.
- Computer sound is everything you hear, not one program.

## Build
Needs Node.js 22.12 or newer.

    npm ci
    npm run ffmpeg        # downloads the LGPL build of FFmpeg
    npm run dev           # run it
    npm test              # rules of cutting, framing, notes and export
    npm run dist          # installer and portable, in dist/

How the code is organized: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License
MIT, see [LICENSE](LICENSE). Third-party components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---
<sub>BALAREZO STUDIO S.A.C. · LIMA, PERU · balarezostudio.com</sub>
