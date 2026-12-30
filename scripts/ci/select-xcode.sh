set -euo pipefail
xcode_app=$(find /Applications -maxdepth 1 -name 'Xcode_26*.app' | sort -V | tail -n 1)
[ -n "$xcode_app" ] || { echo "::error::Xcode 26 is not installed on this runner." >&2; exit 1; }
echo "DEVELOPER_DIR=$xcode_app/Contents/Developer" >> "$GITHUB_ENV"
DEVELOPER_DIR="$xcode_app/Contents/Developer" xcodebuild -version
