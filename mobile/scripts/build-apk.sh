#!/usr/bin/env bash
# Builds a signed release APK locally. It is signed with the same key as the earlier app builds,
# so it installs as an update over them. Usage: scripts/build-apk.sh [output.apk]
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-build/tier-list.apk}"
EXPO_OFFLINE=1 npx expo prebuild --platform android --no-install >/dev/null
cp "${KEYSTORE:-$HOME/.android/debug.keystore}" android/app/debug.keystore
echo "sdk.dir=${ANDROID_HOME:-$HOME/android-sdk}" > android/local.properties
(cd android && JAVA_HOME="${JAVA_HOME_17:-/usr/lib/jvm/java-17-openjdk-amd64}" ./gradlew --no-daemon -q assembleRelease)
mkdir -p "$(dirname "$OUT")"
cp android/app/build/outputs/apk/release/app-release.apk "$OUT"
echo "$OUT"
