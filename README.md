# Reip Quality · desktop edition

Everyday comfort for the [OpenCode](https://opencode.ai) desktop app: the agent asks instead of guessing, shows its steps,
stops before it breaks something and tells you what you could do next. [Wersja polska](README.pl.md)

![Next steps after a turn](docs/next.png)

## Install

Requires the [OpenCode desktop app](https://opencode.ai/download) 2.7 or newer and git. Open `~/.config/opencode/opencode.jsonc`
(on Windows `C:\Users\<you>\.config\opencode\opencode.jsonc`) and add the mod to `plugins`:

```jsonc
{
  "plugins": ["github:melunko/quality-opencode#main"]
}
```

Restart OpenCode and allow the mod when it asks. Everything works at once. `#main` keeps it up to date: OpenCode looks for a new version at
every start and once a day. To uninstall, remove the line. All three mods at once: [opencode-mods](https://github.com/melunko/opencode-mods).

## What it does

| | |
| --- | --- |
| **It asks instead of guessing** | When a missing detail would change the result, the agent first asks up to three short questions with ready answers. |
| **Steps** | In a task with several parts the agent writes a checklist and ticks it off while it works. |
| **Plan approval** | A finished plan gets buttons: build it, build it in a new conversation, or keep planning. |
| **Next steps** | After a turn: show the changes, run the tests, commit. Optionally written by the AI model. |
| **Improve my message** | The wand in the message field or `Alt+R` rewrites your message clearly. Press it again to get the original back. |
| **Safety net** | Asks before commands that delete folders or force a deletion, rewrite history, throw away uncommitted work, drop data or publish, and says why. |
| **Where were we?** | `/recap` sums up a conversation you come back to. |
| **Settings button** | A gear at the end of the title bar opens and closes the settings of the app. |

![A finished plan waits for your yes](docs/plan.png)

Each part can be switched off in **Settings › Reip mods › Reip Quality** (`/quality`); the wand and `/recap` only act when you call
them. In Polish when the app is, otherwise in English.

## Good to know

- **The safety net is a seat belt, not a sandbox.** It reads the text of shell commands. A plain `rm notes.txt` runs without a question, a script or an unusual spelling can get past it, and it steps aside when you let OpenCode accept every request.
- It only ever turns "allow" into a question. Your own `ask` and `deny` rules stay as they are.
- The steps come from the model, through OpenCode's own checklist tool, `todowrite`. If you switched that on yourself with `experimental.todo`, the original stays.
- Rewriting, recap and AI-written next steps send text to the model you already use, one extra request each. A recap reads the whole conversation, so a long one costs more. The built-in next steps are free.
- Questions and steps are on from the start. They add short instructions to the agent's requests and a few calls to its work, so it uses slightly more tokens.
- A message that mentions files with `@` is not rewritten, because the mentions would turn into plain words.
- Tested on Windows 11 with OpenCode 2.7.0. Linux and macOS have not been tested yet.
- OpenCode's plugin API for the desktop app is still experimental, so a future release can break something.

## Development

```sh
npm install --ignore-scripts
npm run check && npm test
```

`src` runs in OpenCode's server, `gui` in the window. `opencode-desktop --plugin-dir gui --plugin-hot` reloads the window part as you edit.

MIT
