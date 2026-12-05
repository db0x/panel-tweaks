// SPDX-License-Identifier: GPL-3.0-or-later
//
// Transparent top bar: the panel is transparent unless a maximized window on
// the primary monitor touches it. Then it turns black, with an opacity that
// can be overridden per app.
//
// Based on "Transparent Top Bar" by Hai Zhang (zhanghai)
// (https://github.com/zhanghai/gnome-shell-extension-transparent-top-bar,
// GPL-2.0-or-later), with modifications.
//
// Per-app panel opacity overrides are configured in the preferences and
// stored as JSON in the `opacity-rules` GSettings key. A window matching
// `title` or `wmClass` gets `opacity` (0-1) instead of the default of 1
// (fully opaque) when it triggers the panel to go non-transparent. Prefer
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

        this._loadOpacityRules();
        this._settings.connectObject('changed::opacity-rules', () => {
            this._loadOpacityRules();
            this._updateTransparent();
        }, this);

        const update = this._updateTransparent.bind(this);
        Main.overview.connectObject(
            'showing', update,
            'hiding', update,
            this);
        Main.sessionMode.connectObject('updated', update, this);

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
        if (Main.panel.has_style_pseudo_class('overview') || !Main.sessionMode.hasWindows) {
            this._setTransparent(true);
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
            this._setTransparent(true);
            return;
        }

        const opacity = Math.max(...nearWindows.map(metaWindow => this._getOpacityFor(metaWindow)));
        this._setTransparent(false, opacity);
    }

    _setTransparent(transparent, opacity) {
        if (transparent)
            Main.panel.set_style('background-color: rgba(0, 0, 0, 0)');
        else
            Main.panel.set_style(`background-color: rgba(0, 0, 0, ${opacity})`);
    }

    _isMaximized(metaWindow) {
        // GNOME 49+ has is_maximized(); older versions expose the
        // maximized_horizontally/vertically properties.
        if (typeof metaWindow.is_maximized === 'function')
            return metaWindow.is_maximized();
        return metaWindow.maximized_horizontally && metaWindow.maximized_vertically;
    }

    _getOpacityFor(metaWindow) {
        const title = metaWindow.get_title();
        const wmClass = metaWindow.get_wm_class();
        const rule = this._opacityRules.find(r =>
            (r.title !== undefined && r.title === title) ||
            (r.wmClass !== undefined && r.wmClass === wmClass));
        return rule ? rule.opacity : 1;
    }
}
