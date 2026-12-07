#!/usr/bin/env bash
#
# Build and install the Panel Tweaks GNOME Shell extension for the current user.
#
# Usage:
#   ./install.sh              build, install and enable
#   ./install.sh --no-enable  build and install only
#   ./install.sh --pack       only build the .shell-extension.zip in ./dist
#   ./install.sh --uninstall  disable and remove the extension
#   ./install.sh --help
#
# Without a local checkout the sources are downloaded from GitHub, so this
# also works as a one-liner:
#   curl -fsSL https://raw.githubusercontent.com/db0x/panel-tweaks/main/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/db0x/panel-tweaks/main/install.sh | bash -s -- --uninstall

set -euo pipefail

UUID="panel-tweaks@db0x.de"
REPO="${PANEL_TWEAKS_REPO:-db0x/panel-tweaks}"
BRANCH="${PANEL_TWEAKS_BRANCH:-main}"

# Directory of this script; falls back to $PWD when piped into bash.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-.}")" && pwd)"
SRC_DIR="$SCRIPT_DIR/$UUID"
DIST_DIR="$SCRIPT_DIR/dist"
INSTALL_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"
TMP_DIR=""

info()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn()  { printf '\033[1;33mwarning:\033[0m %s\n' "$*" >&2; }
die()   { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }
have()  { command -v "$1" >/dev/null 2>&1; }

cleanup() { if [[ -n "$TMP_DIR" ]]; then rm -rf -- "$TMP_DIR"; fi; }
trap cleanup EXIT

usage() {
    cat <<EOF
Build and install the Panel Tweaks GNOME Shell extension for the current user.

Usage: install.sh [option]
  (none)       build, install and enable
  --no-enable  build and install only
  --pack       only build the .shell-extension.zip in ./dist
  --uninstall  disable and remove the extension
  --help       show this help
EOF
}

# Use the local checkout if there is one, otherwise download the sources.
fetch_sources() {
    [[ -f "$SRC_DIR/metadata.json" ]] && return

    have curl || die "'curl' not found"
    have tar  || die "'tar' not found"

    TMP_DIR="$(mktemp -d)"
    local url="https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz"
    info "Downloading $url"
    curl -fsSL "$url" | tar -xz -C "$TMP_DIR" --strip-components=1 \
        || die "download failed"

    SRC_DIR="$TMP_DIR/$UUID"
    # keep the zip only when it was asked for (--pack)
    [[ "${1:-}" == keep-dist ]] || DIST_DIR="$TMP_DIR/dist"
    [[ -f "$SRC_DIR/metadata.json" ]] || die "extension sources not found in archive"
}

check_shell_version() {
    have gnome-shell || { warn "gnome-shell not found – is this a GNOME system?"; return; }

    local major
    major="$(gnome-shell --version 2>/dev/null | grep -oE '[0-9]+' | head -n1 || true)"
    [[ -n "$major" ]] || return

    if ! grep -q "\"$major\"" "$SRC_DIR/metadata.json"; then
        warn "GNOME Shell $major is not listed in metadata.json – the extension may not load."
    else
        info "GNOME Shell $major detected (supported)"
    fi
}

build() {
    [[ -f "$SRC_DIR/metadata.json" ]] || die "extension sources not found in $SRC_DIR"
    have gnome-extensions || die "'gnome-extensions' not found (package: gnome-shell)"

    ZIP="$DIST_DIR/$UUID.shell-extension.zip"
    info "Building $ZIP"
    mkdir -p "$DIST_DIR"
    # pack picks up extension.js, prefs.js, metadata.json and schemas/*.gschema.xml
    # by itself; every other module has to be listed explicitly.
    local extra=() f
    for f in "$SRC_DIR"/*.js; do
        case "${f##*/}" in
            extension.js|prefs.js) ;;
            *) extra+=("--extra-source=${f##*/}") ;;
        esac
    done
    gnome-extensions pack "$SRC_DIR" --force --out-dir="$DIST_DIR" "${extra[@]}" >/dev/null
    [[ -f "$ZIP" ]] || die "packing failed"
}

install_ext() {
    # 'gnome-extensions install --force' empties the old extension directory.
    # If that is a symlink to a development checkout, it deletes the sources.
    # The linked checkout already serves the current files, so only its
    # schemas need compiling.
    if [[ -L "$INSTALL_DIR" ]]; then
        local target
        target="$(readlink -f -- "$INSTALL_DIR")"
        info "$INSTALL_DIR is a symlink to $target – not installing over it, only compiling its schemas"
        if [[ -d "$target/schemas" ]] && have glib-compile-schemas; then
            glib-compile-schemas "$target/schemas"
        fi
        return
    fi

    info "Installing to $INSTALL_DIR"
    gnome-extensions install --force "$ZIP"

    # GNOME < 44 does not compile schemas on install; doing it here is harmless.
    if [[ -d "$INSTALL_DIR/schemas" ]] && have glib-compile-schemas; then
        glib-compile-schemas "$INSTALL_DIR/schemas"
    fi
}

enable_ext() {
    if gnome-extensions enable "$UUID" 2>/dev/null; then
        info "Extension enabled"
        return
    fi

    # GNOME Shell only sees newly installed extensions after a restart. Add the
    # UUID to enabled-extensions so it is active after the next login.
    have gsettings || { warn "could not enable – run 'gnome-extensions enable $UUID' after login"; return; }

    local current
    current="$(gsettings get org.gnome.shell enabled-extensions)"
    if [[ "$current" == *"'$UUID'"* ]]; then
        info "Extension is already in the enabled list"
    elif [[ "$current" == "@as []" || "$current" == "[]" ]]; then
        gsettings set org.gnome.shell enabled-extensions "['$UUID']"
    else
        gsettings set org.gnome.shell enabled-extensions "${current%]}, '$UUID']"
    fi
    info "Extension will be enabled after GNOME Shell restarts"
    NEED_RESTART=1
}

uninstall_ext() {
    info "Uninstalling $UUID"
    gnome-extensions disable "$UUID" 2>/dev/null || true
    # Remove only the link itself, never the checkout it points to.
    if [[ -L "$INSTALL_DIR" ]]; then
        rm -- "$INSTALL_DIR"
        info "Removed symlink $INSTALL_DIR"
        return
    fi
    if have gnome-extensions && gnome-extensions uninstall "$UUID" 2>/dev/null; then
        :
    elif [[ -d "$INSTALL_DIR" ]]; then
        rm -rf -- "$INSTALL_DIR"
    else
        warn "extension is not installed"
    fi
    info "Done"
}

restart_hint() {
    if [[ "${XDG_SESSION_TYPE:-}" == "x11" ]]; then
        echo "    Restart GNOME Shell with Alt+F2, then type 'r' and press Enter."
    else
        echo "    Log out and back in to load the extension (Wayland)."
    fi
}

main() {
    local enable=1
    case "${1:-}" in
        "")           ;;
        --no-enable)  enable=0 ;;
        --pack)       fetch_sources keep-dist; build; info "Done"; exit 0 ;;
        --uninstall)  uninstall_ext; exit 0 ;;
        -h|--help)    usage; exit 0 ;;
        *)            usage; die "unknown option: $1" ;;
    esac

    NEED_RESTART=0
    fetch_sources
    check_shell_version
    build
    install_ext
    (( enable )) && enable_ext

    info "Installation complete"
    if (( NEED_RESTART )) || ! gnome-extensions info "$UUID" >/dev/null 2>&1; then
        restart_hint
    fi
    echo "    Settings: gnome-extensions prefs $UUID"
}

main "$@"
