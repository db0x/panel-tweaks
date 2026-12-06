// SPDX-License-Identifier: GPL-3.0-or-later
//
// Start on the desktop: after login, show the desktop instead of the overview.
//
// GNOME picks the startup animation in LayoutManager._prepareStartupAnimation()
// from Main.sessionMode.hasOverview. That runs from a low-priority idle as soon
// as the background is loaded. Extensions are loaded asynchronously, one
// `await` after another (import, then enable). With many extensions installed,
// the startup animation – overview included – is often over before a given
// extension is enabled. Extensions that switch hasOverview off in enable()
// while Main.layoutManager._startingUp is set (Just Perfection's "startup
// status") then do nothing at all.
//
// GNOME sorts the extensions by the number of session modes they list, so
// metadata.json lists unlock-dialog to get Panel Tweaks loaded first and
// enabled while the startup is still being prepared. That makes the first case
// below the normal one; the others are fallbacks:
//
// - Still preparing: shadow Main.overview.runStartupAnimation() on the
//   instance. GNOME calls it at the very end of the preparation; the
//   replacement runs GNOME's own no-overview animation instead, so the
//   overview and its dash never show up.
// - Overview startup animation running: hide the overview right away.
//   Overview.runStartupAnimation() expects that it may get hidden meanwhile.
// - Startup already complete, overview shown: hide it right away.
//
// Being first has a price: the other extensions are still being imported and
// enabled on the same main loop, and the zoom-in stutters if it runs meanwhile.
// So the replacement keeps the UI hidden until every enabled extension is
// active and the theme (user themes are loaded by an extension) has been quiet
// for SETTLE_QUIET_MS, then runs the animation. SETTLE_MAX_MS caps the wait.
// GNOME's input-blocking cover pane stays up until then.
//
// The top bar is kept out of the zoom-in: it slides in from the top together
// with the dock of dash2dock, which slides in PANEL_DELAY_MS after the startup
// is complete, over PANEL_SLIDE_TIME (same values as there).
//
// While the startup is still running, the pointer is also moved to the centre of the primary monitor.
//
// Only the first construction shortly after this module was loaded counts as
// "the login", so switching the tweak on later, re-enabling the extension or
// unlocking the screen never closes an overview the user opened.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ControlsState} from 'resource:///org/gnome/shell/ui/overviewControls.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

// LayoutManager's STARTUP_ANIMATION_TIME, which is not exported.
const STARTUP_ANIMATION_TIME = 500;

// Wait for the shell to settle before the zoom-in (see above).
const SETTLE_QUIET_MS = 300;
const SETTLE_MAX_MS = 5000;

// Top bar slide-in after the startup (see above).
const PANEL_DELAY_MS = 500;
const PANEL_SLIDE_TIME = 500;

// How long after the module was loaded a construction still counts as login.
const LOGIN_WINDOW_US = 30 * GLib.USEC_PER_SEC;

const moduleLoaded = GLib.get_monotonic_time();
let loginHandled = false;

// Every enabled extension is active, out of date or failed.
function allExtensionsSettled() {
    const active = ExtensionState.ACTIVE ?? ExtensionState.ENABLED;
    const disabled = global.settings.get_strv('disabled-extensions');
    return global.settings.get_strv('enabled-extensions')
        .filter(uuid => !disabled.includes(uuid))
        .every(uuid => {
            const extension = Main.extensionManager.lookup(uuid);
            if (!extension)
                return true; // not installed
            const {state} = extension;
            // loadExtension() sets ERROR up front; only a real error has a message.
            return state === active ||
                state === ExtensionState.OUT_OF_DATE ||
                (state === ExtensionState.ERROR && !!extension.error);
        });
}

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

        this._centerPointer();

        if (Main.overview.visible) {
            console.log('[panel-tweaks] startup: overview animation already running, hiding the overview');
            Main.overview.hide();
            return;
        }

        this._overview = Main.overview;
        this._overview.runStartupAnimation = cb => this._runDesktopStartup(cb);
        lm.connectObject('startup-complete', () => this._onStartupComplete(), this);
    }

    destroy() {
        Main.layoutManager.disconnectObject(this);
        this._restore();
        // Never leave GNOME's startup hanging: animate right away.
        this._finishSettling();
        this._showPanel(false);
    }

    _hidePanel() {
        const {panelBox} = Main.layoutManager;
        this._panelHidden = true;
        panelBox.translation_y = -(panelBox.height || Main.panel.height);
        panelBox.opacity = 0;
    }

    _showPanel(animate) {
        if (this._panelDelayId) {
            GLib.source_remove(this._panelDelayId);
            this._panelDelayId = 0;
        }
        if (!this._panelHidden)
            return;
        this._panelHidden = false;

        const {panelBox} = Main.layoutManager;
        if (!animate) {
            panelBox.remove_all_transitions();
            panelBox.translation_y = 0;
            panelBox.opacity = 255;
            return;
        }
        panelBox.ease({
            translation_y: 0,
            opacity: 255,
            duration: PANEL_SLIDE_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    _centerPointer() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;
        const backend = global.stage.context?.get_backend?.() ??
            Clutter.get_default_backend();
        backend.get_default_seat().warp_pointer(
            monitor.x + Math.floor(monitor.width / 2),
            monitor.y + Math.floor(monitor.height / 2));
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
        this._hidePanel();

        this._waitForSettled(() => this._zoomIn(callback));
    }

    _zoomIn(callback) {
        console.log('[panel-tweaks] startup: shell settled, zooming in');
        Main.layoutManager.uiGroup.ease({
            scale_x: 1,
            scale_y: 1,
            opacity: 255,
            duration: STARTUP_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onStopped: callback,
        });
    }

    // Calls onSettled once every enabled extension is active (or failed) and
    // the theme has not changed for SETTLE_QUIET_MS, at the latest after
    // SETTLE_MAX_MS.
    _waitForSettled(onSettled) {
        const themeContext = St.ThemeContext.get_for_stage(global.stage);
        const s = this._settle = {onSettled, quietId: 0, maxId: 0, themeContext};

        const check = () => {
            if (s.quietId)
                GLib.source_remove(s.quietId);
            s.quietId = 0;
            if (!allExtensionsSettled())
                return;
            s.quietId = GLib.timeout_add(GLib.PRIORITY_LOW, SETTLE_QUIET_MS, () => {
                s.quietId = 0;
                this._finishSettling();
                return GLib.SOURCE_REMOVE;
            });
        };

        Main.extensionManager.connectObject('extension-state-changed', check, s);
        themeContext.connectObject('changed', check, s);
        s.maxId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE_MAX_MS, () => {
            s.maxId = 0;
            console.log('[panel-tweaks] startup: shell did not settle in time');
            this._finishSettling();
            return GLib.SOURCE_REMOVE;
        });
        check();
    }

    _finishSettling() {
        const s = this._settle;
        if (!s)
            return;
        this._settle = null;
        if (s.quietId)
            GLib.source_remove(s.quietId);
        if (s.maxId)
            GLib.source_remove(s.maxId);
        Main.extensionManager.disconnectObject(s);
        s.themeContext.disconnectObject(s);
        s.onSettled();
    }

    _onStartupComplete() {
        Main.layoutManager.disconnectObject(this);
        this._restore();

        if (this._panelHidden) {
            this._panelDelayId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PANEL_DELAY_MS, () => {
                this._panelDelayId = 0;
                this._showPanel(true);
                return GLib.SOURCE_REMOVE;
            });
        }
    }
}
