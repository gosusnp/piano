# Piano Guide

A browser-based MIDI piano guide in the spirit of Synthesia. Open a `.mid` file and get falling notes over a
piano keyboard, engraved sheet music, a time sheet, and a "wait for me" practice mode that only moves forward as
you play the notes on a MIDI controller. Everything runs client-side: MIDI files never leave the browser.

## Quick start

```bash
make serve        # http://localhost:8000  (Web MIDI works on localhost)
```

Open a `.mid` file, or click **Demo song**. Chrome or Edge are needed for MIDI controller input (Web MIDI).

## Commands

```bash
make help          # list commands
make serve         # serve assets/ locally
make check         # syntax-check the JavaScript
make test          # smoke test (MIDI parser + score builder)
make docker-build  # build the image
make docker-run    # run the image on http://localhost:8080
```

## Project structure

```
├── assets/                 # the whole app (served as-is)
│   ├── index.html, style.css, credits.html, favicons
│   ├── js/                 # midi.js (parser), notation.js (score builder), sheet.js (VexFlow),
│   │                       # synth.js (Tone.js piano), app.js (UI + clock), demo.js
│   ├── vendor/             # Tone.js 14.8.49, VexFlow 3.0.9 (version in the file name)
│   └── samples/salamander/ # piano samples, CC BY 3.0 (see assets/credits.html)
├── tests/smoke.js
├── Dockerfile              # nginx:alpine + assets
├── nginx.conf              # security headers, caching
└── .github/workflows/ci.yml # check → test build → publish
```

## Image

`Dockerfile` is `nginx:alpine` plus `assets/`. `.github/workflows/ci.yml` (same shape as cove's) runs the checks and
a test build on every push and pull request to `main`, and on `main` pushes the `linux/arm64` image to
`ghcr.io/gosusnp/piano`, tagged with the short SHA and `latest`.

Caching: the app's own files have no hash in their names, so nginx makes browsers revalidate them on every load
(cheap 304s). Only `vendor/` and `samples/` are cached for a year, which is why their names carry versions. If you
upgrade a vendored library, change its file name.

## License

The source code is released under the [MIT License](LICENSE).

Bundled third-party files keep their own licenses, shipped next to them:
- `assets/vendor/`: Tone.js (MIT) and VexFlow (MIT), with their license texts.
- `assets/samples/salamander/`: Salamander Grand Piano by Alexander Holm, **CC BY 3.0**. This is *not* covered by the
  MIT license; it requires attribution (see `assets/credits.html`, linked from the app's footer).
