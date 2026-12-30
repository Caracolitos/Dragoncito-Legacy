#!/usr/bin/env bash
# Compile the complete application from source with Android SDK tools, no Gradle download.
# Usage: build_standalone.sh ANDROID_JAR BUILD_TOOLS_DIR JAVAC R8_JAR OUTPUT_APK KEYSTORE
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID="$1"; BT="$2"; JAVAC="$3"; R8="$4"; OUT="$5"; KS="$6"
: "${APK_KEY_ALIAS:=flashlab}"; : "${APK_STORE_PASS:?Set APK_STORE_PASS for your own signing key}"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/classes" "$WORK/dex"
python3 - "$ROOT/android/app/src/main/AndroidManifest.xml" "$WORK/AndroidManifest.xml" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1]).read_text().replace('<manifest xmlns:android=', '<manifest package="org.localflash.viewer.isla" xmlns:android=',1)
Path(sys.argv[2]).write_text(p)
PY
"$JAVAC" -source 8 -target 8 -classpath "$ANDROID" -d "$WORK/classes" "$ROOT"/android/app/src/main/java/org/localflash/viewer/*.java
# D8 accepts class files directly, so jar is not needed.
mapfile -d '' CLASS_FILES < <(find "$WORK/classes" -name '*.class' -print0)
java -cp "$R8" com.android.tools.r8.D8 --min-api 24 --lib "$ANDROID" --output "$WORK/dex" "${CLASS_FILES[@]}"
"$BT/aapt2" compile --dir "$ROOT/android/app/src/main/res" -o "$WORK/res.zip"
"$BT/aapt2" link "$WORK/res.zip" -I "$ANDROID" --manifest "$WORK/AndroidManifest.xml" --min-sdk-version 24 --target-sdk-version 35 --version-code 100 --version-name 1.0.0 --compile-sdk-version-code 35 --compile-sdk-version-name 15 -A "$ROOT/app" -o "$WORK/base.apk"
python3 - "$WORK/base.apk" "$WORK/dex/classes.dex" "$WORK/unsigned.apk" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as orig,zipfile.ZipFile(sys.argv[3],"w") as out:
 for i in orig.infolist():out.writestr(i,orig.read(i.filename))
 out.write(sys.argv[2],"classes.dex",compress_type=zipfile.ZIP_DEFLATED)
PY
"$BT/zipalign" -f -P 16 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
"$BT/apksigner" sign --v4-signing-enabled false --ks "$KS" --ks-key-alias "$APK_KEY_ALIAS" --ks-pass env:APK_STORE_PASS --out "$OUT" "$WORK/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT"
"$BT/zipalign" -c -P 16 4 "$OUT"
echo "ZIP alignment verified"
"$BT/aapt2" dump badging "$OUT" > "$WORK/badging"
sed -n '1,12p' "$WORK/badging"
"$BT/aapt" dump permissions "$OUT"
sha256sum "$OUT"
