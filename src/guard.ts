/** Commands that throw away work or reach other people. This is a seat belt, not a sandbox: it reads the text of a
 * command, so a script or an unusual spelling can get past it. */
export type Danger = "delete" | "history" | "uncommitted" | "database" | "publish" | "infrastructure" | "disk" | "remoteScript"
const rules: [Danger, RegExp][] = [
  ["disk", /\b(mkfs(\.\w+)?|diskpart|format-volume|clear-disk)\b|\bformat\s+[a-z]:|\bdd\b[^|;&]*\bof=\/dev\//i],
  ["delete", /(^|[\s;&|(])rm\s+(-\w+\s+)*-\w*[rf]|(^|[\s;&|(])(rmdir|rd)\s+.*\/s\b|\bdel\s+.*\/s\b|\b(remove-item|ri)\b[^|;]*-(r|rec|recurse|force|fo)\b|\bfind\b[^|;&]*\s-delete\b|\bgit\s+clean\b[^|;&]*\s-\w*[fd]/i],
  ["history", /\bgit\s+push\b[^|;&]*(\s--force(-with-lease)?\b|\s-f\b|\s\+\S|\s--delete\b)|\bgit\s+(filter-branch|filter-repo)\b|\bgit\s+branch\b[^|;&]*\s-D\b|\bgh\s+(repo|release)\s+delete\b/],
  ["uncommitted", /\bgit\s+reset\b[^|;&]*\s--hard\b|\bgit\s+checkout\b[^|;&]*(\s--\s|\s\.(\s|$)|\s-f\b)|\bgit\s+restore\b(?![^|;&]*--staged)|\bgit\s+stash\s+(drop|clear)\b/],
  ["database", /\b(drop\s+(table|database|schema)|truncate\s+(table\s+)?\w+)\b|\bdelete\s+from\s+[\w."`]+\s*(;|"|'|$)|\b(prisma|drizzle-kit)\b[^|;&]*\b(reset|--force-reset|--accept-data-loss)\b|\bdb:(drop|reset)\b|\bdropdb\b/i],
  ["publish", /\b(npm|pnpm|yarn|bun|cargo|gem|twine|poetry)\s+(publish|upload|push)\b(?![^|;&]*--dry-run)/i],
  ["infrastructure", /\bterraform\s+(apply|destroy)\b|\bkubectl\s+delete\b|\bhelm\s+uninstall\b|\bdocker\s+(system|volume)\s+prune\b|\bdocker\s+volume\s+rm\b|\baws\s+s3\s+(rb|rm)\b/i],
  ["remoteScript", /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^;&]*\|\s*(sudo\s+)?(ba|z|da)?(sh|iex|invoke-expression|python3?|node)\b/i],
]
export function danger(command: string): Danger | undefined {
  // Text in a commit message is not a command.
  const code = command.replace(/(\s(-m|--message)[ =])("(?:[^"\\]|\\.)*"|'[^']*')/g, "$1x")
  return rules.find(([, pattern]) => pattern.test(code))?.[0]
}
