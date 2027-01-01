// SPDX-License-Identifier: GPL-3.0-or-later
//
// Panel Tweaks – collection of tweaks for the GNOME top bar (and a few
// small shell annoyances around it).
//
// Each tweak lives in its own module and can be switched on and off in the
// preferences.
//
// metadata.json lists the unlock-dialog session mode. GNOME sorts the
// extensions it loads at login by the number of session modes they list, so
// this puts Panel Tweaks ahead of the user-mode-only ones and enables it while
// the startup animation is still being prepared – which "start on desktop"
// needs. The tweaks themselves are only wanted in the user session: they are
// all taken down while the screen is locked and set up again on unlock.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Overflow} from './overflow.js';
import {VolumeScroll} from './volumeScroll.js';
import {WorkspaceScroll} from './workspaceScroll.js';
import {StaticWorkspaceBackground} from './staticWorkspaceBackground.js';
import {TransparentTopBar} from './transparentTopBar.js';
import {MenuGlass} from './menuGlass.js';
import {WindowTitle} from './windowTitle.js';
import {KeyboardFlags} from './keyboardFlags.js';
import {HiddenItems} from './hiddenItems.js';
import {ScreenCorners} from './screenCorners.js';
import {WindowCorners} from './windowCorners.js';
import {StartupDesktop} from './startupDesktop.js';
import {StartupCommand} from './startupCommand.js';

// settings key that switches a tweak on/off (null = always on) → class
const TWEAKS = [
    {key: null, Tweak: Overflow},
    {key: 'volume-scroll', Tweak: VolumeScroll},
    {key: 'workspace-scroll', Tweak: WorkspaceScroll},
    {key: 'static-workspace-background', Tweak: StaticWorkspaceBackground},
    {key: 'transparent-top-bar', Tweak: TransparentTopBar},
    {key: 'menu-glass', Tweak: MenuGlass},
    {key: 'window-title', Tweak: WindowTitle},
    {key: 'keyboard-flags', Tweak: KeyboardFlags},
    {key: null, Tweak: HiddenItems},
    {key: 'screen-corners', Tweak: ScreenCorners},
    {key: 'window-corners', Tweak: WindowCorners},
    {key: 'startup-desktop', Tweak: StartupDesktop},
    {key: null, Tweak: StartupCommand},
];

export default class PanelTweaksExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._active = new Map();

        for (const t of TWEAKS) {
            if (t.key)
                this._settings.connectObject(`changed::${t.key}`, () => this._sync(t), this);
        }
        Main.sessionMode.connectObject('updated', () => this._syncAll(), this);
        this._syncAll();
    }

    // Not called when the screen gets locked: unlock-dialog is in
    // session-modes (see the top of this file). _syncAll() takes the tweaks
    // down then instead.
    disable() {
        Main.sessionMode.disconnectObject(this);
        this._settings.disconnectObject(this);
        for (const tweak of this._active.values())
            tweak.destroy();
        this._active = null;
        this._settings = null;
    }

    _syncAll() {
        for (const t of TWEAKS)
            this._sync(t);
    }

    _sync(t) {
        const want = !Main.sessionMode.isLocked &&
            (!t.key || this._settings.get_boolean(t.key));
        const tweak = this._active.get(t);

        if (want && !tweak) {
            this._active.set(t, new t.Tweak(this._settings));
        } else if (!want && tweak) {
            tweak.destroy();
            this._active.delete(t);
        }
    }
}
