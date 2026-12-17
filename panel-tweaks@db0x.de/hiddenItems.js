// SPDX-License-Identifier: GPL-3.0-or-later
//
// Hidden items: hide and sort single icons of the top bar – e.g. a tray icon that an
// app puts there – without touching the app behind it.
//
// Every item in the top bar is a PanelMenu.Button whose `container` sits in
// one of the three panel boxes. We watch the boxes for new children, find the
// button for each one in Main.panel.statusArea and give it a stable key:
//
//   appindicator:<executable>:<SNI id>   tray icons of ubuntu-appindicators
//   legacy:<WM class>                    old XEmbed tray icons
//   <role>                               everything else (keyboard, …)
//
// The status area role of an appindicator contains the D-Bus name of the app,
// which changes with every start, hence the executable (looked up through the
// PID of the bus name) and the item id instead.
//
// Each item seen is recorded in `panel-items-known` (JSON), so the
// preferences can offer a switch for it even while it is not shown – useful
// for icons that appear only now and then. Items whose key is in
// `hidden-panel-items` get their container hidden; when something else shows
// the container again (the panel does that when an item is moved), it is
// hidden right away. Appindicators are kept hidden until their key is known,
// which takes a D-Bus round trip; they are not visible before that anyway.
//
// Order: `panel-items-order` lists keys in the wanted order. Whenever a box
// gets a new child (apps add their icons at their own position, often long
// after login) or a key becomes known, the items of each box whose key is in
// the list are put back in that order. Items not in the list keep their slot.
// Box and position of every item are recorded in `panel-items-known`, so the
// preferences can show the current order.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const APPINDICATOR_PREFIX = 'appindicator-';

function basename(path) {
    return path ? path.split('/').pop() : '';
}

function executableOf(pid) {
    try {
        return basename(GLib.file_read_link(`/proc/${pid}/exe`));
    } catch {
        try {
            const [, bytes] = GLib.file_get_contents(`/proc/${pid}/comm`);
            return new TextDecoder().decode(bytes).trim();
        } catch {
            return '';
        }
    }
}

export class HiddenItems {
    constructor(settings) {
        this._settings = settings;
        this._cancellable = new Gio.Cancellable();
        // container → {indicator, role, key}
        this._items = new Map();
        this._hidden = new Set();

        this._sortId = 0;

        this._loadHidden();
        this._loadOrder();
        this._settings.connectObject(
            'changed::hidden-panel-items', () => {
                this._loadHidden();
                this._applyAll();
            },
            'changed::panel-items-order', () => {
                this._loadOrder();
                this._queueSort();
            },
            this);

        for (const box of this._boxes()) {
            box.connectObject(
                'child-added', (_box, child) => {
                    this._track(child);
                    this._queueSort();
                },
                'child-removed', (_box, child) => this._untrack(child),
                this);
        }
        for (const box of this._boxes()) {
            for (const child of box.get_children())
                this._track(child);
        }
    }

    destroy() {
        if (this._sortId)
            GLib.source_remove(this._sortId);
        this._sortId = 0;
        this._cancellable.cancel();
        this._settings.disconnectObject(this);
        for (const box of this._boxes())
            box.disconnectObject(this);
        for (const container of [...this._items.keys()])
            this._untrack(container, true);
        this._settings = null;
    }

    _boxes() {
        return [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox];
    }

    _loadHidden() {
        this._hidden = new Set(this._settings.get_strv('hidden-panel-items'));
    }

    _loadOrder() {
        this._order = new Map(
            this._settings.get_strv('panel-items-order').map((key, i) => [key, i]));
    }

    _findRole(container) {
        for (const [role, indicator] of Object.entries(Main.panel.statusArea)) {
            if (indicator?.container === container)
                return [role, indicator];
        }
        return [null, null];
    }

    _track(container) {
        if (this._items.has(container))
            return;
        const [role, indicator] = this._findRole(container);
        if (!role)
            return;

        const item = {indicator, role, key: null, wasHidden: false};
        this._items.set(container, item);
        container.connectObject('notify::visible', () => this._apply(container), this);

        if (role.startsWith(APPINDICATOR_PREFIX) && indicator._indicator?.busName) {
            // Keep it out of sight until we know what it is.
            this._apply(container);
            this._resolveAppIndicator(container, item);
        } else {
            const key = role.startsWith(APPINDICATOR_PREFIX) && indicator._icon?.wm_class
                ? `legacy:${indicator._icon.wm_class}`
                : role;
            this._setKey(container, item, key,
                indicator.accessible_name || indicator._icon?.wm_class || role);
        }
    }

    _untrack(container, restore = false) {
        const item = this._items.get(container);
        if (!item)
            return;
        container.disconnectObject(this);
        item.indicator._indicator?.disconnectObject?.(this);
        this._items.delete(container);
        if (restore && item.wasHidden)
            container.show();
    }

    _resolveAppIndicator(container, item) {
        const sni = item.indicator._indicator;
        const withId = executable => {
            if (!this._items.has(container))
                return;
            if (!sni.isReady) {
                sni.connectObject('ready', () => {
                    sni.disconnectObject(this);
                    withId(executable);
                }, this);
                return;
            }
            const id = sni.id || '';
            const label = sni.title || id || executable || item.role;
            this._setKey(container, item, `appindicator:${executable}:${id}`, label,
                executable);
        };

        Gio.DBus.session.call(
            'org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
            'GetConnectionUnixProcessID', new GLib.Variant('(s)', [sni.busName]),
            new GLib.VariantType('(u)'), Gio.DBusCallFlags.NONE, -1, this._cancellable,
            (connection, result) => {
                let executable = '';
                try {
                    const [pid] = connection.call_finish(result).deepUnpack();
                    executable = executableOf(pid);
                } catch (e) {
                    if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        return;
                }
                withId(executable);
            });
    }

    _setKey(container, item, key, label, detail = null) {
        item.key = key;
        item.label = label;
        item.detail = detail;
        this._apply(container);
        this._queueSort();
    }

    // Sorting and recording run once per main loop iteration, after the panel
    // and the apps have finished adding their items.
    _queueSort() {
        if (this._sortId)
            return;
        this._sortId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._sortId = 0;
            this._sort();
            this._record();
            return GLib.SOURCE_REMOVE;
        });
    }

    _orderOf(container) {
        const key = this._items.get(container)?.key;
        return key === null || key === undefined ? undefined : this._order.get(key);
    }

    _sort() {
        for (const box of this._boxes()) {
            const children = box.get_children();
            const slots = [];
            const ordered = [];
            children.forEach((child, i) => {
                if (this._orderOf(child) !== undefined) {
                    slots.push(i);
                    ordered.push(child);
                }
            });
            ordered.sort((a, b) => this._orderOf(a) - this._orderOf(b));

            const wanted = [...children];
            slots.forEach((slot, i) => (wanted[slot] = ordered[i]));
            // Placing each child at its index from the left leaves everything
            // before it untouched.
            wanted.forEach((child, i) => {
                if (box.get_child_at_index(i) !== child)
                    box.set_child_at_index(child, i);
            });
        }
    }

    _boxName(container) {
        const parent = container.get_parent();
        if (parent === Main.panel._leftBox)
            return 'left';
        if (parent === Main.panel._centerBox)
            return 'center';
        return 'right';
    }

    _record() {
        let known;
        try {
            known = JSON.parse(this._settings.get_string('panel-items-known'));
            if (!Array.isArray(known))
                known = [];
        } catch {
            known = [];
        }
        const before = JSON.stringify(known);

        const positions = {left: 0, center: 0, right: 0};
        for (const box of this._boxes()) {
            for (const container of box.get_children()) {
                const item = this._items.get(container);
                if (!item?.key)
                    continue;
                const boxName = this._boxName(container);
                const entry = {
                    key: item.key,
                    label: item.label,
                    box: boxName,
                    position: positions[boxName]++,
                };
                if (item.detail)
                    entry.detail = item.detail;

                const index = known.findIndex(k => k.key === item.key);
                if (index >= 0)
                    known[index] = entry;
                else
                    known.push(entry);
            }
        }

        const after = JSON.stringify(known);
        if (after !== before)
            this._settings.set_string('panel-items-known', after);
    }

    _applyAll() {
        for (const container of this._items.keys())
            this._apply(container);
    }

    _apply(container) {
        const item = this._items.get(container);
        if (!item)
            return;
        // An appindicator without a key yet is pending: keep it hidden.
        const hide = item.key === null || this._hidden.has(item.key);
        if (hide && container.visible) {
            container.hide();
            item.wasHidden = true;
        } else if (!hide && item.wasHidden) {
            item.wasHidden = false;
            container.show();
        }
    }
}
