// SPDX-License-Identifier: GPL-3.0-or-later
//
// Volume scroll: change the output volume by scrolling anywhere on the
// system menu button (all indicator icons and the space around them), not
// only on the speaker icon.
//
// The speaker icon handles its own scroll events and stops them. Everywhere
// else on the button nothing is reactive, so the event bubbles up to the
// QuickSettings button, where we forward it to the speaker icon's own
// handler. That way the OSD and the step size are exactly the stock ones.

import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class VolumeScroll {
    constructor() {
        this._button = Main.panel.statusArea.quickSettings;
        this._button.connectObject('scroll-event',
            (_actor, event) => this._onScroll(event), this);
    }

    destroy() {
        this._button?.disconnectObject(this);
        this._button = null;
    }

    _onScroll(event) {
        // Indicators are created asynchronously, so look them up on demand.
        const output = this._button._volumeOutput;
        if (!output?._output || typeof output._handleScrollEvent !== 'function')
            return Clutter.EVENT_PROPAGATE;

        return output._handleScrollEvent(output._output, event);
    }
}
