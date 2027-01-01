// SPDX-License-Identifier: GPL-3.0-or-later
//
// Link to the glass effect of dash2dock: when `top-bar-glass-follow-dock` is
// set and dash2dock is installed and enabled, the top bar uses the dock's
// `glass-effect`, `glass-effect-blur` and `glass-effect-bevel` instead of its
// own glass settings, and while the glass is on, the tint of the free bar is
// the one of the free dock (background color and its transparent alpha).
//
// The glass of the menus (menuGlass.js) uses the same link with `always`: it
// follows the dock regardless of `top-bar-glass-follow-dock`.
//
// Used by the shell (transparentTopBar.js, menuGlass.js) and the preferences, so it only
// uses Gio/GLib. dash2dock's schema is loaded from the extension's own
// directory, like dash2dock does itself.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const DOCK_UUID = 'dash2dock@db0x.de';
const DOCK_SCHEMA = 'org.gnome.shell.extensions.dash-to-dock';

function dockSchemaDirs() {
    return [
        GLib.build_filenamev([GLib.get_user_data_dir(),
            'gnome-shell', 'extensions', DOCK_UUID, 'schemas']),
        ...GLib.get_system_data_dirs().map(dir => GLib.build_filenamev([dir,
            'gnome-shell', 'extensions', DOCK_UUID, 'schemas'])),
    ];
}

function loadDockSettings() {
    for (const dir of dockSchemaDirs()) {
        if (!GLib.file_test(GLib.build_filenamev([dir, 'gschemas.compiled']),
            GLib.FileTest.EXISTS))
            continue;
        try {
            const source = Gio.SettingsSchemaSource.new_from_directory(
                dir, Gio.SettingsSchemaSource.get_default(), false);
            const schema = source.lookup(DOCK_SCHEMA, false);
            const keys = ['glass-effect', 'glass-effect-blur', 'glass-effect-bevel',
                'transparency-mode', 'customize-alphas', 'min-alpha',
                'background-opacity', 'custom-background-color', 'background-color'];
            if (schema && keys.every(key => schema.has_key(key)))
                return new Gio.Settings({settings_schema: schema});
        } catch (e) {
            logError(e, 'Panel Tweaks: could not load the dash2dock settings');
        }
    }
    return null;
}

/**
 * Tells which glass settings the top bar uses and notifies changes of them
 * through `onChanged`.
 */
export class DockGlassLink {
    constructor(settings, onChanged, {always = false} = {}) {
        this._settings = settings;
        this._always = always;
        this._onChanged = onChanged;
        this._dock = loadDockSettings();
        this._shell = new Gio.Settings({schema_id: 'org.gnome.shell'});

        const changed = () => this._onChanged();
        this._ids = [
            [this._settings, this._settings.connect('changed::top-bar-glass-follow-dock', changed)],
            [this._shell, this._shell.connect('changed::enabled-extensions', changed)],
            [this._shell, this._shell.connect('changed::disabled-extensions', changed)],
            [this._shell, this._shell.connect('changed::disable-user-extensions', changed)],
        ];
        if (this._dock) {
            for (const key of ['glass-effect', 'glass-effect-blur', 'glass-effect-bevel',
                'transparency-mode', 'customize-alphas', 'min-alpha',
                'background-opacity', 'custom-background-color', 'background-color'])
                this._ids.push([this._dock, this._dock.connect(`changed::${key}`, changed)]);
        }
    }

    destroy() {
        for (const [object, id] of this._ids)
            object.disconnect(id);
        this._ids = [];
        this._dock = null;
        this._shell = null;
        this._settings = null;
    }

    /** dash2dock is installed and enabled */
    get dockAvailable() {
        if (!this._dock)
            return false;
        const enabled = this._shell.get_strv('enabled-extensions').includes(DOCK_UUID) &&
            !this._shell.get_strv('disabled-extensions').includes(DOCK_UUID);
        return enabled && !this._shell.get_boolean('disable-user-extensions');
    }

    /** The dock's settings are used */
    get following() {
        return (this._always || this._settings.get_boolean('top-bar-glass-follow-dock')) &&
            this.dockAvailable;
    }

    get glass() {
        return this.following
            ? this._dock.get_boolean('glass-effect')
            : this._settings.get_boolean('top-bar-glass');
    }

    /** Strength of the rounded lower edge, 0 to 1 */
    get bevel() {
        return (this.following
            ? this._dock.get_int('glass-effect-bevel')
            : this._settings.get_int('top-bar-glass-bevel')) / 100;
    }

    /**
     * The tint of the free dock as {color (CSS), alpha (0-1)}, or null when
     * the bar uses its own (not following, glass off, or the dock uses the
     * theme's default transparency, which isn't known here).
     */
    get tint() {
        if (!this.following || !this.glass)
            return null;
        const color = this._dock.get_boolean('custom-background-color')
            ? this._dock.get_string('background-color') : 'rgb(0,0,0)';
        switch (this._dock.get_string('transparency-mode')) {
        case 'FIXED':
            return {color, alpha: this._dock.get_double('background-opacity')};
        case 'DYNAMIC':
            // dash2dock's Transparency uses 0.2 unless the alphas are customized
            return {
                color,
                alpha: this._dock.get_boolean('customize-alphas')
                    ? this._dock.get_double('min-alpha') : 0.2,
            };
        default:
            return null;
        }
    }

    get blur() {
        return this.following
            ? this._dock.get_int('glass-effect-blur')
            : this._settings.get_int('top-bar-glass-blur');
    }
}
