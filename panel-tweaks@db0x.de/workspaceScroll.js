// SPDX-License-Identifier: GPL-3.0-or-later
//
// Workspace scroll: switch workspaces by scrolling on the top bar.
//
// Uses GNOME Shell's own handler (the one behind overview and workspace
// indicator scrolling), so direction, rate limiting and animation match the
// stock behaviour. Scroll events that a panel item handles itself – e.g. the
// system menu with the volume-scroll tweak – never reach the panel.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class WorkspaceScroll {
    constructor() {
        Main.panel.connectObject('scroll-event',
            (_actor, event) => Main.wm.handleWorkspaceScroll(event), this);
    }

    destroy() {
        Main.panel.disconnectObject(this);
    }
}
