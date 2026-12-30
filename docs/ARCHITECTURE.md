# Architecture

SkillTube is an Electron app with a small local server. The window, the REST API and the MCP endpoint all talk to the same engine.

```mermaid
flowchart TB
  W[Window<br/>ui/] -->|HTTP + events| S[Local server<br/>src/server.mjs]
  M[Agents over MCP] --> S
  X[stdio bridge<br/>src/stdio.mjs] --> S
  S --> F[Engine<br/>forge.mjs + project.mjs]
  F --> Y[youtube.mjs / media.mjs]
  F --> L[llm.mjs]
  F --> R[render.mjs]
  F --> D[(store.mjs<br/>JSON files)]
  U[updater.mjs] --> G[GitHub releases]
```

| File | Responsibility |
|---|---|
| `main.mjs` | Window, file pickers, starts everything |
| `src/server.mjs` | Interface, REST API, live events, MCP endpoint, access control |
| `src/mcp.mjs`, `src/stdio.mjs` | MCP tools, and the bridge for agents that start servers themselves |
| `src/forge.mjs` | One video: read, map, review, write. Queue, editing, questions |
| `src/project.mjs` | Many videos: study each once, combine, trace quotes to the right video |
| `src/workflow.mjs` | Instructions and JSON schemas for each AI role |
| `src/graph.mjs` | The flow between steps: branches, loops, rewiring after edits |
| `src/render.mjs` | Turns the map into the five files, and the checks that need no AI |
| `src/transcript.mjs` | Paragraphs, subtitle formats, matching quotes to seconds |
| `src/youtube.mjs`, `src/media.mjs` | Captions, search, playlists, audio and on-device speech |
| `src/llm.mjs` | One `ask()` for every provider, always returning checked JSON |
| `src/updater.mjs` | Checks, downloads, verifies and swaps the app |
| `helper/transcribe.swift` | Speech to text with Apple's on-device models |
| `ui/app.js` | Pages and state |
| `ui/map.js` | The node canvas |
| `ui/project.js`, `ui/about.js` | Projects and About |
| `ui/controls.js`, `ui/motion.js`, `ui/dom.js` | Controls, movement, elements |

## Decisions worth knowing

- **The AI writes a map, not files.** The files are rendered from it by code, so the same map always gives the same files and an edit on the map never costs another AI call.
- **Quotes are checked by code.** The AI must copy 6 to 14 words per step. The matcher finds them in the transcript and sets the real second. Without a match the step is marked.
- **Steps have stable ids.** The AI works with step numbers and the app with ids, so moving a step does not break a branch.
- **Studies are kept.** Adding a video to a project only studies that one, then combines again.
- **A failed update keeps the last good skill.**
