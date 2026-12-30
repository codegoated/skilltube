# Changelog

All notable changes to SkillTube. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org).

## [1.1.1] - 2026-12-30

### Fixed
- Videos that YouTube dubs automatically were read from the first dub in alphabetical order, usually Arabic. SkillTube now finds the original voice and reads its captions. Skills made from a dub can be corrected with **Make it again** in the skill's menu. In a project, use **Read it again** on the video and then **Update skill**.

### Changed
- The captions list shows the original language first and says which ones are dubs.

## [1.1.0] - 2026-12-30

### Added
- **Projects:** combine up to 25 videos, a playlist or skills from the library into one skill. Each video is studied once, the best of each is kept, and disagreements are explained. Videos can be added later.
- **About:** version, author, links, and updates that download, verify and install from GitHub releases.
- Every step of a project links to its own video, and the player switches between them.
- MCP tools `create_project` and `add_videos`.
- `Command N`, `Command F` and `Command ,` shortcuts, and arrow keys in tabs and menus.

### Changed
- New motion across the app: pages, tabs, menus, dialogs, lists and buttons move with one set of springs. It respects the system's Reduce Motion setting.
- The map draws its cables, moves nodes to their places, snaps when connecting, keeps momentum when dragged, and shows a pulse along the path while walking through.

### Security
- Codex now runs without its personal configuration, terminal, browser, plugins or connectors while it reads a transcript.

## [1.0.0] - 2026-12-30

### Added
- First version, not published: skills from YouTube, Instagram, transcripts and local files, the editable map, reviewer, five output files, questions with citations, MCP server and local API.

[1.1.1]: https://github.com/codegoated/skilltube/releases/tag/v1.1.1
[1.1.0]: https://github.com/codegoated/skilltube/releases/tag/v1.1.0
