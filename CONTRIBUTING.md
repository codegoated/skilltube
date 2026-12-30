# Contributing

Thank you for helping. Small, focused changes are the easiest to review.

## Set up

You need a Mac with the Xcode command line tools and Node.js 22 or later.

```bash
npm install
npm test
npm start
```

To transcribe videos without captions while developing, build the speech helper once:

```bash
mkdir -p build && swiftc -O -parse-as-library helper/transcribe.swift -o build/transcribe
```

Use a separate library so your own is not touched:

```bash
SKILLTUBE_HOME=/tmp/skilltube npm start
```

## Rules of the code

- **No runtime dependencies.** The app uses Node.js, Electron and the web platform. If something seems to need a package, open an issue first.
- **Never insert text as HTML.** Build elements with `h()` from `ui/dom.js`.
- **Transcripts are untrusted.** Do not give an AI provider tools, files or network. Run `npm run test:attack` after touching `src/llm.mjs`.
- **Every text in the interface goes through `t()`**, with its Spanish translation in `ui/i18n.js`.
- **Movement comes from `ui/motion.js`** and must respect Reduce Motion.
- Errors people can see use `AppError` with a message that says what happened and what to do.

## Pull requests

1. Open an issue first for anything bigger than a fix.
2. Add or update a test in `test/` when behavior changes.
3. Run `npm test`.
4. Add a line to `CHANGELOG.md` under an `Unreleased` heading.
5. Include a screenshot or a short recording for changes people can see.

By contributing you agree that your work is released under the [MIT License](LICENSE).
