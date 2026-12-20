# 151 Health

An Android app (and a Linux/Windows desktop version) for your own health diary: a calendar of your days, your gym plan and workouts, sleep, weight, food, how you feel and substances, all on your device. No account, no cloud, no ads, no tracking.

Part of The 151 Universe family of apps.

## Download

Version 0.16.0, from the [latest release](https://github.com/FrankTheRagnetto/151-Health/releases/latest):

- **Android**: [151-health-0.16.0.apk](https://github.com/FrankTheRagnetto/151-Health/releases/latest/download/151-health-0.16.0.apk)
- **Linux (x64)**: [151-health-0.16.0-linux-x64.AppImage](https://github.com/FrankTheRagnetto/151-Health/releases/latest/download/151-health-0.16.0-linux-x64.AppImage) – make it executable (`chmod +x`) and run it. It needs FUSE 2 (`libfuse2`), or run it with `--appimage-extract-and-run`.
- **Windows (x64)**: [151-health-0.16.0-windows-x64.zip](https://github.com/FrankTheRagnetto/151-Health/releases/latest/download/151-health-0.16.0-windows-x64.zip) – unpack it and run `151 Health.exe`. **Untested:** this build has never been started on a Windows PC yet; if it does not open, please open an issue.

**Android** – download the APK on the phone, open it and allow your browser to install apps when Android asks. If you already have a copy of this app that you built yourself, uninstall it first: Android does not update an app signed with a different key. Release APKs are signed with the certificate SHA-256 `BA:F6:6C:75:55:C0:EE:8A:72:ED:FF:86:93:2B:78:A5:97:37:A5:8E:F8:B0:FE:D2:27:D2:D9:D6:8C:64:8F:B1` (`apksigner verify --print-certs <file>.apk`).

Every release lists the SHA-256 of its files in its notes.

<img src="docs/screenshots/health-linux.png" alt="Days, on the Linux desktop version" width="720">

*Days, on the Linux desktop version.*

## Known limits

- The watch part works only with a Zepp (Amazfit) account.
- Not a medical device.

## What it does
- **Days** – a calendar where every day shows four small tiles: sleep, sport, weight, substances. "On this day" looks back at the same date in past years.
- **How you feel** – energy, mood and mind, one tap each, under the four tiles of the day.
- **Food** – your meals of the day (no times, no obligations) and, optionally, a recipe book copied from a folder of markdown notes (`tools/ricette.py`).
- **Guided evening** – the evening reminder opens one short path through the day: how you feel, substances, meals.
- **Sport** – the gym (load your plan from a saved `.mht` page, tick sets with a stopwatch, records) and every workout from the watch, merged by day and time. **My workouts** builds your own sessions from a catalogue of 873 exercises with photos. An exercise bike session (Domyos X7) can be added from a photo of its end screen, read on the phone.
- **Sleep** – nights from the watch, with score and phases.
- **Substances** – tick what you took that day from a large catalogue you choose from in Settings; a quiet evening reminder at the time you pick.
- **Weight** – read from a screenshot of your scale app on the phone (offline OCR); you confirm the numbers before saving.
- **Watch** – optional: downloads your data from a Zepp (Amazfit) account. It is the only part that uses the internet, only towards Zepp's addresses, over https.
- **Your data** – export everything to one `.json` file you keep, and import it back.
- **Box (optional)** – keep the same data on your phone, tablet and PC through your own SFTP storage. Nothing is sent anywhere until you connect it (`tools/box-consegna.py` hands the access over once, from your PC).

## Build
Requirements: Node 20+, JDK 17 and JDK 21 (Capacitor 8 plugins use 17, the Android build 21), the Android SDK.

```
npm install --include=dev
npx cap sync android
cd android && ./gradlew assembleDebug    # app/build/outputs/apk/debug/app-debug.apk
```

If Gradle does not find both JDKs, list them in `~/.gradle/gradle.properties`: `org.gradle.java.installations.paths=/path/jdk-17,/path/jdk-21`.

Signing is optional: put `keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) and your keystore in `.signing/` (ignored by git). Without it, debug uses the Android debug key and release is unsigned.

## Desktop (Linux, Windows)
`desktop/` is an Electron shell around the same `www/` folder: no network for the page, data in `~/.config/151-health` (Linux). From the repo:

```
cd desktop && npm install && ./launch.sh
```

Ready-made builds: `151-health-<version>-linux-x64.AppImage` (make it executable and run it; it needs FUSE 2 — `libfuse2` — or run it with `--appimage-extract-and-run`) and `151-health-<version>-windows-x64.zip` (unpack, run `151 Health.exe`). Without a Box the desktop app works on its own and says so in Settings: your data stays in `~/.config/151-health`.

## Tests
`npm test` runs the whole app in a real Chromium (Playwright: `npx playwright install chromium-headless-shell` once, or point `CHROME_PATH` to a Chromium; the Java section needs `javac` in the PATH or `JAVA_HOME`), with made-up data built on the spot (`tests/make-fixtures.mjs`), and fails on any error in the console. One section compiles and runs `tests/java/ZeppProva.java` with the JDK: the Zepp connection against a fake server, no network.

Code comments are in Italian.

## License
The app code is released under the MIT License (see `LICENSE`).

Bundled third-party code and data keep their own license, each next to it:
- `www/ocr/` – Tesseract.js and tesseract.js-core (Apache 2.0), English trained data.
- `www/esercizi/` – exercises and photos from free-exercise-db (Unlicense, public domain).
- `www/fonts/` – Barlow and Barlow Condensed (SIL Open Font License).
- `tests/vendor/` – acorn (MIT).
- Capacitor and its plugins, Electron and ssh2 (desktop) are fetched by npm, JSch by Gradle, under their own licenses.

A personal project, shared as is: no support, but issues are welcome. Not a medical device.
