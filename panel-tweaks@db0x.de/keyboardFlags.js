// SPDX-License-Identifier: GPL-3.0-or-later
//
// Keyboard flags: show the keyboard layout in the top bar as a flag emoji
// (🇩🇪, 🇺🇦, …) instead of the short name (de, uk, …). The menu entries get
// the flag as well. Note that the short name is the language, the layout id
// the country: the Ukrainian layout "ua" is shown as "uk".
//
// The stock InputSourceIndicator keeps one St.Label per input source in
// _indicatorLabels (and one LayoutMenuItem per source in _menuItems) and
// rebuilds them on every 'sources-changed' of the input source manager. We
// connect after the indicator, so our handler runs after its rebuild and only
// overwrites the label texts. On destroy the short names are put back.
//
// Most xkb layout ids are ISO 3166 country codes (de, ua, fr, us, …); their
// flag is built from regional indicator symbols. Layouts without a country
// code (epo, latam, brai, …) and IBus input methods keep their short name.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Keyboard from 'resource:///org/gnome/shell/ui/status/keyboard.js';

const REGIONAL_INDICATOR_A = 0x1F1E6;

function flagForSource(source) {
    if (source.type !== Keyboard.INPUT_SOURCE_TYPE_XKB)
        return null;

    // 'de+nodeadkeys' → 'de', 'nec_vndr/jp' → 'jp'
    let layout = source.id.split('+')[0];
    layout = layout.split('/').pop().toLowerCase();
    if (!/^[a-z]{2}$/.test(layout))
        return null;

    const flag = String.fromCodePoint(
        ...[...layout].map(c => REGIONAL_INDICATOR_A + c.charCodeAt(0) - 0x61));

    // Keep the subscript GNOME appends when two sources share a short name
    // (de₁, de₂), so they stay distinguishable.
    const suffix = source.shortName.match(/[₀-₉]+$/)?.[0] ?? '';
    return flag + suffix;
}

export class KeyboardFlags {
    constructor() {
        this._indicator = Main.panel.statusArea.keyboard ?? null;
        this._manager = Keyboard.getInputSourceManager();
        this._sources = [];

        this._manager.connectObject(
            'sources-changed', () => this._update(),
            'current-source-changed', () => this._update(),
            this);
        this._update();
    }

    destroy() {
        this._manager.disconnectObject(this);
        this._disconnectSources();
        this._apply(source => source.shortName);
        this._manager = null;
        this._indicator = null;
    }

    _update() {
        // The input sources are new objects after every reload.
        this._disconnectSources();
        this._sources = Object.values(this._manager.inputSources ?? {});
        for (const source of this._sources)
            source.connectObject('changed', () => this._update(), this);

        this._apply(source => flagForSource(source) ?? source.shortName);
    }

    _disconnectSources() {
        for (const source of this._sources)
            source.disconnectObject(this);
        this._sources = [];
    }

    _apply(textFor) {
        const indicator = this._indicator;
        if (!indicator?._indicatorLabels)
            return;

        for (const [index, source] of Object.entries(this._manager.inputSources ?? {})) {
            const text = textFor(source);
            indicator._indicatorLabels[index]?.set_text(text);
            indicator._menuItems?.[index]?.indicator?.set_text(text);
        }
    }
}
