# Reip Quality · edycja desktop

Codzienna wygoda w aplikacji desktopowej [OpenCode](https://opencode.ai): agent pyta, zamiast zgadywać, pokazuje swoje
kroki, zatrzymuje się, zanim coś zepsuje, i podpowiada, co dalej. [English version](README.md)

![Kolejne kroki po turze](docs/next.png)

## Instalacja

Wymaga [aplikacji desktopowej OpenCode](https://opencode.ai/download) 2.7 lub nowszej i gita. Otwórz `~/.config/opencode/opencode.jsonc`
(w Windows `C:\Users\<ty>\.config\opencode\opencode.jsonc`) i dopisz mod do `plugins`:

```jsonc
{
  "plugins": ["github:melunko/quality-opencode#main"]
}
```

Uruchom OpenCode ponownie i zezwól na mod, gdy zapyta. Wszystko działa od razu. `#main` dba o aktualizacje: OpenCode szuka nowej wersji przy
każdym starcie i raz dziennie. Żeby odinstalować, usuń ten wpis. Wszystkie moje mody jedną komendą: [opencode-mods](https://github.com/melunko/opencode-mods).

## Co robi

| | |
| --- | --- |
| **Pyta, zamiast zgadywać** | Gdy wynik zależy od decyzji, którą możesz podjąć tylko Ty, agent najpierw zadaje do trzech krótkich pytań z gotowymi odpowiedziami. |
| **Notatki podczas pracy** | Agent mówi, co zamierza zrobić, a potem co znalazł, co mu nie pasuje i co robi dalej. Po pięciu krokach w ciszy mod prosi go o notatkę. Przypomina mu też, żeby zajrzał do załączonych plików. |
| **Tryb Ask** | Ask obok Build i Plan: model tylko myśli, odpowiada i pyta. Nie ma narzędzi, więc niczego nie czyta z projektu, nie zmienia i nie uruchamia. |
| **Kroki** | W pracy z trzech lub więcej części agent pisze listę i ją odhacza. |
| **Zatwierdzanie planu** | Gotowy plan dostaje przyciski: buduj, buduj w nowej rozmowie albo planuj dalej. |
| **Kolejne kroki** | Po każdej turze: pokaż zmiany, uruchom testy, zrób commit. Opcjonalnie pisze je model AI. |
| **Popraw moją wiadomość** | Różdżka w polu wiadomości albo `Alt+R` przepisuje wiadomość jaśniej. Drugie naciśnięcie przywraca oryginał. |
| **Ochrona** | Pyta przed komendami, które usuwają foldery lub wymuszają usunięcie, przepisują historię, wyrzucają zmiany bez commita, kasują dane lub coś publikują, i mówi dlaczego. |
| **Na czym skończyliśmy?** | `/recap` streszcza rozmowę, do której wracasz. |
| **Praca** | Guzik na prawo od nazwy modelu otwiera obok rozmowy wszystko, co stoi za słowami agenta: zdjęcia, zmiany, polecenia z wynikami i przeczytane pliki, na żywo. Drugie naciśnięcie wraca do zwykłego widoku. W ustawieniach wybierzesz, co ma tam być i jak szeroko, albo wyłączysz całość. |
| **Zakładka GitHub** | Historia projektu jako drzewko, w panelu bocznym pod plusem. Pokazuje commity, branche i to, gdzie jesteś; po najechaniu widać, ile się zmieniło. Przyciski: zrób commit, wyślij, pobierz, nowy branch, przejdź tutaj, cofnij. Z [Reip Wyglądy](https://github.com/melunko/opencode-looks) drzewko wygląda jak Twój motyw. |
| **Przycisk ustawień** | Ikona wśród ikon po lewej stronie górnego paska otwiera i zamyka ustawienia aplikacji. W Windowsie zajmuje miejsce Automatyzacji, które nadal otworzysz z palety poleceń; w innych systemach i w wąskim oknie stoi na końcu paska. |

![Gotowy plan czeka na Twoje „tak”](docs/plan.png)

![Zakładka GitHub w wyglądzie Senne foki](docs/github.pl.webp)

Każdą część można wyłączyć w **Ustawienia › Mody Reip › Reip Quality** (`/quality`); różdżka i `/recap` działają tylko na żądanie. Po
polsku, gdy aplikacja jest po polsku, a w innych przypadkach po angielsku.

## Warto wiedzieć

- **Ochrona to pas bezpieczeństwa, a nie piaskownica.** Czyta treść komend. Zwykłe `rm notatki.txt` wykona się bez pytania, skrypt lub nietypowy zapis może ją ominąć, a gdy pozwolisz OpenCode akceptować wszystko, ustępuje.
- Zmienia tylko „pozwól” na pytanie. Twoje reguły `ask` i `deny` zostają bez zmian.
- **Zakładka GitHub używa tylko Twojego gita i Twojego konta.** Działa z każdym zdalnym repozytorium, nie tylko z GitHubem. Otwarta, najwyżej raz na pięć minut pyta je, czy jest coś nowego. „Zrób commit” bierze wszystkie zmienione pliki, więc te z hasłami wpisz do `.gitignore`; pełną listę widać po najechaniu na ich liczbę.
- **Cofanie niczego nie gubi.** Wysłany commit dostaje commit odwrotny, a cofnięty commit lub branch można przywrócić przez 7 dni. Mod nigdy nie wymusza wysłania. Gdy pobranie skończyłoby się konfliktem, wszystko zostaje, jak było.
- Kroki podaje model, przez listę zadań samego OpenCode, `todowrite`. Jeśli włączono ją przez `experimental.todo`, zostaje oryginał.
- Przepisywanie, streszczenie i kroki pisane przez AI wysyłają tekst do modelu, którego już używasz, za każdym razem jednym dodatkowym zapytaniem. Streszczenie czyta całą rozmowę, więc przy długiej kosztuje więcej. Wbudowane kolejne kroki są darmowe.
- Pytania, notatki i kroki są od początku włączone. Razem dodają do każdego zapytania około 500 tokenów, a do pracy agenta kilka zdań. Prośba o pytanie lub notatkę, za każdym razem około 50 tokenów, zostaje w tym, co czyta model, a Ty jej nie widzisz. Gdyby znikała z następnego zapytania, część dostawców liczyłaby całą rozmowę od nowa za pełną cenę, a Claude traciłby swoje przemyślenia.
- **Tryb Ask jest lekki na start.** Bez narzędzi pytanie kosztuje mniej. Przejście na Ask lub z powrotem w długiej rozmowie sprawia, że model raz czyta ją całą za pełną cenę, bo zmienia się lista narzędzi.
- **DeepSeek pracuje w ciszy.** To, co pisze obok użycia narzędzia, często ginie po drodze albo psuje się samo użycie. Dostaje więc w narzędziach pole `a_note`, około 500 tokenów więcej na zapytanie, a mod co kilka kroków pokazuje Ci taką notatkę. Inne ciche modele dostają tylko przypomnienie, a Nemotron 3 Ultra często je pomija.
- To, jak dobrze model pyta, zależy od modelu. Daliśmy czterem modelom (DeepSeek V4.1 Flash, Nemotron 3 Ultra, Particle 1, Claude Haiku 5.5) trzy małe zadania z otwartym wyborem. Z modem zapytały w 44 z 47 prób, bez niego w 2 z 18. Zadania, w których wszystko było jasne, nie wywołały żadnego pytania.
- Zdanie o notatkach pochodzi z [własnego agenta DeepSeeka](https://github.com/deepseek-ai/deepseek-harness); sam OpenCode nic o nich temu modelowi nie mówi.
- Żeby w rozmowie został sam tekst agenta, wybierz raz Ustawienia › Preferencje › Oś czasu › Tylko tekst; mod nie może tego zmienić. „Praca” czyta rozmowę na Twoim komputerze i niczego nie wysyła. Kroki sprzed streszczenia rozmowy już się w niej nie pokażą.
- **Prompt do skopiowania zostaje w jednej ramce**, także z logiem lub komendą w środku. Agent wie, jak taki blok oznaczyć. Przy modelach, które odpowiadają w formacie chat completions, na przykład DeepSeeku, mod w trakcie pisania poprawia też odwrócone apostrofy wokół bloku i nic więcej w odpowiedzi nie zmienia.
- Wiadomość, która wskazuje pliki przez `@`, nie jest przepisywana, bo wskazania zmieniłyby się w zwykłe słowa.
- Przetestowane na Windows 11 z OpenCode 2.7.0. Linux i macOS nie były jeszcze testowane.
- API wtyczek aplikacji desktopowej jest jeszcze eksperymentalne, więc przyszłe wydanie może coś zepsuć.
