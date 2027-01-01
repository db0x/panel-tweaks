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
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {GlassShader} from './glassShader.js';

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

        this._shader.update(width, height, {
            radii: [0, 0, 0, 0],
            scale: scaleFactor,
            bevel,
            // as strong as on the free edge of the dock
            edgeLight: [0, 0, 0.57],
            rim: 0,
            onlyBottomEdge: true,
        });
    }
});
