// SPDX-License-Identifier: GPL-3.0-or-later
//
// Screen corners: round off the corners of every monitor with black, like
// the rounded displays of phones and some notebooks.
//
// Each corner is a small St.DrawingArea in the top chrome (above windows and
// the top bar, below menus and OSDs) that fills everything outside a quarter
// circle of `screen-corners-radius` (logical pixels). They take no input, so
// clicks go through to whatever is below. The corners are rebuilt when the
// monitors or the radius change.

import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// corner → mirroring of the top-left shape
const CORNERS = [
    {x: 0, y: 0},   // top left
    {x: 1, y: 0},   // top right
    {x: 0, y: 1},   // bottom left
    {x: 1, y: 1},   // bottom right
];

function drawCorner(area, corner) {
    const cr = area.get_context();
    const [width, height] = area.get_surface_size();

    // Mirror so that the shape below always ends up in this corner.
    cr.translate(corner.x ? width : 0, corner.y ? height : 0);
    cr.scale(corner.x ? -1 : 1, corner.y ? -1 : 1);

    // Square minus the quarter circle around (r, r).
    const r = width;
    cr.moveTo(0, 0);
    cr.lineTo(0, r);
    cr.arc(r, r, r, Math.PI, 1.5 * Math.PI);
    cr.closePath();
    cr.setSourceRGBA(0, 0, 0, 1);
    cr.fill();

    cr.$dispose();
}

export class ScreenCorners {
    constructor(settings) {
        this._settings = settings;
        this._actors = [];

        this._settings.connectObject('changed::screen-corners-radius',
            () => this._rebuild(), this);
        Main.layoutManager.connectObject('monitors-changed',
            () => this._rebuild(), this);
        this._rebuild();
    }

    destroy() {
        this._settings.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        this._clear();
        this._settings = null;
    }

    _clear() {
        for (const actor of this._actors) {
            Main.layoutManager.removeChrome(actor);
            actor.destroy();
        }
        this._actors = [];
    }

    _rebuild() {
        this._clear();
        const radius = this._settings.get_int('screen-corners-radius');
        if (radius <= 0)
            return;

        for (const monitor of Main.layoutManager.monitors) {
            for (const corner of CORNERS) {
                const area = new St.DrawingArea({
                    x: monitor.x + (corner.x ? monitor.width - radius : 0),
                    y: monitor.y + (corner.y ? monitor.height - radius : 0),
                    width: radius,
                    height: radius,
                    reactive: false,
                });
                area.connect('repaint', () => drawCorner(area, corner));
                Main.layoutManager.addTopChrome(area, {
                    affectsInputRegion: false,
                    affectsStruts: false,
                });
                this._actors.push(area);
            }
        }
    }
}
