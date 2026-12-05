// SPDX-License-Identifier: GPL-3.0-or-later
//
// Workspace scroll: switch workspaces by scrolling on the top bar.
//
// Uses GNOME Shell's own handler (the one behind overview and workspace
// indicator scrolling), so direction, rate limiting and animation match the
// stock behaviour. Scroll events that a panel item handles itself – e.g. the
// system menu with the volume-scroll tweak – never reach the panel.
//
// If `workspace-scroll-command` is set, it is run each time a scroll really
// switches the workspace (not at the first/last workspace or while the
// handler is rate limited), e.g. to trigger haptic feedback on the mouse.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Util from 'resource:///org/gnome/shell/misc/util.js';

export class WorkspaceScroll {
    constructor(settings) {
        this._settings = settings;
        Main.panel.connectObject('scroll-event',
            (_actor, event) => this._onScroll(event), this);
    }

    destroy() {
        Main.panel.disconnectObject(this);
        this._settings = null;
    }

    _onScroll(event) {
        const workspaceManager = global.workspace_manager;
        const before = workspaceManager.get_active_workspace_index();
        // The handler activates the new workspace synchronously.
        const result = Main.wm.handleWorkspaceScroll(event);
        if (workspaceManager.get_active_workspace_index() !== before)
            this._runCommand();
        return result;
    }

    _runCommand() {
        const command = this._settings.get_string('workspace-scroll-command').trim();
        if (command)
            Util.spawnCommandLine(command);
    }
}
