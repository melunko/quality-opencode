/** Commands that throw away work or reach other people. This is a seat belt, not a sandbox: it reads the text of a
 * command, so a script or an unusual spelling can get past it. */
export type Danger = "delete" | "history" | "uncommitted" | "database" | "publish" | "infrastructure" | "disk" | "remoteScript"

/** One simple command. inputs are the commands whose output it gets, through a pipe or as "$(…)"; text is its heredoc. */
interface Command { words: string[]; inputs: Command[]; text: string }

/** Splits a line into simple commands by the rules that bash, PowerShell and cmd have in common. */
function parse(line: string): Command[] {
  const found: Command[] = []
  let at = 0
  function group(end: string, depth: number): Command[] {
    const inside: Command[] = [], waiting: [Command, string][] = []
    let current: Command = { words: [], inputs: [], text: "" }
    let word: string | undefined, target = false
    const next = (piped = false) => {
      finish()
      const last = current
      if (last.words.length || last.inputs.length) { found.push(last); inside.push(last) }
      current = { words: [], inputs: piped ? [last] : [], text: "" }
      target = false
    }
    const finish = () => {
      const done = word
      word = undefined
      if (done === undefined) return
      if (target) target = false // the file of a redirection
      else if (done === "then" || done === "do" || done === "else") next()
      else current.words.push(done)
    }
    const nested = (close: string) => { if (depth < 40) current.inputs.push(...group(close, depth + 1)) }
    const substitution = () => {
      if (line.startsWith("$(", at)) { at += 2; nested(")"); return true }
      // A backtick runs a command in bash; in PowerShell it only escapes, and rarely comes in pairs.
      if (line[at] === "`" && line.indexOf("`", at + 1) > 0) { at++; nested("`"); return true }
      return false
    }
    while (at < line.length) {
      if (substitution()) { word ??= ""; continue }
      const char = line[at++]!, following = line[at]
      if (char === end) break
      if ((char === "\\" || char === "`") && (following === "\n" || following === "\r")) at += following === "\r" ? 2 : 1
      // At the end of a Windows path the backslash escapes nothing: Remove-Item .\dist\ -Recurse, cd C:\; git status.
      else if (char === "\\" && following && /["'\\$`;&|(){}<>\s]/.test(following) && !(/[\s;&|]/.test(following) && (/^(\w:|\.{1,2}$)|\\/.test(word ?? "") || /^\s+[-/]/.test(line.slice(at, at + 20))))) { word = (word ?? "") + following; at++ }
      // A here-string of PowerShell ends only at '@ on a line of its own.
      else if (char === "@" && /^["'][ \t]*\r?\n/.test(line.slice(at, at + 40))) {
        const stop = line.indexOf(`\n${following}@`, at), last = stop < 0 ? line.length : stop
        let value = ""
        for (at++; at < last;) if (following !== "\"" || !substitution()) value += line[at++]
        at = Math.max(at, last + 3)
        word = (word ?? "") + value
      }
      else if (char === "'") { const stop = line.indexOf("'", at); word = (word ?? "") + line.slice(at, stop < 0 ? undefined : stop); at = stop < 0 ? line.length : stop + 1 }
      else if (char === "\"") {
        let value = ""
        while (at < line.length && line[at] !== "\"") {
          if (substitution()) continue
          // "C:\build\" ends here, unlike "say \"hi\"".
          if (line[at] === "\\" && line[at + 1] === "\"" && !/^(\w:|\.{1,2}|~|\$\w+)\\/.test(value)) at++
          value += line[at++]
        }
        at++
        word = (word ?? "") + value
      }
      else if (char === "#" && word === undefined) { const stop = line.indexOf("\n", at); at = stop < 0 ? line.length : stop }
      else if (char === "\n") {
        next()
        for (const [command, name] of waiting.splice(0)) {
          const lines = line.slice(at).split("\n"), last = lines.findIndex(text => text.trim() === name)
          command.text = lines.slice(0, last < 0 ? undefined : last).join("\n")
          at += command.text.length + (last < 0 ? 0 : lines[last]!.length + 1)
        }
      }
      else if (char === "&" && (following === ">" || line[at - 2] === ">")) continue // 2>&1
      else if (char === ";" || char === "&" || char === "|") { if (following === char || (char === "|" && following === "&")) at++; next(char === "|" && following !== "|") }
      else if (char === "(") { nested(")"); word ??= "" }
      else if (char === ")") next()
      else if (char === "{" && line[at - 2] !== "$" && following !== "}" && (word === undefined || /\s/.test(following ?? " "))) next()
      else if (char === "}" && word === undefined) next()
      else if (char === "<" && following === "<" && line[at + 1] !== "<") {
        const name = /^<[-~]?\s*(["']?)([\w.-]+)\1/.exec(line.slice(at, at + 200))
        if (name) { waiting.push([current, name[2]!]); at += name[0].length }
      }
      else if (char === "<" && following === "(") continue
      else if (char === "<" || char === ">") { if (word && /^\d$/.test(word)) word = undefined; finish(); while (line[at] === char) at++; target = true }
      else if (/\s/.test(char)) finish()
      else word = (word ?? "") + char
    }
    next()
    return inside
  }
  while (at < line.length) group("", 0)
  return found
}

/** Commands that start another one, each with its one-letter options that take a value. */
const wrappers: Record<string, string> = { nice: "n", stdbuf: "ioe", timeout: "sk", sudo: "ugpCrtTUDRh", doas: "uC", xargs: "InPLdaEs", env: "uCS", time: "fo", exec: "a", npx: "pc", bunx: "p", nohup: "", command: "", call: "", if: "", elif: "", while: "", until: "", "!": "" }
function resolve(words: readonly string[]): [name: string, args: string[]] {
  let index = 0
  for (;;) {
    while (/^\w+=/.test(words[index] ?? "")) index++
    if (/^\$[\w:]+$/.test(words[index] ?? "") && words[index + 1] === "=") index += 2 // $out = git push
    const name = (words[index] ?? "").replace(/^\$[\w:]+=/, "").replace(/^@/, "").replace(/^.*[/\\]/, "").replace(/\.(exe|cmd|bat)$/i, "").toLowerCase()
    const values = Object.hasOwn(wrappers, name) ? wrappers[name] : undefined
    if (values === undefined) return [name, words.slice(index + 1)]
    for (index++; words[index]?.startsWith("-"); index++) if (words[index]!.length === 2 && values.includes(words[index]![1]!)) index++
    if (name === "timeout") index++ // how long
    if (name === "if") {
      while (/^(\/i|not)$/i.test(words[index] ?? "")) index++
      if (/^(exist|defined)$/i.test(words[index] ?? "")) index += 2
      else if (words[index]?.includes("==")) index++
    }
  }
}
/** The subcommand and what follows it: "push" in git -C repo push --force. */
function verb(args: readonly string[], takesValue: RegExp): [name: string, args: readonly string[]] {
  let index = 0
  while (args[index]?.startsWith("-")) index += takesValue.test(args[index]!) ? 2 : 1
  return [args[index] ?? "", args.slice(index + 1)]
}
const shell = /^((ba|z|da|k)?sh|cmd|powershell|pwsh|eval)$/, database = /^(psql|mysql|mariadb|sqlite3?|sqlcmd|duckdb|clickhouse-client)$/
const lost = /\b(drop\s+(table|database|schema)|truncate\s+table)\b|\bdelete\s+from\s+[\w."`[\]]+\s*(;|["']|$)/i
/** What these get is text to show, to search for or to pick tests by. */
const readers = /^(pytest|jest|vitest|mocha|phpunit|rspec|[ef]?grep|rg|ag|findstr|select-string|sls|echo|printf|write-host|write-output|cat|type|get-content|head|tail|less|sed|awk|jq|git|gh|diff)$/
const downloads = ({ words, inputs }: Command): boolean => /^(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)$/.test(resolve(words)[0]) || words.some(word => /downloadstring/i.test(word)) || inputs.some(downloads)
/** What a command hands on; a piped string is a command without a name. */
const contents = ({ words, inputs, text }: Command): string => [text, words.slice(/\s/.test(words[0] ?? "") ? 0 : 1).join(" "), ...inputs.map(contents)].join("\n")

function judge(command: Command, depth: number): Danger | undefined {
  const [name, args] = resolve(command.words)
  const has = (pattern: RegExp, list: readonly string[] = args) => list.some(arg => pattern.test(arg))
  if (/^mkfs(\.|$)|^(diskpart|format-volume|clear-disk)$/.test(name) || (name === "format" && has(/^[a-z]:$/i)) || (name === "dd" && has(/^of=\/dev\//))) return "disk"
  if (name === "rimraf") return "delete"
  if (name === "rm" && has(/^(-[a-z]*[rf][a-z]*|--recursive|--force)$/i)) return "delete"
  if (/^(rmdir|rd|del|erase|remove-item|ri)$/.test(name) && has(/^((\/{1,2}[sqf])+|-r|-rec\w*|-fo\w*)(:\$true)?$/i)) return "delete"
  if (name === "find" && (has(/^-delete$/) || args.some((arg, index) => /^-(exec|ok)(dir)?$/.test(arg) && /(^|\/)rm$/.test(args[index + 1] ?? "")))) return "delete"
  if (name === "truncate" && /(^|\s)(-s|--size)[\s=]*0(\s|$)/.test(args.join(" "))) return "delete"
  if (name === "git") {
    const [action, rest] = verb(args, /^(-[cC]|--git-dir|--work-tree|--namespace)$/)
    const forced = has(/^(-[a-z]*f[a-z]*|--force)$/i, rest)
    if (action === "clean" && forced && !has(/^(-[a-z]*n[a-z]*|--dry-run)$/, rest)) return "delete"
    if (action === "push" && (forced || has(/^(--force-with-lease(=.*)?|--delete|-d|--mirror|--prune|[+:].+)$/, rest))) return "history"
    if (/^filter-(branch|repo)$/.test(action) || (action === "branch" && (has(/^-\w*D/, rest) || (forced && has(/^(-\w*d\w*|--delete)$/, rest))))) return "history"
    if (action === "reset" && has(/^--hard$/, rest)) return "uncommitted"
    if (action === "checkout" && (forced || has(/^(--|\.)$/, rest))) return "uncommitted"
    if (action === "switch" && (forced || has(/^--discard-changes$/, rest))) return "uncommitted"
    if (action === "restore" && (!has(/^(--staged|-S)$/, rest) || has(/^(--worktree|-\w*W\w*)$/, rest))) return "uncommitted"
    if (action === "stash" && has(/^(drop|clear)$/, rest.slice(0, 1))) return "uncommitted"
  }
  if (name === "gh" && /^(repo|release)$/.test(args[0] ?? "") && args[1] === "delete") return "history"
  if (/^(npm|pnpm|yarn|bun|cargo|gem|twine|poetry)$/.test(name) && !has(/^--dry-run$/)) {
    const takesValue = name === "npm" ? /^(-w|--workspace|--prefix|--registry|-C)$/ : /^(-C|--dir|--filter|-F|--registry|--cwd|--directory)$/
    let [action, rest] = verb(args, takesValue)
    if (action === "workspace") [action, rest] = verb(rest.slice(1), takesValue)
    if (/^(publish|upload|push)$/.test(action) || (/^(npm|run|workspaces)$/.test(action) && rest.includes("publish"))) return "publish"
  }
  if (/^(terraform|tofu)$/.test(name) && /^(apply|destroy)$/.test(verb(args, /^$/)[0])) return "infrastructure"
  if (name === "kubectl") {
    const takesValue = /^(-n|--namespace|--context|--kubeconfig|--cluster|--user|-c|--container)$/
    const [action, rest] = verb(args, takesValue)
    if (action === "delete") return "infrastructure"
    if (action === "exec") return judge({ ...command, words: rest.includes("--") ? rest.slice(rest.indexOf("--") + 1) : [...verb(rest, takesValue)[1]] }, depth)
  }
  if (name === "helm" && /^(uninstall|delete)$/.test(verb(args, /^(-n|--namespace|--kube-context|--kubeconfig)$/)[0])) return "infrastructure"
  if (name === "aws") { const [service, rest] = verb(args, /^--(profile|region|endpoint-url|output)$/); if (service === "s3" && /^(rb|rm)$/.test(rest[0] ?? "")) return "infrastructure" }
  if (name === "docker" || name === "docker-compose") {
    const [action, rest] = name === "docker" ? verb(args, /^(-H|--host|-c|--context|--config)$/) : ["compose", args]
    if (/^(system|volume)$/.test(action) && (rest[0] === "prune" || (action === "volume" && rest[0] === "rm"))) return "infrastructure"
    const inside = (options: readonly string[]) => judge({ ...command, words: [...verb(options, /^(-u|--user|-w|--workdir|-e|--env|--env-file|--index)$/)[1]] }, depth)
    if (action === "exec") return inside(rest)
    if (action === "compose") {
      const [step, options] = verb(rest, /^(-f|--file|-p|--project-name|--profile|--env-file|--project-directory)$/)
      if (step === "down" && has(/^(-v|--volumes)$/, options)) return "infrastructure"
      if (step === "exec") return inside(options)
    }
  }
  if (name === "ssh") return danger(verb(args, /^-[bcDEeFIiJLlmOopQRSWw]$/)[1].join(" "), depth + 1)
  if (name === "wsl") { const [first, rest] = verb(args, /^(-d|--distribution|-u|--user|--cd)$/); return judge({ ...command, words: [first, ...rest] }, depth) }
  // A shell runs what it is fed; python and node do so only when they get no program of their own.
  const feeds = shell.test(name) || /^(iex|invoke-expression|source|\.)$/.test(name) || (/^(python3?|node)$/.test(name) && (!args.length || args[0] === "-"))
  if (feeds && command.inputs.some(downloads)) return "remoteScript"
  if (name === "dropdb" || command.words.some(word => /^db:(drop|reset)$/.test(word)) || (command.words.some(word => /^(prisma|drizzle-kit)$/.test(word)) && has(/^(reset|--force-reset|--accept-data-loss)$/))) return "database"
  if (database.test(name) ? lost.test(contents(command)) || /\btruncate\s+\w/i.test(contents(command)) : !readers.test(name) && args[0] !== "test" && lost.test(command.words.join(" "))) return "database"
  if (shell.test(name)) {
    const option = args.findIndex(arg => /^(-\w*c|-command|\/{1,2}[ck])$/i.test(arg)) // Git Bash needs cmd //c
    const [first, rest] = verb(args, /^-(executionpolicy|ep|ex|version|workingdirectory|wd|windowstyle|w)$/i)
    const script = option >= 0 ? args.slice(option + 1) : /^(powershell|pwsh|eval)$/.test(name) ? [first, ...rest] : []
    return danger(script.join(" "), depth + 1) ?? danger([command.text, ...command.inputs.map(contents)].join("\n"), depth + 1)
  }
}
export function danger(line: string, depth = 0): Danger | undefined {
  if (depth > 5) return // a shell in a shell in a shell
  // A backtick at the end of a line continues it in PowerShell and can close a substitution in bash, so try both.
  const continued = line.replace(/(\s)`[ \t]*\r?\n/g, "$1")
  try {
    for (const text of continued === line ? [line] : [line, continued]) for (const command of parse(text)) { const found = judge(command, depth); if (found) return found }
  } catch { /* nested beyond reason; the check must never stop a command by failing */ }
}
