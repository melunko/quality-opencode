import path from "node:path"
/** Programs of Windows by their full path: the folder OpenCode runs in is searched first and may hold a file of the same name. */
export const system = (...parts: string[]) => path.join(process.env.SystemRoot || "C:\\Windows", "System32", ...parts)
export const powershell = system("WindowsPowerShell", "v1.0", "powershell.exe")
