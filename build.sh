#!/bin/zsh
# Builds SkillTube.app with its .dmg and the .zip used by updates. Usage: ./build.sh [arm64|x64]
set -e
cd "$(dirname "$0")"
ARCH=${1:-arm64}
VERSION=$(node -p "require('./package.json').version")
npm install --include=dev --no-audit --no-fund
node --test test/*.test.mjs > /dev/null
mkdir -p build
[ "$ARCH" = x64 ] && T=x86_64 || T=arm64
swiftc -O -parse-as-library -target $T-apple-macosx14.0 helper/transcribe.swift -o build/transcribe
SET=build/icon.iconset; mkdir -p $SET
for s in 16 32 128 256 512; do
  sips -z $s $s icon.png --out $SET/icon_${s}x${s}.png > /dev/null
  sips -z $((s*2)) $((s*2)) icon.png --out $SET/icon_${s}x${s}@2x.png > /dev/null
done
iconutil -c icns $SET -o build/icon.icns
npx electron-packager . SkillTube --platform=darwin --arch=$ARCH --out=dist --overwrite --icon=build/icon.icns \
  --app-bundle-id=com.codegoated.skilltube --app-category-type=public.app-category.productivity --app-copyright="Copyright (c) 2026 Emerson Quezada (@Codegoated). MIT License" \
  --asar.unpack="**/src/stdio.mjs" --extra-resource=build/transcribe \
  --ignore='^/(?!(src|ui|main\.mjs|package\.json|LICENSE|NOTICES\.md)(/|$))'
APP=dist/SkillTube-darwin-$ARCH/SkillTube.app
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"
ditto -c -k --sequesterRsrc --keepParent "$APP" "dist/SkillTube-$VERSION-mac-$ARCH.zip"
STAGE=$(mktemp -d); cp -R "$APP" "$STAGE/"; ln -s /Applications "$STAGE/Applications"
hdiutil create -volname SkillTube -srcfolder "$STAGE" -ov -format UDZO "dist/SkillTube-$VERSION-mac-$ARCH.dmg" > /dev/null
rm -rf "$STAGE"
(cd dist && shasum -a 256 SkillTube-$VERSION-mac-$ARCH.*)
echo "dist/SkillTube-$VERSION-mac-$ARCH.dmg"
