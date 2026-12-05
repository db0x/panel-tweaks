// SPDX-License-Identifier: GPL-3.0-or-later
//
// Panel Tweaks – collection of tweaks for the GNOME top bar (and a few
// small shell annoyances around it).
//
// Each tweak lives in its own module and can be switched on and off in the
// preferences.

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Overflow} from './overflow.js';
import {VolumeScroll} from './volumeScroll.js';
import {WorkspaceScroll} from './workspaceScroll.js';
import {TransparentTopBar} from './transparentTopBar.js';
import {WindowTitle} from './windowTitle.js';
import {StartupDesktop} from './startupDesktop.js';

// settings key that switches a tweak on/off (null = always on) → class
const TWEAKS = [
    {key: null, Tweak: Overflow},
    {key: 'volume-scroll', Tweak: VolumeScroll},
    {key: 'workspace-scroll', Tweak: WorkspaceScroll},
    {key: 'transparent-top-bar', Tweak: TransparentTopBar},
    {key: 'window-title', Tweak: WindowTitle},
    {key: 'startup-desktop', Tweak: StartupDesktop},
];

export default class PanelTweaksExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._active = new Map();

        for (const t of TWEAKS) {
            if (t.key)
                this._settings.connectObject(`changed::${t.key}`, () => this._sync(t), this);
            this._sync(t);
        }
    }

    disable() {
        this._settings.disconnectObject(this);
        for (const tweak of this._active.values())
            tweak.destroy();
        this._active = null;
        this._settings = null;
    }

    _sync(t) {
        const want = !t.key || this._settings.get_boolean(t.key);
        const tweak = this._active.get(t);

        if (want && !tweak) {
            this._active.set(t, new t.Tweak(this._settings));
        } else if (!want && tweak) {
            tweak.destroy();
            this._active.delete(t);
        }
    }
}
