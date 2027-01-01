// SPDX-License-Identifier: GPL-3.0-or-later
//
// Window corners: keep the corners of windows rounded when they are
// maximized or tiled to one side.
//
// The corners are drawn by the apps themselves (client-side decorations),
// and apps draw square corners as soon as the window is maximized or tiled.
// The shell can't change that, so it cuts the corners off instead: a GLSL
// effect on the window actor makes everything outside a rounded rectangle
// (the frame rectangle of the window, radius `window-corners-radius`)
// transparent. It is only added while the window is maximized or tiled, and
// not to fullscreen windows; otherwise the app's own corners are left alone.
//
// With `window-gap` the work area shrinks by the gap on every side, so
// maximized and tiled windows really are smaller and keep a gap to the screen
// edges, the top bar and the dock; nothing is cut off. GNOME collects the
// struts of the top bar, the dock etc. and hands them to
// Meta.Workspace.set_builtin_struts(): that method is wrapped to make each
// strut thicker by the gap and to add a strut of the gap's width on the
// screen edges that have none. (Real struts of our own would be counted into
// the next computation and grow with every update.) Two tiled halves still
// meet in the middle: their size is GNOME's.
//
// Guake never gets a gap: it positions itself inside the work area, so after
// each positioning its edges that lie on the work area are pushed out again
// by the gap (as a user operation, which mutter doesn't confine to the work
// area), within the monitor.


import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const EFFECT_NAME = 'panel-tweaks-window-corners';

const SHADER_DECLARATIONS = `
uniform vec2 uSize;   // actor size
uniform vec4 uRect;   // frame rectangle in the actor: x, y, width, height
uniform float uRadius;`;

const SHADER_CODE = `
vec2 p = cogl_tex_coord_in[0].xy * uSize;
vec2 c = p - uRect.xy - uRect.zw * 0.5;
vec2 q = abs(c) - uRect.zw * 0.5 + uRadius;
float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
cogl_color_out *= clamp(0.5 - d, 0.0, 1.0);`;

const CornersEffect = GObject.registerClass(
class PanelTweaksWindowCornersEffect extends Shell.GLSLEffect {
    vfunc_build_pipeline() {
        const {FRAGMENT} = Shell.SnippetHook ?? Cogl.SnippetHook;
        this.add_glsl_snippet(FRAGMENT, SHADER_DECLARATIONS, SHADER_CODE, false);
    }

    update(size, rect, radius) {
        const set = (name, values) => this.set_uniform_float(
            this.get_uniform_location(name), values.length, values);
        set('uSize', size);
        set('uRect', rect);
        set('uRadius', [radius]);
        this.queue_repaint();
    }
});

function isMaximizedOrTiled(metaWindow) {
    // GNOME 46-48: get_maximized() returns the maximize flags (tiling to a
    // side maximizes vertically). GNOME 49+: is_maximized() and the tile
    // mode.
    if (typeof metaWindow.get_maximized === 'function')
        return metaWindow.get_maximized() !== 0;
    if (metaWindow.is_maximized?.())
        return true;
    if (typeof metaWindow.get_tile_mode === 'function')
        return metaWindow.get_tile_mode() !== 0;
    return !!(metaWindow.maximized_horizontally || metaWindow.maximized_vertically);
}

function isGuake(metaWindow) {
    return /^guake$/i.test(metaWindow.get_wm_class() ?? '') ||
        /^guake$/i.test(metaWindow.get_wm_class_instance?.() ?? '');
}

// Thicken GNOME's struts by `gap` and add struts of `gap` on free screen edges.
function addGap(struts, gap) {
    if (gap <= 0)
        return struts;
    const {LEFT, RIGHT, TOP, BOTTOM} = Meta.Side;
    const result = struts.map(strut => {
        let {x, y, width, height} = strut.rect;
        if (strut.side === TOP)
            height += gap;
        else if (strut.side === BOTTOM)
            [y, height] = [y - gap, height + gap];
        else if (strut.side === LEFT)
            width += gap;
        else if (strut.side === RIGHT)
            [x, width] = [x - gap, width + gap];
        return new Meta.Strut({rect: new Mtk.Rectangle({x, y, width, height}), side: strut.side});
    });

    // Mutter only takes struts at the edges of the whole screen.
    const screenWidth = global.screen_width;
    const screenHeight = global.screen_height;
    for (const m of Main.layoutManager.monitors) {
        const add = (side, x, y, width, height) => result.push(
            new Meta.Strut({rect: new Mtk.Rectangle({x, y, width, height}), side}));
        if (m.y <= 0)
            add(TOP, m.x, m.y, m.width, gap);
        if (m.y + m.height >= screenHeight)
            add(BOTTOM, m.x, m.y + m.height - gap, m.width, gap);
        if (m.x <= 0)
            add(LEFT, m.x, m.y, gap, m.height);
        if (m.x + m.width >= screenWidth)
            add(RIGHT, m.x + m.width - gap, m.y, gap, m.height);
    }
    return result;
}

export class WindowCorners {
    constructor(settings) {
        this._settings = settings;
        this._windows = new Set();

        this._settings.connectObject(
            'changed::window-corners-radius', () => this._updateAll(),
            'changed::window-gap', () => this._updateRegions(),
            this);
        global.display.connectObject('window-created',
            (_display, metaWindow) => this._track(metaWindow), this);
        for (const actor of global.get_window_actors())
            this._track(actor.meta_window);

        this._patchStruts();
    }

    // The gap in stage pixels.
    get _gap() {
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        return this._settings.get_int('window-gap') * scaleFactor;
    }

    _patchStruts() {
        const proto = Meta.Workspace.prototype;
        const original = proto.set_builtin_struts;
        const self = this;
        const wrapper = function (struts) {
            return original.call(this, addGap(struts, self._gap));
        };
        this._strutPatch = {proto, original, wrapper};
        proto.set_builtin_struts = wrapper;
        this._updateRegions();
    }

    _unpatchStruts() {
        const {proto, original, wrapper} = this._strutPatch;
        if (proto.set_builtin_struts === wrapper)
            proto.set_builtin_struts = original;
        this._strutPatch = null;
        this._updateRegions();
    }

    // Let GNOME compute the struts again (through the wrapper).
    _updateRegions() {
        Main.layoutManager._queueUpdateRegions?.();
    }

    destroy() {
        this._unpatchStruts();
        global.display.disconnectObject(this);
        this._settings.disconnectObject(this);
        for (const metaWindow of this._windows) {
            metaWindow.disconnectObject(this);
            this._actorOf(metaWindow)?.remove_effect_by_name(EFFECT_NAME);
        }
        this._windows.clear();
        this._settings = null;
    }

    _actorOf(metaWindow) {
        return metaWindow.get_compositor_private();
    }

    _track(metaWindow) {
        if (!metaWindow || this._windows.has(metaWindow))
            return;
        const type = metaWindow.get_window_type();
        if (type !== Meta.WindowType.NORMAL && type !== Meta.WindowType.DIALOG &&
            !isGuake(metaWindow))
            return;

        this._windows.add(metaWindow);
        const update = () => this._update(metaWindow);
        metaWindow.connectObject(
            'size-changed', update,
            'position-changed', update,
            'notify::fullscreen', update,
            'notify::maximized-horizontally', update,
            'notify::maximized-vertically', update,
            'unmanaged', () => {
                metaWindow.disconnectObject(this);
                this._windows.delete(metaWindow);
            },
            this);
        // The actor may not exist yet right after window-created.
        const actor = this._actorOf(metaWindow);
        if (actor)
            update();
        else
            global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
                if (this._windows?.has(metaWindow))
                    update();
                return false;
            });
    }

    // Push Guake's edges that lie on the work area out by the gap.
    _queueUngap(metaWindow) {
        if (metaWindow._panelTweaksUngapQueued)
            return;
        metaWindow._panelTweaksUngapQueued = true;
        global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            delete metaWindow._panelTweaksUngapQueued;
            if (this._windows?.has(metaWindow))
                this._ungap(metaWindow);
            return false;
        });
    }

    _ungap(metaWindow) {
        const gap = this._gap;
        if (gap <= 0 || metaWindow.minimized || metaWindow.is_fullscreen())
            return;
        const frame = metaWindow.get_frame_rect();
        const work = metaWindow.get_work_area_current_monitor();
        const monitor = global.display.get_monitor_geometry(metaWindow.get_monitor());

        let left = frame.x, top = frame.y;
        let right = frame.x + frame.width, bottom = frame.y + frame.height;
        if (left === work.x)
            left = Math.max(monitor.x, left - gap);
        if (top === work.y)
            top = Math.max(monitor.y, top - gap);
        if (right === work.x + work.width)
            right = Math.min(monitor.x + monitor.width, right + gap);
        if (bottom === work.y + work.height)
            bottom = Math.min(monitor.y + monitor.height, bottom + gap);

        if (left === frame.x && top === frame.y &&
            right === frame.x + frame.width && bottom === frame.y + frame.height)
            return;
        metaWindow.move_resize_frame(true, left, top, right - left, bottom - top);
    }

    _updateAll() {
        for (const metaWindow of this._windows)
            this._update(metaWindow);
    }

    _update(metaWindow) {
        if (isGuake(metaWindow)) {
            this._queueUngap(metaWindow);
            return;
        }

        const actor = this._actorOf(metaWindow);
        if (!actor)
            return;

        let effect = actor.get_effect(EFFECT_NAME);
        const want = isMaximizedOrTiled(metaWindow) && !metaWindow.is_fullscreen();
        if (!want) {
            if (effect)
                actor.remove_effect(effect);
            return;
        }

        if (!effect) {
            effect = new CornersEffect();
            actor.add_effect_with_name(EFFECT_NAME, effect);
        }

        // The actor covers the buffer, which may include invisible borders
        // (shadows of client-side decorations) around the frame.
        const buffer = metaWindow.get_buffer_rect();
        const frame = metaWindow.get_frame_rect();

        effect.update(
            [buffer.width, buffer.height],
            [frame.x - buffer.x, frame.y - buffer.y, frame.width, frame.height],
            this._settings.get_int('window-corners-radius'));
    }
}
