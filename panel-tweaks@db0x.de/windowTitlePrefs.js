// SPDX-License-Identifier: GPL-3.0-or-later
//
// Preferences page for the window-title tweak: on/off switch, display options
// and per-window rules (JSON in the `title-rules` key).

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

export const WindowTitlePage = GObject.registerClass(
class WindowTitlePage extends Adw.PreferencesPage {
    constructor(settings) {
        super({
            title: 'Fenstertitel',
            icon_name: 'window-symbolic',
        });
        this._settings = settings;

        const mainGroup = new Adw.PreferencesGroup();
        const enabled = new Adw.SwitchRow({
            title: 'Fenstertitel in der Leiste',
            subtitle: 'Symbol, Anwendungsname und Titel des aktiven Fensters links in der oberen Leiste, mit Anwendungsmenü',
        });
        settings.bind('window-title', enabled, 'active', Gio.SettingsBindFlags.DEFAULT);
        mainGroup.add(enabled);
        this.add(mainGroup);

        const itemsGroup = this._group('Anzeigen');
        this._switch(itemsGroup, 'title-show-icon', 'Symbol');
        this._switch(itemsGroup, 'title-show-app', 'Anwendungsname');
        this._switch(itemsGroup, 'title-show-title', 'Fenstertitel');

        const lookGroup = this._group('Darstellung');
        this._switch(lookGroup, 'title-colored-icon', 'Farbiges Symbol',
            'Aus: Symbol und Text werden entsättigt');
        this._spin(lookGroup, 'title-icon-size', 'Symbolgröße', 'Pixel', 12, 26, 1);
        this._switch(lookGroup, 'title-fixed-width', 'Feste Breite');
        const width = this._spin(lookGroup, 'title-width', 'Breite',
            '100 = 40 % der Leistenbreite', 10, 100, 10);
        settings.bind('title-fixed-width', width, 'sensitive', Gio.SettingsBindFlags.GET);
        this._spin(lookGroup, 'title-ease-time', 'Überblendzeit', 'Millisekunden', 0, 300, 10);

        this._rulesGroup = this._group('Regeln pro Fenster',
            'Ersetzt Symbol und/oder Namen für Fenster mit genau diesem Titel. Solche Fenster werden auch angezeigt, wenn sie nicht in der Fensterliste erscheinen (z. B. Guake).');
        const addButton = new Gtk.Button({
            icon_name: 'list-add-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
            tooltip_text: 'Regel hinzufügen',
        });
        addButton.connect('clicked', () => this._showRuleDialog(null, -1));
        this._rulesGroup.set_header_suffix(addButton);

        this._rows = [];
        this._rebuild();
    }

    _group(title, description = null) {
        const group = new Adw.PreferencesGroup({title, description});
        this._settings.bind('window-title', group, 'sensitive', Gio.SettingsBindFlags.GET);
        this.add(group);
        return group;
    }

    _switch(group, key, title, subtitle = null) {
        const row = new Adw.SwitchRow({title, subtitle});
        this._settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
        return row;
    }

    _spin(group, key, title, subtitle, lower, upper, step) {
        const row = new Adw.SpinRow({
            title,
            subtitle,
            adjustment: new Gtk.Adjustment({lower, upper, step_increment: step}),
        });
        this._settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
        return row;
    }

    _loadRules() {
        try {
            const rules = JSON.parse(this._settings.get_string('title-rules'));
            return Array.isArray(rules) ? rules : [];
        } catch (e) {
            return [];
        }
    }

    _saveRules(rules) {
        this._settings.set_string('title-rules', JSON.stringify(rules));
    }

    _rebuild() {
        for (const row of this._rows)
            this._rulesGroup.remove(row);
        this._rows = [];

        const rules = this._loadRules();
        if (rules.length === 0) {
            const emptyRow = new Adw.ActionRow({
                title: 'Noch keine Regeln',
                subtitle: 'Mit + eine Regel hinzufügen',
            });
            this._rulesGroup.add(emptyRow);
            this._rows.push(emptyRow);
            return;
        }

        rules.forEach((rule, index) => {
            const parts = [];
            if (rule.name)
                parts.push(`Name: ${rule.name}`);
            if (rule.icon)
                parts.push(`Symbol: ${rule.icon}`);

            const row = new Adw.ActionRow({
                title: GLib.markup_escape_text(rule.title ?? '', -1), // rows use markup
                subtitle: GLib.markup_escape_text(parts.join(' · '), -1),
            });
            if (rule.icon) {
                row.add_prefix(new Gtk.Image({
                    icon_name: rule.icon,
                    pixel_size: 24,
                }));
            }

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

            this._rulesGroup.add(row);
            this._rows.push(row);
        });
    }

    _showRuleDialog(existingRule, index) {
        const isEdit = existingRule !== null;

        const dialog = new Adw.MessageDialog({
            transient_for: this.get_root(),
            modal: true,
            heading: isEdit ? 'Regel bearbeiten' : 'Regel hinzufügen',
            default_width: 440,
        });

        const titleRow = new Adw.EntryRow({
            title: 'Fenstertitel (exakt)',
            text: existingRule?.title ?? '',
        });
        const nameRow = new Adw.EntryRow({
            title: 'Anzeigename (leer = Anwendungsname)',
            text: existingRule?.name ?? '',
        });
        const iconRow = new Adw.EntryRow({
            title: 'Symbolname (leer = Anwendungssymbol)',
            text: existingRule?.icon ?? '',
        });
        const preview = new Gtk.Image({pixel_size: 24, valign: Gtk.Align.CENTER});
        iconRow.add_suffix(preview);
        const updatePreview = () => preview.set_from_icon_name(iconRow.text.trim() || null);
        iconRow.connect('changed', updatePreview);
        updatePreview();

        const group = new Adw.PreferencesGroup();
        group.add(titleRow);
        group.add(nameRow);
        group.add(iconRow);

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
            dialog.set_response_enabled('save', titleRow.text.trim().length > 0);
        };
        titleRow.connect('changed', updateSaveSensitivity);
        updateSaveSensitivity();

        dialog.connect('response', (_dialog, response) => {
            if (response !== 'save')
                return;

            const rule = {title: titleRow.text.trim()};
            const name = nameRow.text.trim();
            const icon = iconRow.text.trim();
            if (name)
                rule.name = name;
            if (icon)
                rule.icon = icon;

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
