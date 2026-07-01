# 🔐 Secure Vault — Passwort-Speicher

Ein **client-seitiger Passwort-Manager** im Browser. Mehrere Accounts, jeder
mit eigener PIN/Master-Passwort verschlüsselt und optional zusätzlich per
**Gesichtserkennung** entsperrbar. Kein Server, keine Cloud — alle Daten
bleiben **verschlüsselt nur auf deinem Gerät**.

## Features

- **Mehrere Accounts/Tresore** — jeder mit eigener PIN.
- **Ende-zu-Ende-Verschlüsselung** mit AES-256-GCM. Der Schlüssel wird über
  PBKDF2 (250 000 Iterationen, SHA-256) aus deiner PIN abgeleitet.
- **Gesichtserkennung** (Webcam) als zusätzliche Entsperr-Ebene pro Account,
  via [face-api.js](https://github.com/vladmandic/face-api). Es werden **keine
  Bilder** gespeichert, nur ein verschlüsselter Gesichts-Descriptor.
- **Passwort-Generator** für starke Zufallspasswörter.
- Suchen, Kopieren (Benutzername/Passwort), Bearbeiten, Löschen.
- Komplett offline lauffähig (Modelle sind im Repo enthalten).

## ⚠️ Sicherheits-Hinweise (bitte lesen)

- Die **echte Sicherheit** kommt aus deiner **PIN / deinem Master-Passwort**.
  Wähle eine lange, einzigartige PIN. Ohne korrekte PIN sind die Daten
  kryptographisch nicht entschlüsselbar.
- Die **Gesichtserkennung ist KEIN kryptographischer Faktor.** Sie ist eine
  bequeme Zweit-Sperre und kann unter Umständen (z. B. mit einem Foto)
  getäuscht werden. Sie ersetzt **nicht** die PIN. Der Gesichts-Descriptor wird
  zudem verschlüsselt im Tresor abgelegt und erst **nach** korrekter PIN
  geprüft.
- Es gibt **keine Passwort-Wiederherstellung**. Vergisst du die PIN, sind die
  Daten dieses Accounts unwiderruflich verloren.
- Die Daten liegen im `localStorage` dieses Browsers. Löschst du die
  Browserdaten oder wechselst das Gerät, ist der Tresor weg. Lege bei Bedarf
  ein Backup an (Export-Funktion ist als Erweiterung vorgesehen).
- Für die Webcam und Web Crypto wird ein **sicherer Kontext** benötigt
  (HTTPS oder `localhost`). GitHub Pages liefert HTTPS automatisch.

## Lokal starten

Da ES-Module verwendet werden, muss die Seite über einen lokalen Server
laufen (nicht per Doppelklick als `file://`):

```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

## Deployment (GitHub Pages)

Das enthaltene Workflow `.github/workflows/deploy.yml` veröffentlicht die Seite
automatisch über GitHub Pages bei jedem Push auf `main`. Aktiviere dazu in den
Repo-Einstellungen unter **Settings → Pages** als Quelle **GitHub Actions**.

## Projektstruktur

```
index.html        Oberfläche
styles.css        Styling
js/crypto.js      AES-256-GCM + PBKDF2 (Web Crypto API)
js/storage.js     Persistenz im localStorage
js/face.js        Gesichtserkennung (face-api.js)
js/app.js         App-Logik / UI-Steuerung
models/           Gewichte für die Gesichtserkennung
```

## Technik

- Reines HTML/CSS/Vanilla-JavaScript, **kein Build-Schritt**.
- [Web Crypto API](https://developer.mozilla.org/docs/Web/API/Web_Crypto_API)
  für alle kryptographischen Operationen.
- [@vladmandic/face-api](https://github.com/vladmandic/face-api) für die
  Gesichtserkennung.
