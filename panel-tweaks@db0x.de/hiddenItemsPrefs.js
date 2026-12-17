// SPDX-License-Identifier: GPL-3.0-or-later
//
// Preferences page for hiding and sorting top bar items: one row per item the
// extension has seen in the top bar (`panel-items-known`), grouped by panel
// box. The switch stores hidden keys in `hidden-panel-items`, the arrows the
// order in `panel-items-order`.

import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

const BOXES = [
    ['right', 'Rechts'],
    ['center', 'Mitte'],
    ['left', 'Links'],
];

export const HiddenItemsPage = GObject.registerClass(
class HiddenItemsPage extends Adw.PreferencesPage {
    constructor(settings) {
        super({
            title: 'Symbole',
            icon_name: 'view-reveal-symbolic',
        });
        this._settings = settings;

        const intro = new Adw.PreferencesGroup({
            description: 'Ausgeschaltete Symbole werden nicht angezeigt, die Anwendung dahinter läuft weiter. Mit den Pfeilen wird die Reihenfolge innerhalb eines Bereichs festgelegt; sie bleibt auch, wenn ein Programm sein Symbol später an anderer Stelle einfügt. Die Liste enthält alles, was schon einmal in der Leiste war – auch Symbole, die gerade nicht da sind.',
        });
        this.add(intro);

        this._groups = [];
        this._switches = new Map();

        const ids = [
            settings.connect('changed::panel-items-known', () => this._rebuild()),
            settings.connect('changed::panel-items-order', () => this._rebuild()),
            settings.connect('changed::hidden-panel-items', () => this._syncSwitches()),
        ];
        this.connect('destroy', () => ids.forEach(id => settings.disconnect(id)));
        this._rebuild();
    }

    _known() {
        try {
            const known = JSON.parse(this._settings.get_string('panel-items-known'));
            return Array.isArray(known) ? known.filter(k => k?.key) : [];
        } catch {
            return [];
        }
    }

    // Items of one box in display order: those with a set order by that
    // order, the others inserted at their last recorded position.
    _sorted(items) {
        const order = new Map(
            this._settings.get_strv('panel-items-order').map((key, i) => [key, i]));
        const list = items.filter(i => order.has(i.key))
            .sort((a, b) => order.get(a.key) - order.get(b.key));
        items.filter(i => !order.has(i.key))
            .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity))
            .forEach(i => list.splice(Math.min(i.position ?? list.length, list.length), 0, i));
        return list;
    }

    _rebuild() {
        for (const group of this._groups)
            this.remove(group);
        this._groups = [];
        this._switches.clear();

        const hidden = new Set(this._settings.get_strv('hidden-panel-items'));
        const known = this._known();
        // Hidden keys that are not (or no longer) in the known list.
        for (const key of hidden) {
            if (!known.some(k => k.key === key))
                known.push({key, label: key});
        }

        if (known.length === 0) {
            const group = new Adw.PreferencesGroup();
            group.add(new Adw.ActionRow({
                title: 'Noch keine Symbole erfasst',
                subtitle: 'Die Liste füllt sich, sobald die Erweiterung läuft',
            }));
            this._addGroup(group);
            return;
        }

        for (const [box, title] of BOXES) {
            const items = this._sorted(known.filter(k => (k.box ?? 'right') === box));
            if (items.length === 0)
                continue;

            const group = new Adw.PreferencesGroup({title});
            items.forEach((item, index) =>
                group.add(this._row(item, items, index, hidden)));
            this._addGroup(group);
        }
    }

    _row(item, items, index, hidden) {
        const row = new Adw.SwitchRow({
            title: GLib.markup_escape_text(item.label || item.key, -1),
            subtitle: GLib.markup_escape_text(
                item.detail ? `${item.detail} · ${item.key}` : item.key, -1),
            active: !hidden.has(item.key),
        });
        row.connect('notify::active', () => this._setHidden(item.key, !row.active));
        this._switches.set(item.key, row);

        const button = (icon, tooltip, sensitive, onClick) => {
            const b = new Gtk.Button({
                icon_name: icon,
                valign: Gtk.Align.CENTER,
                css_classes: ['flat'],
                tooltip_text: tooltip,
                sensitive,
            });
            b.connect('clicked', onClick);
            row.add_prefix(b);
            return b;
        };
        button('go-up-symbolic', 'Nach links', index > 0,
            () => this._move(items, index, -1));
        button('go-down-symbolic', 'Nach rechts', index < items.length - 1,
            () => this._move(items, index, 1));

        const forget = new Gtk.Button({
            icon_name: 'user-trash-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
            tooltip_text: 'Aus der Liste entfernen (erscheint wieder, sobald das Symbol wieder in der Leiste ist)',
        });
        forget.connect('clicked', () => this._forget(item.key));
        row.add_suffix(forget);
        return row;
    }

    _addGroup(group) {
        this.add(group);
        this._groups.push(group);
    }

    // Store the whole box in its new order, so every item of it has a place.
    _move(items, index, delta) {
        const keys = items.map(i => i.key);
        [keys[index], keys[index + delta]] = [keys[index + delta], keys[index]];

        const boxKeys = new Set(keys);
        const order = this._settings.get_strv('panel-items-order')
            .filter(k => !boxKeys.has(k));
        this._settings.set_strv('panel-items-order', [...order, ...keys]);
    }

    _syncSwitches() {
        const hidden = new Set(this._settings.get_strv('hidden-panel-items'));
        // A hidden key without a row (set from outside) needs one.
        if ([...hidden].some(key => !this._switches.has(key))) {
            this._rebuild();
            return;
        }
        for (const [key, row] of this._switches)
            row.active = !hidden.has(key);
    }

    _setHidden(key, hide) {
        const current = this._settings.get_strv('hidden-panel-items');
        if (current.includes(key) === hide)
            return;
        const hidden = current.filter(k => k !== key);
        if (hide)
            hidden.push(key);
        this._settings.set_strv('hidden-panel-items', hidden);
    }

    _forget(key) {
        const known = this._known().filter(k => k.key !== key);
        this._settings.set_string('panel-items-known', JSON.stringify(known));
        this._settings.set_strv('panel-items-order',
            this._settings.get_strv('panel-items-order').filter(k => k !== key));
        this._setHidden(key, false);
    }
});
