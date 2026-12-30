# Privacy

SkillTube runs on your computer. It has no accounts, no servers of its own, no analytics and no tracking.

## What is stored, and where

Your skills, transcripts and settings are in `~/Library/Application Support/SkillTube`. API keys are in `settings.json` in that folder, as plain text readable only by your user account. Delete the folder to remove everything.

## What leaves your computer

| When | What | Who receives it |
|---|---|---|
| You read a video | The request for its page and captions | YouTube or Instagram |
| You make a skill or ask a question | The transcript, title and description of the video, the draft and your question | The AI you chose in Settings. Nothing leaves with a local model |
| You play a video or see its picture | The request for the player or image | YouTube |
| SkillTube looks for updates | A request with no personal data | GitHub. You can turn it off in About |
| First reel or video without captions | A download of [yt-dlp](https://github.com/yt-dlp/yt-dlp) | GitHub |
| First transcription in a language | A download of Apple's speech model | Apple |

Speech is transcribed on your Mac. The audio is not uploaded. Each of those companies applies its own privacy policy.

## Agents you connect

An agent you connect over MCP can read your library and make skills through SkillTube. The connection uses a key that is created on your computer. Do not share it.
