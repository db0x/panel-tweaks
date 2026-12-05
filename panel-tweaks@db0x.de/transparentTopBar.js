// SPDX-License-Identifier: GPL-3.0-or-later
//
// Transparent top bar: the panel background is black with the opacity of
// `opacity-free` (default 0 %, transparent) unless a maximized window on the
// primary monitor touches it. Then it uses `opacity-maximized` (default
// 100 %, opaque), which can be overridden per app. Changes fade over
// `opacity-transition` milliseconds.
//
// Based on "Transparent Top Bar" by Hai Zhang (zhanghai)
// (https://github.com/zhanghai/gnome-shell-extension-transparent-top-bar,
// GPL-2.0-or-later), with modifications.
//
// Per-app panel opacity overrides are configured in the preferences and
// stored as JSON in the `opacity-rules` GSettings key. A window matching
// `title` or `wmClass` gets `opacity` (0-1) instead of `opacity-maximized`
// when it triggers the panel to go non-transparent. Prefer
// wmClass when it works, but on Wayland get_wm_class() is unreliable for
// native (XDG-shell) clients such as Electron apps, so title matching may be
// required instead.

import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class TransparentTopBar {
    constructor(settings) {
        this._settings = settings;
        this._windowSignalIds = new Map();
        this._opacityRules = [];
        this._style = null;

        this._loadOpacityRules();
        this._settings.connectObject(
            'changed::opacity-rules', () => {
                this._loadOpacityRules();
                this._updateTransparent();
            },
            'changed::opacity-free', () => this._updateTransparent(),
            'changed::opacity-maximized', () => this._updateTransparent(),
            'changed::opacity-transition', () => this._updateTransparent(),
            this);

        const update = this._updateTransparent.bind(this);
        Main.overview.connectObject(
            'showing', update,
            'hiding', update,
            this);
        Main.sessionMode.connectObject('updated', update, this);

        // Overview._hideDone() ends every overview with `Main.panel.style =
        // null`, after the 'hidden' signal: that would leave the panel
        // transparent over a maximized window. Put our style back whenever
        // someone else replaces it.
        Main.panel.connectObject('notify::style', () => {
            if (this._style !== null && Main.panel.style !== this._style)
                Main.panel.set_style(this._style);
        }, this);

        for (const metaWindowActor of global.get_window_actors())
            this._onWindowActorAdded(metaWindowActor.get_parent(), metaWindowActor);

        global.window_group.connectObject(
            'child-added', this._onWindowActorAdded.bind(this),
            'child-removed', this._onWindowActorRemoved.bind(this),
            this);

        Main.panel.add_style_class_name('transparent-top-bar');
        this._updateTransparent();
    }

    destroy() {
        for (const [actor, signalIds] of this._windowSignalIds) {
            for (const signalId of signalIds)
                actor.disconnect(signalId);
        }
        this._windowSignalIds = null;

        global.window_group.disconnectObject(this);
        Main.sessionMode.disconnectObject(this);
        Main.overview.disconnectObject(this);
        Main.panel.disconnectObject(this);
        this._style = null;
        this._settings.disconnectObject(this);
        this._settings = null;
        this._opacityRules = [];

        Main.panel.remove_style_class_name('transparent-top-bar');
        Main.panel.set_style(null);
    }

    _loadOpacityRules() {
        try {
            const rules = JSON.parse(this._settings.get_string('opacity-rules'));
            this._opacityRules = Array.isArray(rules) ? rules : [];
        } catch (e) {
            logError(e, 'Panel Tweaks: failed to parse opacity-rules setting');
            this._opacityRules = [];
        }
    }

    _onWindowActorAdded(container, metaWindowActor) {
        if (this._windowSignalIds.has(metaWindowActor))
            return;
        this._windowSignalIds.set(metaWindowActor, [
            metaWindowActor.connect('notify::allocation', this._updateTransparent.bind(this)),
            metaWindowActor.connect('notify::visible', this._updateTransparent.bind(this)),
        ]);
    }

    _onWindowActorRemoved(container, metaWindowActor) {
        for (const signalId of this._windowSignalIds.get(metaWindowActor) ?? [])
            metaWindowActor.disconnect(signalId);
        this._windowSignalIds.delete(metaWindowActor);
        this._updateTransparent();
    }

    _updateTransparent() {
        // The overview and the lock screen have their own backgrounds: keep
        // the panel fully transparent there, as in stock GNOME.
        if (Main.panel.has_style_pseudo_class('overview') || !Main.sessionMode.hasWindows) {
            this._setOpacity(0);
            return;
        }

        if (!Main.layoutManager.primaryMonitor)
            return;

        // Get all the windows in the active workspace that are in the primary monitor and visible.
        const workspaceManager = global.workspace_manager;
        const activeWorkspace = workspaceManager.get_active_workspace();
        const windows = activeWorkspace.list_windows().filter(metaWindow => {
            return metaWindow.is_on_primary_monitor() &&
                metaWindow.showing_on_its_workspace() &&
                !metaWindow.is_hidden() &&
                metaWindow.get_window_type() !== Meta.WindowType.DESKTOP;
        });

        // Find all windows near enough to the panel, and use the highest
        // opacity among them, so a window with an opacity override (e.g. 0)
        // can never be masked by another near window taking precedence.
        const panelTop = Main.panel.get_transformed_position()[1];
        const panelBottom = panelTop + Main.panel.get_height();
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        // Only maximized windows may make the panel opaque; a window that
        // merely touches the panel (e.g. snapped or manually moved) keeps
        // it transparent.
        const nearWindows = windows.filter(metaWindow => {
            return this._isMaximized(metaWindow) &&
                metaWindow.get_frame_rect().y < panelBottom + 5 * scale;
        });

        if (nearWindows.length === 0) {
            this._setOpacity(this._settings.get_int('opacity-free') / 100);
            return;
        }

        const opacity = Math.max(...nearWindows.map(metaWindow => this._getOpacityFor(metaWindow)));
        this._setOpacity(opacity);
    }

    _setOpacity(opacity) {
        // St animates background-color changes for transition-duration.
        const duration = this._settings.get_int('opacity-transition');
        this._style = `background-color: rgba(0, 0, 0, ${opacity}); transition-duration: ${duration}ms;`;
        Main.panel.set_style(this._style);
    }

    _isMaximized(metaWindow) {
        // GNOME 49+ has is_maximized(); older versions expose the
        // maximized_horizontally/vertically properties.
        if (typeof metaWindow.is_maximized === 'function') {
            if (metaWindow.is_maximized())
                return true;
        } else if (metaWindow.maximized_horizontally && metaWindow.maximized_vertically) {
            return true;
        }

        // Drop-down terminals such as Guake position and size themselves
        // instead of maximizing: treat a window spanning the full width of
        // its monitor's work area as maximized too.
        const workArea = metaWindow.get_work_area_current_monitor();
        const frame = metaWindow.get_frame_rect();
        return frame.x <= workArea.x && frame.x + frame.width >= workArea.x + workArea.width;
    }

    _getOpacityFor(metaWindow) {
        const title = metaWindow.get_title();
        const wmClass = metaWindow.get_wm_class();
        const rule = this._opacityRules.find(r =>
            (r.title !== undefined && r.title === title) ||
            (r.wmClass !== undefined && r.wmClass === wmClass));
        return rule ? rule.opacity : this._settings.get_int('opacity-maximized') / 100;
    }
}
