# Piano Guide

A browser-based MIDI piano guide in the spirit of Synthesia. Open a `.mid` file and get falling notes over a
piano keyboard, engraved sheet music, a time sheet, and a "wait for me" practice mode that only moves forward as
you play the notes on a MIDI controller. Everything runs client-side: MIDI files never leave the browser.

## Quick start

```bash
make serve        # http://localhost:8000  (Web MIDI works on localhost)
```

Use **Open**: **Demo song** or **File…** (on a phone or Mac the system picker also reaches Google Drive, iCloud, etc.). Chrome or Edge are needed for MIDI controller input (Web MIDI).

## Commands

```bash
make help          # list commands
make serve         # serve assets/ locally
make check         # syntax-check the JavaScript
make test          # smoke test (MIDI parser + score builder) and service-worker stamping test
make docker-build  # build the image
make docker-run    # run the image on http://localhost:8080
```

## Project structure

```
├── assets/                 # the whole app (served as-is)
│   ├── index.html, style.css, credits.html, favicons, icons
│   ├── manifest.webmanifest, sw.js   # installable + offline (see below)
│   ├── js/                 # midi.js (parser), notation.js (score builder), sheet.js (VexFlow),
│   │                       # synth.js (Tone.js piano), app.js (UI + clock), icons.js (SVG icons), demo.js
│   ├── vendor/             # Tone.js 14.8.49, VexFlow 3.0.9 (version in the file name)
│   └── samples/salamander/ # piano samples, CC BY 3.0 (see assets/credits.html)
├── scripts/stamp-sw.sh     # stamps sw.js with the release version and the file list (run by the Dockerfile)
├── docs/style.md           # styling rules: design tokens, controls, layout
├── design/                 # icon sources (SVG); the PNG icons in assets/ are rendered from these
├── tests/                  # smoke.js, stamp.sh
├── Dockerfile              # nginx:alpine + assets
├── nginx.conf              # security headers, caching
└── .github/workflows/ci.yml # check → test build → publish
```

## Styling

See [docs/style.md](docs/style.md): design tokens, the one control size, and layout rules. Check it before changing CSS.

## Image

`Dockerfile` is `nginx:alpine` plus `assets/`. `.github/workflows/ci.yml` (same shape as cove's) runs the checks and
a test build on every push and pull request to `main`, and on `main` pushes the `linux/arm64` image to
`ghcr.io/gosusnp/piano`, tagged with the short SHA and `latest`.

Caching: the app's own files have no hash in their names, so nginx makes browsers revalidate them on every load
(cheap 304s). Only `vendor/` and `samples/` are cached for a year, which is why their names carry versions. If you
upgrade a vendored library, change its file name.

## Offline and install

The app is installable (Chrome/Edge/Android: "Install app"; iOS: Share → Add to Home Screen) and works offline once opened
online. `assets/sw.js` is a service worker with two caches:

- `piano-static`: `vendor/` and `samples/` (their file names carry versions and never change), kept across releases so a
  deploy does not re-download the piano samples.
- `piano-app-<version>`: everything else, replaced as a unit on each release.

At image build time `scripts/stamp-sw.sh` writes the release version (the commit SHA, passed as the `APP_VERSION` build arg)
and the list of every file in `assets/` into `sw.js`, so a new file is precached automatically. When a new version has
downloaded, the page shows "A new version is ready. Reload" (it never swaps code mid-song). Served from source
(`make serve`) the placeholders stay in place and the worker does nothing, so local development is never cached.
`tests/stamp.sh` checks that the worker precaches everything the page references and that the page has no external
references (they would break offline use and the CSP).

If you ever change a file under `vendor/` or `samples/`, give it a new name: those are cached for a year.

## License

The source code is released under the [MIT License](LICENSE).

Bundled third-party files keep their own licenses, shipped next to them:
- `assets/vendor/`: Tone.js (MIT) and VexFlow (MIT), with their license texts.
- `assets/samples/salamander/`: Salamander Grand Piano by Alexander Holm, **CC BY 3.0**. This is *not* covered by the
  MIT license; it requires attribution (see `assets/credits.html`, linked from the app's footer).
