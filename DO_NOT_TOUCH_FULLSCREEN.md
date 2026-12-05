# CRITICAL ARCHITECTURAL LOCK: YouTube Fullscreen Integration

> [!CAUTION]
> **DO NOT MODIFY, REFACTOR, OR DELETE THE YOUTUBE FULLSCREEN IMPLEMENTATION BELOW.**
> Any tampering with the event flow or window hierarchy documented here will break native macOS fullscreen video playback, reintroducing window borders, aspect ratio collapse, or "browser not supported" errors.

---

## 1. The Core Architecture

In Smart Clock, `mediaWebView` is an embedded child `WKWebView` placed directly inside the main UI `webView`. 
Because WebKit on macOS handles HTML5 element fullscreen inside its parent window boundaries, achieving true edge-to-edge fullscreen requires synchronization across **three layers**:

### Layer 1: JavaScript Event Forwarding (`main.swift`)
```javascript
function reportFullscreenChange() {
  const isFS = !!(document.fullscreenElement || document.webkitFullscreenElement);
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
    window.webkit.messageHandlers.mediaNav.postMessage({
      action: 'elementFullscreenChange',
      isFullscreen: isFS
    });
  }
}
document.addEventListener('fullscreenchange', reportFullscreenChange);
document.addEventListener('webkitfullscreenchange', reportFullscreenChange);
```
* **RULE:** Never override `Element.prototype.requestFullscreen` or hijack the `.ytp-fullscreen-button` click event with custom DOM logic. Allow native WebKit fullscreen to fire.

---

### Layer 2: Native macOS Window & Viewport Takeover (`main.swift`)
Inside `handleMediaNavMessage`:
```swift
case "elementFullscreenChange":
    let isFS = (dict["isFullscreen"] as? Bool) ?? false
    self.isMediaElementFullScreen = isFS
    DispatchQueue.main.async {
        if isFS {
            // 1. Expand the macOS native window to fill the physical monitor space
            if !self.window.styleMask.contains(.fullScreen) {
                self.window.toggleFullScreen(nil)
            }
            // 2. Expand mediaWebView to window bounds with auto-resizing
            if let cv = self.window?.contentView {
                self.mediaWebView.frame = cv.bounds
                self.mediaWebView.autoresizingMask = [.width, .height]
                self.mediaWebView.layer?.cornerRadius = 0
                self.mediaWebView.layer?.zPosition = 9999
            }
        } else {
            // Restore windowed mode and reset subview attributes
            self.mediaWebView.autoresizingMask = []
            self.mediaWebView.layer?.cornerRadius = 8
            self.mediaWebView.layer?.zPosition = 100
            if self.window.styleMask.contains(.fullScreen) {
                self.window.toggleFullScreen(nil)
            }
            self.updateMediaFrames()
        }
    }
```
* **RULE:** `isMediaElementFullScreen` MUST remain a guard inside `updateMediaFrames()`:
  ```swift
  guard !isMediaElementFullScreen else { return }
  ```
  If this guard is removed, UI resize timers will continually shrink the player back to a ~400px box.

---

### Layer 3: WebKit Configurations (`main.swift`)
* Both `config` and `mediaConfig` MUST keep:
  ```swift
  mediaConfig.preferences.isElementFullscreenEnabled = true
  mediaConfig.preferences.setValue(true, forKey: "fullScreenEnabled")
  mediaConfig.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
  ```
* **RULE:** Never inject ad-blocking CSS rules matching `#chat-container`, `#columns`, or `#content` into YouTube. Hiding YouTube layout containers collapses the video aspect ratio and breaks fullscreen rendering.

---

## 2. Verification Test
Before committing any changes to `main.swift` or `app.js`:
1. Run `./build_app.sh`.
2. Open YouTube, play any video, and click the player fullscreen button (or press `F`).
3. Verify the video occupies 100% of the display edge-to-edge without black borders, letterboxing artifacts, or window bars.
