# Quality OpenCode

Everyday comfort for the [OpenCode](https://opencode.ai) terminal. Press **F1** and pick what you want to do in plain
words. [Wersja polska](README.pl.md)

![The agent's steps are ticked off while it works](docs/steps.png)

## In the desktop app

The app already has a menu, a queue, thumbnails, changed files and the reason behind a warning, so the mod adds only what is missing: questions before work, steps, the safety net, buttons for a finished plan, next steps, **Improve my message** (the wand or `Alt+R`, again to go back) and `/recap`. Switch the parts in **Settings › Quality OpenCode** (`/quality`); the settings are shared with the terminal.

On the first start OpenCode asks whether to enable the plugin and lists what it may do. The desktop plugin API is still experimental, so a future release can break this part.

## Install

Requires OpenCode 2.6 or newer.

```sh
opencode plugin add github:melunko/quality-opencode
```

## What it does

| | |
| --- | --- |
| **See what it does** | While the agent works, its steps are ticked off above the message field, together with what it is doing right now. In a wide window they are also listed in OpenCode's side panel. |
| **See what it sees** | Pictures the agent looks at appear as thumbnails. Click one to enlarge it, `←` `→` to browse, also when the work is done. |
| **A side panel worth its space** | How far the conversation is from its summary, what waits in the queue, the last three pictures, the changed files and the cost of helpers. It grows with the window; in a narrow one a single row above the message field stays. Click a part to open it. |
| **F1: one plain menu** | "Undo the last message and its changes" instead of a list of commands. Shows the real shortcut next to each action. |
| **It asks instead of guessing** | When a missing detail would change the result, the agent first asks up to three short questions with ready answers. |
| **Plan approval** | A finished plan gets buttons: build it, build it in a new conversation, or keep planning. |
| **Next steps** | After a turn: show the changes, run the tests, commit. Optionally written by the AI model. |
| **One after another** | `/queue run the tests` waits until the agent is done. What you send without it reaches the agent while it works, so OpenCode's `/btw` is hidden. |
| **Better prompts** | `Alt+R` rewrites your message clearly. Press it again to get the original back. |
| **Safety net** | Asks before commands that delete folders or force a deletion, rewrite history, throw away uncommitted work, drop data or publish, and says why. |
| **Pictures** | Chips above the message: click to enlarge, `×` to remove. On Windows `Ctrl+V` and `Ctrl+O` attach pictures to an answer when the agent asks something. |
| **Where were we?** | `/recap` sums up a conversation you come back to. |
| **Familiar keys** | `Ctrl+A`, `Home`, `Ctrl+Shift+arrows` and `Ctrl+Y` as in other Windows programs. |
| **Taskbar status** | Working, waiting for you, or failed, on the taskbar button in Windows Terminal and other terminals with OSC 9;4. |
| **Start from File Explorer** | Type `opencode` into the address bar of any folder and it opens right there, even when an OpenCode shortcut lies in that folder. Windows only. |
| **Windows that fit** | Menus, lists and pictures grow with the terminal, so long names are no longer cut off. |
| **Models by ID** | Paste an ID such as `anthropic/claude-opus-5`, or type it, in the model list (`Ctrl+X M`) and it goes to that model. |
| **Start screen** | Continue the last conversation, get to know the project, find problems, plan something. |

Each part can be switched off in `/quality`; F1, `Alt+R` and `/recap` only act when you call them. English and Polish.

![F1: one plain menu](docs/menu.png)

![Next steps after a turn](docs/next.png)

## Good to know

- **The safety net is a seat belt, not a sandbox.** It reads the text of shell commands. A plain `rm notes.txt` runs without a question, a script or an unusual spelling can get past it, and it steps aside when you let OpenCode accept every request.
- It only ever turns "allow" into a question. Your own `ask` and `deny` rules stay as they are.
- Searching by ID finds models that OpenCode lists for your connected accounts. It does not add a model that is missing from that list.
- The steps come from the model. If it does not list any, you see its last three actions instead.
- They use OpenCode's own checklist tool, `todowrite`, which is switched off by default in 2.6. If you switched it on with `experimental.todo`, the original stays.
- The changed files in the side panel are those of this conversation, compared through git. In a folder without git only the files the agent edited itself are listed, without line counts.
- Thumbnails are sharp in terminals with Kitty or Sixel graphics. Elsewhere they are drawn with coloured blocks.
- Rewriting, recap and AI-written next steps send text to the model you already use, one extra request each. A recap reads the whole conversation, so a long one costs more. The built-in next steps are free.
- Questions and steps are on from the start. They add short instructions to the agent's requests and a few calls to its work, so it uses slightly more tokens.
- To start from the address bar, the name `opencode.exe` is registered for your Windows user (App Paths in the registry, no administrator rights). Switching it off in `/quality` removes the entry, so do that before you uninstall the plugin; an entry of another program is left alone.
- Copied pictures work on Windows. Attaching a picture from the clipboard to an answer also depends on your terminal.
- It is tested on Windows 11 with OpenCode 2.6.7. Linux and macOS have not been tested yet.
- Pictures, shortcuts and rewriting use OpenCode's message field, wide windows and model IDs its dialogs, and the wider side panel its layout. None of them has a public plugin API. A future release can break them.

## Development

```sh
npm install --ignore-scripts
npm run check && npm test
```

MIT
