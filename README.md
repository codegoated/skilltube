<div align="center">

<img src="docs/images/banner.png" alt="SkillTube" width="640">

### Turn tutorial videos into skills your AI agents can follow

Paste a YouTube link. Get a `SKILL.md` with every step, checkpoint and decision, each one linked to the second it was said.

[![Release](https://img.shields.io/github/v/release/codegoated/skilltube?color=e0121e)](https://github.com/codegoated/skilltube/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-e0121e)](LICENSE)
![Platform](https://img.shields.io/badge/macOS-14%2B%20Apple%20Silicon-e0121e)
![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-e0121e)

[Download](https://github.com/codegoated/skilltube/releases/latest) · [What it solves](#what-it-solves) · [How it works](#how-it-works) · [Connect your agent](#connect-your-agent) · [Privacy](PRIVACY.md)

</div>

![The map of a skill: every step is a node, with branches and checkpoints](docs/images/map.png)

## What it solves

The best way to do almost anything is explained in a video somewhere. Your AI agent cannot use it from there.

| The problem | What SkillTube does |
|---|---|
| **You keep rewatching the same tutorial** to find one setting at minute 14. | Maps the whole process into steps. Click a step and the video jumps to that second. |
| **Agents improvise** when you say "do it like in this video". | Writes an ordered skill with exact values, expected results and what to do when something branches. |
| **AI summaries drop the details** you need, or make them up. | Every step quotes the video, and the quote is matched against the transcript. Steps that cannot be confirmed are marked. |
| **One video never covers everything**, and five videos contradict each other. | Projects study up to 25 videos, keep the best of each, and explain which advice they chose when the videos disagree. |
| **Letting an agent run a whole process is risky.** | Marks who does each step (AI, automation or a person) and stops before payments, publishing, deleting or using private data. |
| **What your team learns from videos stays in someone's head.** | Also writes a standard operating procedure for people, a prompt for any chat, and a config for agent frameworks. |
| **Another subscription** to turn links into text files. | Runs on your Mac with the Claude or ChatGPT plan you already have, an API key, or a local model. |

## Features

- **Projects.** Combine many videos, whole playlists or skills you already made into one skill. Add more videos any time: only the new ones are studied.
- **A map you can edit.** Drag, connect, branch, insert steps, name conditions, undo. What you draw is written into the files.
- **Walk through.** Follow the flow step by step before trusting an agent with it.
- **Many sources.** YouTube videos, Shorts and finished streams, public Instagram reels, pasted transcripts, `.srt` and `.vtt` files, and local video or audio.
- **Videos without captions** are transcribed on your Mac (macOS 26 or later).
- **A reviewer.** A second pass scores clarity, specificity, safety and testability, and sends the draft back when something is missing.
- **Ask the videos.** Answers come only from what was said, with links to the moment.
- **Five plain files** you can read, edit, diff and version. Install them in Claude Code, Codex, Cursor or a single project, or download a ZIP.
- **MCP server and local API**, so agents can find videos and make skills without leaving the chat.
- English and Spanish, light and dark, and updates from inside the app.

<table>
<tr>
<td width="50%"><img src="docs/images/project.png" alt="A project: several videos and what each one adds"></td>
<td width="50%"><img src="docs/images/making.png" alt="A skill being made, with its steps appearing live"></td>
</tr>
<tr>
<td align="center"><sub>What each video adds to the skill</sub></td>
<td align="center"><sub>Steps appear while the skill is being made</sub></td>
</tr>
</table>

## Install

1. Download the `.dmg` from the [latest release](https://github.com/codegoated/skilltube/releases/latest).
2. Drag **SkillTube** onto **Applications** and open it.
3. macOS says it cannot verify the developer, because the app is not signed with a paid Apple certificate. Go to **System Settings > Privacy & Security** and press **Open Anyway**. You do this once.

**You need** a Mac with Apple Silicon, macOS 14 or later, and one of these:

| AI | What you need |
|---|---|
| Claude plan | [Claude Code](https://code.claude.com/docs) installed and signed in |
| ChatGPT plan | [Codex CLI](https://github.com/openai/codex) installed and signed in |
| API key | Anthropic, OpenAI, Gemini, Grok, DeepSeek or OpenRouter |
| Local model | Ollama or LM Studio. Use a capable model: small ones struggle with long videos |

Later versions install themselves from **About > Update now**.

## How it works

```mermaid
flowchart LR
  A[Video] --> B[Transcriber<br/>captions or speech]
  B --> C[Mapper<br/>steps, branches, who does what]
  C --> D[Reviewer<br/>scores 0 to 100]
  D -- something is missing --> C
  D --> E[Writer<br/>five files]
  V[More videos] --> S[Study each one once] --> M[Combiner<br/>best of each, conflicts resolved] --> D
```

| File | For |
|---|---|
| `SKILL.md` | Agents. Follows the open [Agent Skills](https://agentskills.io) format |
| `SOP.md` | People. A standard operating procedure with approvals and a final checklist |
| `prompt.txt` | Any chat assistant |
| `agent.json` | Agent frameworks and automation tools: steps, modes, checkpoints, sources |
| `references/transcript.md` | Everything said, linked to its moment |

A step in a `SKILL.md` looks like this:

```markdown
### 6. Approve the draft before sending

`Human` · [08:30, video 2](https://youtu.be/...?t=510)

> ✋ **Checkpoint:** Get approval before continuing. Stop and wait for the user to confirm.

- Read the draft in the original thread.
- Check the order number and the refund amount.

**Expected:** The draft is approved or has notes.

**Next:** Approved: go to step 8. Needs changes: go to step 5.
```

## Connect your agent

Open **Connect agents** in the app and press **Connect** for Claude Code or Codex. For Claude Desktop, Cursor and others, copy the settings shown there.

| Tool | What it does |
|---|---|
| `find_videos` | Search YouTube |
| `forge_video` | Turn a video into a skill |
| `create_project` | Combine several videos or a playlist into one skill |
| `add_videos` | Add more videos to a project |
| `get_forge` | Follow the progress and read the `SKILL.md` |
| `get_file` | Read any of the files |
| `list_forges` | Look through your library |
| `get_transcript` | Read captions. Uses no AI |
| `ask_video` | Ask about a video and get the moments |

Then ask: *"Find three good videos about cold email, combine them with SkillTube and follow the skill."*

There is also a local web API. See [docs/API.md](docs/API.md).

## Build from source

Needs macOS with the Xcode command line tools and Node.js 22 or later.

```bash
git clone https://github.com/codegoated/skilltube.git
cd skilltube
npm install
npm test
npm start            # run it
./build.sh arm64     # make the .app, .dmg and .zip
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the code is organized. There are no runtime dependencies: only Electron and its packager, for building.

## Good to know

- AI makes mistakes. Check important steps against the video.
- Use videos you have the right to work from, and follow the terms of YouTube, Instagram and the creator. Credit them: every skill keeps its sources.
- YouTube and Instagram change their pages now and then. If reading stops working, look for an update or [open an issue](https://github.com/codegoated/skilltube/issues/new/choose).
- Private, members-only and age-restricted videos cannot be read.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). For security problems, follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## License

[MIT](LICENSE) © 2026 [Codegoated](https://github.com/codegoated). Third-party components are listed in [NOTICES.md](NOTICES.md).

SkillTube is an independent project. It is not affiliated with YouTube, Google, Instagram, Meta, Anthropic, OpenAI or n8n.
