set -euo pipefail
keychain="$RUNNER_TEMP/distribution-signing.keychain-db"
keychain_password=$(openssl rand -hex 24)
echo "::add-mask::$keychain_password"
echo "IOS_KEYCHAIN_PATH=$keychain" >> "$GITHUB_ENV"
security create-keychain -p "$keychain_password" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security unlock-keychain -p "$keychain_password" "$keychain"
security import "$RUNNER_TEMP/distribution.p12" -P "$CERT_PASSWORD" -A -t cert -f pkcs12 -k "$keychain"
security set-key-partition-list -S apple-tool:,apple: -k "$keychain_password" "$keychain" > /dev/null
# Keep the system keychains so Xcode can build the Apple WWDR chain.
security list-keychain -d user -s "$keychain" /Library/Keychains/System.keychain /System/Library/Keychains/SystemRootCertificates.keychain
mkdir -p "$HOME/Library/MobileDevice/Provisioning Profiles"
cp "$RUNNER_TEMP/distribution.mobileprovision" "$HOME/Library/MobileDevice/Provisioning Profiles/$IOS_PROFILE_UUID.mobileprovision"
