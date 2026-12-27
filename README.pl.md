<div align="center">

# Saga

**Odtwarzacz muzyki z Jellyfina dla Windows, w nordyckim klimacie.**

[**Pobierz**](https://github.com/ajozefczak/saga-player/releases/latest) · [Funkcje](docs/FEATURES.md) · [Lista zmian](CHANGELOG.md) · [Aplikacja na Androida](https://github.com/ajozefczak/SAGA-Mobile) · [English](README.md)

<img src="docs/images/hero.webp" alt="Saga na Windows i SAGA Mobile jako pilot" width="100%">

</div>

> [!NOTE]
> Saga jest w fazie eksperymentalnej. Na części komputerów z Windows zgłoszono awarię przy starcie, której przyczyna nie jest jeszcze znana. [Instrukcja zbierania logów](docs/INSTALL.md#saga-does-not-start) (po angielsku).

## Co potrafi

- **Listening Room:** wyjmij płytę z okładki, połóż na gramofonie i słuchaj w świetle dobranym do okładki.
- **Cała kolekcja:** albumy, wykonawcy, gatunki, ulubione, playlisty z propozycjami i dziennik słuchania.
- **Teraz odtwarzane:** teksty, korektor, teledyski, Canvas, wyłącznik czasowy.
- **Saga Live i Saga TV:** koncerty podzielone na utwory i kanały z teledyskami.
- **Import z YouTube:** pobieranie, tagowanie i zapis do folderu Jellyfina.
- **Telefon:** sterowanie i kopiowanie muzyki do [SAGA Mobile](https://github.com/ajozefczak/SAGA-Mobile) przez domowe Wi-Fi.

## Pierwsze uruchomienie

Potrzebujesz Windows 10 lub 11 i serwera [Jellyfin](https://jellyfin.org) z muzyką.

1. Pobierz **Saga-Windows.zip** z [najnowszego wydania](https://github.com/ajozefczak/saga-player/releases/latest).
2. Rozpakuj całe archiwum i uruchom `Saga\Saga.exe`.
3. Zaloguj się do swojego serwera Jellyfin.

Kolejne wersje zainstalujesz w **Settings → Updates**.

### Połączenie z telefonem

1. Zainstaluj [SAGA Mobile](https://github.com/ajozefczak/SAGA-Mobile) na telefonie z Androidem.
2. W Sadze otwórz **Settings → Jellyfin → Mobile remote** i kliknij **Enable for 2 hours**.
3. Na telefonie stuknij ikonę komputera, wpisz adres i kod.

Używaj tylko zaufanego Wi-Fi: kod i muzyka idą po sieci lokalnej bez szyfrowania. Adres i token Jellyfina zostają na komputerze.

Szczegółowa dokumentacja jest po angielsku w katalogu [docs](docs).
