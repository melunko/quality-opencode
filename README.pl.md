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
każdym starcie i raz dziennie. Żeby odinstalować, usuń ten wpis. Wszystkie trzy mody naraz: [opencode-mods](https://github.com/melunko/opencode-mods).

## Co robi

| | |
| --- | --- |
| **Pyta, zamiast zgadywać** | Gdy brakujący szczegół zmieniłby wynik, agent najpierw zadaje do trzech krótkich pytań z gotowymi odpowiedziami. |
| **Kroki** | W zadaniu z kilku części agent pisze listę i odhacza ją podczas pracy. |
| **Zatwierdzanie planu** | Gotowy plan dostaje przyciski: buduj, buduj w nowej rozmowie albo planuj dalej. |
| **Kolejne kroki** | Po każdej turze: pokaż zmiany, uruchom testy, zrób commit. Opcjonalnie pisze je model AI. |
| **Popraw moją wiadomość** | Różdżka w polu wiadomości albo `Alt+R` przepisuje wiadomość jaśniej. Drugie naciśnięcie przywraca oryginał. |
| **Ochrona** | Pyta przed komendami, które usuwają foldery lub wymuszają usunięcie, przepisują historię, wyrzucają zmiany bez commita, kasują dane lub coś publikują, i mówi dlaczego. |
| **Na czym skończyliśmy?** | `/recap` streszcza rozmowę, do której wracasz. |
| **Przycisk ustawień** | Ikona na końcu górnego paska otwiera i zamyka ustawienia aplikacji. |

![Gotowy plan czeka na Twoje „tak”](docs/plan.png)

Każdą część można wyłączyć w **Ustawienia › Mody Reip › Reip Quality** (`/quality`); różdżka i `/recap` działają tylko na żądanie. Po
polsku, gdy aplikacja jest po polsku, a w innych przypadkach po angielsku.

## Warto wiedzieć

- **Ochrona to pas bezpieczeństwa, a nie piaskownica.** Czyta treść komend. Zwykłe `rm notatki.txt` wykona się bez pytania, skrypt lub nietypowy zapis może ją ominąć, a gdy pozwolisz OpenCode akceptować wszystko, ustępuje.
- Zmienia tylko „pozwól” na pytanie. Twoje reguły `ask` i `deny` zostają bez zmian.
- Kroki podaje model, przez listę zadań samego OpenCode, `todowrite`. Jeśli włączono ją przez `experimental.todo`, zostaje oryginał.
- Przepisywanie, streszczenie i kroki pisane przez AI wysyłają tekst do modelu, którego już używasz, za każdym razem jednym dodatkowym zapytaniem. Streszczenie czyta całą rozmowę, więc przy długiej kosztuje więcej. Wbudowane kolejne kroki są darmowe.
- Pytania i kroki są od początku włączone. Dodają do zapytań agenta krótkie instrukcje i kilka wywołań, więc zużywa trochę więcej tokenów.
- Wiadomość, która wskazuje pliki przez `@`, nie jest przepisywana, bo wskazania zmieniłyby się w zwykłe słowa.
- Przetestowane na Windows 11 z OpenCode 2.7.0. Linux i macOS nie były jeszcze testowane.
- API wtyczek aplikacji desktopowej jest jeszcze eksperymentalne, więc przyszłe wydanie może coś zepsuć.
