const en = {
  title: "Quality OpenCode",
  // F1 menu
  what: "What do you want to do?", search: "Type what you are looking for",
  talk: "Conversation", work: "Work", setup: "Set up",
  newChat: "Start a new conversation", oldChat: "Go back to an earlier conversation", recap: "Remind me where we left off", undo: "Undo the last message and its changes", aside: "Ask something on the side", copy: "Copy the last answer", compact: "Make room in a long conversation",
  improve: "Improve my message", planFirst: "Plan first, build later", changes: "Show what changed", stop: "Keep this running in the background",
  model: "Change the AI model", connect: "Connect an account", theme: "Change the colours", quality: "Quality settings", allKeys: "Everything else",
  // Home
  goOn: "Continue", goOnHint: "Last conversation", explain: "Get to know it", explainHint: "What is this project?", bugs: "Find problems", bugsHint: "Check for bugs", plan: "Plan something", planHint: "Think before building", more: "F1 shows everything you can do",
  explainText: "Explain this project in plain words: what it does, how it is built and where to start reading.", bugsText: "Look for real bugs in this project. List the most important ones with the file and why each matters. Do not change anything yet.", planText: "I want to build: ",
  // Plan
  planReady: "The plan is ready", planQuestion: "What next?", build: "Build it", buildFresh: "Build in a new conversation", keep: "Keep planning", planChanged: "The conversation moved on, so the plan was not started.", clearField: "Send or clear your message first.", planStarted: "Building has started.",
  buildText: "Carry out the plan we agreed on above. The user approved it. Keep to its scope; if something important turns out to be unclear, ask.",
  buildFreshText: "Carry out this plan. The user approved it. Keep to its scope; if something important turns out to be unclear, ask.",
  // Next steps
  next: "Next", test: "Run the tests and fix what fails", commit: "Commit these changes", see: "Show what changed", simpler: "Explain it more simply", doIt: "Go ahead and do it", again: "Try again", why: "Explain what went wrong",
  // Messages
  improving: "Improving your message…", improved: "Improved. Press {key} again to go back.", restored: "Your original is back.", nothing: "Write a message first.", attachments: "Messages with attached files or pasted blocks cannot be rewritten.", changed: "You kept typing, so your message was left alone.", noSession: "Open a conversation first.", remembering: "Reading the conversation…", failed: "That did not work",
  // Settings
  settings: "Quality settings", ask: "Questions before work", askOff: "Never", askBalanced: "When something is unclear", askAlways: "Before every bigger task",
  guard: "Ask before dangerous commands", planCard: "Buttons when a plan is ready", nextSteps: "Suggested next steps", nextOff: "Off", nextSimple: "Built in, free", nextAi: "Written by the AI model", nextAiHint: "One small extra request per turn", home: "Shortcuts on the start screen", images: "Enlarge and remove pictures", pictures: "Pictures", picture: "Picture {number}", pictureFailed: "The picture could not be opened", pictureType: "Choose a PNG, JPEG, GIF or WebP picture.", pictureTooBig: "A picture can be at most 4 MB. Make it smaller and try again.", pictureClosed: "This question does not take pictures any more.", pictureLimit: "One answer can have up to 5 pictures.", pictureAdded: "Picture attached. It is sent with your answer.", pictureAdd: "Attach a picture to the answer", pictureOnly: "Send only the pictures", pictureNote: "See the attached pictures.",
  typing: "Text shortcuts as in Windows", taskbar: "Status on the taskbar button", draftChanged: "Your message changed while the clipboard was read. Paste again.", ui: "Language", automatic: "Automatic", on: "On", off: "Off",
  "danger.delete": "Deletes files. They may not be recoverable.", "danger.history": "Rewrites or deletes history on a shared repository.", "danger.uncommitted": "Throws away changes that are not committed.", "danger.database": "Deletes data from a database.", "danger.publish": "Publishes a package for everyone.", "danger.infrastructure": "Changes or deletes running infrastructure.", "danger.disk": "Overwrites a disk.", "danger.remoteScript": "Runs a script straight from the internet.",
}
export type Key = keyof typeof en
const pl: Record<Key, string> = {
  title: "Quality OpenCode",
  what: "Co chcesz zrobić?", search: "Napisz, czego szukasz",
  talk: "Rozmowa", work: "Praca", setup: "Ustawienia",
  newChat: "Zacznij nową rozmowę", oldChat: "Wróć do wcześniejszej rozmowy", recap: "Przypomnij, na czym skończyliśmy", undo: "Cofnij ostatnią wiadomość i jej zmiany", aside: "Zapytaj o coś na boku", copy: "Skopiuj ostatnią odpowiedź", compact: "Zrób miejsce w długiej rozmowie",
  improve: "Popraw moją wiadomość", planFirst: "Najpierw plan, potem budowanie", changes: "Pokaż, co się zmieniło", stop: "Niech to działa dalej w tle",
  model: "Zmień model AI", connect: "Połącz konto", theme: "Zmień kolory", quality: "Ustawienia Quality", allKeys: "Wszystko inne",
  goOn: "Kontynuuj", goOnHint: "Ostatnia rozmowa", explain: "Poznaj projekt", explainHint: "Co to za projekt?", bugs: "Znajdź problemy", bugsHint: "Poszukaj błędów", plan: "Zaplanuj coś", planHint: "Najpierw przemyśl", more: "F1 pokazuje wszystko, co możesz zrobić",
  explainText: "Wyjaśnij ten projekt prostymi słowami: co robi, jak jest zbudowany i od czego zacząć czytanie.", bugsText: "Poszukaj prawdziwych błędów w tym projekcie. Wypisz najważniejsze: w którym pliku są i dlaczego są ważne. Na razie niczego nie zmieniaj.", planText: "Chcę zbudować: ",
  planReady: "Plan jest gotowy", planQuestion: "Co dalej?", build: "Buduj", buildFresh: "Buduj w nowej rozmowie", keep: "Planuj dalej", planChanged: "Rozmowa poszła dalej, więc plan nie został uruchomiony.", clearField: "Najpierw wyślij lub wyczyść swoją wiadomość.", planStarted: "Budowanie rozpoczęte.",
  buildText: "Wykonaj plan ustalony powyżej. Użytkownik go zatwierdził. Trzymaj się jego zakresu, a jeśli coś ważnego okaże się niejasne, zapytaj.",
  buildFreshText: "Wykonaj ten plan. Użytkownik go zatwierdził. Trzymaj się jego zakresu, a jeśli coś ważnego okaże się niejasne, zapytaj.",
  next: "Dalej", test: "Uruchom testy i napraw błędy", commit: "Zrób commit tych zmian", see: "Pokaż, co się zmieniło", simpler: "Wyjaśnij to prościej", doIt: "Zrób to", again: "Spróbuj ponownie", why: "Wyjaśnij, co poszło nie tak",
  improving: "Poprawiam wiadomość…", improved: "Poprawione. {key} przywróci oryginał.", restored: "Przywrócono oryginał.", nothing: "Najpierw napisz wiadomość.", attachments: "Nie można przepisać wiadomości z plikami lub wklejonymi blokami.", changed: "Treść się zmieniła, więc wiadomość została bez zmian.", noSession: "Najpierw otwórz rozmowę.", remembering: "Czytam rozmowę…", failed: "To się nie udało",
  settings: "Ustawienia Quality", ask: "Pytania przed pracą", askOff: "Nigdy", askBalanced: "Gdy coś jest niejasne", askAlways: "Przed każdym większym zadaniem",
  guard: "Pytaj przed groźnymi komendami", planCard: "Przyciski, gdy plan jest gotowy", nextSteps: "Podpowiedzi kolejnych kroków", nextOff: "Wyłączone", nextSimple: "Wbudowane, za darmo", nextAi: "Pisane przez model AI", nextAiHint: "Jedno małe zapytanie więcej na turę", home: "Skróty na ekranie startowym", images: "Powiększanie i usuwanie zdjęć", pictures: "Zdjęcia", picture: "Zdjęcie {number}", pictureFailed: "Nie udało się otworzyć zdjęcia", pictureType: "Wybierz zdjęcie PNG, JPEG, GIF lub WebP.", pictureTooBig: "Zdjęcie może mieć najwyżej 4 MB. Zmniejsz je i spróbuj ponownie.", pictureClosed: "To pytanie nie przyjmuje już zdjęć.", pictureLimit: "Jedna odpowiedź może mieć do 5 zdjęć.", pictureAdded: "Zdjęcie dołączone. Wyśle się razem z odpowiedzią.", pictureAdd: "Dołącz zdjęcie do odpowiedzi", pictureOnly: "Wyślij same zdjęcia", pictureNote: "Zobacz dołączone zdjęcia.",
  typing: "Skróty tekstowe jak w Windowsie", taskbar: "Stan na przycisku paska zadań", draftChanged: "Wiadomość zmieniła się podczas czytania schowka. Wklej jeszcze raz.", ui: "Język", automatic: "Automatycznie", on: "Tak", off: "Nie",
  "danger.delete": "Usuwa pliki. Może nie dać się ich odzyskać.", "danger.history": "Przepisuje lub usuwa historię wspólnego repozytorium.", "danger.uncommitted": "Wyrzuca zmiany, które nie są w commicie.", "danger.database": "Usuwa dane z bazy.", "danger.publish": "Publikuje paczkę dla wszystkich.", "danger.infrastructure": "Zmienia lub usuwa działającą infrastrukturę.", "danger.disk": "Nadpisuje dysk.", "danger.remoteScript": "Uruchamia skrypt prosto z internetu.",
}
export const dictionaries = { en, pl }
export type Locale = keyof typeof dictionaries
export function locale(setting: "auto" | Locale, system = Intl.DateTimeFormat().resolvedOptions().locale): Locale {
  return setting !== "auto" ? setting : /^pl\b/i.test(system) ? "pl" : "en"
}
export function translator(language: Locale) {
  return (key: Key, values: Record<string, string> = {}) => dictionaries[language][key].replace(/\{(\w+)\}/g, (_match, name: string) => values[name] ?? "")
}
