// SPDX-License-Identifier: GPL-3.0-or-later

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {TransparencyPage} from './transparencyPrefs.js';
import {WindowTitlePage} from './windowTitlePrefs.js';
import {HiddenItemsPage} from './hiddenItemsPrefs.js';

const MODES = ['shift', 'left'];

export default class PanelTweaksPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({
            title: 'Allgemein',
            icon_name: 'preferences-system-symbolic',
        });
        const group = new Adw.PreferencesGroup({
            title: 'Wenn rechts der Platz nicht reicht',
        });

        const mode = new Adw.ComboRow({
            title: 'Verhalten',
            subtitle: 'Uhr nur so weit wie nötig nach links schieben, oder Zentrierung aufgeben',
            model: Gtk.StringList.new(['Mitte nach links schieben', 'Mitte aufgeben (Uhr links)']),
        });
        mode.selected = Math.max(0, MODES.indexOf(settings.get_string('mode')));
        mode.connect('notify::selected', () => settings.set_string('mode', MODES[mode.selected]));
        group.add(mode);

        const gap = new Adw.SpinRow({
            title: 'Abstand',
            subtitle: 'Pixel zwischen den Bereichen, wenn sie zusammengeschoben werden',
            adjustment: new Gtk.Adjustment({lower: 0, upper: 64, step_increment: 1}),
        });
        settings.bind('gap', gap, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(gap);

        page.add(group);

        const menuGroup = new Adw.PreferencesGroup({
            title: 'Systemmenü',
        });
        const volumeScroll = new Adw.SwitchRow({
            title: 'Lautstärke überall scrollen',
            subtitle: 'Mausrad über allen Symbolen des Systemmenüs ändert die Lautstärke, nicht nur über dem Lautsprecher',
        });
        settings.bind('volume-scroll', volumeScroll, 'active', Gio.SettingsBindFlags.DEFAULT);
        menuGroup.add(volumeScroll);
        const keyboardFlags = new Adw.SwitchRow({
            title: 'Tastaturbelegung als Flagge',
            subtitle: 'Statt des Kürzels (de, uk, …) zeigt die Leiste die Flagge des Landes',
        });
        settings.bind('keyboard-flags', keyboardFlags, 'active', Gio.SettingsBindFlags.DEFAULT);
        menuGroup.add(keyboardFlags);
        page.add(menuGroup);

        const scrollGroup = new Adw.PreferencesGroup({
            title: 'Leiste',
        });
        const workspaceScroll = new Adw.SwitchRow({
            title: 'Arbeitsfläche per Mausrad wechseln',
            subtitle: 'Scrollen auf der oberen Leiste wechselt zur vorherigen oder nächsten Arbeitsfläche',
        });
        settings.bind('workspace-scroll', workspaceScroll, 'active', Gio.SettingsBindFlags.DEFAULT);
        scrollGroup.add(workspaceScroll);

        const scrollCommand = new Adw.EntryRow({
            title: 'Befehl beim Wechsel der Arbeitsfläche (z. B. logitune haptic 2)',
            show_apply_button: true,
        });
        scrollCommand.text = settings.get_string('workspace-scroll-command');
        scrollCommand.connect('apply', () =>
            settings.set_string('workspace-scroll-command', scrollCommand.text.trim()));
        settings.bind('workspace-scroll', scrollCommand, 'sensitive', Gio.SettingsBindFlags.GET);
        scrollGroup.add(scrollCommand);

        const staticBackground = new Adw.SwitchRow({
            title: 'Hintergrund beim Wechsel stehen lassen',
            subtitle: 'Beim Wechsel der Arbeitsfläche gleiten nur die Fenster, das Hintergrundbild bleibt stehen. Gilt für jeden Wechsel, auch per Tastatur und Geste',
        });
        settings.bind('static-workspace-background', staticBackground, 'active', Gio.SettingsBindFlags.DEFAULT);
        scrollGroup.add(staticBackground);

        const effects = [
            ['none', 'Keiner'],
            ['dim', 'Abdunkeln'],
            ['blur', 'Weichzeichnen'],
        ];
        const effectRow = new Adw.ComboRow({
            title: 'Effekt auf dem Hintergrund während des Wechsels',
            model: Gtk.StringList.new(effects.map(([, label]) => label)),
        });
        const syncEffectRow = () => {
            const index = effects.findIndex(([value]) =>
                value === settings.get_string('static-workspace-background-effect'));
            effectRow.selected = Math.max(0, index);
        };
        syncEffectRow();
        settings.connect('changed::static-workspace-background-effect', syncEffectRow);
        effectRow.connect('notify::selected', () => {
            const [value] = effects[effectRow.selected];
            if (settings.get_string('static-workspace-background-effect') !== value)
                settings.set_string('static-workspace-background-effect', value);
        });
        settings.bind('static-workspace-background', effectRow, 'sensitive', Gio.SettingsBindFlags.GET);
        scrollGroup.add(effectRow);
        page.add(scrollGroup);

        const screenGroup = new Adw.PreferencesGroup({
            title: 'Bildschirm',
        });
        const screenCorners = new Adw.SwitchRow({
            title: 'Abgerundete Bildschirmecken',
            subtitle: 'Schwarze runde Ecken an jedem Monitor, über Fenstern und Leiste. Klicks gehen hindurch',
        });
        settings.bind('screen-corners', screenCorners, 'active', Gio.SettingsBindFlags.DEFAULT);
        screenGroup.add(screenCorners);

        const cornerRadius = new Adw.SpinRow({
            title: 'Radius',
            subtitle: 'Pixel',
            adjustment: new Gtk.Adjustment({lower: 2, upper: 64, step_increment: 1}),
        });
        settings.bind('screen-corners-radius', cornerRadius, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('screen-corners', cornerRadius, 'sensitive', Gio.SettingsBindFlags.GET);
        screenGroup.add(cornerRadius);

        const windowCorners = new Adw.SwitchRow({
            title: 'Fenster bleiben rund',
            subtitle: 'Maximierte und an den Rand gezogene Fenster behalten ihre runden Ecken (nicht im Vollbild)',
        });
        settings.bind('window-corners', windowCorners, 'active', Gio.SettingsBindFlags.DEFAULT);
        screenGroup.add(windowCorners);

        const windowRadius = new Adw.SpinRow({
            title: 'Radius der Fensterecken',
            subtitle: 'Pixel',
            adjustment: new Gtk.Adjustment({lower: 2, upper: 32, step_increment: 1}),
        });
        settings.bind('window-corners-radius', windowRadius, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('window-corners', windowRadius, 'sensitive', Gio.SettingsBindFlags.GET);
        screenGroup.add(windowRadius);

        const windowGap = new Adw.SpinRow({
            title: 'Abstand zum Rand',
            subtitle: 'Pixel. Maximierte und gekachelte Fenster werden entsprechend kleiner. 0 = kein Abstand',
            adjustment: new Gtk.Adjustment({lower: 0, upper: 16, step_increment: 1}),
        });
        settings.bind('window-gap', windowGap, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('window-corners', windowGap, 'sensitive', Gio.SettingsBindFlags.GET);
        screenGroup.add(windowGap);

        page.add(screenGroup);

        const sessionGroup = new Adw.PreferencesGroup({
            title: 'Anmeldung',
        });
        const startupDesktop = new Adw.SwitchRow({
            title: 'Nach der Anmeldung auf dem Desktop starten',
            subtitle: 'Statt der Übersicht erscheint der Desktop. Wirkt ab der nächsten Anmeldung',
        });
        settings.bind('startup-desktop', startupDesktop, 'active', Gio.SettingsBindFlags.DEFAULT);
        sessionGroup.add(startupDesktop);

        const startupCommand = new Adw.EntryRow({
            title: 'Befehl nach der Anmeldung (nicht beim Entsperren)',
            show_apply_button: true,
        });
        startupCommand.text = settings.get_string('startup-command');
        startupCommand.connect('apply', () =>
            settings.set_string('startup-command', startupCommand.text.trim()));
        sessionGroup.add(startupCommand);
        page.add(sessionGroup);

        window.add(page);
        window.add(new TransparencyPage(settings));
        window.add(new WindowTitlePage(settings));
        window.add(new HiddenItemsPage(settings));
    }
}
