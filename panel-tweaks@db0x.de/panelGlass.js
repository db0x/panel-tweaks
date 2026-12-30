// SPDX-License-Identifier: GPL-3.0-or-later
//
// Glass pane for the transparent top bar: shows what's below the panel
// (wallpaper, windows) as if seen through frosted glass, with a slight
// refraction at the lower edge, a sheen from above and a softly lit, rounded
// lower edge (the 3D edge of the dock). There is no hard rim, and the top and
// the sides count as screen edges, so they have no edge at all.
//
// Ported from the glass effect of dash2dock (glassEffect.js), which does the
// same for the dock: the content is blurred as a normal actor with
// Shell.BlurEffect in ACTOR mode and then shaped and lit by a GLSL shader.
//
// Unlike the dock, the pane shows only the wallpaper (its own
// BackgroundManager for the primary monitor), no windows: windows don't go
// behind the top bar, and cloning them would only pull in the shadows and the
// top rows of windows right below it – changing content there (a terminal,
// say) makes the glass flicker.
// The top edge counts as attached to the screen edge, so it has no rim.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// ClutterOffscreenEffect enlarges its texture by these pixels before the
// actor origin, and in total.
const TEXTURE_ORIGIN = 2;
const TEXTURE_EXTRA = 3;

const SHADER_DECLARATIONS = `
uniform sampler2D uTexture;
uniform vec2 uSize;
uniform vec4 uRadius; // top-left, top-right, bottom-right, bottom-left
uniform float uScale;
uniform float uPixel; // size of a texture pixel, with the pane scaled
uniform float uBevel; // strength of the rounded edge, 0 to 1
// The shape may be larger than the pane, to have no visible edge on a side
uniform vec2 uShapeOrigin;
uniform vec2 uShapeSize;

float glassDistance(vec2 p) {
    vec2 c = p - uShapeOrigin - uShapeSize * 0.5;
    float r = c.y < 0.0 ? (c.x < 0.0 ? uRadius.x : uRadius.y)
                        : (c.x < 0.0 ? uRadius.w : uRadius.z);
    vec2 q = abs(c) - uShapeSize * 0.5 + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}`;

const SHADER_CODE = `
vec2 extent = uSize + ${TEXTURE_EXTRA}.0 * uPixel;
vec2 origin = vec2(${TEXTURE_ORIGIN}.0 * uPixel);
vec2 p = cogl_tex_coord_in[0].xy * extent - origin;
float d = glassDistance(p);
vec2 normal = vec2(
    glassDistance(p + vec2(1.0, 0.0)) - glassDistance(p - vec2(1.0, 0.0)),
    glassDistance(p + vec2(0.0, 1.0)) - glassDistance(p - vec2(0.0, 1.0))) * 0.5;

// Refraction near the edges
float edge = smoothstep(-12.0 * uScale, 0.0, d);
vec2 source = clamp(p - normal * edge * edge * 12.0 * uScale, vec2(1.0), uSize - 1.0);
vec4 texel = texture2D(uTexture, (source + origin) / extent);
vec3 color = texel.rgb / max(texel.a, 0.001);

// More vivid colors, and a light sheen from above
float light = 1.0 - clamp(p.y / uSize.y, 0.0, 1.0);
color = mix(vec3(dot(color, vec3(0.299, 0.587, 0.114))), color, 1.25);
color = mix(color, vec3(1.0), 0.05 + 0.08 * light);

// Rounded lower edge: a soft seam of light, brightest at the very edge and
// fading inwards, as strong as on the free edge of the dock.
float bevelWidth = min(7.0 * uScale, min(uSize.x, uSize.y) * 0.4);
float bend = 1.0 - clamp(-d / bevelWidth, 0.0, 1.0);
color += uBevel * pow(bend, 2.2) * 0.57 * max(normal.y, 0.0);

float mask = 1.0 - smoothstep(-0.5, 0.5, d / uPixel);
cogl_color_out = vec4(clamp(color, 0.0, 1.0) * mask, mask) * cogl_color_in.a;`;

const GlassShader = GObject.registerClass(
class PanelTweaksGlassShader extends Shell.GLSLEffect {
    vfunc_build_pipeline() {
        const {FRAGMENT} = Shell.SnippetHook ?? Cogl.SnippetHook;
        this.add_glsl_snippet(FRAGMENT, SHADER_DECLARATIONS, SHADER_CODE, true);
    }

    _setUniform(name, values) {
        this.set_uniform_float(this.get_uniform_location(name), values.length, values);
    }

    setPixelSize(size) {
        this._setUniform('uPixel', [size]);
        this.queue_repaint();
    }

    update(width, height, scale, bevel) {
        const set = (name, values) => this._setUniform(name, values);
        set('uSize', [width, height]);
        set('uRadius', [0, 0, 0, 0]);
        set('uScale', [scale]);
        set('uBevel', [bevel]);

        // Extend the shape beyond the top and the sides as well, so only the
        // lower edge refracts.
        const extra = 32 * scale;
        set('uShapeOrigin', [-extra, -extra]);
        set('uShapeSize', [width + 2 * extra, height + extra]);
        this.queue_repaint();
    }
});

export const GlassPane = GObject.registerClass(
class PanelTweaksGlassPane extends Clutter.Actor {
    _init() {
        super._init({
            name: 'panelTweaksGlass',
            clip_to_allocation: true,
            reactive: false,
        });

        // Extra room for the blur, only below the pane: above and beside the
        // panel is the edge of the screen.
        this._padding = 0;
        this._stageKey = null;
        this._stageScale = 1;
        this._bgManager = null;

        this._blurred = new Clutter.Actor({clip_to_allocation: true});
        this._blurEffect = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR});
        this._blurred.add_effect(this._blurEffect);
        this.add_child(this._blurred);

        // Has the coordinates of the stage. NO_LAYOUT avoids relayouts of the
        // panel.
        this._content = new Clutter.Actor();
        this._content.set_flags(Clutter.ActorFlags.NO_LAYOUT);
        this._blurred.add_child(this._content);

        this._shader = new GlassShader();
        this._shader.setPixelSize(1);
        this.add_effect(this._shader);

        Main.layoutManager.connectObject('monitors-changed',
            () => this._buildBackground(), this);
        // The layout is up to date by now, but not painted yet
        global.stage.connectObject('before-paint', () => this._syncStagePosition(), this);

        this.connect('destroy', () => this._onDestroy());
        this._buildBackground();
    }

    _onDestroy() {
        Main.layoutManager.disconnectObject(this);
        global.stage.disconnectObject(this);
        this._bgManager?.destroy();
        this._bgManager = null;
    }

    _buildBackground() {
        this._bgManager?.destroy();
        this._bgManager = null;
        this._content.destroy_all_children();

        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;
        const group = new Meta.BackgroundGroup({x: monitor.x, y: monitor.y});
        this._content.add_child(group);
        this._bgManager = new Background.BackgroundManager({
            container: group,
            monitorIndex: monitor.index,
            controlPosition: false,
        });
    }

    vfunc_get_preferred_width() {
        return [0, 0];
    }

    vfunc_get_preferred_height() {
        return [0, 0];
    }

    vfunc_allocate(box) {
        this.set_allocation(box);

        const childBox = new Clutter.ActorBox();
        childBox.set_origin(0, 0);
        childBox.set_size(box.get_width(), box.get_height() + this._padding);
        this._blurred.allocate(childBox);
    }

    _syncStagePosition() {
        if (!this.mapped)
            return;

        const [x, y] = this.get_transformed_position();
        const scale = this.width > 0 ? this.get_transformed_size()[0] / this.width : 0;
        if (![x, y, scale].every(Number.isFinite) || scale <= 0)
            return;

        const key = [x, y, scale].join();
        if (this._stageKey === key)
            return;
        this._stageKey = key;

        this._content.set_scale(1 / scale, 1 / scale);
        this._content.set_translation(
            -x / scale, -y / scale, 0);

        if (this._stageScale !== scale) {
            this._stageScale = scale;
            this._shader.setPixelSize(1 / scale);
        }
    }

    update(width, height, {blur, bevel}) {
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        const radius = blur * scaleFactor;
        const key = [width, height, radius, bevel].join();
        if (this._updateKey === key)
            return;
        this._updateKey = key;

        if (this._padding !== radius) {
            this._padding = radius;
            this._stageKey = null;
        }

        // GNOME 46+ uses radius, older versions sigma
        if ('radius' in this._blurEffect)
            this._blurEffect.radius = radius;
        else
            this._blurEffect.sigma = radius / 2;

        this._shader.update(width, height, scaleFactor, bevel);
    }
});
