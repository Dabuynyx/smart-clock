#!/bin/bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

if [ ! -f "AppIcon.icns" ]; then
    echo "==> Building App Icon..."
    if [ ! -f "icon_1024.png" ]; then
        swift -e '
        import Cocoa
        let size: CGFloat = 1024
        let image = NSImage(size: NSSize(width: size, height: size))
        image.lockFocus()
        let rect = NSRect(x: 32, y: 32, width: size - 64, height: size - 64)
        let path = NSBezierPath(roundedRect: rect, xRadius: 210, yRadius: 210)
        let gradient = NSGradient(colors: [NSColor(red: 0.10, green: 0.10, blue: 0.14, alpha: 1.0), NSColor(red: 0.02, green: 0.02, blue: 0.04, alpha: 1.0)])!
        gradient.draw(in: path, angle: -45)
        NSColor(white: 1.0, alpha: 0.15).setStroke()
        path.lineWidth = 10
        path.stroke()
        let text = "12:00"
        let font = NSFont.monospacedDigitSystemFont(ofSize: 175, weight: .bold)
        let attrString = NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: NSColor.white])
        let strSize = attrString.size()
        attrString.draw(at: NSPoint(x: (size - strSize.width) / 2, y: (size - strSize.height) / 2))
        image.unlockFocus()
        if let tiff = image.tiffRepresentation, let b = NSBitmapImageRep(data: tiff), let p = b.representation(using: .png, properties: [:]) {
            try? p.write(to: URL(fileURLWithPath: "icon_1024.png"))
        }
        '
    fi
    mkdir -p AppIcon.iconset
    sips -z 16 16     icon_1024.png --out AppIcon.iconset/icon_16x16.png > /dev/null
    sips -z 32 32     icon_1024.png --out AppIcon.iconset/icon_16x16@2x.png > /dev/null
    sips -z 32 32     icon_1024.png --out AppIcon.iconset/icon_32x32.png > /dev/null
    sips -z 64 64     icon_1024.png --out AppIcon.iconset/icon_32x32@2x.png > /dev/null
    sips -z 128 128   icon_1024.png --out AppIcon.iconset/icon_128x128.png > /dev/null
    sips -z 256 256   icon_1024.png --out AppIcon.iconset/icon_128x128@2x.png > /dev/null
    sips -z 256 256   icon_1024.png --out AppIcon.iconset/icon_256x256.png > /dev/null
    sips -z 512 512   icon_1024.png --out AppIcon.iconset/icon_256x256@2x.png > /dev/null
    sips -z 512 512   icon_1024.png --out AppIcon.iconset/icon_512x512.png > /dev/null
    cp icon_1024.png AppIcon.iconset/icon_512x512@2x.png
    iconutil -c icns AppIcon.iconset -o AppIcon.icns
    rm -rf AppIcon.iconset icon_1024.png
fi

echo "==> Creating Smart Clock.app bundle structure..."
APP="Smart Clock.app"
rm -rf "$APP" "Clock.app"
mkdir -p "$APP/Contents/MacOS"
mkdir -p "$APP/Contents/Resources"

echo "==> Compiling native Swift binary..."
swiftc -O -target arm64-apple-macos11.0 main.swift -o "$APP/Contents/MacOS/SmartClock"

echo "==> Copying web assets and icon to Smart Clock.app/Contents/Resources..."
cp index.html "$APP/Contents/Resources/"
cp style.css "$APP/Contents/Resources/"
cp app.js "$APP/Contents/Resources/"
cp athan.js "$APP/Contents/Resources/"
cp -r audio "$APP/Contents/Resources/"
cp -r data "$APP/Contents/Resources/"
cp AppIcon.icns "$APP/Contents/Resources/"

echo "==> Creating Info.plist..."
cat << 'EOF' > "$APP/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleExecutable</key>
    <string>SmartClock</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundleIdentifier</key>
    <string>com.mac.smartclock</string>
    <key>CFBundleName</key>
    <string>Smart Clock</string>
    <key>CFBundleDisplayName</key>
    <string>Smart Clock</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>1.0</string>
    <key>CFBundleVersion</key>
    <string>1</string>
    <key>LSMinimumSystemVersion</key>
    <string>11.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSPrincipalClass</key>
    <string>NSApplication</string>
    <key>NSSupportsAutomaticGraphicsSwitching</key>
    <true/>
    <key>NSLocationWhenInUseUsageDescription</key>
    <string>Smart Clock uses your location to automatically calculate accurate prayer times (Athan) for your city.</string>
    <key>NSLocationUsageDescription</key>
    <string>Smart Clock uses your location to automatically calculate accurate prayer times (Athan) for your city.</string>
</dict>
</plist>
EOF

chmod +x "$APP/Contents/MacOS/SmartClock"

echo "==> Running automated UI smoke test in headless WKWebView..."
swift - << 'EOF'
import Cocoa
import WebKit

let app = NSApplication.shared
let config = WKWebViewConfiguration()
let webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 800, height: 600), configuration: config)

let currentDir = FileManager.default.currentDirectoryPath
let htmlURL = URL(fileURLWithPath: "\(currentDir)/Smart Clock.app/Contents/Resources/index.html")

class NavDelegate: NSObject, WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let script = """
        (function() {
            try {
                const modes = ['clock', 'timer', 'stopwatch', 'pomodoro', 'alarms', 'athan', 'media', 'tasks'];
                for (const m of modes) {
                    if (typeof window.switchTab !== 'function') throw new Error('window.switchTab missing');
                    window.switchTab(m);
                    const activeTab = document.querySelector('.tab-btn.active');
                    if (!activeTab || activeTab.getAttribute('data-mode') !== m) {
                        throw new Error('Failed switching to tab: ' + m);
                    }
                    const activeView = document.querySelector('.view-section.active');
                    if (!activeView || activeView.id !== 'view-' + m) {
                        throw new Error('View section active mismatch for: ' + m);
                    }
                }
                for (const m of modes) {
                    const btn = document.querySelector(`.tab-btn[data-mode="${m}"]`);
                    if (!btn) throw new Error('Tab button missing for: ' + m);
                    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
                    const activeTab = document.querySelector('.tab-btn.active');
                    if (!activeTab || activeTab.getAttribute('data-mode') !== m) {
                        throw new Error('Click event failed to activate tab: ' + m);
                    }
                }

                // Verify Athan Engine
                if (!window.AthanEngine) throw new Error('window.AthanEngine is missing');
                const testDate = new Date(2026, 9, 22, 12, 0, 0);
                const prayers = window.AthanEngine.getPrayersForDate(testDate, 'Irbid');
                if (!prayers || !prayers.fajr || !prayers.maghrib) {
                    throw new Error('Athan prayers calculation failed');
                }
                return 'OK';
            } catch (err) {
                return 'ERROR: ' + (err.message || String(err));
            }
        })();
        """
        webView.evaluateJavaScript(script) { result, error in
            if let err = error {
                print("❌ Smoke test error: \(err.localizedDescription)")
                exit(1)
            } else if let res = result as? String, res == "OK" {
                print("✅ Smoke test PASSED: All 8 tabs & view sections (including Athan, Media & Tasks) switch cleanly without errors.")
                exit(0)
            } else {
                print("❌ Smoke test assertion failure: \(String(describing: result))")
                exit(1)
            }
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        print("❌ Web navigation failed: \(error.localizedDescription)")
        exit(1)
    }
}

let delegate = NavDelegate()
webView.navigationDelegate = delegate
webView.loadFileURL(htmlURL, allowingReadAccessTo: htmlURL.deletingLastPathComponent())

DispatchQueue.main.asyncAfter(deadline: .now() + 12.0) {
    print("❌ Smoke test timed out after 12 seconds")
    exit(1)
}

app.run()
EOF

echo "==> Build successful! Smart Clock.app is ready."
cp -R "Smart Clock.app" /Applications/ 2>/dev/null || true
echo "==> Synced to /Applications/Smart Clock.app"
