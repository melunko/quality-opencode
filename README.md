# Reip Quality · desktop edition

Everyday comfort for the [OpenCode](https://opencode.ai) desktop app: the agent asks instead of guessing, tells you what it is
doing, stops before it breaks something and shows what you could do next. [Wersja polska](README.pl.md)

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
every start and once a day. To uninstall, remove the line. All my mods with one command: [opencode-mods](https://github.com/melunko/opencode-mods).

## What it does

| | |
| --- | --- |
| **It asks instead of guessing** | When a choice only you can make would change the result, the agent first asks up to three short questions with ready answers. |
| **Notes while it works** | The agent says what it is about to do, and then what it found, what looks wrong and what comes next. After five steps in silence the mod asks it for a note. It is also reminded to look at the files you attach. |
| **Ask mode** | Ask beside Build and Plan: the model only thinks, answers and asks. It has no tools, so it reads nothing in the project, changes nothing and runs nothing. |
| **Steps** | In work with three or more parts the agent writes a checklist and ticks it off. |
| **Plan approval** | A finished plan gets buttons: build it, build it in a new conversation, or keep planning. |
| **Next steps** | After a turn: show the changes, run the tests, commit. Optionally written by the AI model. |
| **Improve my message** | The wand in the message field or `Alt+R` rewrites your message clearly. Press it again to get the original back. |
| **Safety net** | Asks before commands that delete folders or force a deletion, rewrite history, throw away uncommitted work, drop data or publish, and says why. |
| **Where were we?** | `/recap` sums up a conversation you come back to. |
| **Work** | The button to the right of the model opens everything behind the agent’s words beside the conversation: pictures, changes, commands with their results and the files it read, live. A second press goes back to the usual view. The settings decide what it shows and how wide it is, or switch it off altogether. |
| **GitHub panel** | The history of the project as a tree, under the plus of the side panel. It shows commits, branches and where you are; point at one to see how much it changed. Buttons: commit, push, pull, new branch, go here, undo. With [Reip Looks](https://github.com/melunko/opencode-looks) the tree is dressed like your theme. |
| **Settings button** | A gear among the icons at the left of the title bar opens and closes the settings of the app. On Windows it takes the place of Automations, which the command palette still opens; elsewhere and in a narrow window it is at the end of the bar. |

![A finished plan waits for your yes](docs/plan.png)

![The GitHub panel in the Dreaming seals look](docs/github.webp)

Each part can be switched off in **Settings › Reip mods › Reip Quality** (`/quality`); the wand and `/recap` only act when you call
them. In Polish when the app is, otherwise in English.

## Good to know

- **The safety net is a seat belt, not a sandbox.** It reads the text of shell commands. A plain `rm notes.txt` runs without a question, a script or an unusual spelling can get past it, and it steps aside when you let OpenCode accept every request.
- It only ever turns "allow" into a question. Your own `ask` and `deny` rules stay as they are.
- **The GitHub panel uses only your own git and your own account.** It works with any remote, not only GitHub. While it is open it asks the remote for news, at most once in five minutes. "Commit" takes every changed file, so keep files with secrets in `.gitignore`; point at their number to see which ones.
- **Undoing loses nothing.** A pushed commit gets its opposite as a new one, and an undone commit or branch can be brought back for 7 days. The mod never forces a push. When a pull would end in a conflict, everything stays as it was.
- The steps come from the model, through OpenCode's own checklist tool, `todowrite`. If you switched that on yourself with `experimental.todo`, the original stays.
- Rewriting, recap and AI-written next steps send text to the model you already use, one extra request each. A recap reads the whole conversation, so a long one costs more. The built-in next steps are free.
- Questions, notes and steps are on from the start. Together they add about 500 tokens to each request, and a few sentences to the agent's work. The request to ask or to write a note, about 50 tokens each time, stays in what the model reads, and you do not see it. Were it gone from the next request, some providers would charge the full price for the whole conversation again and Claude would lose what it thought.
- **Ask mode starts light.** Without tools a question costs less. Changing to or from Ask in a long conversation makes the model read all of it once at full price, because its list of tools changes.
- **DeepSeek works in silence.** What it writes beside a tool call often gets lost on the way, or the call itself breaks. So it gets an `a_note` field in the tools, about 500 more tokens per request, and the mod shows you such a note every few steps. Other silent models are only reminded, and Nemotron 3 Ultra often ignores that.
- How well a model asks depends on the model. We gave four models (DeepSeek V4.1 Flash, Nemotron 3 Ultra, Particle 1, Claude Haiku 5.5) three small tasks that leave a choice open. With the mod they asked in 44 of 47 runs, without it in 2 of 18. Tasks that left nothing open brought no question.
- The words about notes are the ones DeepSeek gives [its own agent](https://github.com/deepseek-ai/deepseek-harness); OpenCode itself tells DeepSeek nothing about them.
- To keep only the agent’s words in the conversation, choose once Settings › Preferences › Timeline › Text only; a mod cannot change that. Work reads the conversation on your computer and sends nothing. Steps from before a conversation was compacted no longer show in it.
- **A prompt to copy stays in one block**, also with a log or a command inside. The agent is told how to mark such a block. With models that answer in the format of chat completions, such as DeepSeek, the mod also corrects the backticks around it as the answer comes in, and changes nothing else in it.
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
