# Quality OpenCode

Codzienna wygoda w terminalu [OpenCode](https://opencode.ai). Naciśnij **F1** i zwykłymi słowami wybierz, co chcesz
zrobić. [English version](README.md)

![Kroki agenta odhaczają się podczas pracy](docs/steps.png)

## W aplikacji desktopowej

Aplikacja ma już menu, kolejkę, miniatury, zmienione pliki i powód ostrzeżenia, więc mod dodaje tylko to, czego brakuje: pytania przed pracą, kroki, ochronę, przyciski gotowego planu, kolejne kroki, **Popraw moją wiadomość** (różdżka lub `Alt+R`, drugie naciśnięcie cofa) i `/recap`. Części wyłączysz w **Ustawienia › Quality OpenCode** (`/quality`); ustawienia są wspólne z terminalem.

Przy pierwszym uruchomieniu OpenCode pyta, czy włączyć wtyczkę, i wypisuje, co jej wolno. API wtyczek aplikacji desktopowej jest jeszcze eksperymentalne, więc przyszłe wydanie może zepsuć tę część.

## Instalacja

Wymaga OpenCode 2.6 lub nowszego.

```sh
opencode plugin add github:melunko/quality-opencode
```

## Co robi

| | |
| --- | --- |
| **Widać, co robi** | Gdy agent pracuje, nad polem wiadomości odhaczają się jego kroki i widać, co robi w tej chwili. W szerokim oknie lista jest też w panelu bocznym OpenCode. |
| **Widać, co ogląda** | Zdjęcia, które ogląda agent, pojawiają się jako miniatury. Kliknij, by powiększyć, `←` `→` przełączają, także po zakończeniu pracy. |
| **Panel boczny, z którego coś wynika** | Ile zostało do streszczenia rozmowy, co czeka w kolejce, ostatnie trzy zdjęcia, zmienione pliki i koszt pomocników. Rośnie z oknem, a w wąskim zostaje jeden wiersz nad polem wiadomości. Kliknij część, żeby ją otworzyć. |
| **F1: jedno proste menu** | „Cofnij ostatnią wiadomość i jej zmiany" zamiast listy komend. Obok każdej akcji jest jej prawdziwy skrót. |
| **Pyta, zamiast zgadywać** | Gdy brakujący szczegół zmieniłby wynik, agent najpierw zadaje do trzech krótkich pytań z gotowymi odpowiedziami. |
| **Zatwierdzanie planu** | Gotowy plan dostaje przyciski: buduj, buduj w nowej rozmowie albo planuj dalej. |
| **Kolejne kroki** | Po każdej turze: pokaż zmiany, uruchom testy, zrób commit. Opcjonalnie pisze je model AI. |
| **Jedno po drugim** | `/queue uruchom testy` czeka, aż agent skończy. To, co wyślesz bez tego, dociera do agenta w trakcie pracy, dlatego `/btw` z OpenCode jest ukryte. |
| **Lepsze wiadomości** | `Alt+R` przepisuje wiadomość jaśniej. Drugie naciśnięcie przywraca oryginał. |
| **Ochrona** | Pyta przed komendami, które usuwają foldery lub wymuszają usunięcie, przepisują historię, wyrzucają zmiany bez commita, kasują dane lub coś publikują, i mówi dlaczego. |
| **Zdjęcia** | Znaczniki nad wiadomością: kliknij, by powiększyć, `×` usuwa. W Windows `Ctrl+V` i `Ctrl+O` dołączają zdjęcia do odpowiedzi na pytanie agenta. |
| **Na czym skończyliśmy?** | `/recap` streszcza rozmowę, do której wracasz. |
| **Znane skróty** | `Ctrl+A`, `Home`, `Ctrl+Shift+strzałki` i `Ctrl+Y` jak w innych programach Windows. |
| **Stan na pasku zadań** | Pracuje, czeka na Ciebie albo błąd: na przycisku Windows Terminala i innych terminali z OSC 9;4. |
| **Start z Eksploratora** | Wpisz `opencode` w pasku adresu dowolnego folderu, a otworzy się właśnie tam, nawet gdy w folderze leży skrót OpenCode. Tylko Windows. |
| **Okna na miarę** | Menu, listy i zdjęcia rosną razem z terminalem, więc długie nazwy nie są ucinane. |
| **Modele po ID** | Wklej lub wpisz ID, na przykład `anthropic/claude-opus-5`, na liście modeli (`Ctrl+X M`), a zaznaczy się właśnie ten model. |
| **Ekran startowy** | Kontynuuj ostatnią rozmowę, poznaj projekt, znajdź problemy, zaplanuj coś. |

Każdą część można wyłączyć w `/quality`; F1, `Alt+R` i `/recap` działają tylko, gdy ich użyjesz. Po polsku i angielsku.

![F1: jedno proste menu](docs/menu.png)

![Kolejne kroki po turze](docs/next.png)

## Warto wiedzieć

- **Ochrona to pas bezpieczeństwa, a nie piaskownica.** Czyta treść komend. Zwykłe `rm notatki.txt` wykona się bez pytania, skrypt lub nietypowy zapis może ją ominąć, a gdy pozwolisz OpenCode akceptować wszystko, ustępuje.
- Zmienia tylko „pozwól" na pytanie. Twoje reguły `ask` i `deny` zostają bez zmian.
- Szukanie po ID znajduje modele, które OpenCode ma na liście połączonych kont. Modelu spoza listy nie doda.
- Kroki podaje model. Jeśli ich nie wypisze, zobaczysz trzy ostatnie działania.
- Korzystają z listy zadań samego OpenCode, `todowrite`, domyślnie wyłączonej w wersji 2.6. Jeśli włączono ją przez `experimental.todo`, zostaje oryginał.
- Zmienione pliki w panelu bocznym to pliki z tej rozmowy, porównane przez gita. W folderze bez gita widać tylko te, które agent sam edytował, bez liczby linii.
- Miniatury są ostre w terminalach z grafiką Kitty lub Sixel. W innych są rysowane kolorowymi blokami.
- Przepisywanie, streszczenie i kroki pisane przez AI wysyłają tekst do modelu, którego już używasz, za każdym razem jednym dodatkowym zapytaniem. Streszczenie czyta całą rozmowę, więc przy długiej kosztuje więcej. Wbudowane kolejne kroki są darmowe.
- Pytania i kroki są od początku włączone. Dodają do zapytań agenta krótkie instrukcje i kilka wywołań, więc zużywa trochę więcej tokenów.
- Do startu z paska adresu nazwa `opencode.exe` jest rejestrowana dla Twojego użytkownika Windows (App Paths w rejestrze, bez uprawnień administratora). Wyłączenie w `/quality` usuwa wpis, więc zrób to przed odinstalowaniem wtyczki. Wpis innego programu zostaje nietknięty.
- Kopiowane zdjęcia działają na Windows. Dołączanie zdjęcia ze schowka do odpowiedzi zależy też od terminala.
- Przetestowane na Windows 11 z OpenCode 2.6.7. Linux i macOS nie były jeszcze testowane.
- Zdjęcia, skróty i przepisywanie używają pola wiadomości OpenCode, szerokie okna i ID modeli jego okien dialogowych, a szerszy panel boczny jego układu. Nie mają one publicznego API dla wtyczek. Przyszłe wydanie może je zepsuć.
