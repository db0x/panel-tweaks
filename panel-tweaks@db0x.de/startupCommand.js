// SPDX-License-Identifier: GPL-3.0-or-later
//
// Login command: run `startup-command` once after login, e.g. to announce that
// the session is ready.
//
// It runs when GNOME's startup is complete (after the startup animation), or
// right away if the extension is enabled only after that. As with "start on
// the desktop", only the first construction shortly after this module was
// loaded counts as the login: the module is loaded once per shell process, so
// unlocking the screen (which sets the tweaks up again), re-enabling the
// extension or changing the setting never runs the command again.
//
// The command is run through /bin/sh, so `~`, quotes and the like work as in
// a terminal.

import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Util from 'resource:///org/gnome/shell/misc/util.js';

// How long after the module was loaded a construction still counts as login.
const LOGIN_WINDOW_US = 30 * GLib.USEC_PER_SEC;

const moduleLoaded = GLib.get_monotonic_time();
let loginHandled = false;

export class StartupCommand {
    constructor(settings) {
        if (loginHandled)
            return;
        loginHandled = true;
        if (GLib.get_monotonic_time() - moduleLoaded > LOGIN_WINDOW_US)
            return;

        this._settings = settings;
        if (Main.layoutManager._startingUp) {
            Main.layoutManager.connectObject('startup-complete', () => {
                Main.layoutManager.disconnectObject(this);
                this._run();
            }, this);
        } else {
            this._run();
        }
    }

    destroy() {
        Main.layoutManager.disconnectObject(this);
        this._settings = null;
    }

    _run() {
        const command = this._settings.get_string('startup-command').trim();
        if (!command)
            return;
        console.log(`[panel-tweaks] startup: running ${command}`);
        Util.spawn(['/bin/sh', '-c', command]);
    }
}
