// SPDX-License-Identifier: GPL-3.0-or-later
//
// Static workspace background: only the windows slide when switching
// workspaces, the background stays where it is.
//
// For the switch animation GNOME Shell builds a MonitorGroup per monitor that
// holds one WorkspaceGroup per workspace, each with its own copy of the
// background, and slides them as a whole. This adds one fixed background to
// each MonitorGroup, below the sliding workspaces, and hides the background
// copies of the workspaces. Desktop windows (desktop icons) still slide with
// their workspace.
//
// Applies to every workspace switch – scrolling, keyboard shortcuts and
// touchpad gestures alike – since they all share this animation.
//
// Optionally the fixed background is dimmed or blurred while the windows
// slide (`static-workspace-background-effect`). The strength follows the
// animation's progress: it rises over the first quarter of the way between
// two workspaces, holds, and falls over the last quarter – so it also tracks
// a touchpad swipe and is gone whenever a workspace is reached.

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import {WorkspaceAnimationController} from 'resource:///org/gnome/shell/ui/workspaceAnimation.js';

const DIM_BRIGHTNESS = -0.35;   // Clutter.BrightnessContrastEffect, -1…1
const BLUR_RADIUS = 30;         // logical pixels
const BLUR_BRIGHTNESS = 0.85;   // Shell.BlurEffect, 1 = unchanged
const BLUR_ZOOM = 0.04;         // scales the blurred background up a little so
                                // its transparent blur fringe stays off-screen
const RAMP = 0.25;              // share of the way between two workspaces
                                // over which the effect fades in / out

export class StaticWorkspaceBackground {
    constructor(settings) {
        const getEffect = () => settings.get_string('static-workspace-background-effect');
        const proto = WorkspaceAnimationController.prototype;
        const original = proto._prepareWorkspaceSwitch;
        this._original = original;

        proto._prepareWorkspaceSwitch = function (...args) {
            const alreadyPrepared = !!this._switchData;
            const result = original.apply(this, args);
            if (!alreadyPrepared && this._switchData) {
                for (const monitorGroup of this._switchData.monitors)
                    pinBackground(monitorGroup, getEffect());
            }
            return result;
        };
    }

    destroy() {
        WorkspaceAnimationController.prototype._prepareWorkspaceSwitch = this._original;
        this._original = null;
    }
}

function pinBackground(monitorGroup, effect) {
    const background = new Meta.BackgroundGroup();
    monitorGroup.insert_child_at_index(background, 0);

    const bgManager = new Background.BackgroundManager({
        container: background,
        monitorIndex: monitorGroup.index,
        controlPosition: false,
    });
    monitorGroup.connect('destroy', () => bgManager.destroy());

    if (effect === 'dim' || effect === 'blur')
        addTransitionEffect(monitorGroup, background, effect);

    for (const group of monitorGroup._workspaceGroups ?? []) {
        const actor = workspaceBgManager(group)?.backgroundActor;
        if (actor)
            actor.opacity = 0;
    }
}

// Up to GNOME 49 each WorkspaceGroup owns its BackgroundManager; since GNOME
// 50 it lives in a WorkspaceBackground child (`_background`), which also
// holds the desktop window clones.
function workspaceBgManager(group) {
    return group._bgManager ?? group._background?._bgManager ?? null;
}

function addTransitionEffect(monitorGroup, background, effect) {
    let update;

    if (effect === 'dim') {
        const dim = new Clutter.BrightnessContrastEffect({enabled: false});
        background.add_effect(dim);
        update = strength => {
            dim.enabled = strength > 0;
            dim.set_brightness(DIM_BRIGHTNESS * strength);
        };
    } else {
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const blur = new Shell.BlurEffect({
            mode: Shell.BlurMode.ACTOR,
            enabled: false,
        });
        background.add_effect(blur);
        background.set_pivot_point(0.5, 0.5);
        update = strength => {
            blur.enabled = strength > 0;
            blur.radius = BLUR_RADIUS * scale * strength;
            blur.brightness = 1 - (1 - BLUR_BRIGHTNESS) * strength;
            background.scale_x = background.scale_y = 1 + BLUR_ZOOM * strength;
        };
    }

    const sync = () => update(transitionStrength(monitorGroup.progress));
    monitorGroup.connect('notify::progress', sync);
    sync();
}

// 0 on a workspace, 1 in the middle part of the way to the next one.
function transitionStrength(progress) {
    const distance = Math.abs(progress - Math.round(progress));   // 0…0.5
    const t = Math.min(1, distance / RAMP);
    return t * t * (3 - 2 * t);   // smoothstep
}
