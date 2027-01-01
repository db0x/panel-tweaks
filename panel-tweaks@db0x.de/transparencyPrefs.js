// SPDX-License-Identifier: GPL-3.0-or-later
//
// Preferences page for the transparent-top-bar tweak: on/off switch, the two
// global opacities, the glass effect (own or that of dash2dock), the
// transition times and curve and the per-app opacity
// rules (JSON in the `opacity-rules` key).

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {DockGlassLink} from './dockGlass.js';

export const TransparencyPage = GObject.registerClass(
class TransparencyPage extends Adw.PreferencesPage {
    constructor(settings) {
        super({
            title: 'Transparenz',
            icon_name: 'preferences-desktop-appearance-symbolic',
        });
        this._settings = settings;

        const mainGroup = new Adw.PreferencesGroup();
        const enabled = new Adw.SwitchRow({
            title: 'Transparente Leiste',
            subtitle: 'Die obere Leiste ist durchsichtig, solange kein maximiertes Fenster sie berührt',
        });
        settings.bind('transparent-top-bar', enabled, 'active', Gio.SettingsBindFlags.DEFAULT);
        mainGroup.add(enabled);
        this.add(mainGroup);

        const glassGroup = new Adw.PreferencesGroup({
            title: 'Glas',
            description: 'Zeigt das Hintergrundbild hinter der Leiste wie durch Milchglas. Die Deckkraft unten tönt das Glas zusätzlich schwarz.',
        });
        settings.bind('transparent-top-bar', glassGroup, 'sensitive', Gio.SettingsBindFlags.GET);

        const follow = new Adw.SwitchRow({
            title: 'Wie das Dock (dash2dock)',
            subtitle: 'Glaseffekt, Unschärfe, 3D-Kante und Tönung der freien Leiste von dash2dock übernehmen',
        });
        settings.bind('top-bar-glass-follow-dock', follow, 'active', Gio.SettingsBindFlags.DEFAULT);
        glassGroup.add(follow);

        const glass = new Adw.SwitchRow({title: 'Glaseffekt'});
        settings.bind('top-bar-glass', glass, 'active', Gio.SettingsBindFlags.DEFAULT);
        glassGroup.add(glass);

        const blur = new Adw.SpinRow({
            title: 'Unschärfe',
            subtitle: 'Pixel',
            adjustment: new Gtk.Adjustment({lower: 0, upper: 80, step_increment: 1, page_increment: 10}),
        });
        settings.bind('top-bar-glass-blur', blur, 'value', Gio.SettingsBindFlags.DEFAULT);
        glassGroup.add(blur);

        const bevel = new Adw.SpinRow({
            title: '3D-Kante unten',
            subtitle: 'Prozent, 0 = keine Kante',
            adjustment: new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 1, page_increment: 10}),
        });
        settings.bind('top-bar-glass-bevel', bevel, 'value', Gio.SettingsBindFlags.DEFAULT);
        glassGroup.add(bevel);
        this.add(glassGroup);

        const menuGroup = new Adw.PreferencesGroup({title: 'Menüs und Popups'});
        const menuGlass = new Adw.SwitchRow({
            title: 'Glaseffekt für Menüs',
            subtitle: 'Menüs, Schnelleinstellungen, Kalender, Benachrichtigungen, OSDs, Fensterwechsler und Dialoge',
        });
        settings.bind('menu-glass', menuGlass, 'active', Gio.SettingsBindFlags.DEFAULT);
        menuGroup.add(menuGlass);
        this.add(menuGroup);

        // The own glass settings only count when the dock's are not used.
        const link = new DockGlassLink(settings, () => syncGlassRows());
        const syncGlassRows = () => {
            follow.sensitive = link.dockAvailable;
            follow.subtitle = link.dockAvailable
                ? 'Glaseffekt, Unschärfe, 3D-Kante und Tönung der freien Leiste von dash2dock übernehmen'
                : 'dash2dock ist nicht installiert oder nicht aktiv';
            menuGroup.description = link.dockAvailable
                ? 'Mit Unschärfe, 3D-Kante und Tönung von dash2dock – und nur, wenn dort der Glaseffekt an ist.'
                : 'Mit der Unschärfe und der 3D-Kante von oben; dash2dock ist nicht aktiv.';
            glass.sensitive = !link.following;
            blur.sensitive = !link.following && settings.get_boolean('top-bar-glass');
            bevel.sensitive = blur.sensitive;
            const tint = link.tint;
            glass.subtitle = link.following
                ? `Vom Dock: ${link.glass ? 'an' : 'aus'}, Unschärfe ${link.blur} px, ` +
                  `Kante ${Math.round(link.bevel * 100)} %` +
                  (tint ? `, Tönung ${Math.round(tint.alpha * 100)} % (statt „Freie Leiste“)` : '')
                : '';
        };
        const glassId = settings.connect('changed::top-bar-glass', syncGlassRows);
        this.connect('destroy', () => {
            settings.disconnect(glassId);
            link.destroy();
        });
        syncGlassRows();

        const opacityGroup = new Adw.PreferencesGroup({
            title: 'Deckkraft',
            description: '0 % = durchsichtig, 100 % = schwarz',
        });
        settings.bind('transparent-top-bar', opacityGroup, 'sensitive', Gio.SettingsBindFlags.GET);
        this._opacitySpin(opacityGroup, 'opacity-free', 'Freie Leiste',
            'Kein maximiertes Fenster liegt an der Leiste an');
        this._opacitySpin(opacityGroup, 'opacity-maximized', 'Maximiertes Fenster',
            'Ein maximiertes Fenster ohne eigene Regel liegt an der Leiste an');

        this.add(opacityGroup);

        const transitionGroup = new Adw.PreferencesGroup({
            title: 'Übergang',
            description: 'Zeiten in Millisekunden, 0 = sofort',
        });
        settings.bind('transparent-top-bar', transitionGroup, 'sensitive', Gio.SettingsBindFlags.GET);
        this._durationSpin(transitionGroup, 'opacity-transition', 'Deckender werden',
            'Z. B. wenn ein Fenster maximiert wird');
        this._durationSpin(transitionGroup, 'opacity-transition-out', 'Durchsichtiger werden',
            'Z. B. wenn das maximierte Fenster geschlossen wird');

        const easings = [
            ['ease-out-cubic', 'Weich auslaufend'],
            ['ease-out-quad', 'Leicht auslaufend'],
            ['ease-out-expo', 'Schnell, dann sehr weich'],
            ['ease-in-out-quad', 'Weich beschleunigen und bremsen'],
            ['ease-in-out-sine', 'Sanft (Sinus)'],
            ['linear', 'Gleichmäßig'],
        ];
        const easingRow = new Adw.ComboRow({
            title: 'Verlauf',
            subtitle: 'Wie sich die Deckkraft während des Übergangs ändert',
            model: Gtk.StringList.new(easings.map(([, label]) => label)),
        });
        easingRow.selected = Math.max(0,
            easings.findIndex(([id]) => id === settings.get_string('opacity-easing')));
        easingRow.connect('notify::selected',
            () => settings.set_string('opacity-easing', easings[easingRow.selected][0]));
        transitionGroup.add(easingRow);
        this.add(transitionGroup);

        this._group = new Adw.PreferencesGroup({
            title: 'Deckkraft pro Anwendung',
            description: 'Ersetzt die Deckkraft für maximierte Fenster, wenn das anliegende Fenster zu Titel oder WM-Klasse passt. Die erste passende Regel gilt.',
        });
        settings.bind('transparent-top-bar', this._group, 'sensitive', Gio.SettingsBindFlags.GET);
        this.add(this._group);

        const addButton = new Gtk.Button({
            icon_name: 'list-add-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
            tooltip_text: 'Regel hinzufügen',
        });
        addButton.connect('clicked', () => this._showRuleDialog(null, -1));
        this._group.set_header_suffix(addButton);

        this._rows = [];
        this._rebuild();
    }

    _durationSpin(group, key, title, subtitle) {
        const row = new Adw.SpinRow({
            title,
            subtitle,
            adjustment: new Gtk.Adjustment({lower: 0, upper: 2000, step_increment: 50, page_increment: 250}),
        });
        this._settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
        return row;
    }

    _opacitySpin(group, key, title, subtitle) {
        const row = new Adw.SpinRow({
            title,
            subtitle,
            adjustment: new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 5, page_increment: 10}),
        });
        this._settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
        return row;
    }

    _loadRules() {
        try {
            const rules = JSON.parse(this._settings.get_string('opacity-rules'));
            return Array.isArray(rules) ? rules : [];
        } catch (e) {
            return [];
        }
    }

    _saveRules(rules) {
        this._settings.set_string('opacity-rules', JSON.stringify(rules));
    }

    _rebuild() {
        for (const row of this._rows)
            this._group.remove(row);
        this._rows = [];

        const rules = this._loadRules();
        if (rules.length === 0) {
            const emptyRow = new Adw.ActionRow({
                title: 'Noch keine Regeln',
                subtitle: 'Mit + eine Regel hinzufügen',
            });
            this._group.add(emptyRow);
            this._rows.push(emptyRow);
            return;
        }

        rules.forEach((rule, index) => {
            const matchLabel = rule.title !== undefined
                ? `Titel: ${rule.title}`
                : `WM-Klasse: ${rule.wmClass}`;

            const row = new Adw.ActionRow({
                title: GLib.markup_escape_text(matchLabel, -1), // rows use markup
                subtitle: `Deckkraft: ${Math.round(rule.opacity * 100)} %`,
            });

            const editButton = new Gtk.Button({
                icon_name: 'document-edit-symbolic',
                valign: Gtk.Align.CENTER,
                css_classes: ['flat'],
                tooltip_text: 'Bearbeiten',
            });
            editButton.connect('clicked', () => this._showRuleDialog(rule, index));
            row.add_suffix(editButton);

            const deleteButton = new Gtk.Button({
                icon_name: 'user-trash-symbolic',
                valign: Gtk.Align.CENTER,
                css_classes: ['flat'],
                tooltip_text: 'Löschen',
            });
            deleteButton.connect('clicked', () => {
                const currentRules = this._loadRules();
                currentRules.splice(index, 1);
                this._saveRules(currentRules);
                this._rebuild();
            });
            row.add_suffix(deleteButton);

            row.activatable_widget = editButton;

            this._group.add(row);
            this._rows.push(row);
        });
    }

    _showRuleDialog(existingRule, index) {
        const isEdit = existingRule !== null;
        const matchByWmClass = isEdit && existingRule.wmClass !== undefined;

        const dialog = new Adw.MessageDialog({
            transient_for: this.get_root(),
            modal: true,
            heading: isEdit ? 'Regel bearbeiten' : 'Regel hinzufügen',
            default_width: 440,
        });

        const matchTypeRow = new Adw.ComboRow({
            title: 'Vergleichen nach',
            model: Gtk.StringList.new(['Fenstertitel', 'WM-Klasse']),
            selected: matchByWmClass ? 1 : 0,
        });

        const matchValueRow = new Adw.EntryRow({
            title: 'Wert',
            text: isEdit ? existingRule.title ?? existingRule.wmClass ?? '' : '',
        });

        const opacityAdjustment = new Gtk.Adjustment({
            lower: 0,
            upper: 1,
            step_increment: 0.01,
            page_increment: 0.1,
            value: isEdit ? existingRule.opacity : 1,
        });

        const opacityScale = new Gtk.Scale({
            orientation: Gtk.Orientation.HORIZONTAL,
            adjustment: opacityAdjustment,
            hexpand: true,
            valign: Gtk.Align.CENTER,
            digits: 2,
            draw_value: false,
            width_request: 160,
        });
        opacityScale.add_mark(0, Gtk.PositionType.BOTTOM, null);
        opacityScale.add_mark(0.5, Gtk.PositionType.BOTTOM, null);
        opacityScale.add_mark(1, Gtk.PositionType.BOTTOM, null);

        const opacitySpin = new Gtk.SpinButton({
            adjustment: opacityAdjustment,
            digits: 2,
            valign: Gtk.Align.CENTER,
            width_chars: 4,
        });

        const opacityBox = new Gtk.Box({spacing: 8, valign: Gtk.Align.CENTER});
        opacityBox.append(opacityScale);
        opacityBox.append(opacitySpin);

        const opacityRow = new Adw.ActionRow({
            title: 'Deckkraft',
            subtitle: '0 = ganz durchsichtig, 1 = ganz deckend',
        });
        opacityRow.add_suffix(opacityBox);

        const group = new Adw.PreferencesGroup();
        group.add(matchTypeRow);
        group.add(matchValueRow);
        group.add(opacityRow);

        const box = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            spacing: 12,
            margin_top: 12,
        });
        box.append(group);

        dialog.set_extra_child(box);

        dialog.add_response('cancel', 'Abbrechen');
        dialog.add_response('save', isEdit ? 'Speichern' : 'Hinzufügen');
        dialog.set_response_appearance('save', Adw.ResponseAppearance.SUGGESTED);
        dialog.set_default_response('save');
        dialog.set_close_response('cancel');

        const updateSaveSensitivity = () => {
            dialog.set_response_enabled('save', matchValueRow.text.trim().length > 0);
        };
        matchValueRow.connect('changed', updateSaveSensitivity);
        updateSaveSensitivity();

        dialog.connect('response', (_dialog, response) => {
            if (response !== 'save')
                return;

            const matchValue = matchValueRow.text.trim();
            const rule = {opacity: Math.round(opacityAdjustment.value * 100) / 100};
            if (matchTypeRow.selected === 1)
                rule.wmClass = matchValue;
            else
                rule.title = matchValue;

            const rules = this._loadRules();
            if (index >= 0)
                rules[index] = rule;
            else
                rules.push(rule);
            this._saveRules(rules);
            this._rebuild();
        });

        dialog.present();
    }
});
