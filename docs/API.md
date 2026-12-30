# Local API

The same server that powers the window answers on `http://127.0.0.1:47820` while SkillTube is open. If that port is taken it uses another one: **Connect agents** shows the current address and your key.

Send the key with every request:

```bash
curl http://127.0.0.1:47820/api/forges -H "Authorization: Bearer YOUR_KEY"
```

| Method | Path | Body | Does |
|---|---|---|---|
| `GET` | `/api/forges` | | Lists skills and projects |
| `POST` | `/api/forges` | `{ "url", "focus"?, "language"?, "track"? }`, `{ "urls": [] }` or `{ "text", "title"? }` | Makes skills |
| `GET` | `/api/forges/:id` | | Everything about one: steps, files, score |
| `PATCH` | `/api/forges/:id` | `{ "title"?, "description"?, "steps"? }` | Edits it and writes the files again |
| `DELETE` | `/api/forges/:id` | | Deletes it |
| `POST` | `/api/forges/:id/ask` | `{ "question" }` | Answers with citations |
| `POST` | `/api/forges/:id/improve` | | Applies the reviewer's suggestions |
| `POST` | `/api/forges/:id/cancel`, `/retry` | | Stops or repeats |
| `GET` | `/api/forges/:id/files/:name` | | One file |
| `GET` | `/api/forges/:id/zip` | | The skill folder |
| `POST` | `/api/projects` | `{ "name", "goal"?, "urls": [], "from"?: [] }` | Creates a project. `from` takes ids of finished skills |
| `POST` | `/api/projects/:id/videos` | `{ "urls": [], "from"?: [] }` | Adds videos or a playlist |
| `DELETE` | `/api/projects/:id/videos/:key` | | Removes a video |
| `POST` | `/api/projects/:id/combine` | | Makes or updates the skill |
| `GET` | `/api/search?q=` | | Searches YouTube |
| `GET` | `/api/transcript?url=` | | Captions as JSON and Markdown |
| `GET` | `/api/events` | | Live progress (server-sent events) |

`language` is `video`, `en` or `es`. Making a skill is not immediate: read `status` until it is `done` or `failed`, or listen to `/api/events`.

MCP clients use `http://127.0.0.1:47820/mcp` with the same key.
