// SPDX-License-Identifier: GPL-3.0-or-later
//
// Overflow: gives the right side of the top bar the room it needs.
//
// Panel.vfunc_allocate() centres _centerBox and limits _rightBox to the room
// between the centre box and the right edge. The vfunc itself cannot be
// replaced on an existing GJS class, but it calls _centerBox.allocate() and
// _rightBox.allocate() from JS, so we shadow those two methods on the
// instances and correct the boxes there. No reparenting, no signal loops:
// the decision depends only on natural widths, never on allocations.

import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class Overflow {
    constructor(settings) {
        this._settings = settings;
        this._settings.connectObject(
            'changed::mode', () => Main.panel.queue_relayout(),
            'changed::gap', () => Main.panel.queue_relayout(),
            this);

        const panel = Main.panel;
        this._left = panel._leftBox;
        this._center = panel._centerBox;
        this._right = panel._rightBox;
        this._overflow = false;

        this._patch(this._center, (orig, box) => this._allocCenter(orig, box));
        this._patch(this._right, (orig, box) => this._allocRight(orig, box));
        panel.queue_relayout();
    }

    destroy() {
        this._unpatch(this._center);
        this._unpatch(this._right);
        this._settings.disconnectObject(this);
        this._settings = null;
        Main.panel.queue_relayout();
        this._left = this._center = this._right = null;
    }

    _patch(actor, impl) {
        const hadOwn = Object.prototype.hasOwnProperty.call(actor, 'allocate');
        const prev = actor.allocate;           // own patch of someone else, or the prototype method
        const orig = b => prev.call(actor, b);
        const wrapper = box => {
            if (actor.get_text_direction() === Clutter.TextDirection.RTL)
                return orig(box);
            return impl(orig, box);
        };
        actor._panelTweaks = {hadOwn, prev, wrapper};
        actor.allocate = wrapper;
    }

    _unpatch(actor) {
        const p = actor?._panelTweaks;
        if (!p)
            return;
        if (actor.allocate === p.wrapper) {
            if (p.hadOwn)
                actor.allocate = p.prev;
            else
                delete actor.allocate;
        }
        delete actor._panelTweaks;
    }

    _gap() {
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        return this._settings.get_int('gap') * scale;
    }

    // Called by Panel.vfunc_allocate after _leftBox, before _rightBox.
    _allocCenter(orig, box) {
        const panelWidth = Main.panel.allocation.get_width();
        const [, rightNat] = this._right.get_preferred_width(-1);
        const freeRight = panelWidth - box.x2;

        this._overflow = rightNat > freeRight + 1; // 1px slack: Panel rounds with ceil/floor
        if (!this._overflow)
            return orig(box);

        const gap = this._gap();
        const width = box.get_width();
        const leftEnd = this._left.allocation.x2 + (this._left.get_n_children() ? gap : 0);

        let x1;
        if (this._settings.get_string('mode') === 'left')
            x1 = leftEnd;
        else                                  // shift just as far as needed
            x1 = Math.max(leftEnd, panelWidth - rightNat - gap - width);
        x1 = Math.floor(Math.min(x1, box.x1)); // never move it to the right

        return orig(new Clutter.ActorBox({x1, y1: box.y1, x2: x1 + width, y2: box.y2}));
    }

    _allocRight(orig, box) {
        if (!this._overflow)
            return orig(box);

        const [, rightNat] = this._right.get_preferred_width(-1);
        const centerAlloc = this._center.allocation;
        const centerUsed = this._center.visible && centerAlloc.get_width() > 0;
        const limit = (centerUsed ? centerAlloc.x2 : this._left.allocation.x2) + this._gap();

        const x1 = Math.ceil(Math.max(limit, box.x2 - rightNat));
        return orig(new Clutter.ActorBox({x1, y1: box.y1, x2: box.x2, y2: box.y2}));
    }
}
