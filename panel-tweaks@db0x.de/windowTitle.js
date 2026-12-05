// SPDX-License-Identifier: GPL-3.0-or-later
//
// Window title: shows icon, app name and title of the focused window in the
// left part of the top bar, with the app menu on click.
//
// Based on "Window title is back" by fthx
// (https://github.com/fthx/window-title-is-back).
//
// Per-window overrides are stored as JSON in the `title-rules` key: a window
// whose title equals `title` gets `icon` (icon name) and/or `name` instead of
// its app's icon and name. Matching windows are shown even if they are
// excluded from the taskbar (e.g. drop-down terminals like Guake).

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {AppMenu} from 'resource:///org/gnome/shell/ui/appMenu.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

const ROLE = 'panel-tweaks-window-title';

const SETTINGS_KEYS = [
    'title-show-icon', 'title-show-app', 'title-show-title', 'title-colored-icon',
    'title-fixed-width', 'title-width', 'title-icon-size', 'title-ease-time', 'title-rules',
];

const WindowTitleIndicator = GObject.registerClass(
class WindowTitleIndicator extends PanelMenu.Button {
    _init(settings) {
        super._init();

        this._settings = settings;
        this._rules = [];
        this._easeTime = 0;

        this._menu = new AppMenu(this);
        this.setMenu(this._menu);
        this._menu.setSourceAlignment(0.3);
        Main.panel.menuManager.addMenu(this._menu);

        this._desaturateEffect = new Clutter.DesaturateEffect();

        this._box = new St.BoxLayout({style_class: ''});

        this._icon = new St.Icon({});
        this._icon.set_fallback_gicon(null);
        this._box.add_child(this._icon);

        this._iconPadding = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._box.add_child(this._iconPadding);

        this._app = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._box.add_child(this._app);

        this._appPadding = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._box.add_child(this._appPadding);

        this._title = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._box.add_child(this._title);

        this.add_child(this._box);

        global.display.connectObject('notify::focus-window',
            this._onFocusedWindowChanged.bind(this), this);
        St.TextureCache.get_default().connectObject('icon-theme-changed',
            this._onFocusedWindowChanged.bind(this), this);
    }

    applySettings() {
        const s = this._settings;

        try {
            const rules = JSON.parse(s.get_string('title-rules'));
            this._rules = Array.isArray(rules) ? rules : [];
        } catch (e) {
            logError(e, 'Panel Tweaks: failed to parse title-rules setting');
            this._rules = [];
        }

        const showIcon = s.get_boolean('title-show-icon');
        const showApp = s.get_boolean('title-show-app');
        const showTitle = s.get_boolean('title-show-title');

        this._icon.visible = showIcon;
        this._app.visible = showApp;
        this._title.visible = showTitle;
        this._easeTime = s.get_int('title-ease-time');

        this._iconPadding.set_text(showIcon ? '   ' : '');
        this._appPadding.set_text(showApp && showTitle ? '   —   ' : '');

        const desaturated = this.get_effects().includes(this._desaturateEffect);
        if (s.get_boolean('title-colored-icon')) {
            this._icon.set_style_class_name('');
            if (desaturated)
                this.remove_effect(this._desaturateEffect);
        } else {
            this._icon.set_style_class_name('app-menu-icon');
            if (!desaturated)
                this.add_effect(this._desaturateEffect);
        }

        this._icon.set_icon_size(s.get_int('title-icon-size'));

        if (s.get_boolean('title-fixed-width'))
            this.set_width(Main.panel.width * s.get_int('title-width') * 0.004);
        else
            this.set_width(-1);

        this._onFocusedWindowChanged();
    }

    _ruleFor(window) {
        const title = window?.get_title();
        return this._rules.find(r => r.title !== undefined && r.title === title);
    }

    _isShown(window) {
        return !window.skip_taskbar ||
            window.get_window_type() === Meta.WindowType.MODAL_DIALOG ||
            this._ruleFor(window) !== undefined;
    }

    _fadeIn() {
        this.remove_all_transitions();
        this.ease({
            opacity: 255,
            duration: this._easeTime,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => this.show(),
        });
    }

    _fadeOut() {
        this.remove_all_transitions();
        this.ease({
            opacity: 0,
            duration: this._easeTime,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => this.hide(),
        });
    }

    _sync() {
        this.remove_all_transitions();
        this.ease({
            opacity: 0,
            duration: this._easeTime,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (!this._focusedWindow)
                    return;
                this._setWindowApp();
                this._setWindowTitle();
                this._fadeIn();
            },
        });
    }

    _onFocusedWindowChanged() {
        if (Main.sessionMode.isLocked)
            return;

        this._focusedWindow?.disconnectObject(this);
        this._focusedWindow = global.display.get_focus_window();

        if (this._focusedWindow && this._isShown(this._focusedWindow)) {
            this._sync();

            if (this._settings.get_boolean('title-show-title'))
                this._focusedWindow.connectObject('notify::title', this._sync.bind(this), this);
        } else if (this._focusedWindow || !this._menu.isOpen) {
            this._fadeOut();
        }
    }

    _setWindowApp() {
        this._focusedApp = Shell.WindowTracker.get_default().get_window_app(this._focusedWindow);
        if (!this._focusedApp)
            return;

        const rule = this._ruleFor(this._focusedWindow);
        this._icon.set_gicon(rule?.icon
            ? new Gio.ThemedIcon({name: rule.icon})
            : this._focusedApp.get_icon());
        this._app.set_text(rule?.name || this._focusedApp.get_name());
        this.menu.setApp(this._focusedApp);
    }

    _setWindowTitle() {
        if (this._focusedWindow)
            this._title.set_text(this._focusedWindow.get_title() ?? '');
    }

    destroy() {
        global.display.disconnectObject(this);
        St.TextureCache.get_default().disconnectObject(this);

        this._focusedWindow?.disconnectObject(this);
        this._focusedWindow = null;
        this._focusedApp = null;

        Main.panel.menuManager.removeMenu(this.menu);
        super.destroy();   // PanelMenu.Button destroys the menu
    }
});

export class WindowTitle {
    constructor(settings) {
        this._settings = settings;
        this._indicator = new WindowTitleIndicator(settings);
        this._indicator.applySettings();

        this._settings.connectObject(
            ...SETTINGS_KEYS.flatMap(key => [`changed::${key}`, () => this._indicator.applySettings()]),
            this);

        Main.panel.addToStatusArea(ROLE, this._indicator, -1, 'left');
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._settings = null;

        this._indicator.destroy();
        this._indicator = null;
    }
}
