// SPDX-License-Identifier: GPL-3.0-or-later
//
// The glass shader of dash2dock (glassEffect.js), shared by the glass of the
// top bar (panelGlass.js) and of the menus (menuGlass.js): shapes an already
// blurred actor, refracts it near the edges and lights it from above. The two
// only differ in which edges there are and how much light they get.

import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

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
uniform vec3 uEdgeLight; // light on the rounded edge: top, sides, bottom
uniform float uRim; // strength of the hard rim, 0 to 1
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

// Bright rim, a rounded edge has no such hard line
color += uRim * smoothstep(-1.5 * uScale, -0.5 * uScale, d) * (0.10 + 0.25 * light) *
    (1.0 - smoothstep(0.0, 0.1, uBevel));

// Rounded edge: a soft seam of light, brightest at the very edge and fading
// inwards.
float bevelWidth = min(7.0 * uScale, min(uSize.x, uSize.y) * 0.4);
float bend = 1.0 - clamp(-d / bevelWidth, 0.0, 1.0);
color += uBevel * pow(bend, 2.2) * dot(uEdgeLight,
    vec3(max(-normal.y, 0.0), abs(normal.x), max(normal.y, 0.0)));

float mask = 1.0 - smoothstep(-0.5, 0.5, d / uPixel);
cogl_color_out = vec4(clamp(color, 0.0, 1.0) * mask, mask) * cogl_color_in.a;`;

export const GlassShader = GObject.registerClass(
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

    /**
     * Shape and light of a pane of the given size.
     *
     * @param {number} width
     * @param {number} height
     * @param {object} params
     * @param {number[]} params.radii - top-left, top-right, bottom-right, bottom-left
     * @param {number} params.scale - scale factor of the theme
     * @param {number} params.bevel - strength of the rounded edge, 0 to 1
     * @param {number[]} params.edgeLight - light on the top, side and bottom edge
     * @param {number} params.rim - strength of the hard rim
     * @param {boolean} params.onlyBottomEdge - top and sides are screen edges
     */
    update(width, height, {radii, scale, bevel, edgeLight, rim, onlyBottomEdge}) {
        const set = (name, values) => this._setUniform(name, values);
        set('uSize', [width, height]);
        set('uRadius', radii.map(r => Math.min(r, width / 2, height / 2)));
        set('uScale', [scale]);
        set('uBevel', [bevel]);
        set('uEdgeLight', edgeLight);
        set('uRim', [rim]);

        // Extend the shape beyond the top and the sides, so only the lower
        // edge refracts.
        const extra = onlyBottomEdge ? 32 * scale : 0;
        set('uShapeOrigin', [-extra, -extra]);
        set('uShapeSize', [width + 2 * extra, height + extra]);
        this.queue_repaint();
    }
});
