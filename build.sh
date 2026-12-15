#!/bin/zsh
# Builds Updraft.app next to this script.
set -e
cd "${0:A:h}"
swift build -c release
BIN="$(swift build -c release --show-bin-path)/Updraft"
APP=Updraft.app
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" .build/icon.iconset
cp "$BIN" "$APP/Contents/MacOS/Updraft"
"$BIN" --render .build
for s in 16 32 128 256 512; do
  sips -z $s $s .build/icon.png --out .build/icon.iconset/icon_${s}x${s}.png >/dev/null
  sips -z $((s*2)) $((s*2)) .build/icon.png --out .build/icon.iconset/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns .build/icon.iconset -o "$APP/Contents/Resources/Updraft.icns"
cat > "$APP/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.updraft.mac</string>
<key>CFBundleName</key><string>Updraft</string>
<key>CFBundleExecutable</key><string>Updraft</string>
<key>CFBundleIconFile</key><string>Updraft</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>26.0</string>
<key>LSUIElement</key><true/>
<key>NSMicrophoneUsageDescription</key><string>Updraft listens while voice mode is on. Speech is transcribed on this Mac.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>Updraft turns your speech into text on this Mac.</string>
</dict></plist>
P
# A real signing identity lets macOS remember permissions between builds.
ID=$(security find-identity -v -p codesigning | awk '/[0-9A-F]{40}/{print $2; exit}')
codesign --force --sign "${ID:--}" "$APP" 2>/dev/null || codesign --force --sign - "$APP"
echo "Built $PWD/$APP"
