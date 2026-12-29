/** The few texts the server writes itself. The window has its own in gui/locales. */
const en = {
  buildText: "Carry out the plan we agreed on above. The user approved it. Keep to its scope; if something important turns out to be unclear, ask.",
  buildFreshText: "Carry out this plan. The user approved it. Keep to its scope; if something important turns out to be unclear, ask.",
  "danger.delete": "Deletes files. They may not be recoverable.",
  "danger.history": "Rewrites or deletes history on a shared repository.",
  "danger.uncommitted": "Throws away changes that are not committed.",
  "danger.database": "Deletes data from a database.",
  "danger.publish": "Publishes a package for everyone.",
  "danger.infrastructure": "Changes or deletes running infrastructure.",
  "danger.disk": "Overwrites a disk.",
  "danger.remoteScript": "Runs a script straight from the internet.",
}
export type Key = keyof typeof en
const pl: Record<Key, string> = {
  buildText: "Wykonaj plan ustalony powyżej. Użytkownik go zatwierdził. Trzymaj się jego zakresu, a jeśli coś ważnego okaże się niejasne, zapytaj.",
  buildFreshText: "Wykonaj ten plan. Użytkownik go zatwierdził. Trzymaj się jego zakresu, a jeśli coś ważnego okaże się niejasne, zapytaj.",
  "danger.delete": "Usuwa pliki. Może nie dać się ich odzyskać.",
  "danger.history": "Przepisuje lub usuwa historię wspólnego repozytorium.",
  "danger.uncommitted": "Wyrzuca zmiany, które nie są w commicie.",
  "danger.database": "Usuwa dane z bazy.",
  "danger.publish": "Publikuje paczkę dla wszystkich.",
  "danger.infrastructure": "Zmienia lub usuwa działającą infrastrukturę.",
  "danger.disk": "Nadpisuje dysk.",
  "danger.remoteScript": "Uruchamia skrypt prosto z internetu.",
}
export const dictionaries = { en, pl }
export type Locale = keyof typeof dictionaries
export const translator = (language: Locale) => (key: Key) => dictionaries[language][key]
