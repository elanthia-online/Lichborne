#!/bin/bash
# Fails if the AppImage contains resources/package-type. electron-updater picks
# its updater by that file, so an AppImage carrying it would try to update itself
# with dpkg or dnf. electron-builder writes the file into the app folder that all
# Linux targets share, while building the deb and rpm. It finishes the AppImage
# before it starts those two, whatever order package.json lists them in, but
# that's its internal scheduling, so check the result.
# Usage: check-appimage.sh path/to/Lichborne.AppImage
set -euo pipefail
APPIMAGE="$(realpath "$1")"
DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT
cd "$DIR"
"$APPIMAGE" --appimage-extract 'resources/*' > /dev/null
# Without this, an extraction that found nothing would read as a pass.
if [ ! -f squashfs-root/resources/app.asar ]; then
  echo "::error::Could not look inside the AppImage (no resources/app.asar)."; exit 1
fi
if [ -e squashfs-root/resources/package-type ]; then
  echo "::error::The AppImage carries package-type '$(cat squashfs-root/resources/package-type)', so it can't update itself."; exit 1
fi
echo "No package-type file in the AppImage."
