# Performance & Low-Resource Guidelines (8GB RAM Target)

## 1. System Reality & The 8GB Constraint
This machine runs on **8GB of Unified Memory**. On macOS, 8GB is shared between the CPU, GPU, WindowServer, and background system daemons (like `mediaanalysisd` and `kernel_task`).

* **The Swap Death Spiral:** When RAM usage exceeds ~6.5GB, macOS starts compressing memory and paging gigabytes of data to the SSD (swapouts).
* **The Result:** The system load average skyrockets (80–140+), the CPU chokes waiting for disk I/O, `kernel_task` throttles processor clock speeds to manage heat, and the entire computer stutters.

To ensure Smart Clock remains instant, whisper-quiet, and cool, all code in this repository must follow these rules.

---

## 2. Core Engineering Rules: "Do This, Not That"

| Anti-Pattern (High CPU / RAM Leak) | Optimized Alternative (Lightweight & Fast) | Why It Matters |
| :--- | :--- | :--- |
| **`requestAnimationFrame` clock loops** running at 60–120 FPS continuously. | **1-Second adaptive `setTimeout`** aligned to the next second boundary. | A digital clock only changes once per second. Running at 120 FPS is 120× more CPU cycles for identical output. |
| **Executing DOM queries & `toLocaleDateString` on every frame.** | **Gating all updates** inside `if (seconds !== lastSecond)`. | `Intl` and DOM operations trigger style recalcs and layout recalculations. |
| **`setInterval` polling at 100–250ms** for timers or Pomodoro. | **1000ms intervals** (`Math.ceil` on epoch timestamps). | Countdown timers measure whole seconds. Sub-second wakeups waste CPU without any visual change. |
| **Canvas loops running when hidden** (`runStarfieldLoop`, etc.). | **Check `document.hidden`** and immediately halt animation frames. | Minimized or obscured windows must not render frames nobody can see. |
| **Pre-loading heavy web pages on app launch** (YouTube, Google). | **On-demand lazy loading** (`ensureMediaLoaded()`). | Spawns multiple `WebContent` processes on launch (~150–200MB RAM) even when the user only wants the clock. |
| **Separate `WKProcessPool` instances across WebViews.** | **Single shared `WKProcessPool`** across all `WKWebViewConfiguration` instances. | Merges networking and storage daemons into one shared process instead of duplicating them. |
| **Leaving media buffers in RAM after closing playback.** | **Unload via `about:blank`** on dismiss/close (`unloadMedia()`). | Instantly frees all buffered video chunks and JS heap memory. |
| **Overusing `backdrop-filter: blur(20px)` on animated elements.** | **Use solid or translucent RGBA surfaces**, or isolate blur to static panels. | Blur filters on moving elements require GPU re-rasterization on every single frame. |
| **Storing duplicate intervals or uncleaned timers.** | **Clear existing intervals** before creating new ones (`clearInterval`). | Prevents phantom background loops accumulating over days of uptime. |

---

## 3. Implementation Specifics in This Codebase

### A. Clock & Athan Display Loop ([`app.js`](app.js))
* **Standard Modes (Modern, Seven-Segment, Athan, Timer):** Must use `setTimeout(updateClockDisplay, nextSecondMs)`.
* **High-Frequency Modes (Analog sweep, Milliseconds):** Only engage `requestAnimationFrame` when the user explicitly enables these features.
* **Backgrounding:** When `document.visibilityState === 'hidden'`, cancel high-frequency animation and drop to 1-second ticks.

### B. Canvas Effects ([`app.js`](app.js))
* Every canvas animation loop (`runStarfieldLoop`, `runRainLoop`, `runMatrixLoop`) must check:
  ```javascript
  if (canvasMode !== '<mode>' || document.hidden) {
    canvasAnimationId = null;
    return;
  }
  ```
* Resume loops in the `visibilitychange` event listener when the app returns to the foreground.

### C. Native WebViews ([`main.swift`](main.swift))
* **Lazy Loading:** `mediaWebView` and `browserWebView` must NOT be loaded on app launch. They only load on-demand when the user opens the Media tab or browser via `ensureMediaLoaded()`.
* **Shared Process Pool:** Both `config` and `mediaConfig` share a single `WKProcessPool` instance to avoid duplicate networking processes.
* **Memory Release:** When closing the media bar (clicking ✕), `unloadMedia()` loads `about:blank` to immediately deallocate video buffer caches and WebKit heap memory.
* **Offscreen Concealment:** When audio is paused or media is not visible, `mediaWebView.isHidden = true` and `browserWebView.isHidden = true` prevent background GPU compositing passes.

---

## 4. Verification Checklist Before Committing Changes
1. **Activity Monitor Check:** Run `Smart Clock.app` and verify idle CPU stays **under 2.5%**.
2. **RAM Footprint:** Ensure resident memory (RSS) stays **under 80MB**.
3. **Minimize Test:** Minimize the app to the Dock and run:
   ```bash
   top -pid $(pgrep SmartClock)
   ```
   CPU must drop to **0.0%**.
