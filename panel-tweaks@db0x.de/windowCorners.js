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

import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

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

export class WindowCorners {
    constructor(settings) {
        this._settings = settings;
        this._windows = new Set();

        this._settings.connectObject('changed::window-corners-radius',
            () => this._updateAll(), this);
        global.display.connectObject('window-created',
            (_display, metaWindow) => this._track(metaWindow), this);
        for (const actor of global.get_window_actors())
            this._track(actor.meta_window);
    }

    destroy() {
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
        if (type !== Meta.WindowType.NORMAL && type !== Meta.WindowType.DIALOG)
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

    _updateAll() {
        for (const metaWindow of this._windows)
            this._update(metaWindow);
    }

    _update(metaWindow) {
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
