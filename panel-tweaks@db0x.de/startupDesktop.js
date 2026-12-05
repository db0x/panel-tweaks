// SPDX-License-Identifier: GPL-3.0-or-later
//
// Start on the desktop: after login, show the desktop instead of the overview.
//
// GNOME picks the startup animation in LayoutManager._prepareStartupAnimation()
// from Main.sessionMode.hasOverview. That runs from a low-priority idle as soon
// as the background is loaded. Extensions are loaded asynchronously: first the
// metadata of every installed extension, one `await` after another, and only
// then are the enabled ones enabled. With many extensions installed, the
// startup animation – overview included – is often over before the first
// extension is even enabled. Extensions that switch hasOverview off in enable()
// while Main.layoutManager._startingUp is set (Just Perfection's "startup
// status") then do nothing at all.
//
// So this tweak covers every point at which it can be enabled:
//
// - Still preparing: shadow Main.overview.runStartupAnimation() on the
//   instance. GNOME calls it at the very end of the preparation; the
//   replacement runs GNOME's own no-overview animation instead.
// - Overview startup animation running: hide the overview at startup-complete.
// - Startup already complete, overview shown: hide it right away.
//
// Only the first construction shortly after this module was loaded counts as
// "the login", so switching the tweak on later, re-enabling the extension or
// unlocking the screen never closes an overview the user opened.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ControlsState} from 'resource:///org/gnome/shell/ui/overviewControls.js';

// LayoutManager's STARTUP_ANIMATION_TIME, which is not exported.
const STARTUP_ANIMATION_TIME = 500;

// How long after the module was loaded a construction still counts as login.
const LOGIN_WINDOW_US = 30 * GLib.USEC_PER_SEC;

const moduleLoaded = GLib.get_monotonic_time();
let loginHandled = false;

export class StartupDesktop {
    constructor() {
        if (loginHandled)
            return;
        loginHandled = true;
        if (GLib.get_monotonic_time() - moduleLoaded > LOGIN_WINDOW_US)
            return;

        const lm = Main.layoutManager;
        if (!lm._startingUp) {
            if (Main.overview.visible) {
                console.log('[panel-tweaks] startup: enabled after startup, hiding the overview');
                Main.overview.hide();
            }
            return;
        }

        this._overview = Main.overview;
        this._lateStart = this._overview.visible;
        if (!this._lateStart)
            this._overview.runStartupAnimation = cb => this._runDesktopStartup(cb);

        lm.connectObject('startup-complete', () => this._onStartupComplete(), this);
    }

    destroy() {
        Main.layoutManager.disconnectObject(this);
        this._restore();
    }

    _restore() {
        // Remove the instance override; the prototype method shows through again.
        if (this._overview && Object.hasOwn(this._overview, 'runStartupAnimation'))
            delete this._overview.runStartupAnimation;
        this._overview = null;
    }

    _runDesktopStartup(callback) {
        console.log('[panel-tweaks] startup: showing the desktop instead of the overview');

        // The controls start at WINDOW_PICKER and would stay there without
        // the overview animation, which breaks the next real overview opening.
        const controls = Main.overview._overview?.controls;
        if (controls?._stateAdjustment)
            controls._stateAdjustment.value = ControlsState.HIDDEN;

        // Same as LayoutManager does without overview.
        const lm = Main.layoutManager;
        const {uiGroup} = lm;
        const monitor = lm.primaryMonitor;
        uiGroup.set_pivot_point(
            (monitor.x + monitor.width / 2) / global.screen_width,
            (monitor.y + monitor.height / 2) / global.screen_height);
        uiGroup.scale_x = uiGroup.scale_y = 0.75;
        uiGroup.opacity = 0;
        uiGroup.ease({
            scale_x: 1,
            scale_y: 1,
            opacity: 255,
            duration: STARTUP_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: callback,
        });
    }

    _onStartupComplete() {
        Main.layoutManager.disconnectObject(this);
        this._restore();

        if (this._lateStart && Main.overview.visible) {
            console.log('[panel-tweaks] startup: overview animation already running, hiding the overview');
            Main.overview.hide();
        }
    }
}
