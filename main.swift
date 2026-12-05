import Cocoa
import WebKit
import CoreLocation
import MediaPlayer

// Location Services Helper for Native Prayer Times Detection
class LocationHelper: NSObject, CLLocationManagerDelegate {
    static let shared = LocationHelper()
    var locationManager: CLLocationManager?
    var onLocationFound: (([String: Any]) -> Void)?
    var onLocationError: ((String) -> Void)?

    func detectLocation(completion: @escaping ([String: Any]) -> Void, onError: @escaping (String) -> Void) {
        self.onLocationFound = completion
        self.onLocationError = onError

        if locationManager == nil {
            let manager = CLLocationManager()
            manager.delegate = self
            manager.desiredAccuracy = kCLLocationAccuracyKilometer
            self.locationManager = manager
        }

        let status = locationManager!.authorizationStatus
        if status == .notDetermined {
            locationManager!.requestWhenInUseAuthorization()
        } else if status == .denied || status == .restricted {
            onError("Location access disabled. Please enable Location Services in System Settings > Privacy & Security.")
            return
        }
        locationManager!.requestLocation()
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        let geocoder = CLGeocoder()
        geocoder.reverseGeocodeLocation(location) { placemarks, _ in
            let city = placemarks?.first?.locality ?? placemarks?.first?.subAdministrativeArea ?? "Detected City"
            let country = placemarks?.first?.country ?? ""
            let countryCode = placemarks?.first?.isoCountryCode ?? ""
            let result: [String: Any] = [
                "lat": location.coordinate.latitude,
                "lng": location.coordinate.longitude,
                "city": city,
                "country": country,
                "countryCode": countryCode
            ]
            self.onLocationFound?(result)
            self.onLocationFound = nil
            self.onLocationError = nil
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        self.onLocationError?(error.localizedDescription)
        self.onLocationFound = nil
        self.onLocationError = nil
    }
}

// Custom NSWindow subclass that overrides keyDown to silence macOS system alert beep (NSBeep)
class SilentWindow: NSWindow {
    override var canBecomeKey: Bool {
        return true
    }

    override var canBecomeMain: Bool {
        return true
    }

    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 { // Escape: dynamically exit full screen
            if styleMask.contains(.fullScreen) {
                toggleFullScreen(nil)
                return
            }
        }
        // Do not call super.keyDown(with: event) to completely silence Cocoa's default beep on hotkeys!
    }

    override func cancelOperation(_ sender: Any?) {
        if styleMask.contains(.fullScreen) {
            toggleFullScreen(nil)
        }
    }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if event.keyCode == 53 && styleMask.contains(.fullScreen) {
            toggleFullScreen(nil)
            return true
        }
        return super.performKeyEquivalent(with: event)
    }
}

// Custom WKWebView that guarantees 100% of mouse and trackpad clicks reach web elements, and allows dragging in PiP
class ClickableWebView: WKWebView {
    var allowDragWindow: Bool = false

    override var mouseDownCanMoveWindow: Bool {
        return allowDragWindow
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool {
        return true
    }
}

// Private SkyLight CGS APIs for full-screen spaces & multi-desktop persistence
typealias CGSConnectionID = UInt
@_silgen_name("CGSMainConnectionID") func CGSMainConnectionID() -> CGSConnectionID
@_silgen_name("CGSAddWindowsToSpaces") func CGSAddWindowsToSpaces(_ cid: CGSConnectionID, _ windowIDs: CFArray, _ spaceIDs: CFArray) -> Int32
@_silgen_name("CGSCopyManagedDisplaySpaces") func CGSCopyManagedDisplaySpaces(_ cid: CGSConnectionID) -> CFArray

func makeWindowVisibleOnAllSpaces(_ win: NSWindow) {
    let cid = CGSMainConnectionID()
    var allSpaceIDs: [UInt64] = []
    if let managed = CGSCopyManagedDisplaySpaces(cid) as? [[String: Any]] {
        for display in managed {
            if let spaces = display["Spaces"] as? [[String: Any]] {
                for sp in spaces {
                    if let sid = sp["ManagedSpaceID"] as? UInt64 ?? (sp["id64"] as? UInt64) {
                        allSpaceIDs.append(sid)
                    }
                }
            }
            if let current = display["Current Space"] as? [String: Any] {
                if let sid = current["ManagedSpaceID"] as? UInt64 ?? (current["id64"] as? UInt64) {
                    allSpaceIDs.append(sid)
                }
            }
        }
    }
    if !allSpaceIDs.isEmpty {
        _ = CGSAddWindowsToSpaces(cid, [win.windowNumber] as CFArray, allSpaceIDs as CFArray)
    }
}

class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, NSMenuDelegate, WKNavigationDelegate {
    var window: SilentWindow!
    var webView: ClickableWebView!
    var mediaWebView: ClickableWebView!
    var browserWebView: ClickableWebView!
    var activeMediaTarget: String = "media"
    var lastMediaRect: [String: Double]?
    var isMediaViewVisible: Bool = false
    var lastMediaTitle: String = "YouTube"
    var lastMediaUrl: String = "https://www.youtube.com"
    var lastMediaCurrentTime: Double = 0
    var lastMediaDuration: Double = 0
    var lastMediaPaused: Bool = true
    var lastBrowserTitle: String = "Google"
    var lastBrowserUrl: String = "https://www.google.com"
    var hasLoadedMedia: Bool = false
    var hasLoadedBrowser: Bool = false
    var pendingMediaURL: URL?
    var pendingBrowserURL: URL?
    var separateMediaWindow: NSWindow?
    var separateUrlField: NSTextField?
    var isMediaDetached: Bool = false
    var isMediaElementFullScreen: Bool = false
    var isWindowComplete: Bool = true
    var isPipMode = false
    var savedFrame: NSRect = .zero
    var statusItem: NSStatusItem?
    var isMenuBarEnabled: Bool = true
    var pomoRunning: Bool = false
    var pomoType: String = "focus"
    var pomoTime: String = "25:00"
    var pomoRound: Int = 1
    var pomoMaxRounds: Int = 4
    var activeTab: String = "clock"
    var showSeconds: Bool = true
    var is24Hour: Bool = false
    var nextPrayerName: String = ""
    var nextPrayerTime: String = ""
    var nextPrayerCountdown: String = ""

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "togglePip" {
            togglePipMode()
        } else if message.name == "toggleFullScreen" {
            DispatchQueue.main.async {
                self.window.toggleFullScreen(nil)
            }
        } else if message.name == "updateMenuBar" {
            if let dict = message.body as? [String: Any] {
                DispatchQueue.main.async {
                    self.handleMenuBarUpdate(dict)
                }
            }
        } else if message.name == "setMenuBarEnabled" {
            if let dict = message.body as? [String: Any], let enabled = dict["enabled"] as? Bool {
                DispatchQueue.main.async {
                    self.isMenuBarEnabled = enabled
                    if enabled {
                        self.setupStatusItem()
                    } else {
                        self.removeStatusItem()
                    }
                }
            }
        } else if message.name == "playSystemSound" {
            DispatchQueue.main.async {
                NSSound(named: "Glass")?.play()
            }
        } else if message.name == "detectLocation" {
            DispatchQueue.main.async {
                LocationHelper.shared.detectLocation { dict in
                    if let data = try? JSONSerialization.data(withJSONObject: dict),
                       let str = String(data: data, encoding: .utf8) {
                        self.webView.evaluateJavaScript("window.onNativeLocationDetected && window.onNativeLocationDetected(\(str));", completionHandler: nil)
                    }
                } onError: { err in
                    let escaped = err.replacingOccurrences(of: "'", with: "\\'")
                    self.webView.evaluateJavaScript("window.onNativeLocationError && window.onNativeLocationError('\(escaped)');", completionHandler: nil)
                }
            }
        } else if message.name == "mediaNav" {
            if let dict = message.body as? [String: Any] {
                DispatchQueue.main.async {
                    self.handleMediaNavMessage(dict)
                }
            }
        }
    }

    func updateMediaFrames() {
        guard !isMediaDetached else { return }
        guard !isMediaElementFullScreen else { return }
        guard isMediaViewVisible, let rectDict = lastMediaRect else {
            mediaWebView?.frame = NSRect(x: -9999, y: -9999, width: 300, height: 200)
            browserWebView?.frame = NSRect(x: -9999, y: -9999, width: 300, height: 200)
            browserWebView?.isHidden = true
            if !hasLoadedMedia || lastMediaPaused {
                mediaWebView?.isHidden = true
            }
            return
        }
        let x = rectDict["x"] ?? 0
        let yFromTop = rectDict["y"] ?? 0
        let w = rectDict["width"] ?? 400
        let h = rectDict["height"] ?? 300
        guard w > 10 && h > 10 else { return }

        let activeFrame = NSRect(x: CGFloat(x), y: CGFloat(yFromTop), width: CGFloat(w), height: CGFloat(h))
        let backgroundFrame = NSRect(x: -9999, y: -9999, width: 300, height: 200)

        if activeMediaTarget == "browser" {
            browserWebView.frame = activeFrame
            browserWebView.isHidden = false
            mediaWebView.frame = backgroundFrame
            if !hasLoadedMedia || lastMediaPaused {
                mediaWebView.isHidden = true
            } else {
                mediaWebView.isHidden = false
            }
        } else {
            mediaWebView.frame = activeFrame
            mediaWebView.isHidden = false
            browserWebView.frame = backgroundFrame
            browserWebView.isHidden = true
        }
    }

    func ensureMediaLoaded() {
        if activeMediaTarget == "browser" {
            if !hasLoadedBrowser, let url = pendingBrowserURL {
                hasLoadedBrowser = true
                browserWebView.load(URLRequest(url: url))
            }
        } else {
            if !hasLoadedMedia, let url = pendingMediaURL {
                hasLoadedMedia = true
                mediaWebView.load(URLRequest(url: url))
            }
        }
    }

    func unloadMedia() {
        hasLoadedMedia = false
        lastMediaPaused = true
        mediaWebView.loadHTMLString("about:blank", baseURL: nil)
        isMediaViewVisible = false
        updateMediaFrames()
        webView.evaluateJavaScript("window.onMediaNavStateChanged && window.onMediaNavStateChanged('', '', 'media');", completionHandler: nil)
    }

    func handleMediaNavMessage(_ dict: [String: Any]) {
        guard let action = dict["action"] as? String else { return }
        let target = (dict["target"] as? String) ?? self.activeMediaTarget
        let activeView = (target == "browser") ? browserWebView : mediaWebView

        switch action {
        case "switchTarget":
            if let newTarget = dict["target"] as? String {
                self.activeMediaTarget = newTarget
                self.ensureMediaLoaded()
                self.updateMediaFrames()
            }
        case "trackChanged":
            if let t = dict["title"] as? String {
                var clean = t.replacingOccurrences(of: "^\\(\\d+\\)\\s*", with: "", options: .regularExpression)
                clean = clean.replacingOccurrences(of: "\\s*-\\s*YouTube\\s*$", with: "", options: [.regularExpression, .caseInsensitive]).trimmingCharacters(in: .whitespacesAndNewlines)
                if !clean.isEmpty && clean != "YouTube" {
                    self.lastMediaTitle = clean
                    let safeTitle = clean.replacingOccurrences(of: "'", with: "\\'").replacingOccurrences(of: "\"", with: "\\\"")
                    let safeUrl = (dict["url"] as? String ?? "").replacingOccurrences(of: "'", with: "\\'")
                    self.webView.evaluateJavaScript("window.onMediaNavStateChanged && window.onMediaNavStateChanged('\(safeTitle)', '\(safeUrl)', 'media');", completionHandler: nil)
                }
            }
        case "load":
            if let urlStr = dict["url"] as? String, let url = URL(string: urlStr) {
                let request = URLRequest(url: url)
                if target == "browser" {
                    hasLoadedBrowser = true
                    pendingBrowserURL = url
                    browserWebView.load(request)
                } else {
                    hasLoadedMedia = true
                    pendingMediaURL = url
                    mediaWebView.load(request)
                }
            }
        case "back":
            if activeView?.canGoBack == true { activeView?.goBack() }
        case "forward":
            if activeView?.canGoForward == true { activeView?.goForward() }
        case "reload":
            activeView?.reload()
        case "pause":
            mediaWebView.evaluateJavaScript("document.querySelectorAll('video, audio').forEach(el => el.pause());", completionHandler: nil)
        case "play":
            mediaWebView.evaluateJavaScript("document.querySelectorAll('video, audio').forEach(el => el.play().catch(()=>{}));", completionHandler: nil)
        case "playOrRestore":
            self.ensureMediaLoaded()
            self.restoreSavedMediaSession(autoplay: true)
        case "closeMedia":
            self.unloadMedia()
        case "mediaProgress":
            let url = (dict["url"] as? String) ?? ""
            let title = (dict["title"] as? String) ?? ""
            let currentTime = (dict["currentTime"] as? Double) ?? 0
            let duration = (dict["duration"] as? Double) ?? 0
            let paused = (dict["paused"] as? Bool) ?? true
            self.saveMediaSession(url: url, title: title, currentTime: currentTime, duration: duration, paused: paused)
        case "updateFrame":
            if isMediaDetached { return }
            let visible = (dict["visible"] as? Bool) ?? false
            if let t = dict["target"] as? String {
                self.activeMediaTarget = t
            }
            if visible, let rectDict = dict["bounds"] as? [String: Double] {
                self.lastMediaRect = rectDict
                self.isMediaViewVisible = true
                self.ensureMediaLoaded()
                self.updateMediaFrames()
            } else {
                self.isMediaViewVisible = false
                self.updateMediaFrames()
            }
        case "detach":
            setMediaWindowMode(detached: true)
        case "embed":
            setMediaWindowMode(detached: false)
        case "togglePiP":
            toggleMediaVideoPiP()
        case "elementFullscreenChange":
            let isFS = (dict["isFullscreen"] as? Bool) ?? false
            self.isMediaElementFullScreen = isFS
            DispatchQueue.main.async {
                if isFS {
                    if !self.window.styleMask.contains(.fullScreen) {
                        self.window.toggleFullScreen(nil)
                    }
                    if let cv = self.window?.contentView {
                        self.mediaWebView.frame = cv.bounds
                        self.mediaWebView.autoresizingMask = [.width, .height]
                        self.mediaWebView.layer?.cornerRadius = 0
                        self.mediaWebView.layer?.zPosition = 9999
                    }
                } else {
                    self.mediaWebView.autoresizingMask = []
                    self.mediaWebView.layer?.cornerRadius = 8
                    self.mediaWebView.layer?.zPosition = 100
                    if self.window.styleMask.contains(.fullScreen) {
                        self.window.toggleFullScreen(nil)
                    }
                    self.updateMediaFrames()
                }
            }
        case "toggleWindowFullScreen":
            self.window.toggleFullScreen(nil)
        case "exitWindowFullScreen":
            if self.window.styleMask.contains(.fullScreen) {
                self.window.toggleFullScreen(nil)
            }
        case "setWindowStyle":
            if let complete = dict["complete"] as? Bool {
                applyWindowStyle(complete: complete)
            }
        default:
            break
        }
    }

    @objc func toggleMediaVideoPipAction(_ sender: Any?) {
        toggleMediaVideoPiP()
    }

    func toggleMediaVideoPiP() {
        let activeView = (self.activeMediaTarget == "browser") ? browserWebView : mediaWebView
        let js = """
        (function() {
          if (typeof window.__toggleVideoPiP === 'function') {
            return window.__toggleVideoPiP();
          }
          const v = document.querySelector('video');
          if (!v) return false;
          if (v.webkitPresentationMode === 'picture-in-picture') {
            v.webkitSetPresentationMode('inline');
            return false;
          } else if (typeof v.webkitSetPresentationMode === 'function') {
            v.webkitSetPresentationMode('picture-in-picture');
            return true;
          } else if (document.pictureInPictureElement) {
            document.exitPictureInPicture().catch(() => {});
            return false;
          } else if (typeof v.requestPictureInPicture === 'function') {
            v.requestPictureInPicture().catch(() => {});
            return true;
          }
          return false;
        })();
        """
        activeView?.evaluateJavaScript(js, completionHandler: nil)
    }

    func buildResumeURL(for rawUrl: String, at seconds: Double) -> URL? {
        guard var urlComps = URLComponents(string: rawUrl) else { return URL(string: rawUrl) }
        if seconds > 3 && (rawUrl.contains("youtube.com/watch") || rawUrl.contains("youtu.be/")) {
            var items = urlComps.queryItems?.filter { $0.name != "t" } ?? []
            items.append(URLQueryItem(name: "t", value: "\(Int(seconds))s"))
            urlComps.queryItems = items
        }
        return urlComps.url ?? URL(string: rawUrl)
    }

    func saveMediaSession(url: String, title: String, currentTime: Double, duration: Double, paused: Bool) {
        guard !url.isEmpty && url != "about:blank" else { return }
        let clean = title.replacingOccurrences(of: "^\\(\\d+\\)\\s*", with: "", options: .regularExpression)
                         .replacingOccurrences(of: "\\s*-\\s*YouTube\\s*$", with: "", options: [.regularExpression, .caseInsensitive])
                         .trimmingCharacters(in: .whitespacesAndNewlines)

        let isVideo = url.contains("watch?v=") || url.contains("youtu.be/") || url.contains("qurancentral.com/audio/")
        let wasVideo = self.lastMediaUrl.contains("watch?v=") || self.lastMediaUrl.contains("youtu.be/") || self.lastMediaUrl.contains("qurancentral.com/audio/")

        if isVideo || !wasVideo {
            self.lastMediaUrl = url
            if !clean.isEmpty && clean != "YouTube" {
                self.lastMediaTitle = clean
            }
            self.lastMediaCurrentTime = currentTime
            self.lastMediaDuration = duration
            self.lastMediaPaused = paused

            UserDefaults.standard.set(url, forKey: "savedMediaUrl")
            UserDefaults.standard.set(self.lastMediaTitle, forKey: "savedMediaTitle")
            UserDefaults.standard.set(currentTime, forKey: "savedMediaTime")
            UserDefaults.standard.set(duration, forKey: "savedMediaDuration")
            UserDefaults.standard.set(paused, forKey: "savedMediaPaused")
            UserDefaults.standard.synchronize()

            let safeTitle = self.lastMediaTitle.replacingOccurrences(of: "'", with: "\\'").replacingOccurrences(of: "\"", with: "\\\"")
            let safeUrl = url.replacingOccurrences(of: "'", with: "\\'")
            self.webView.evaluateJavaScript("window.onMediaNavProgress && window.onMediaNavProgress('\(safeTitle)', '\(safeUrl)', \(currentTime), \(duration), \(paused));", completionHandler: nil)

            self.updateSystemNowPlaying(title: self.lastMediaTitle, currentTime: currentTime, duration: duration, paused: paused)
        }
    }

    func setupRemoteCommandCenter() {
        let commandCenter = MPRemoteCommandCenter.shared()

        commandCenter.playCommand.isEnabled = true
        commandCenter.playCommand.addTarget { [weak self] _ in
            DispatchQueue.main.async {
                self?.handleRemotePlay()
            }
            return .success
        }

        commandCenter.pauseCommand.isEnabled = true
        commandCenter.pauseCommand.addTarget { [weak self] _ in
            DispatchQueue.main.async {
                self?.handleRemotePause()
            }
            return .success
        }

        commandCenter.togglePlayPauseCommand.isEnabled = true
        commandCenter.togglePlayPauseCommand.addTarget { [weak self] _ in
            DispatchQueue.main.async {
                self?.handleRemoteTogglePlayPause()
            }
            return .success
        }
    }

    func handleRemotePlay() {
        self.lastMediaPaused = false
        self.mediaWebView?.isHidden = false
        self.ensureMediaLoaded()
        self.restoreSavedMediaSession(autoplay: true)
        self.updateSystemNowPlaying(title: self.lastMediaTitle, currentTime: self.lastMediaCurrentTime, duration: self.lastMediaDuration, paused: false)
    }

    func handleRemotePause() {
        self.mediaWebView?.evaluateJavaScript("document.querySelectorAll('video, audio').forEach(el => el.pause());", completionHandler: nil)
        self.lastMediaPaused = true
        self.updateSystemNowPlaying(title: self.lastMediaTitle, currentTime: self.lastMediaCurrentTime, duration: self.lastMediaDuration, paused: true)
    }

    func handleRemoteTogglePlayPause() {
        let targetView = (self.activeMediaTarget == "browser") ? browserWebView : mediaWebView
        let js = """
        (function() {
          const media = document.querySelector('video, audio');
          if (media && !isNaN(media.duration) && media.duration > 0) {
            if (media.paused) {
              media.play().catch(() => {});
              return 'playing';
            } else {
              media.pause();
              return 'paused';
            }
          }
          return 'none';
        })();
        """
        targetView?.evaluateJavaScript(js) { [weak self] res, _ in
            guard let self = self else { return }
            let stateStr = (res as? String) ?? "none"
            DispatchQueue.main.async {
                if stateStr == "playing" {
                    self.lastMediaPaused = false
                    self.mediaWebView?.isHidden = false
                    self.updateSystemNowPlaying(title: self.lastMediaTitle, currentTime: self.lastMediaCurrentTime, duration: self.lastMediaDuration, paused: false)
                } else if stateStr == "paused" {
                    self.lastMediaPaused = true
                    self.updateSystemNowPlaying(title: self.lastMediaTitle, currentTime: self.lastMediaCurrentTime, duration: self.lastMediaDuration, paused: true)
                } else {
                    if self.lastMediaPaused {
                        self.handleRemotePlay()
                    } else {
                        self.handleRemotePause()
                    }
                }
            }
        }
    }

    func updateSystemNowPlaying(title: String, currentTime: Double, duration: Double, paused: Bool) {
        let infoCenter = MPNowPlayingInfoCenter.default()
        let info: [String: Any] = [
            MPMediaItemPropertyTitle: title.isEmpty ? "Smart Clock Media" : title,
            MPMediaItemPropertyPlaybackDuration: duration > 0 ? duration : 0,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: currentTime >= 0 ? currentTime : 0,
            MPNowPlayingInfoPropertyPlaybackRate: paused ? 0.0 : 1.0
        ]
        infoCenter.nowPlayingInfo = info
        infoCenter.playbackState = paused ? .paused : .playing
    }

    func restoreSavedMediaSession(autoplay: Bool = true) {
        let savedUrl = UserDefaults.standard.string(forKey: "savedMediaUrl") ?? self.lastMediaUrl
        let savedTime = UserDefaults.standard.double(forKey: "savedMediaTime")
        let targetView = (self.activeMediaTarget == "browser") ? browserWebView : mediaWebView

        let jsCheck = """
        (function() {
          const v = document.querySelector('video, audio');
          if (v && !isNaN(v.duration) && v.duration > 0) {
            if (v.paused) {
              v.play().catch(() => {});
            }
            return true;
          }
          return false;
        })();
        """

        targetView?.evaluateJavaScript(jsCheck) { res, _ in
            let alreadyPlaying = (res as? Bool) ?? false
            if !alreadyPlaying {
                if let resumeURL = self.buildResumeURL(for: savedUrl, at: savedTime) {
                    targetView?.load(URLRequest(url: resumeURL))
                }
            }
        }
    }

    func saveCurrentMediaSessionSync() {
        if !self.lastMediaUrl.isEmpty && self.lastMediaUrl != "about:blank" {
            UserDefaults.standard.set(self.lastMediaUrl, forKey: "savedMediaUrl")
            UserDefaults.standard.set(self.lastMediaTitle, forKey: "savedMediaTitle")
            UserDefaults.standard.set(self.lastMediaCurrentTime, forKey: "savedMediaTime")
            UserDefaults.standard.set(self.lastMediaDuration, forKey: "savedMediaDuration")
            UserDefaults.standard.set(self.lastMediaPaused, forKey: "savedMediaPaused")
            UserDefaults.standard.synchronize()
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        saveCurrentMediaSessionSync()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let title = (webView.title ?? "").replacingOccurrences(of: "'", with: "\\'")
        let url = (webView.url?.absoluteString ?? "").replacingOccurrences(of: "'", with: "\\'")

        if webView === self.mediaWebView {
            self.lastMediaTitle = title
            self.lastMediaUrl = url
            self.separateUrlField?.stringValue = url
            self.webView.evaluateJavaScript("window.onMediaNavStateChanged && window.onMediaNavStateChanged('\(title)', '\(url)', 'media');", completionHandler: nil)
        } else if webView === self.browserWebView {
            self.lastBrowserTitle = title
            self.lastBrowserUrl = url
            self.webView.evaluateJavaScript("window.onMediaNavStateChanged && window.onMediaNavStateChanged('\(title)', '\(url)', 'browser');", completionHandler: nil)
        }
    }

    override func observeValue(forKeyPath keyPath: String?, of object: Any?, change: [NSKeyValueChangeKey : Any]?, context: UnsafeMutableRawPointer?) {
        if keyPath == "title", let web = object as? WKWebView, web === self.mediaWebView {
            var rawTitle = web.title ?? ""
            if rawTitle.isEmpty { return }
            rawTitle = rawTitle.replacingOccurrences(of: "^\\(\\d+\\)\\s*", with: "", options: .regularExpression)
            rawTitle = rawTitle.replacingOccurrences(of: "\\s*-\\s*YouTube\\s*$", with: "", options: [.regularExpression, .caseInsensitive]).trimmingCharacters(in: .whitespacesAndNewlines)
            if !rawTitle.isEmpty && rawTitle != "YouTube" {
                self.lastMediaTitle = rawTitle
                let safeTitle = rawTitle.replacingOccurrences(of: "'", with: "\\'").replacingOccurrences(of: "\"", with: "\\\"")
                let safeUrl = (web.url?.absoluteString ?? "").replacingOccurrences(of: "'", with: "\\'")
                DispatchQueue.main.async {
                    self.webView.evaluateJavaScript("window.onMediaNavStateChanged && window.onMediaNavStateChanged('\(safeTitle)', '\(safeUrl)', 'media');", completionHandler: nil)
                }
            }
        } else {
            super.observeValue(forKeyPath: keyPath, of: object, change: change, context: context)
        }
    }

    func setupSeparateMediaWindow() -> NSWindow {
        if let win = separateMediaWindow { return win }
        let win = NSWindow(
            contentRect: NSRect(x: 120, y: 120, width: 1040, height: 720),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        win.title = "YouTube & Internet - Smart Clock"
        win.minSize = NSSize(width: 480, height: 360)
        win.collectionBehavior = [.fullScreenPrimary, .fullScreenAllowsTiling]
        win.isReleasedWhenClosed = false
        win.delegate = self
        win.backgroundColor = NSColor(white: 0.08, alpha: 1.0)
        win.center()

        let container = NSView(frame: win.contentView!.bounds)
        container.autoresizingMask = [.width, .height]
        win.contentView = container

        // Top Navigation Bar
        let navHeight: CGFloat = 42
        let navBar = NSView(frame: NSRect(x: 0, y: container.bounds.height - navHeight, width: container.bounds.width, height: navHeight))
        navBar.autoresizingMask = [.width, .minYMargin]
        navBar.wantsLayer = true
        navBar.layer?.backgroundColor = NSColor(white: 0.12, alpha: 1.0).cgColor
        container.addSubview(navBar)

        var curX: CGFloat = 12

        // Back button
        let backBtn = NSButton(frame: NSRect(x: curX, y: 7, width: 32, height: 28))
        backBtn.title = "◀"
        backBtn.bezelStyle = .rounded
        backBtn.target = self
        backBtn.action = #selector(mediaBackAction(_:))
        navBar.addSubview(backBtn)
        curX += 36

        // Forward button
        let fwdBtn = NSButton(frame: NSRect(x: curX, y: 7, width: 32, height: 28))
        fwdBtn.title = "▶"
        fwdBtn.bezelStyle = .rounded
        fwdBtn.target = self
        fwdBtn.action = #selector(mediaForwardAction(_:))
        navBar.addSubview(fwdBtn)
        curX += 36

        // Reload button
        let reloadBtn = NSButton(frame: NSRect(x: curX, y: 7, width: 32, height: 28))
        reloadBtn.title = "↻"
        reloadBtn.bezelStyle = .rounded
        reloadBtn.target = self
        reloadBtn.action = #selector(mediaReloadAction(_:))
        navBar.addSubview(reloadBtn)
        curX += 42

        // YouTube preset button
        let ytBtn = NSButton(frame: NSRect(x: curX, y: 7, width: 92, height: 28))
        ytBtn.title = "▶️ YouTube"
        ytBtn.bezelStyle = .rounded
        ytBtn.target = self
        ytBtn.action = #selector(mediaLoadYouTubeAction(_:))
        navBar.addSubview(ytBtn)
        curX += 96

        // Quran Central preset button
        let quranBtn = NSButton(frame: NSRect(x: curX, y: 7, width: 84, height: 28))
        quranBtn.title = "🕌 Quran"
        quranBtn.bezelStyle = .rounded
        quranBtn.target = self
        quranBtn.action = #selector(mediaLoadQuranAction(_:))
        navBar.addSubview(quranBtn)
        curX += 90

        // Embed back into clock button on the right
        let embedBtn = NSButton(frame: NSRect(x: container.bounds.width - 150, y: 7, width: 140, height: 28))
        embedBtn.autoresizingMask = [.minXMargin]
        embedBtn.title = "⤓ Embed in Clock"
        embedBtn.bezelStyle = .rounded
        embedBtn.target = self
        embedBtn.action = #selector(mediaEmbedAction(_:))
        navBar.addSubview(embedBtn)

        // URL / Search TextField in the remaining center
        let urlFieldWidth = max(180, container.bounds.width - curX - 160)
        let urlField = NSTextField(frame: NSRect(x: curX, y: 8, width: urlFieldWidth, height: 26))
        urlField.autoresizingMask = [.width]
        urlField.stringValue = "https://www.youtube.com"
        urlField.target = self
        urlField.action = #selector(mediaUrlSubmittedAction(_:))
        urlField.font = NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
        urlField.backgroundColor = NSColor(white: 0.05, alpha: 0.8)
        urlField.textColor = .white
        navBar.addSubview(urlField)
        separateUrlField = urlField

        separateMediaWindow = win
        return win
    }

    func setMediaWindowMode(detached: Bool) {
        isMediaDetached = detached
        if detached {
            let win = setupSeparateMediaWindow()
            mediaWebView.removeFromSuperview()
            mediaWebView.autoresizingMask = [.width, .height]
            if let container = win.contentView {
                let navHeight: CGFloat = 42
                mediaWebView.frame = NSRect(x: 0, y: 0, width: container.bounds.width, height: container.bounds.height - navHeight)
                container.addSubview(mediaWebView)
            }
            mediaWebView.isHidden = false
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            webView.evaluateJavaScript("window.onMediaWindowModeChanged && window.onMediaWindowModeChanged(true);", completionHandler: nil)
        } else {
            separateMediaWindow?.orderOut(nil)
            mediaWebView.removeFromSuperview()
            mediaWebView.autoresizingMask = []
            webView.addSubview(mediaWebView, positioned: .above, relativeTo: nil)
            mediaWebView.layer?.zPosition = 100
            webView.evaluateJavaScript("window.onMediaWindowModeChanged && window.onMediaWindowModeChanged(false); window.updateMediaViewFrame && window.updateMediaViewFrame();", completionHandler: nil)
        }
    }

    func applyWindowStyle(complete: Bool) {
        isWindowComplete = complete
        if isPipMode { return }

        if complete {
            if window.styleMask.contains(.fullSizeContentView) {
                window.styleMask.remove(.fullSizeContentView)
            }
            window.titlebarAppearsTransparent = false
            window.titleVisibility = .visible
            window.title = "Smart Clock"
            window.isMovableByWindowBackground = false
            window.standardWindowButton(.closeButton)?.isHidden = false
            window.standardWindowButton(.miniaturizeButton)?.isHidden = false
            window.standardWindowButton(.zoomButton)?.isHidden = false
            window.level = .normal
            webView.evaluateJavaScript("document.body.classList.add('window-complete');", completionHandler: nil)
        } else {
            if !window.styleMask.contains(.fullSizeContentView) {
                window.styleMask.insert(.fullSizeContentView)
            }
            window.titlebarAppearsTransparent = true
            window.titleVisibility = .hidden
            window.isMovableByWindowBackground = true
            window.standardWindowButton(.closeButton)?.isHidden = true
            window.standardWindowButton(.miniaturizeButton)?.isHidden = true
            window.standardWindowButton(.zoomButton)?.isHidden = true
            window.level = .normal
            webView.evaluateJavaScript("document.body.classList.remove('window-complete');", completionHandler: nil)
        }
    }

    @objc func mediaBackAction(_ sender: Any?) {
        let activeView = (activeMediaTarget == "browser") ? browserWebView : mediaWebView
        if activeView?.canGoBack == true { activeView?.goBack() }
    }
    @objc func mediaForwardAction(_ sender: Any?) {
        let activeView = (activeMediaTarget == "browser") ? browserWebView : mediaWebView
        if activeView?.canGoForward == true { activeView?.goForward() }
    }
    @objc func mediaReloadAction(_ sender: Any?) {
        let activeView = (activeMediaTarget == "browser") ? browserWebView : mediaWebView
        activeView?.reload()
    }
    @objc func mediaLoadYouTubeAction(_ sender: Any?) {
        activeMediaTarget = "media"
        hasLoadedMedia = true
        updateMediaFrames()
        if let url = URL(string: "https://www.youtube.com") {
            pendingMediaURL = url
            mediaWebView.load(URLRequest(url: url))
        }
    }
    @objc func mediaLoadQuranAction(_ sender: Any?) {
        activeMediaTarget = "media"
        hasLoadedMedia = true
        updateMediaFrames()
        if let url = URL(string: "https://qurancentral.com/audio/search") {
            pendingMediaURL = url
            mediaWebView.load(URLRequest(url: url))
        }
    }
    @objc func mediaLoadGoogleAction(_ sender: Any?) {
        activeMediaTarget = "browser"
        hasLoadedBrowser = true
        updateMediaFrames()
        if let url = URL(string: "https://www.google.com") {
            pendingBrowserURL = url
            browserWebView.load(URLRequest(url: url))
        }
    }
    @objc func mediaEmbedAction(_ sender: Any?) {
        setMediaWindowMode(detached: false)
    }
    @objc func mediaUrlSubmittedAction(_ sender: NSTextField) {
        var query = sender.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        if query.isEmpty { return }
        if !query.contains("://") {
            if query.contains(".") && !query.contains(" ") {
                query = "https://" + query
            } else {
                let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? query
                query = "https://www.youtube.com/results?search_query=" + encoded
            }
        }
        if let url = URL(string: query) {
            hasLoadedMedia = true
            pendingMediaURL = url
            mediaWebView.load(URLRequest(url: url))
        }
    }
    @objc func toggleWindowStyleAction(_ sender: Any?) {
        applyWindowStyle(complete: !isWindowComplete)
        webView.evaluateJavaScript("window.onNativeWindowStyleToggled && window.onNativeWindowStyleToggled(\(isWindowComplete));", completionHandler: nil)
    }
    @objc func toggleSeparateMediaAction(_ sender: Any?) {
        setMediaWindowMode(detached: !isMediaDetached)
    }

    func handleMenuBarUpdate(_ dict: [String: Any]) {
        guard let text = dict["text"] as? String else { return }
        if text.isEmpty {
            self.removeStatusItem()
            return
        }
        self.isMenuBarEnabled = true
        if self.statusItem == nil {
            self.setupStatusItem()
        }
        if self.statusItem?.button?.title != text {
            self.statusItem?.button?.title = text
        }

        if let running = dict["pomoRunning"] as? Bool { self.pomoRunning = running }
        if let type = dict["pomoType"] as? String { self.pomoType = type }
        if let time = dict["pomoTime"] as? String { self.pomoTime = time }
        if let round = dict["pomoRound"] as? Int { self.pomoRound = round }
        if let maxR = dict["pomoMaxRounds"] as? Int { self.pomoMaxRounds = maxR }
        if let tab = dict["activeTab"] as? String { self.activeTab = tab }
        if let sec = dict["showSeconds"] as? Bool { self.showSeconds = sec }
        if let h24 = dict["is24Hour"] as? Bool { self.is24Hour = h24 }
        if let prayer = dict["nextPrayerName"] as? String { self.nextPrayerName = prayer }
        if let pTime = dict["nextPrayerTime"] as? String { self.nextPrayerTime = pTime }
        if let pCount = dict["nextPrayerCountdown"] as? String { self.nextPrayerCountdown = pCount }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let sharedProcessPool = WKProcessPool()
        let config = WKWebViewConfiguration()
        config.processPool = sharedProcessPool
        let prefs = WKWebpagePreferences()
        prefs.allowsContentJavaScript = true
        config.defaultWebpagePreferences = prefs
        if #available(macOS 12.3, *) {
            config.preferences.isElementFullscreenEnabled = true
        }
        config.preferences.setValue(true, forKey: "fullScreenEnabled")
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        config.preferences.setValue(true, forKey: "allowsPictureInPictureMediaPlayback")

        // Script message handler bridge for native macOS PiP & Top Menu Bar
        let contentController = WKUserContentController()
        contentController.add(self, name: "togglePip")
        contentController.add(self, name: "toggleFullScreen")
        contentController.add(self, name: "updateMenuBar")
        contentController.add(self, name: "setMenuBarEnabled")
        contentController.add(self, name: "playSystemSound")
        contentController.add(self, name: "detectLocation")
        contentController.add(self, name: "mediaNav")
        config.userContentController = contentController

        // Enable media playback without restriction for PiP & Audio
        config.allowsAirPlayForMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        webView = ClickableWebView(frame: .zero, configuration: config)
        webView.setValue(false, forKey: "drawsBackground")
        if #available(macOS 13.3, *) {
            webView.isInspectable = true
        }
        webView.configuration.preferences.setValue(true, forKey: "developerExtrasEnabled")

        let screenRect = NSScreen.main?.visibleFrame ?? NSRect(x: 100, y: 100, width: 1100, height: 720)
        let initialWidth: CGFloat = min(1120, screenRect.width * 0.90)
        let initialHeight: CGFloat = min(740, screenRect.height * 0.90)
        let initialRect = NSRect(
            x: screenRect.midX - initialWidth / 2,
            y: screenRect.midY - initialHeight / 2,
            width: initialWidth,
            height: initialHeight
        )

        let styleMask: NSWindow.StyleMask = [
            .titled,
            .closable,
            .miniaturizable,
            .resizable,
            .fullSizeContentView
        ]

        window = SilentWindow(
            contentRect: initialRect,
            styleMask: styleMask,
            backing: .buffered,
            defer: false
        )

        window.title = "Smart Clock"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.backgroundColor = .black
        window.isMovableByWindowBackground = false
        window.minSize = NSSize(width: 680, height: 460)
        window.collectionBehavior = [.fullScreenPrimary, .fullScreenAllowsTiling]
        window.center()
        window.delegate = self
        window.contentView = webView
        applyWindowStyle(complete: true)

        // Setup Media Player WebView with WebKit Ad-Blocking Shields
        let mediaConfig = WKWebViewConfiguration()
        mediaConfig.processPool = sharedProcessPool
        mediaConfig.allowsAirPlayForMediaPlayback = true
        mediaConfig.mediaTypesRequiringUserActionForPlayback = []
        if #available(macOS 12.3, *) {
            mediaConfig.preferences.isElementFullscreenEnabled = true
        }
        mediaConfig.preferences.setValue(true, forKey: "fullScreenEnabled")
        mediaConfig.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        mediaConfig.preferences.setValue(true, forKey: "allowsPictureInPictureMediaPlayback")

        let desktopSafariUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"

        let adBlockRulesJson = """
        [
          {
            "action": { "type": "block" },
            "trigger": {
              "url-filter": ".*",
              "if-domain": [
                "doubleclick.net",
                "googleads.g.doubleclick.net",
                "pagead2.googlesyndication.com",
                "adservice.google.com",
                "static.doubleclick.net",
                "securepubads.g.doubleclick.net",
                "youtube.com/api/stats/ads",
                "youtube.com/pagead",
                "youtube.com/ptracking",
                "youtube.com/youtubei/v1/player/ad_break",
                "youtube.com/get_midroll_info",
                "googlesyndication.com"
              ]
            }
          },
          {
            "action": { "type": "css-display-none", "selector": ".video-ads, .ytp-ad-module, .ytp-ad-overlay-container, ytd-ad-slot-renderer, #player-ads, .ytp-ad-progress-list, ytd-banner-promo-renderer, ytd-in-feed-ad-layout-renderer, ytd-action-companion-ad-renderer, ytd-engagement-panel-section-list-renderer[target-id=\\'engagement-panel-ads\\'], #masthead-ad, ytd-rich-item-renderer:has(ytd-ad-slot-renderer), ytd-statement-banner-renderer" },
            "trigger": { "url-filter": ".*youtube.com.*" }
          }
        ]
        """

        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "SmartClockMediaAdBlock", encodedContentRuleList: adBlockRulesJson) { ruleList, error in
            if let ruleList = ruleList {
                mediaConfig.userContentController.add(ruleList)
            }
        }

        // 1. Injected at document start: Neutralizes ad slots in initial JSON response and fetch calls
        let docStartScriptSource = """
        (function() {
          'use strict';
          function cleanObj(obj) {
            if (!obj || typeof obj !== 'object') return;
            delete obj.adPlacements;
            delete obj.playerAds;
            delete obj.adSlots;
            delete obj.adBreakHeartbeatParams;
            if (obj.playerResponse && typeof obj.playerResponse === 'object') {
              cleanObj(obj.playerResponse);
            }
          }

          let cachedInitial = window.ytInitialPlayerResponse;
          Object.defineProperty(window, 'ytInitialPlayerResponse', {
            get() { return cachedInitial; },
            set(v) { cleanObj(v); cachedInitial = v; },
            configurable: true
          });
          if (cachedInitial) cleanObj(cachedInitial);

          const origParse = JSON.parse;
          JSON.parse = function(...args) {
            const res = origParse.apply(this, args);
            if (res && typeof res === 'object') cleanObj(res);
            return res;
          };
        })();
        """
        let docStartScript = WKUserScript(source: docStartScriptSource, injectionTime: .atDocumentStart, forMainFrameOnly: false)
        mediaConfig.userContentController.addUserScript(docStartScript)

        // 2. Injected at document end: Real-time 50ms fast-forward skipper, muter, and modal auto-dismiss
        let adSkipScriptSource = """
        (function() {
          'use strict';
          let wasMutedForAd = false;

          function autoDismissAndSkipAds() {
            const player = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
            const isAdShowing = document.querySelector('.ad-showing, .ad-interrupting') || (player && player.classList.contains('ad-showing'));
            const video = document.querySelector('video');

            if (isAdShowing && video) {
              if (!video.muted) {
                video.muted = true;
                wasMutedForAd = true;
              }
              video.playbackRate = 16.0;
              if (isFinite(video.duration) && video.duration > 0) {
                video.currentTime = video.duration;
              }
            } else if (!isAdShowing && video) {
              if (wasMutedForAd) {
                video.muted = false;
                wasMutedForAd = false;
              }
              if (video.playbackRate > 2.0) {
                video.playbackRate = 1.0;
              }
            }

            const skipSelectors = [
              '.ytp-ad-skip-button',
              '.ytp-ad-skip-button-modern',
              '.ytp-skip-ad-button',
              '.ytp-ad-skip-button-text',
              'button.ytp-ad-skip-button-modern',
              '[id^="skip-button:"] button',
              '.ytp-ad-overlay-close-button',
              '.ytp-ad-overlay-close-container'
            ];
            for (let i = 0; i < skipSelectors.length; i++) {
              const btns = document.querySelectorAll(skipSelectors[i]);
              for (let j = 0; j < btns.length; j++) {
                try { btns[j].click(); } catch(e) {}
              }
            }

            // Dismiss anti-adblock modal if YouTube ever shows one
            const antiAdBlockPopup = document.querySelector('ytd-enforcement-message-view-model, tp-yt-paper-dialog:has(#feedback)');
            if (antiAdBlockPopup) {
              antiAdBlockPopup.remove();
              document.querySelectorAll('tp-yt-iron-overlay-backdrop').forEach(b => b.remove());
              if (video && video.paused) {
                video.play().catch(() => {});
              }
            }
          }

          setInterval(autoDismissAndSkipAds, 50);
        })();
        """

        let adSkipScript = WKUserScript(source: adSkipScriptSource, injectionTime: .atDocumentEnd, forMainFrameOnly: false)
        mediaConfig.userContentController.addUserScript(adSkipScript)

        let trackDetectorScriptSource = """
        (function() {
          let lastReportedTitle = '';
          let lastReportedSec = -1;
          let lastReportedUrl = '';

          function getMediaElement() {
            return document.querySelector('video, audio');
          }

          function detectTitle() {
            let t = '';
            if (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.title) {
              t = navigator.mediaSession.metadata.title;
              if (navigator.mediaSession.metadata.artist) {
                t += ' - ' + navigator.mediaSession.metadata.artist;
              }
            }
            if (!t) {
              const h1 = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1 yt-formatted-string, .ytd-video-primary-info-renderer h1, .ytp-title-link');
              if (h1 && h1.textContent && h1.textContent.trim()) {
                t = h1.textContent.trim();
              }
            }
            if (!t) {
              const quranTitle = document.querySelector('.mejs-track-title, .track-title, .current-track-title, .player-track-title, .jp-title, h1.entry-title, .single-post-title, .audio-title');
              if (quranTitle && quranTitle.textContent && quranTitle.textContent.trim()) {
                t = quranTitle.textContent.trim();
              }
            }
            if (!t) {
              t = document.title || '';
            }
            t = t.replace(/^\\(\\d+\\)\\s*/, '')
                 .replace(/\\s*-\\s*YouTube\\s*$/i, '')
                 .replace(/\\s*-\\s*Quran\\s*Central\\s*$/i, '')
                 .replace(/\\s*\\|\\s*Quran\\s*Central\\s*$/i, '')
                 .trim();
            return t;
          }

          function reportMediaState() {
            const v = getMediaElement();
            const url = location.href;
            const isWatch = url.includes('watch?v=') || url.includes('youtu.be/') || url.includes('qurancentral.com');
            if (!v && !isWatch) return;

            const cur = v ? Math.floor(v.currentTime || 0) : 0;
            const dur = v ? Math.floor(v.duration || 0) : 0;
            const isPaused = v ? v.paused : true;
            const t = detectTitle();

            if (cur !== lastReportedSec || url !== lastReportedUrl || t !== lastReportedTitle) {
              lastReportedSec = cur;
              lastReportedUrl = url;
              lastReportedTitle = t;

              if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
                window.webkit.messageHandlers.mediaNav.postMessage({
                  action: 'mediaProgress',
                  url: url,
                  title: t,
                  currentTime: cur,
                  duration: dur,
                  paused: isPaused
                });
              }
            }
          }

          setInterval(reportMediaState, 1500);
          window.addEventListener('yt-navigate-finish', reportMediaState);
          window.addEventListener('pause', reportMediaState, true);
          window.addEventListener('play', reportMediaState, true);
          window.addEventListener('seeked', reportMediaState, true);
          window.addEventListener('loadeddata', reportMediaState, true);
          window.addEventListener('beforeunload', reportMediaState);
          window.addEventListener('pagehide', reportMediaState);
          document.addEventListener('visibilitychange', reportMediaState);

          function checkResumeTime() {
            const v = getMediaElement();
            if (!v) return;
            const match = location.search.match(/[?&]t=(\\d+)s?/);
            if (match && match[1]) {
              const targetSec = parseInt(match[1], 10);
              if (targetSec > 0 && Math.abs(v.currentTime - targetSec) > 3) {
                try { v.currentTime = targetSec; } catch(_) {}
              }
            }
          }
          window.addEventListener('loadedmetadata', checkResumeTime, true);
          window.addEventListener('canplay', checkResumeTime, true);
        })();
        """
        let trackDetectorScript = WKUserScript(source: trackDetectorScriptSource, injectionTime: .atDocumentEnd, forMainFrameOnly: false)
        mediaConfig.userContentController.addUserScript(trackDetectorScript)

        let pipHelperScriptSource = """
        (function() {
          'use strict';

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

          window.__toggleVideoPiP = function() {
            const v = document.querySelector('video');
            if (v) {
              try {
                if (v.webkitPresentationMode === 'picture-in-picture') {
                  v.webkitSetPresentationMode('inline');
                  return false;
                } else if (typeof v.webkitSetPresentationMode === 'function') {
                  v.webkitSetPresentationMode('picture-in-picture');
                  return true;
                } else if (document.pictureInPictureElement) {
                  document.exitPictureInPicture().catch(() => {});
                  return false;
                } else if (typeof v.requestPictureInPicture === 'function') {
                  v.requestPictureInPicture().catch(() => {});
                  return true;
                }
              } catch (err) {
                console.warn('PiP error:', err);
              }
            }

            // Fallback for Quran Central & HTML5 audio players
            const a = document.querySelector('audio');
            if (a) {
              let pipV = document.getElementById('quran-smart-pip-video');
              if (pipV && (document.pictureInPictureElement === pipV || pipV.webkitPresentationMode === 'picture-in-picture')) {
                if (document.exitPictureInPicture) document.exitPictureInPicture().catch(() => {});
                else if (pipV.webkitSetPresentationMode) pipV.webkitSetPresentationMode('inline');
                return false;
              }
              if (!pipV) {
                pipV = document.createElement('video');
                pipV.id = 'quran-smart-pip-video';
                pipV.style.position = 'fixed';
                pipV.style.bottom = '-9999px';
                pipV.style.left = '-9999px';
                pipV.style.width = '320px';
                pipV.style.height = '180px';
                pipV.muted = true;
                pipV.playsInline = true;
                document.body.appendChild(pipV);

                const canvas = document.createElement('canvas');
                canvas.width = 480;
                canvas.height = 270;
                const ctx = canvas.getContext('2d');

                function drawFrame() {
                  ctx.fillStyle = '#0f1015';
                  ctx.fillRect(0, 0, 480, 270);
                  const grad = ctx.createLinearGradient(0, 0, 480, 270);
                  grad.addColorStop(0, '#1c1d24');
                  grad.addColorStop(1, '#0c0d12');
                  ctx.fillStyle = grad;
                  ctx.beginPath();
                  ctx.roundRect(16, 16, 448, 238, 16);
                  ctx.fill();
                  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
                  ctx.lineWidth = 2;
                  ctx.stroke();

                  ctx.font = '36px system-ui, -apple-system';
                  ctx.textAlign = 'center';
                  ctx.fillText('📖', 240, 85);

                  const title = (typeof detectTitle === 'function' ? detectTitle() : '') || 'Quran Audio';
                  ctx.fillStyle = '#ffffff';
                  ctx.font = 'bold 18px system-ui, -apple-system';
                  ctx.fillText(title.length > 36 ? title.substring(0, 34) + '...' : title, 240, 135);

                  ctx.fillStyle = '#30d158';
                  ctx.font = '13px system-ui, -apple-system';
                  ctx.fillText('Quran Central • Smart Clock', 240, 165);

                  ctx.fillStyle = a.paused ? 'rgba(255,255,255,0.5)' : '#64d2ff';
                  ctx.font = '12px -apple-system, monospace';
                  ctx.fillText(a.paused ? '⏸ Paused' : '▶ Playing', 240, 210);
                }

                drawFrame();
                setInterval(drawFrame, 1000);
                try {
                  pipV.srcObject = canvas.captureStream(10);
                  pipV.play().catch(() => {});
                } catch(e) {}
              }

              try {
                if (typeof pipV.requestPictureInPicture === 'function') {
                  pipV.requestPictureInPicture().catch(() => {});
                  return true;
                } else if (typeof pipV.webkitSetPresentationMode === 'function') {
                  pipV.webkitSetPresentationMode('picture-in-picture');
                  return true;
                }
              } catch(e) {
                console.warn('Audio PiP error:', e);
              }
            }

            return false;
          };

          function injectYouTubePiPBtn() {
            const rightControls = document.querySelector('.ytp-right-controls');
            if (!rightControls || document.getElementById('ytp-smart-pip-btn')) return;

            const btn = document.createElement('button');
            btn.id = 'ytp-smart-pip-btn';
            btn.className = 'ytp-button ytp-smart-pip-btn';
            btn.setAttribute('title', 'Picture-in-Picture (P)');
            btn.setAttribute('aria-label', 'Picture-in-Picture');
            btn.style.verticalAlign = 'top';
            btn.innerHTML = `
              <svg height="100%" version="1.1" viewBox="0 0 36 36" width="100%">
                <path d="M25,17 L17,17 L17,23 L25,23 L25,17 Z M29,25 L29,11 C29,9.9 28.1,9 27,9 L9,9 C7.9,9 7,9.9 7,11 L7,25 C7,26.1 7.9,27 9,27 L27,27 C28.1,27 29,26.1 29,25 Z M27,25 L9,25 L9,11 L27,11 L27,25 Z" fill="#fff"></path>
              </svg>
            `;
            btn.onclick = function(e) {
              e.preventDefault();
              e.stopPropagation();
              window.__toggleVideoPiP();
            };

            const fsBtn = rightControls.querySelector('.ytp-fullscreen-button');
            if (fsBtn) {
              rightControls.insertBefore(btn, fsBtn);
            } else {
              rightControls.appendChild(btn);
            }
          }

          window.addEventListener('keydown', function(e) {
            const tag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
            if (tag === 'input' || tag === 'textarea' || (document.activeElement && document.activeElement.isContentEditable)) return;
            if (e.key === 'p' || e.key === 'P') {
              e.preventDefault();
              window.__toggleVideoPiP();
            }
          }, true);

          // Quran-Only Search Filter for YouTube
          function enforceQuranFilter() {
            if (!location.hostname.includes('youtube.com')) return;
            const form = document.querySelector('form#search-form') || document.querySelector('form[action*="/results"]');
            if (form && !form.dataset.quranEnforced) {
              form.dataset.quranEnforced = '1';
              form.addEventListener('submit', function() {
                const input = form.querySelector('input#search') || form.querySelector('input[name="search_query"]');
                if (input && input.value) {
                  const val = input.value.trim().toLowerCase();
                  if (!val.includes('quran') && !val.includes('قرآن') && !val.includes('سورة') && !val.includes('تلاوة')) {
                    input.value = input.value.trim() + ' قرآن كريم quran';
                  }
                }
              }, true);
            }
          }

          setInterval(injectYouTubePiPBtn, 1000);
          setInterval(enforceQuranFilter, 1000);
        })();
        """
        let pipHelperScript = WKUserScript(source: pipHelperScriptSource, injectionTime: .atDocumentEnd, forMainFrameOnly: false)
        mediaConfig.userContentController.addUserScript(pipHelperScript)

        mediaConfig.userContentController.add(self, name: "mediaNav")

        mediaWebView = ClickableWebView(frame: NSRect(x: -9999, y: -9999, width: 300, height: 200), configuration: mediaConfig)
        mediaWebView.customUserAgent = desktopSafariUA
        mediaWebView.navigationDelegate = self
        mediaWebView.wantsLayer = true
        mediaWebView.layer?.cornerRadius = 8
        mediaWebView.layer?.masksToBounds = true
        mediaWebView.layer?.zPosition = 100
        mediaWebView.addObserver(self, forKeyPath: "title", options: [.new], context: nil)
        webView.addSubview(mediaWebView, positioned: .above, relativeTo: nil)

        browserWebView = ClickableWebView(frame: NSRect(x: -9999, y: -9999, width: 300, height: 200), configuration: mediaConfig)
        browserWebView.customUserAgent = desktopSafariUA
        browserWebView.navigationDelegate = self
        browserWebView.wantsLayer = true
        browserWebView.layer?.cornerRadius = 8
        browserWebView.layer?.masksToBounds = true
        browserWebView.layer?.zPosition = 101
        webView.addSubview(browserWebView, positioned: .above, relativeTo: nil)

        var initialMediaURLString = "https://www.youtube.com"
        let savedUrl = UserDefaults.standard.string(forKey: "savedMediaUrl") ?? ""
        let savedTime = UserDefaults.standard.double(forKey: "savedMediaTime")
        if let savedTitle = UserDefaults.standard.string(forKey: "savedMediaTitle"), !savedTitle.isEmpty {
            self.lastMediaTitle = savedTitle
        }
        if !savedUrl.isEmpty && (savedUrl.contains("youtube.com") || savedUrl.contains("youtu.be") || savedUrl.contains("qurancentral.com") || savedUrl.hasPrefix("http")) {
            self.lastMediaUrl = savedUrl
            self.lastMediaCurrentTime = savedTime
            if let resumeURL = buildResumeURL(for: savedUrl, at: savedTime) {
                initialMediaURLString = resumeURL.absoluteString
            } else {
                initialMediaURLString = savedUrl
            }
        }

        self.pendingMediaURL = URL(string: initialMediaURLString)
        self.pendingBrowserURL = URL(string: "https://www.google.com")
        // Register macOS Control Center & F8 media key remote commands immediately
        self.setupRemoteCommandCenter()
        if !savedUrl.isEmpty {
            let savedDur = UserDefaults.standard.double(forKey: "savedMediaDuration")
            self.updateSystemNowPlaying(title: self.lastMediaTitle, currentTime: savedTime, duration: savedDur, paused: true)
        }
        // Lazy loading: do NOT load YouTube and Google on startup.
        // Saves ~150-200MB RAM and avoids spawning auxiliary WebContent processes until the user actually navigates to Media/Browser.

        // Load index.html from bundle resources or local directory
        let appBundle = Bundle.main
        var htmlURL: URL?

        if let resourcePath = appBundle.resourcePath {
            let candidate = URL(fileURLWithPath: resourcePath).appendingPathComponent("index.html")
            if FileManager.default.fileExists(atPath: candidate.path) {
                htmlURL = candidate
            }
        }

        if htmlURL == nil {
            let currentDir = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
            let candidate = currentDir.appendingPathComponent("index.html")
            if FileManager.default.fileExists(atPath: candidate.path) {
                htmlURL = candidate
            }
        }

        if let url = htmlURL {
            let directory = url.deletingLastPathComponent()
            webView.loadFileURL(url, allowingReadAccessTo: directory)
        } else {
            webView.loadHTMLString("<h1>Unable to find index.html</h1>", baseURL: nil)
        }

        setupMenuBar()
        setupStatusItem()

        // Keep PiP floating window active and visible whenever user switches between virtual desktops or full-screen apps
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self, self.isPipMode, let win = self.window else { return }
            makeWindowVisibleOnAllSpaces(win)
            win.orderFrontRegardless()
        }

        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func setupStatusItem() {
        if statusItem == nil {
            statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
            if let button = statusItem?.button {
                button.title = "🕒 Smart Clock"
            }
            let menu = NSMenu()
            menu.autoenablesItems = false
            menu.delegate = self
            statusItem?.menu = menu
        }
    }

    func removeStatusItem() {
        if let item = statusItem {
            NSStatusBar.system.removeStatusItem(item)
            statusItem = nil
        }
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        buildStatusMenu(menu)
    }

    func buildStatusMenu(_ menu: NSMenu) {
        menu.autoenablesItems = false

        if !nextPrayerName.isEmpty {
            let prayerHeader = menu.addItem(withTitle: "🕌 \(nextPrayerName) \(nextPrayerTime) (\(nextPrayerCountdown))", action: nil, keyEquivalent: "")
            prayerHeader.isEnabled = false

            let openAthanItem = menu.addItem(withTitle: "Open Athan & Prayer Times (⌘6)", action: #selector(openAthanView(_:)), keyEquivalent: "6")
            openAthanItem.target = self

            menu.addItem(NSMenuItem.separator())
        }

        if pomoRunning {
            let pauseItem = menu.addItem(withTitle: "Pause", action: #selector(pomoToggleStartPauseAction(_:)), keyEquivalent: "")
            pauseItem.target = self

            if pomoType == "focus" {
                let breakItem = menu.addItem(withTitle: "Start Break", action: #selector(pomoStartShortBreakAction(_:)), keyEquivalent: "")
                breakItem.target = self
            } else {
                let focusItem = menu.addItem(withTitle: "Start Focus", action: #selector(pomoStartFocusAction(_:)), keyEquivalent: "")
                focusItem.target = self
            }
        } else {
            let startItem = menu.addItem(withTitle: pomoType == "focus" ? "Start Focus" : "Resume Break", action: #selector(pomoToggleStartPauseAction(_:)), keyEquivalent: "")
            startItem.target = self

            let breakItem = menu.addItem(withTitle: "Start Break", action: #selector(pomoStartShortBreakAction(_:)), keyEquivalent: "")
            breakItem.target = self
        }

        let roundsSubmenuItem = NSMenuItem(title: "Rounds (\(pomoMaxRounds))", action: nil, keyEquivalent: "")
        let roundsMenu = NSMenu(title: "Rounds")
        roundsMenu.autoenablesItems = false
        let roundOptions = [2, 4, 6, 8, 10, 12]
        for r in roundOptions {
            let rItem = roundsMenu.addItem(withTitle: "\(r) Rounds", action: #selector(pomoSetRoundsAction(_:)), keyEquivalent: "")
            rItem.target = self
            rItem.tag = r
            if r == pomoMaxRounds {
                rItem.state = .on
            }
        }
        roundsSubmenuItem.submenu = roundsMenu
        menu.addItem(roundsSubmenuItem)

        menu.addItem(NSMenuItem.separator())

        let openWindowItem = menu.addItem(withTitle: "Open Smart Clock", action: #selector(bringWindowToFront(_:)), keyEquivalent: "o")
        openWindowItem.target = self

        let quitItem = menu.addItem(withTitle: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        quitItem.target = NSApp
    }

    @objc func pomoToggleStartPauseAction(_ sender: Any?) {
        webView.evaluateJavaScript("window.togglePomoStartPause && window.togglePomoStartPause();", completionHandler: nil)
    }

    @objc func pomoStartShortBreakAction(_ sender: Any?) {
        webView.evaluateJavaScript("window.startPomoBreak && window.startPomoBreak();", completionHandler: nil)
    }

    @objc func pomoStartLongBreakAction(_ sender: Any?) {
        webView.evaluateJavaScript("window.startPomoLongBreak && window.startPomoLongBreak();", completionHandler: nil)
    }

    @objc func pomoStartFocusAction(_ sender: Any?) {
        webView.evaluateJavaScript("window.startPomoFocus && window.startPomoFocus();", completionHandler: nil)
    }

    @objc func pomoSkipAction(_ sender: Any?) {
        webView.evaluateJavaScript("window.skipPomoPhase && window.skipPomoPhase();", completionHandler: nil)
    }

    @objc func pomoResetAction(_ sender: Any?) {
        webView.evaluateJavaScript("window.resetPomo && window.resetPomo();", completionHandler: nil)
    }

    @objc func pomoSetRoundsAction(_ sender: NSMenuItem) {
        let rounds = sender.tag > 0 ? sender.tag : ((sender.representedObject as? Int) ?? 4)
        webView.evaluateJavaScript("window.setPomodoroRounds && window.setPomodoroRounds(\(rounds));") { res, err in
            if let err = err { print("JS ERROR: \(err)") }
        }
    }

    @objc func pomoAdjustRoundsAction(_ sender: NSMenuItem) {
        let delta = sender.tag != 0 ? sender.tag : ((sender.representedObject as? Int) ?? 1)
        webView.evaluateJavaScript("window.adjustPomodoroRounds && window.adjustPomodoroRounds(\(delta));") { res, err in
            if let err = err { print("JS ERROR: \(err)") }
        }
    }

    @objc func switchModuleFromMenu(_ sender: NSMenuItem) {
        if let mode = sender.representedObject as? String {
            webView.evaluateJavaScript("window.switchTab && window.switchTab('\(mode)');", completionHandler: nil)
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    @objc func bringWindowToFront(_ sender: Any?) {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc func openAthanView(_ sender: Any?) {
        bringWindowToFront(sender)
        webView.evaluateJavaScript("window.switchTab && window.switchTab('athan');", completionHandler: nil)
    }

    @objc func toggleMenuBarAction(_ sender: Any?) {
        isMenuBarEnabled = !isMenuBarEnabled
        if isMenuBarEnabled {
            setupStatusItem()
        } else {
            removeStatusItem()
        }
        webView.evaluateJavaScript("window.setMenuBarOption && window.setMenuBarOption(\(isMenuBarEnabled));", completionHandler: nil)
    }

    func setupMenuBar() {
        let mainMenu = NSMenu()

        // App Menu
        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Smart Clock", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Always On Top", action: #selector(toggleAlwaysOnTop(_:)), keyEquivalent: "t")
        appMenu.addItem(NSMenuItem.separator())
        let settingsItem = appMenu.addItem(withTitle: "Preferences...", action: #selector(openPreferences(_:)), keyEquivalent: ",")
        settingsItem.keyEquivalentModifierMask = .command
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit Smart Clock", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        // Modules Menu (Command + 1, 2, 3, 4, 5)
        let modulesMenuItem = NSMenuItem()
        let modulesMenu = NSMenu(title: "Modules")

        let mod1 = modulesMenu.addItem(withTitle: "Clock", action: #selector(switchModuleAction(_:)), keyEquivalent: "1")
        mod1.keyEquivalentModifierMask = .command
        mod1.tag = 0

        let mod2 = modulesMenu.addItem(withTitle: "Timer", action: #selector(switchModuleAction(_:)), keyEquivalent: "2")
        mod2.keyEquivalentModifierMask = .command
        mod2.tag = 1

        let mod3 = modulesMenu.addItem(withTitle: "Stopwatch", action: #selector(switchModuleAction(_:)), keyEquivalent: "3")
        mod3.keyEquivalentModifierMask = .command
        mod3.tag = 2

        let mod4 = modulesMenu.addItem(withTitle: "Pomodoro", action: #selector(switchModuleAction(_:)), keyEquivalent: "4")
        mod4.keyEquivalentModifierMask = .command
        mod4.tag = 3

        let mod5 = modulesMenu.addItem(withTitle: "Alarms", action: #selector(switchModuleAction(_:)), keyEquivalent: "5")
        mod5.keyEquivalentModifierMask = .command
        mod5.tag = 4

        let mod6 = modulesMenu.addItem(withTitle: "Athan", action: #selector(switchModuleAction(_:)), keyEquivalent: "6")
        mod6.keyEquivalentModifierMask = .command
        mod6.tag = 5

        let mod7 = modulesMenu.addItem(withTitle: "Media & Audio", action: #selector(switchModuleAction(_:)), keyEquivalent: "7")
        mod7.keyEquivalentModifierMask = .command
        mod7.tag = 6

        let mod8 = modulesMenu.addItem(withTitle: "Tasks", action: #selector(switchModuleAction(_:)), keyEquivalent: "8")
        mod8.keyEquivalentModifierMask = .command
        mod8.tag = 7

        modulesMenuItem.submenu = modulesMenu
        mainMenu.addItem(modulesMenuItem)

        // View Menu
        let viewMenuItem = NSMenuItem()
        let viewMenu = NSMenu(title: "View")
        let toggleStyleItem = viewMenu.addItem(withTitle: "Toggle Analog / Digital", action: #selector(toggleClockStyleAction(_:)), keyEquivalent: "d")
        toggleStyleItem.keyEquivalentModifierMask = []
        let toggleSecondsItem = viewMenu.addItem(withTitle: "Toggle Seconds", action: #selector(toggleSecondsAction(_:)), keyEquivalent: "s")
        toggleSecondsItem.keyEquivalentModifierMask = []

        // Clock Font Submenu
        let fontMenuItem = NSMenuItem(title: "Clock Font", action: nil, keyEquivalent: "")
        let fontMenu = NSMenu(title: "Clock Font")
        let fonts = [
            ("SF Pro (Apple Clean)", "sf-pro"),
            ("SF Mono (Terminal Code)", "sf-mono"),
            ("New York (Editorial Serif)", "new-york"),
            ("Futura (Bauhaus Geometric)", "futura"),
            ("DIN Tech (Speedometer)", "din"),
            ("SF Rounded (Friendly)", "rounded"),
            ("Impact (Bold Poster)", "impact"),
            ("Typewriter (Courier)", "courier")
        ]
        for (title, key) in fonts {
            let item = fontMenu.addItem(withTitle: title, action: #selector(changeFontAction(_:)), keyEquivalent: "")
            item.representedObject = key
        }
        fontMenuItem.submenu = fontMenu
        viewMenu.addItem(fontMenuItem)

        let pipMenuItem = viewMenu.addItem(withTitle: "Toggle Picture in Picture", action: #selector(togglePipModeAction(_:)), keyEquivalent: "p")
        pipMenuItem.keyEquivalentModifierMask = [.command, .option]
        let fsItem = viewMenu.addItem(withTitle: "Toggle Full Screen", action: #selector(toggleFullScreen(_:)), keyEquivalent: "f")
        fsItem.keyEquivalentModifierMask = [.command, .control]
        viewMenu.addItem(withTitle: "Reload View", action: #selector(reloadPage(_:)), keyEquivalent: "r")
        viewMenuItem.submenu = viewMenu
        mainMenu.addItem(viewMenuItem)

        // Window Menu
        let windowMenuItem = NSMenuItem()
        let windowMenu = NSMenu(title: "Window")
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowMenu.addItem(NSMenuItem.separator())
        let winStyleItem = windowMenu.addItem(withTitle: "Toggle Complete Window (Traffic Lights)", action: #selector(toggleWindowStyleAction(_:)), keyEquivalent: "w")
        winStyleItem.keyEquivalentModifierMask = [.command, .shift]
        let detachItem = windowMenu.addItem(withTitle: "Toggle Separate Internet Window", action: #selector(toggleSeparateMediaAction(_:)), keyEquivalent: "y")
        detachItem.keyEquivalentModifierMask = [.command, .shift]
        windowMenuItem.submenu = windowMenu
        mainMenu.addItem(windowMenuItem)

        NSApp.mainMenu = mainMenu
    }

    @objc func switchModuleAction(_ sender: NSMenuItem) {
        let modes = ["clock", "timer", "stopwatch", "pomodoro", "alarms", "athan", "media", "tasks"]
        if sender.tag >= 0 && sender.tag < modes.count {
            let mode = modes[sender.tag]
            webView.evaluateJavaScript("window.switchTab('\(mode)');", completionHandler: nil)
        }
    }

    @objc func toggleClockStyleAction(_ sender: Any?) {
        webView.evaluateJavaScript("window.toggleAnalogDigital && window.toggleAnalogDigital();", completionHandler: nil)
    }

    @objc func toggleSecondsAction(_ sender: Any?) {
        webView.evaluateJavaScript("window.toggleSeconds && window.toggleSeconds();", completionHandler: nil)
    }

    @objc func changeFontAction(_ sender: NSMenuItem) {
        if let fontKey = sender.representedObject as? String {
            webView.evaluateJavaScript("window.setClockFont && window.setClockFont('\(fontKey)');", completionHandler: nil)
        }
    }

    @objc func openPreferences(_ sender: Any?) {
        webView.evaluateJavaScript("window.toggleSettings();", completionHandler: nil)
    }

    @objc func togglePipModeAction(_ sender: Any?) {
        togglePipMode()
    }

    func togglePipMode() {
        if !isPipMode {
            if window.styleMask.contains(.fullScreen) {
                window.toggleFullScreen(nil)
            }
            savedFrame = window.frame
            isPipMode = true

            // Switch to accessory policy so macOS WindowServer allows floating over any window & full-screen apps
            NSApp.setActivationPolicy(.accessory)

            // Float above all other apps at status bar level, avoid hiding on deactivate, enable background dragging
            window.level = .statusBar
            window.hidesOnDeactivate = false
            window.isMovableByWindowBackground = true
            webView.allowDragWindow = true
            window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]

            // Hide standard traffic light buttons to prevent covering PiP clock content
            window.standardWindowButton(.closeButton)?.isHidden = true
            window.standardWindowButton(.miniaturizeButton)?.isHidden = true
            window.standardWindowButton(.zoomButton)?.isHidden = true

            let pipWidth: CGFloat = 300
            let pipHeight: CGFloat = 100

            window.minSize = NSSize(width: 200, height: 75)
            window.maxSize = NSSize(width: 480, height: 180)

            if let screen = window.screen ?? NSScreen.main {
                let screenFrame = screen.visibleFrame
                let pipX = screenFrame.maxX - pipWidth - 24
                let pipY = screenFrame.minY + 24
                let newFrame = NSRect(x: pipX, y: pipY, width: pipWidth, height: pipHeight)
                window.setFrame(newFrame, display: true, animate: false)
            }

            makeWindowVisibleOnAllSpaces(window)
            window.orderFrontRegardless()
            webView.evaluateJavaScript("window.setPipActive && window.setPipActive(true);", completionHandler: nil)
        } else {
            isPipMode = false
            NSApp.setActivationPolicy(.regular)

            window.level = .normal
            window.hidesOnDeactivate = false
            window.isMovableByWindowBackground = false
            webView.allowDragWindow = false
            window.collectionBehavior = [.fullScreenPrimary]

            // Restore standard window buttons
            window.standardWindowButton(.closeButton)?.isHidden = false
            window.standardWindowButton(.miniaturizeButton)?.isHidden = false
            window.standardWindowButton(.zoomButton)?.isHidden = false

            window.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
            window.minSize = NSSize(width: 680, height: 460)

            let targetFrame = savedFrame.width > 300 ? savedFrame : NSRect(x: 100, y: 100, width: 1100, height: 720)
            window.setFrame(targetFrame, display: true, animate: true)

            window.makeKeyAndOrderFront(nil)
            webView.evaluateJavaScript("window.setPipActive && window.setPipActive(false);", completionHandler: nil)
        }
    }

    @objc func toggleAlwaysOnTop(_ sender: NSMenuItem) {
        if window.level == .floating {
            window.level = .normal
            sender.state = .off
        } else {
            window.level = .floating
            sender.state = .on
        }
    }

    @objc func toggleFullScreen(_ sender: Any?) {
        window.toggleFullScreen(sender)
    }

    @objc func reloadPage(_ sender: Any?) {
        webView.reload()
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender == separateMediaWindow {
            setMediaWindowMode(detached: false)
            return false
        }
        if sender == window {
            NSApp.terminate(nil)
            return true
        }
        return true
    }

    func windowDidResize(_ notification: Notification) {
        if isMediaElementFullScreen, let cv = self.window?.contentView {
            self.mediaWebView.frame = cv.bounds
        } else {
            updateMediaFrames()
        }
    }

    func windowDidEnterFullScreen(_ notification: Notification) {
        if isMediaElementFullScreen, let cv = self.window?.contentView {
            self.mediaWebView.frame = cv.bounds
        } else {
            updateMediaFrames()
            webView.evaluateJavaScript("window.updateMediaViewFrame && window.updateMediaViewFrame();", completionHandler: nil)
        }
    }

    func windowDidExitFullScreen(_ notification: Notification) {
        updateMediaFrames()
        webView.evaluateJavaScript("window.updateMediaViewFrame && window.updateMediaViewFrame();", completionHandler: nil)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
