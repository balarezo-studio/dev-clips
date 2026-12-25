`BALAREZO STUDIO · DEV CLIPS · ARCHITECTURE`

# How Dev Clips is built

Electron, TypeScript and React. FFmpeg runs as a separate program.

| Layer | Folder | Knows about | Never touches |
|---|---|---|---|
| Rules | `src/core` | Projects, pieces, framing, notes, sizes, the FFmpeg graph | Electron, windows, files |
| Contract | `src/shared` | Every message between the app and its windows | Behaviour |
| System | `src/main` | Files, FFmpeg, shortcuts, windows, clipboard | The interface |
| Bridge | `src/preload` | Passes messages, nothing else | |
| Interface | `src/renderer` | Views, playback, capture | Files, FFmpeg |

## Decisions
- **Edits never change the video.** A project is a small JSON file: which pieces stay, how each one is framed, the graphics and the notes. Undo is a list of previous projects.
- **Every edit is a command** in `core/commands.ts`: a pure function from project to project. A new feature is a new command with its test, then a button.
- **A graphic plays over the video, a note stops it.** Both hold the same markup (shapes and a text). A graphic is a stretch of the source video and may continue over a cut; a note is one frame and a pause of 2 s or more.
- **Graphics and notes live in source-picture coordinates**, so they follow the picture when the framing changes. One function draws them on screen, in the video and in the PDF (`renderer/lib/drawNote.ts`).
- **One door to the internet.** The windows have no names to resolve, so Chromium cannot go online. Only `services/updater.ts` can, through Node: it reads the latest release on GitHub and, after a click, downloads the file and compares its SHA-256 with the one GitHub gives. The installed app runs the new installer in silence. The portable renames itself to `.old`, puts the new file in its place and opens it.
- **One song per clip.** Songs of the app are in `music/`, listed in `core/music.ts`; an imported file is copied to the folder of the clip as Opus. Windows only see `clip://` addresses.
- **The export plan is text.** `core/exportPlan.ts` turns a project into an FFmpeg graph in whole frames, so sound and cuts cannot drift. A new segment starts wherever a graphic comes or goes, so each one needs a single picture. It is tested without running FFmpeg.
- **Size limits are measured, not guessed.** After an export with a limit, the file is weighed. If it is over, it is exported again with less bitrate.
- **Recording survives a crash.** The video is written to disk every second. An unfinished recording is recovered on the next start.
- **Last 30 or 60 seconds:** FFmpeg splits the live stream in short files without encoding again, and old ones are deleted.
- **Encoders are tried at start of the first export:** NVIDIA, AMD, Intel, Windows, then OpenH264. If one fails, the next takes over.
- **Windows are sandboxed.** They send ids, never paths, and `src/main/ipc.ts` refuses unknown pages. Every channel is typed in `src/shared/api.ts`.
- **The name lives in `package.json`** (`productName`). The app id does not change with it.

## Adding things
- **A note tag:** one line in `TAGS` (`core/model.ts`).
- **A song:** the file in `music/`, its line in `SONGS` and in `music/README.md`. Only CC0, or another license that allows sharing the file inside an app; a test checks that both lists match.
- **An export level:** one entry in `LEVELS` (`core/quality.ts`).
- **A field in the project:** add it to the model and give it a default in `upgrade()`, so old clips open.
- **A message to the system:** add it to `Requests`; the compiler asks for its handler.

## Tests
- `npm test`: the rules.
- `npm run e2e -- <edit|record|replay> <video.mp4>`: drives the real app and checks the exported files. On Linux, inside `xvfb-run`.

---
_Balarezo Studio S.A.C. · balarezostudio.com_
