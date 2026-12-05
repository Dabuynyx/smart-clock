# ⏰ Smart Clock — Your Study Buddy

A beautiful, distraction-free study clock with **Pomodoro**, **Timer**, **Stopwatch**, **Alarms**, ambient sounds and animated backgrounds. Works on **Windows** and **macOS**, fully offline.

🌐 **Try it now in your browser:** https://dabuynyx.github.io/smart-clock/

---

## 📥 Download

| Your computer | Download |
| :--- | :--- |
| 🪟 **Windows 10 / 11** (installer) | [**Smart-Clock-Windows-Setup.exe**](https://github.com/Dabuynyx/smart-clock/releases/latest/download/Smart-Clock-Windows-Setup.exe) |
| 🪟 Windows (no install, just run) | [Smart-Clock-Windows-Portable.exe](https://github.com/Dabuynyx/smart-clock/releases/latest/download/Smart-Clock-Windows-Portable.exe) |
| 🍎 **macOS** (Intel & Apple Silicon) | [**Smart-Clock-macOS.dmg**](https://github.com/Dabuynyx/smart-clock/releases/latest/download/Smart-Clock-macOS.dmg) |

---

## 🪟 Install on Windows (1 minute)

1. Click **Smart-Clock-Windows-Setup.exe** above to download it.
2. Open the downloaded file.
3. If a blue box says **"Windows protected your PC"**, click **More info** → **Run anyway**.
   *(This appears because the app is free and not paid-signed. It is safe.)*
4. Done! Smart Clock opens automatically and a shortcut is added to your **Desktop** and **Start Menu**.

> If your browser (Edge/Chrome) says the file "isn't commonly downloaded", click **⋯** → **Keep** → **Keep anyway**.

**Uninstall:** Settings → Apps → Smart Clock → Uninstall.

---

## 🍎 Install on macOS (1 minute)

1. Click **Smart-Clock-macOS.dmg** above to download it.
2. Open the file and drag **Smart Clock** into the **Applications** folder.
3. Open **Applications**, **right-click** Smart Clock → **Open** → **Open**.
   *(Only needed the first time.)*
4. If macOS still blocks it: open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**.

**Uninstall:** drag Smart Clock from Applications to the Trash.

---

## 🌐 No download? Use it in the browser

Open **https://dabuynyx.github.io/smart-clock/** in Chrome or Edge, then click the **Install** icon (⊕) in the address bar to add it as an app. It works offline after the first visit.

---

## ✨ Features

- **Pomodoro focus timer** — custom focus/break lengths, rounds, one-click 50/10 preset, auto-advance.
- **Timer** with quick presets, **Stopwatch** with laps, and **Alarms** with repeat days and snooze.
- **7-segment LED, minimal and analog** clock styles with any color you like.
- **Animated backgrounds** — Starfield, Rain, Aurora, Matrix, Neon Sunset, or your own wallpaper.
- **Ambient sounds** — rain, white noise, ocean waves.
- **Fullscreen focus mode** and lots of customization.
- Works **100% offline**, no account, no tracking.

## ⌨️ Shortcuts

| Key | Action |
| :--- | :--- |
| <kbd>⌘</kbd> (Mac) or <kbd>Alt</kbd> (Windows) + <kbd>1</kbd>–<kbd>5</kbd> | Clock / Timer / Stopwatch / Pomodoro / Alarms |
| <kbd>Space</kbd> | Start / pause |
| <kbd>F</kbd> or double-click | Fullscreen |
| <kbd>H</kbd> | 12h / 24h |
| <kbd>B</kbd> | Next background |
| <kbd>K</kbd> | Skip Pomodoro phase |
| <kbd>Esc</kbd> | Close panels |

---

## 🛠️ For developers

```bash
npm install
npm start        # run the desktop app
npm run dist     # build installers into dist/
```

Pushing a tag like `v1.0.1` builds the Windows and macOS installers automatically and publishes them to Releases.
