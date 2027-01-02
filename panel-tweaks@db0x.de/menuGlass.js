// SPDX-License-Identifier: GPL-3.0-or-later
//
// Glass for the popups of the shell: menus, quick settings (and the menus in
// them), calendar, notification banners, OSDs, window and workspace switchers
// and modal dialogs look like the glass dock of dash2dock, with its blur,
// rounded edge and tint (dockGlass.js).
//
// A shell theme alone can't do that: St's CSS has no backdrop filter. So each
// time a popup opens, a GlassPane is put right below its surface (the actor
// with the theme's background), and an inline style replaces the surface's
// background with the dock's tint. Shape and everything else stay those of
// the theme, whichever it is. When the popup is gone, so is the pane, and the
// surface gets its own style back.
//
// The pane is that of dash2dock (glassEffect.js): clones of the wallpaper,
// the windows and the overview, blurred as a normal actor and then shaped by
// the glass shader. (Shell.BlurEffect's background mode doesn't work here:
// menus are painted offscreen.)

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as OsdWindow from 'resource:///org/gnome/shell/ui/osdWindow.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import * as WorkspaceSwitcherPopup from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';

import {DockGlassLink} from './dockGlass.js';
import {GlassShader} from './glassShader.js';

// When the dock's tint isn't known (no dash2dock, or its default transparency)
const DEFAULT_TINT = {color: 'rgb(0,0,0)', alpha: 0.45};

// Light on the top, side and bottom edge, as on the dock
const EDGE_LIGHT = [0.57, 0.22, 0.08];

const CORNERS = [
    St.Corner.TOPLEFT,
    St.Corner.TOPRIGHT,
    St.Corner.BOTTOMRIGHT,
    St.Corner.BOTTOMLEFT,
];

function addLater(callback) {
    return global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
        callback();
        return false;
    });
}

function removeLater(id) {
    if (id)
        global.compositor.get_laters().remove(id);
}

// The dock's color (rgb(…) or #rrggbb) with an alpha
function toRgba({color, alpha}) {
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color);
    const rgb = hex
        ? hex.slice(1).map(c => parseInt(c, 16))
        : color.match(/\d+/g)?.slice(0, 3) ?? [];
    return `rgba(${(rgb.length === 3 ? rgb : [0, 0, 0]).join(', ')}, ${alpha.toFixed(3)})`;
}

const GlassPane = GObject.registerClass(
class PanelTweaksMenuGlassPane extends Clutter.Actor {
    /**
     * @param {St.Widget} surface - what the pane lies below
     * @param {Clutter.Actor} container - ancestor of the surface, gets the pane
     * @param {object} glass - {blur, bevel}
     * @param {Clutter.Actor?} shade - dims everything below the popup
     */
    _init(surface, container, glass, shade) {
        super._init({
            name: 'panelTweaksMenuGlass',
            clip_to_allocation: true,
            reactive: false,
        });

        // The effects can't paint an actor without a size, so they are only
        // switched on once the pane has one.
        this._surface = surface;
        this._container = container;
        this._glass = glass;
        this._padding = 0;
        this._stageKey = null;
        this._stageScale = 1;
        this._clones = new Map();   // window actor → clone

        // Larger than the pane, so that the blur also takes into account
        // what's around it.
        this._blurred = new Clutter.Actor({clip_to_allocation: true});
        this._blurEffect = new Shell.BlurEffect({
            mode: Shell.BlurMode.ACTOR,
            enabled: false,
        });
        this._blurred.add_effect(this._blurEffect);
        this.add_child(this._blurred);

        // Has the coordinates of the stage. NO_LAYOUT avoids a relayout of
        // the popup each time a window moves.
        this._content = new Clutter.Actor();
        this._content.set_flags(Clutter.ActorFlags.NO_LAYOUT);
        this._blurred.add_child(this._content);

        this._windows = new Clutter.Actor();
        this._windows.set_flags(Clutter.ActorFlags.NO_LAYOUT);
        this._content.add_child(this._windows);
        global.window_group.bind_property('visible',
            this._windows, 'visible', GObject.BindingFlags.SYNC_CREATE);
        this._content.add_child(this._createClone(
            Main.layoutManager.overviewGroup, global.stage));
        // Without it, a dialog would be brighter than the dimmed screen
        // around it instead of darker, like all other glass.
        if (shade)
            this._content.add_child(this._createClone(shade, global.stage));

        this._shader = new GlassShader({enabled: false});
        this._shader.setPixelSize(1);
        this.add_effect(this._shader);

        // Follow the surface in animations. Where the surface is the whole
        // popup, the popup itself is faded; a surface faded inside of it
        // (quick settings behind one of their menus) keeps its glass.
        const properties = ['visible', 'pivot-point', 'scale-x', 'scale-y',
            'translation-x', 'translation-y'];
        if (!(container instanceof BoxPointer.BoxPointer))
            properties.push('opacity');
        for (const property of properties) {
            surface.bind_property(property, this, property,
                GObject.BindingFlags.SYNC_CREATE);
        }

        global.window_group.connectObject(
            'child-added', () => this._queueSyncWindows(),
            'child-removed', () => this._queueSyncWindows(), this);
        global.display.connectObject('restacked', () => this._queueSyncWindows(), this);
        // The layout is up to date by now, but not painted yet
        global.stage.connectObject('before-paint', () => this._syncStagePosition(), this);

        // Not every container allocates the pane (BoxPointer only knows its
        // own children), so it takes its place whenever the surface does.
        surface.connectObject(
            'notify::allocation', () => this._allocateToSurface(),
            'style-changed', () => this._queueAllocate(), this);

        this.connect('destroy', () => this._onDestroy());
        this._syncWindows();
        this._queueAllocate();
    }

    _onDestroy() {
        this._surface.disconnectObject(this);
        global.window_group.disconnectObject(this);
        global.display.disconnectObject(this);
        global.stage.disconnectObject(this);
        removeLater(this._syncLater);
        removeLater(this._allocateLater);
        this._syncLater = 0;
        this._allocateLater = 0;
        this._clones.clear();
    }

    setGlass(glass) {
        this._glass = glass;
        this._queueAllocate();
    }

    // The pane takes the space of the surface, it never asks for any
    vfunc_get_preferred_width() {
        return [0, 0];
    }

    vfunc_get_preferred_height() {
        return [0, 0];
    }

    // The place of the surface in the container, without transformations
    _getSurfaceBox() {
        const box = this._surface.get_allocation_box();
        let [x, y] = [box.x1, box.y1];
        for (let actor = this._surface.get_parent();
            actor && actor !== this._container; actor = actor.get_parent()) {
            const parentBox = actor.get_allocation_box();
            x += parentBox.x1;
            y += parentBox.y1;
        }
        const result = new Clutter.ActorBox();
        result.set_origin(x, y);
        result.set_size(box.get_width(), box.get_height());
        return result;
    }

    _queueAllocate() {
        this._allocateLater ||= addLater(() => {
            this._allocateLater = 0;
            if (this._surface.get_stage()) {
                // Finish a pending layout of the surface: it only notifies
                // its allocation if that changes, which it doesn't when a
                // popup opens again with the same size.
                this._surface.get_allocation_box();
                // allocate() does nothing for the same box unless asked to
                this.queue_relayout();
                this._allocateToSurface();
            }
        });
    }

    _allocateToSurface() {
        this.allocate(this._getSurfaceBox());
    }

    // Whatever place a layout manager has in mind, it's that of the surface
    vfunc_allocate(_box) {
        // Inside an allocation get_allocation_box() of an actor that has none
        // yet would start another one.
        const box = this._surface.has_allocation() ? this._getSurfaceBox() : _box;
        this.set_allocation(box);
        this._updateGlass();

        const childBox = new Clutter.ActorBox();
        childBox.set_origin(-this._padding, -this._padding);
        childBox.set_size(
            box.get_width() + 2 * this._padding,
            box.get_height() + 2 * this._padding);
        this._blurred.allocate(childBox);
    }

    _updateGlass() {
        if (!this._surface.get_stage() || !this._surface.has_allocation())
            return;
        const box = this._surface.get_allocation_box();
        const [width, height] = [box.get_width(), box.get_height()];
        const hasSize = width > 0 && height > 0;
        this._blurEffect.enabled = hasSize;
        this._shader.enabled = hasSize;
        if (!hasSize)
            return;

        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        const themeNode = this._surface.get_theme_node();
        const radii = CORNERS.map(corner => themeNode.get_border_radius(corner));
        const radius = this._glass.blur * scaleFactor;
        const {bevel} = this._glass;

        const key = [width, height, ...radii, radius, bevel, scaleFactor].join();
        if (this._updateKey === key)
            return;
        this._updateKey = key;

        if (this._padding !== radius) {
            this._padding = radius;
            this._stageKey = null;
        }

        // GNOME 46+ uses radius, older versions sigma
        if ('radius' in this._blurEffect)
            this._blurEffect.radius = radius;
        else
            this._blurEffect.sigma = radius / 2;

        this._shader.update(width, height, {
            radii,
            scale: scaleFactor,
            bevel,
            edgeLight: EDGE_LIGHT,
            rim: 1,
            onlyBottomEdge: false,
        });
    }

    // The overview has no size until it's shown the first time, and doesn't
    // always notify it: use the one of the stage, that it always covers.
    _createClone(source, sizeSource = source) {
        const clone = new Clutter.Clone({source});
        // Clones don't follow their source, nor do they apply its
        // transformations (used by the animations).
        const bind = (from, property) => from.bind_property(property,
            clone, property, GObject.BindingFlags.SYNC_CREATE);
        for (const property of ['visible', 'x', 'y', 'opacity', 'pivot-point',
            'scale-x', 'scale-y', 'translation-x', 'translation-y'])
            bind(source, property);
        for (const property of ['width', 'height'])
            bind(sizeSource, property);
        return clone;
    }

    _queueSyncWindows() {
        this._syncLater ||= addLater(() => {
            this._syncLater = 0;
            this._syncWindows();
        });
    }

    _syncWindows() {
        const sources = global.window_group.get_children();

        for (const [source, clone] of this._clones) {
            if (!sources.includes(source)) {
                this._clones.delete(source);
                clone.destroy();
            }
        }

        sources.forEach((source, index) => {
            let clone = this._clones.get(source);
            if (!clone) {
                clone = this._createClone(source);
                this._clones.set(source, clone);
                this._windows.insert_child_at_index(clone, index);
            } else if (this._windows.get_child_at_index(index) !== clone) {
                this._windows.set_child_at_index(clone, index);
            }
        });
    }

    _syncStagePosition() {
        if (!this.mapped || !this._surface.has_allocation())
            return;
        if (!this.has_allocation())
            this._queueAllocate();

        // Ask the surface, which has the same place: the pane itself may
        // still wait for an allocation. What's below doesn't scale with the
        // popup, and some animations scale both directions differently.
        const box = this._surface.get_allocation_box();
        const [x, y] = this._surface.get_transformed_position();
        const [width, height] = this._surface.get_transformed_size();
        const [scaleX, scaleY] = [width / box.get_width(), height / box.get_height()];
        if (![x, y, scaleX, scaleY].every(Number.isFinite) || scaleX <= 0 || scaleY <= 0)
            return;

        const key = [x, y, scaleX, scaleY].join();
        if (this._stageKey === key)
            return;
        this._stageKey = key;

        this._content.set_scale(1 / scaleX, 1 / scaleY);
        this._content.set_translation(
            this._padding - x / scaleX, this._padding - y / scaleY, 0);

        if (this._stageScale !== scaleX) {
            this._stageScale = scaleX;
            this._shader.setPixelSize(1 / scaleX);
        }
    }
});

export class MenuGlass {
    constructor(settings) {
        this._surfaces = new Map();     // surface → {pane, style, later}
        this._link = new DockGlassLink(settings, () => this._sync(), {always: true});
        this._injections = new InjectionManager();
        this._toggleMenuProto = null;

        const after = (prototype, method, callback) => {
            this._injections.overrideMethod(prototype, method, original =>
                function (...args) {
                    const result = original.apply(this, args);
                    callback(this, result);
                    return result;
                });
        };

        // All menus, including the calendar and the quick settings
        after(BoxPointer.BoxPointer.prototype, 'open', boxPointer => {
            this._attach(boxPointer.bin.child, boxPointer);
            this._patchToggleMenus();
        });
        after(OsdWindow.OsdWindow.prototype, 'show', osd => {
            if (osd.visible)
                this._attach(osd._hbox, osd);
        });
        after(WorkspaceSwitcherPopup.WorkspaceSwitcherPopup.prototype, 'display',
            popup => this._attach(popup._list, popup));
        after(ModalDialog.ModalDialog.prototype, 'open', (dialog, opened) => {
            if (opened)
                this._attach(dialog.dialogLayout._dialog, dialog.dialogLayout, dialog._lightbox);
        });

        // The list is only added in show(), the thumbnails of an app later
        const attachList = (popup, child) => {
            if (child instanceof SwitcherPopup.SwitcherList)
                this._attach(child, popup);
        };
        this._switcherPopups = new Set();
        const popups = this._switcherPopups;
        this._injections.overrideMethod(SwitcherPopup.SwitcherPopup.prototype, 'show', original =>
            function (...args) {
                if (!popups.has(this)) {
                    popups.add(this);
                    this.connectObject(
                        'child-added', attachList,
                        'destroy', () => popups.delete(this), popups);
                }
                return original.apply(this, args);
            });

        this._bannerBin = Main.messageTray._bannerBin;
        this._bannerBin?.connectObject('child-added', (bin, child) => {
            if (child.has_style_class_name?.('notification-banner'))
                this._attach(child, bin);
        }, this);
    }

    destroy() {
        this._injections.clear();
        this._injections = null;
        for (const popup of this._switcherPopups)
            popup.disconnectObject(this._switcherPopups);
        this._switcherPopups.clear();
        this._bannerBin?.disconnectObject(this);
        this._bannerBin = null;
        for (const surface of [...this._surfaces.keys()])
            this._detach(surface);
        this._link.destroy();
        this._link = null;
    }

    // The menus of the quick settings have no BoxPointer, and their class
    // isn't exported: take it from the first one there is.
    _patchToggleMenus() {
        if (this._toggleMenuProto)
            return;
        const grid = Main.panel.statusArea.quickSettings?.menu?._grid;
        const menu = grid?.get_children().find(item => item.menu?.box && item.menu.actor)?.menu;
        let proto = menu && Object.getPrototypeOf(menu);
        while (proto && !Object.hasOwn(proto, 'open'))
            proto = Object.getPrototypeOf(proto);
        if (!proto)
            return;

        this._toggleMenuProto = proto;
        const attach = toggleMenu => this._attach(toggleMenu.box, toggleMenu.actor);
        // Before opening, which measures the menu for its animation
        this._injections.overrideMethod(proto, 'open', original =>
            function (...args) {
                if (!this.isOpen)
                    attach(this);
                return original.apply(this, args);
            });
    }

    _getStyle(style) {
        const tint = toRgba(this._link.tint ?? DEFAULT_TINT);
        // The glass has its own edge, so no border or shadow, like the dock.
        // The border is only made transparent: St then paints it in the
        // background color, and the size stays the same (without a border,
        // St gets the width of notification banners wrong).
        return `${style ? `${style.replace(/;?\s*$/, ';')} ` : ''}` +
            `background-color: ${tint}; background-gradient-direction: none; ` +
            'border-color: rgba(0, 0, 0, 0); box-shadow: none;';
    }

    _getGlass() {
        return {blur: this._link.blur, bevel: this._link.bevel};
    }

    _attach(surface, container, shade = null) {
        // With `always`, `glass` is the dock's; without a dock there's
        // nothing that could switch it off but the tweak itself.
        if (!surface || !container || (this._link.following && !this._link.glass))
            return;

        if (this._surfaces.has(surface))
            return;

        // The child of the container that holds the surface, or is it
        let sibling = surface;
        while (sibling && sibling.get_parent() !== container)
            sibling = sibling.get_parent();
        if (!sibling)
            return;

        const pane = new GlassPane(surface, container, this._getGlass(), shade);
        const state = {pane, style: surface.get_style(), later: 0};
        this._surfaces.set(surface, state);
        container.insert_child_below(pane, sibling);
        surface.set_style(this._getStyle(state.style));

        surface.connectObject(
            'notify::mapped', () => {
                // Not right away: the container is just being unmapped
                if (!surface.mapped) {
                    state.later ||= addLater(() => {
                        state.later = 0;
                        if (!surface.mapped)
                            this._detach(surface);
                    });
                }
            },
            'destroy', () => this._detach(surface, true), this);
        // It goes away with the container
        pane.connect('destroy', () => (state.pane = null));
    }

    _detach(surface, destroyed = false) {
        const state = this._surfaces.get(surface);
        if (!state)
            return;
        this._surfaces.delete(surface);
        removeLater(state.later);
        state.later = 0;
        state.pane?.destroy();
        if (!destroyed) {
            surface.disconnectObject(this);
            surface.set_style(state.style);
        }
    }

    // The dock's settings have changed
    _sync() {
        const off = this._link.following && !this._link.glass;
        for (const [surface, state] of [...this._surfaces]) {
            if (off) {
                this._detach(surface);
            } else {
                state.pane?.setGlass(this._getGlass());
                surface.set_style(this._getStyle(state.style));
            }
        }
    }
}
