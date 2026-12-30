// SPDX-License-Identifier: GPL-3.0-or-later
//
// Transparent top bar: the panel background is black with the opacity of
// `opacity-free` (default 0 %, transparent) unless a maximized window on the
// primary monitor touches it. Then it uses `opacity-maximized` (default
// 100 %, opaque), which can be overridden per app.
//
// The panel itself stays transparent (stylesheet); the black is a separate
// background actor below the panel boxes whose opacity is eased with the
// `opacity-easing` curve: over `opacity-transition` milliseconds when it
// rises, over `opacity-transition-out` when it falls. Panel.vfunc_allocate()
// only allocates the three boxes, so the background is allocated from a
// shadow of Main.panel.set_allocation(), which the vfunc calls first (the
// same trick as in overflow.js).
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
//
// With `top-bar-glass` a GlassPane (panelGlass.js) lies below the black
// background: what's behind the panel is shown blurred as through frosted
// glass, tinted by the background at its current opacity. Like the black, the
// glass is left out in the overview and on the lock screen. With
// `top-bar-glass-follow-dock` the glass follows the glass settings of
// dash2dock instead, if it is enabled (dockGlass.js); the free bar then also
// gets the dock's tint (color and transparent alpha) instead of black with
// `opacity-free`.

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {GlassPane} from './panelGlass.js';
import {DockGlassLink} from './dockGlass.js';

const EASING_MODES = {
    'linear': Clutter.AnimationMode.LINEAR,
    'ease-in-out-quad': Clutter.AnimationMode.EASE_IN_OUT_QUAD,
    'ease-out-quad': Clutter.AnimationMode.EASE_OUT_QUAD,
    'ease-out-cubic': Clutter.AnimationMode.EASE_OUT_CUBIC,
    'ease-out-expo': Clutter.AnimationMode.EASE_OUT_EXPO,
    'ease-in-out-sine': Clutter.AnimationMode.EASE_IN_OUT_SINE,
};

export class TransparentTopBar {
    constructor(settings) {
        this._settings = settings;
        this._windowSignalIds = new Map();
        this._opacityRules = [];
        this._target = null;

        this._background = new St.Widget({
            name: 'panelTweaksBackground',
            style: 'background-color: black;',
            opacity: 0,
            reactive: false,
        });
        Main.panel.insert_child_at_index(this._background, 0);
        this._glass = null;
        this._glassLink = new DockGlassLink(settings, () => this._syncGlass());
        this._patchSetAllocation();

        this._loadOpacityRules();
        this._settings.connectObject(
            'changed::opacity-rules', () => {
                this._loadOpacityRules();
                this._updateTransparent();
            },
            'changed::opacity-free', () => this._updateTransparent(),
            'changed::opacity-maximized', () => this._updateTransparent(),
            'changed::top-bar-glass', () => this._syncGlass(),
            'changed::top-bar-glass-blur', () => this._syncGlass(),
            'changed::top-bar-glass-bevel', () => this._syncGlass(),
            this);
        this._syncGlass();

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
        Main.panel.queue_relayout();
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

        this._unpatchSetAllocation();
        this._glassLink.destroy();
        this._glassLink = null;
        this._glass?.destroy();
        this._glass = null;
        this._background.destroy();
        this._background = null;
        Main.panel.remove_style_class_name('transparent-top-bar');
    }

    _patchSetAllocation() {
        const panel = Main.panel;
        const hadOwn = Object.prototype.hasOwnProperty.call(panel, 'set_allocation');
        const prev = panel.set_allocation;     // own patch of someone else, or the prototype method
        const background = this._background;
        const wrapper = box => {
            prev.call(panel, box);
            const childBox = Clutter.ActorBox.new(0, 0, box.get_width(), box.get_height());
            background.allocate(childBox);
            this._allocateGlass(childBox);
        };
        this._allocPatch = {hadOwn, prev, wrapper};
        panel.set_allocation = wrapper;
    }

    _unpatchSetAllocation() {
        const p = this._allocPatch;
        if (Main.panel.set_allocation === p.wrapper) {
            if (p.hadOwn)
                Main.panel.set_allocation = p.prev;
            else
                delete Main.panel.set_allocation;
        }
        this._allocPatch = null;
    }

    _syncGlass() {
        const want = this._glassLink.glass;
        if (this._glass)
            Main.panel.queue_relayout();
        this._syncTint();
        if (want && !this._glass) {
            this._glass = new GlassPane();
            Main.panel.insert_child_below(this._glass, this._background);
            this._updateGlassVisibility();
            Main.panel.queue_relayout();
        } else if (!want && this._glass) {
            this._glass.destroy();
            this._glass = null;
        }
    }

    // Color of the background, and the opacity of the free bar.
    _syncTint() {
        const tint = this._glassLink.tint;
        const color = tint?.color ?? 'black';
        if (this._tintColor !== color) {
            this._tintColor = color;
            // Only the color: the opacity is eased on the actor.
            this._background.set_style(`background-color: ${color};`);
        }
        this._freeOpacity = tint ? tint.alpha : null;
        this._target = null;
        this._updateTransparent();
    }

    _allocateGlass(box) {
        const width = box.get_width();
        const height = box.get_height();
        if (!this._glass || width <= 0 || height <= 0)
            return;
        this._glass.update(width, height, {
            blur: this._glassLink.blur,
            bevel: this._glassLink.bevel,
        });
        this._glass.allocate(box);
    }

    _updateGlassVisibility() {
        if (this._glass) {
            const visible = !Main.panel.has_style_pseudo_class('overview') &&
                Main.sessionMode.hasWindows;
            this._glass.visible = visible;
        }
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
        this._updateGlassVisibility();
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
            this._setOpacity(this._freeOpacity ?? this._settings.get_int('opacity-free') / 100);
            return;
        }

        const opacity = Math.max(...nearWindows.map(metaWindow => this._getOpacityFor(metaWindow)));
        this._setOpacity(opacity);
    }

    _setOpacity(opacity) {
        // _updateTransparent() runs on every allocation change of every
        // window, e.g. on each frame of a drag: restarting the ease with the
        // same target would never let it finish.
        const target = Math.round(Math.min(Math.max(opacity, 0), 1) * 255);
        if (target === this._target)
            return;

        const rising = this._target === null || target > this._target;
        this._target = target;
        const key = rising ? 'opacity-transition' : 'opacity-transition-out';
        const mode = EASING_MODES[this._settings.get_string('opacity-easing')] ??
            Clutter.AnimationMode.EASE_OUT_CUBIC;

        // Main's ease() wrapper starts from the current opacity, replaces a
        // running transition and jumps to the end while the panel is unmapped.
        this._background.remove_all_transitions();
        this._background.ease({
            opacity: target,
            duration: this._settings.get_int(key),
            mode,
        });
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
