# Panel Tweaks

A collection of tweaks for the GNOME Shell top bar.

Supports GNOME Shell 46 – 50.

## Features

### Overflow handling

By default GNOME keeps the centre box (the clock) centred and squeezes the right
box (system indicators, tray icons, …) into whatever space is left. With many
indicators, items on the right get cut off.

Panel Tweaks detects when the right box does not fit and moves the centre box to
the left so the right side gets the room it needs. Two modes are available:

| Mode | Behaviour |
|------|-----------|
| **Shift** (default) | Moves the centre box left only as far as needed. |
| **Left** | Stops centring and places the centre box right after the left box. |

When there is enough room, the panel looks exactly like stock GNOME.

Right-to-left layouts are left untouched.

### Volume scroll

Stock GNOME only changes the volume when you scroll directly over the speaker
icon. With this tweak, scrolling anywhere on the system menu in the top bar
changes the output volume: over any of its icons (network, battery, …) and the
space between and around them. The usual volume OSD is shown.

Can be switched off in the preferences.

### Workspace scroll

Scrolling on the top bar switches to the previous or next workspace. It uses
GNOME Shell's own workspace scroll handler, so it behaves exactly like
scrolling in the overview. Over the system menu the volume-scroll tweak takes
precedence, if enabled.

Optionally a command runs each time a scroll really switches the workspace –
not at the first or last workspace. With a Logitech MX Master 4, for example,
`logitune haptic 2` gives haptic feedback on every switch.

Can be switched off in the preferences.

### Keyboard flags

The keyboard layout switcher in the top bar shows the flag of the layout's
country (🇩🇪, 🇺🇦, …) instead of its short name (`de`, `uk`, …), in the bar and
in its menu. Layouts that don't belong to a country (e.g. Esperanto) and input
methods such as IBus keep their short name. If two sources share a layout, the
number GNOME appends stays (🇩🇪₁, 🇩🇪₂).

Needs a colour emoji font (e.g. Noto Color Emoji). Can be switched off in the
preferences.

### Hidden and sorted items

Hides single icons in the top bar – e.g. the tray icon of an app such as the
TUXEDO Control Center – while the app behind it keeps running. The *Symbole*
page of the preferences lists every item that has been in the top bar so far,
also those that are not shown right now, each with a switch.

The same page sets the order of the items within the right, centre and left
part of the bar. Apps often add their tray icon later and at a position of
their own; the order is restored each time. Items whose order was never set
keep their place.

### Screen corners

Rounds off the corners of every monitor with black, like the rounded
displays of phones and some notebooks. The radius is adjustable (default
12 px). The corners lie above windows and the top bar; clicks go through them.

Off by default; switch it on under *Bildschirm* in the preferences.

### Window corners

Apps draw square corners as soon as their window is maximized or dragged to a
side of the screen. With this tweak those windows keep rounded corners
(radius adjustable, default 12 px). Normal windows keep the corners the app
draws itself; fullscreen windows are left alone.

Those windows also keep a gap (default 4 px) to the screen edges, the top bar
and the dock, so they seem to float: the work area GNOME fits them into
shrinks by the gap, so they really are smaller and nothing is cut off. Two
windows tiled side by side still meet in the middle. Guake never gets a gap.

Off by default; switch it on under *Bildschirm* in the preferences.

### Static workspace background

When switching workspaces only the windows slide, the background image stays
where it is. This applies to every workspace switch – scrolling, keyboard
shortcuts and touchpad gestures – not only to scrolling on the top bar.

While the windows slide, the background can be blurred (default) or dimmed
for a moment; the effect fades in and out with the animation and also follows
a touchpad swipe.

Can be switched off in the preferences.

### Transparent top bar

The top bar is transparent as long as no maximized window on the primary
monitor touches it. Then it turns black, fully opaque by default. Both values
are configurable: the opacity of the free bar (default 0 %) and the opacity
while a maximized window touches it (default 100 %). In the overview and on the
lock screen the bar always stays transparent.

The change fades with a selectable curve (default: smooth ease-out). Becoming
more opaque and becoming more transparent have separate durations (default
250 ms and 500 ms), so the bar can react quickly to a maximized window and then
fade out slowly.

Per-app rules override the opacity for maximized windows: a rule matches a window by its title or
its WM class and sets an opacity from 0 (transparent) to 1 (opaque). If several
matching windows touch the bar, the highest opacity wins. On Wayland,
`wmClass` is unreliable for some native clients (e.g. Electron apps); use the
window title for those.

Optionally the bar becomes a pane of frosted glass: the wallpaper
behind it is shown blurred, with a slight refraction and sheen and a softly
lit, rounded lower edge; the top and the sides have no edge (blur and edge
strength are adjustable). The opacity
settings then tint the glass. Like the black, the glass is left out in the
overview. The effect is the same as the glass dock of
[dash2dock](https://github.com/db0x/dash2dock). If dash2dock is installed and enabled,
the bar follows its glass settings by default: it has the glass effect exactly
when the dock has it, with the same blur and edge, and the free bar gets the
tint of the free dock (its background colour and transparent alpha) instead of
the *free bar* opacity. This can be switched off to set the
glass of the bar on its own.

The rules are edited on the *Transparenz* page of the preferences. The tweak
can be switched off there as well. Based on
[Transparent Top Bar](https://github.com/zhanghai/gnome-shell-extension-transparent-top-bar) by Hai Zhang.

### Glass menus

Turns the popups of the shell into the same frosted glass as the dock of
[dash2dock](https://github.com/db0x/dash2dock): menus, quick settings and their
submenus, calendar, notification banners, OSDs, window and workspace switchers
and dialogs. Blur, edge and tint are always those of the dock, changes apply
immediately, and the menus are glass only while the dock is. Without dash2dock
the blur and edge of the top bar's own glass settings are used, with a black
tint of 45 %.

It works with any shell theme: shapes, text and buttons stay those of the
theme, only the background of the popup is replaced. Tooltips and the
screenshot UI keep the theme's background.

Off by default; switch it on under *Transparenz* in the preferences.

### Window title

Shows the icon, the app name and the title of the focused window in the left
part of the top bar. A click opens the app menu (as in GNOME 3.x). Each item can
be switched on and off; icon colour, icon size, fixed width and fade time are
configurable.

Per-window rules replace the icon and/or the app name for a window with an
exact title, e.g. to give a game running under Wine or a VM window a proper
icon and name. Windows matching a rule are shown even if they don't appear in
the window list (e.g. drop-down terminals like Guake).

Settings and rules are on the *Fenstertitel* page of the preferences. Based on
[Window title is back](https://github.com/fthx/window-title-is-back) by fthx.

### Start on the desktop

Not a panel tweak, but just as annoying: after login GNOME opens the
overview. With this tweak the session starts on the desktop instead.

This also helps if Just Perfection's *startup status* is set to *Desktop* and
the overview shows up anyway: with many extensions installed, GNOME often
enables them only after the startup animation, and then Just Perfection does
nothing (see [How it works](#start-on-the-desktop-1)). Panel Tweaks gets itself
loaded before the other extensions, so the session goes straight to the
desktop with GNOME's short zoom-in, without the overview or its dash showing
up first. The zoom-in waits until the other extensions are enabled, so it runs
smoothly, the top bar then slides in from the top (at the same time as the
dock of dash2dock), and the pointer starts in the centre of the primary
monitor.

Off by default; switch it on under *Anmeldung* in the preferences. It takes
effect at the next login.

### Login command

Runs a command once after login, e.g. to announce that the system is ready:

```sh
~/scripts/tts-mp3 -p -v bm_george "System is up and ready!"
```

It runs when GNOME's startup is complete, not when the screen is unlocked. The
command is run through `/bin/sh`, so `~` and quotes work as in a terminal. Set
it under *Anmeldung* in the preferences; empty means no command.

## Settings

Open the preferences with the Extensions app or:

```sh
gnome-extensions prefs panel-tweaks@db0x.de
```

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `mode` | `shift` \| `left` | `shift` | What to do when the right box overflows. |
| `gap`  | int (0–64) | `0` | Gap in pixels between the boxes when they are pushed together (multiplied by the display scale factor). |
| `volume-scroll` | bool | `true` | Change the volume by scrolling anywhere on the system menu. |
| `workspace-scroll` | bool | `true` | Switch workspaces by scrolling on the top bar. |
| `workspace-scroll-command` | string | `''` | Command run when scrolling actually switches the workspace, e.g. `logitune haptic 2`. |
| `keyboard-flags` | bool | `true` | Show the keyboard layout as a flag emoji instead of its short name. |
| `hidden-panel-items` | string list | `[]` | Keys of top bar items to hide, as listed in `panel-items-known`. |
| `panel-items-order` | string list | `[]` | Keys of top bar items in the wanted order (within each part of the bar). |
| `panel-items-known` | string (JSON) | `'[]'` | Written by the extension: every item seen in the top bar. |
| `screen-corners` | bool | `false` | Rounded black corners on every monitor. |
| `screen-corners-radius` | int (2–64) | `12` | Radius of the screen corners in pixels. |
| `window-corners` | bool | `false` | Keep maximized and tiled windows rounded. |
| `window-corners-radius` | int (2–32) | `12` | Corner radius of those windows in pixels. |
| `window-gap` | int (0–16) | `4` | Gap around maximized and tiled windows in pixels (shrinks the work area); 0 = none. |
| `transparent-top-bar` | bool | `true` | Make the top bar transparent unless a maximized window touches it. |
| `window-title` | bool | `true` | Show the focused window in the top bar. |
| `title-show-icon` / `title-show-app` / `title-show-title` | bool | `true` | Which items to show. |
| `title-colored-icon` | bool | `false` | Colored icon; otherwise the indicator is desaturated. |
| `title-icon-size` | int (12–26) | `16` | Icon size in pixels. |
| `title-fixed-width` | bool | `true` | Give the indicator a fixed width. |
| `title-width` | int (10–100) | `80` | Indicator width; 100 = 40 % of the panel width. |
| `title-ease-time` | int (0–300) | `150` | Fade in/out time in milliseconds. |
| `title-rules` | string (JSON) | `'[]'` | Per-window overrides, e.g. `[{"title":"Guake!","icon":"utilities-terminal","name":"Terminal"}]` |
| `top-bar-glass` | bool | `false` | Glass effect for the transparent top bar. |
| `top-bar-glass-bevel` | int (0–100) | `25` | Strength of the rounded lower edge in percent; 0 = no edge. |
| `top-bar-glass-follow-dock` | bool | `true` | Use the glass settings and the free tint of dash2dock if it is enabled. |
| `top-bar-glass-blur` | int (0–80) | `16` | Blur of the glass in pixels. |
| `opacity-free` | int (0–100) | `0` | Panel opacity in percent while no maximized window touches it. |
| `opacity-maximized` | int (0–100) | `100` | Panel opacity in percent while a maximized window without a rule touches it. |
| `opacity-transition` | int (0–2000) | `250` | Duration of a change to a higher opacity in milliseconds; 0 = instant. |
| `opacity-transition-out` | int (0–2000) | `500` | Duration of a change to a lower opacity in milliseconds; 0 = instant. |
| `opacity-easing` | string | `'ease-out-cubic'` | Curve of the opacity change: `linear`, `ease-in-out-quad`, `ease-out-quad`, `ease-out-cubic`, `ease-out-expo` or `ease-in-out-sine`. |
| `opacity-rules` | string (JSON) | `'[]'` | Per-app opacity, e.g. `[{"wmClass":"firefox","opacity":0.5},{"title":"Guake!","opacity":0}]` |
| `startup-desktop` | bool | `false` | Show the desktop instead of the overview after login. |
| `startup-command` | string | `''` | Command run once after login (not on unlock), through `/bin/sh`. |

The settings can also be changed from the command line:

```sh
gsettings --schemadir ~/.local/share/gnome-shell/extensions/panel-tweaks@db0x.de/schemas \
  set org.gnome.shell.extensions.panel-tweaks mode left
```

## Installation

### Quick install

```sh
curl -fsSL https://raw.githubusercontent.com/db0x/panel-tweaks/main/install.sh | bash
```

The script downloads the sources, builds the extension package, installs it for
the current user and enables it. On Wayland, log out and back in afterwards so
GNOME Shell loads the extension.

Requirements: `curl`, `tar` and `gnome-extensions` (part of GNOME Shell).

To uninstall:

```sh
curl -fsSL https://raw.githubusercontent.com/db0x/panel-tweaks/main/install.sh | bash -s -- --uninstall
```

### From a local checkout

```sh
git clone https://github.com/db0x/panel-tweaks.git
cd panel-tweaks
./install.sh
```

| Option | Effect |
|--------|--------|
| `--no-enable` | Build and install, but don't enable |
| `--pack` | Only build `dist/panel-tweaks@db0x.de.shell-extension.zip` |
| `--uninstall` | Disable and remove the extension |

### Manually

```sh
git clone https://github.com/db0x/panel-tweaks.git
cd panel-tweaks
cp -r panel-tweaks@db0x.de ~/.local/share/gnome-shell/extensions/
glib-compile-schemas ~/.local/share/gnome-shell/extensions/panel-tweaks@db0x.de/schemas
```

Then log out and back in (on Wayland) or restart GNOME Shell with
<kbd>Alt</kbd>+<kbd>F2</kbd>, `r` (on X11), and enable the extension:

```sh
gnome-extensions enable panel-tweaks@db0x.de
```

### As a package

```sh
gnome-extensions pack panel-tweaks@db0x.de
gnome-extensions install --force panel-tweaks@db0x.de.shell-extension.zip
```

## How it works

Each tweak lives in its own module (`overflow.js`, `volumeScroll.js`,
`workspaceScroll.js`, `transparentTopBar.js`, `windowTitle.js`,
`startupDesktop.js`, `startupCommand.js`) and is
created and destroyed by `extension.js` according to the settings.

### Overflow

`Panel.vfunc_allocate()` centres the centre box and limits the right box to the
space between the centre box and the right edge of the screen. The vfunc can't
be replaced on an existing GJS class. But it calls `_centerBox.allocate()` and
`_rightBox.allocate()` from JavaScript. So the extension shadows these two
methods on the instances and adjusts the boxes there.

- No actors are reparented, so other extensions that add indicators keep
  working.
- The decision depends only on natural widths, never on the current
  allocation, so it can't cause relayout loops.
- On disable, the original methods are restored, including patches installed
  by other extensions.

### Volume scroll

The speaker icon handles scroll events itself and stops them there. The other
icons don't react to scrolling, so their scroll events bubble up to the system
menu button. The extension listens there and forwards them to the speaker
icon's own handler, which keeps the step size and the OSD identical to stock
GNOME.

### Workspace scroll

Scroll events on the panel are passed to `Main.wm.handleWorkspaceScroll()`, the
same handler GNOME Shell uses in the overview. Panel items that handle scrolling
themselves stop the event before it reaches the panel. The active workspace
index is compared before and after the call; if it changed,
`workspace-scroll-command` is started with `Util.spawnCommandLine()`. Based on the idea of
[Panel Workspace Scroll](https://github.com/PolyMeilex/gnome-shell-extension-panel-workspace-scroll).

### Keyboard flags

GNOME's `InputSourceIndicator` keeps one label per input source and rebuilds
them on every `sources-changed` of the `InputSourceManager`. The tweak connects
to the manager after the indicator, so it runs right after each rebuild and
only replaces the texts of the labels and menu items. The flag is built from
the xkb layout id (`de+nodeadkeys` → `de`), which is a country code for almost
all layouts, as two regional indicator symbols. When switched off, the short
names are put back.

### Hidden items

The tweak watches the three panel boxes for new children and looks up the
`PanelMenu.Button` of each one in `Main.panel.statusArea`. Tray icons of the
AppIndicator extension are registered under a role that contains the app's
D-Bus name, which changes with every start; for those the key is built from the
executable (`/proc/<pid>/exe` of the bus name's owner) and the item id instead.
Every key is recorded in `panel-items-known` for the preferences. The container
of a hidden item is hidden and hidden again whenever something shows it; tray
icons stay hidden until their key is known.

For sorting, each time a box gets a new child (and when `panel-items-order`
changes) the items of the box that are in the order list are moved into the
slots these items occupy, in the wanted order, with `set_child_at_index()` –
once per main loop iteration, from an idle callback. Box and position of each
item are recorded in `panel-items-known` afterwards.

### Screen corners

Each corner is a small `St.DrawingArea` added with
`Main.layoutManager.addTopChrome()` without input region, so it covers windows
and the top bar but not menus or OSDs. Cairo fills the square minus a quarter
circle; the same shape is mirrored into the four corners. The corners are
rebuilt on `monitors-changed` and when the radius changes.

### Window corners

The corners belong to the app (client-side decorations), so the shell cuts
them instead: while a window is maximized or tiled (and not fullscreen), a
`Shell.GLSLEffect` on its `MetaWindowActor` makes everything outside a rounded
rectangle transparent. The rectangle is the window's frame rect relative to
its buffer rect, so invisible borders are taken into account. It is updated on
`size-changed`, `position-changed` and changes of the maximized and
fullscreen state. Being an offscreen effect, it costs one extra copy of the
window per frame.

For the gap, `Meta.Workspace.set_builtin_struts()` is wrapped: GNOME passes
the struts of the top bar, the dock etc. to it, and the wrapper makes each of
them thicker by the gap and adds a strut of the gap's width on screen edges
without one. Struts of our own actors would be counted into the next
computation and grow each time. On disable the original method is put back
and the struts are computed again.

Guake positions itself inside the work area. After each positioning its edges
that lie on the work area are pushed out by the gap again with
`move_resize_frame()` as a user operation, which mutter doesn't confine to the
work area.

### Static workspace background

For the switch animation `WorkspaceAnimationController._prepareWorkspaceSwitch()`
builds a `MonitorGroup` per monitor with one `WorkspaceGroup` per workspace,
each carrying its own copy of the background, and slides them as a whole. The
tweak wraps that method: afterwards it adds a `Meta.BackgroundGroup` with its
own `BackgroundManager` as the bottom child of each `MonitorGroup`, below the
sliding workspaces, and sets the background actors of the workspace groups to
opacity 0. Desktop windows (desktop icons) still slide with their workspace.

The transition effect is a `Shell.BlurEffect` (plus a slight zoom that keeps
the transparent blur fringe off-screen) or a `Clutter.BrightnessContrastEffect`
on that fixed background. Its strength follows the `MonitorGroup`'s `progress`:
smoothstep over the first and last quarter of the way between two workspaces,
full in between, zero on a workspace.

### Transparent top bar

The tweak watches the overview, the session mode and the allocation and
visibility of every window actor. On each change it looks for maximized windows
on the active workspace and the primary monitor whose top edge is within 5
logical pixels of the bottom of the panel. The target opacity is
`opacity-free` if there is no such window, otherwise the highest opacity of
their rules, falling back to `opacity-maximized` for windows without a rule.

The panel itself stays transparent (stylesheet class `transparent-top-bar`).
The black is a separate `St.Widget` inserted below the panel's three boxes, and
its `opacity` is eased with Clutter (`opacity-easing`; duration
`opacity-transition` when rising, `opacity-transition-out` when falling). A new
ease starts only when the target changes, so the many allocation signals
during a window drag do not restart it. `Panel.vfunc_allocate()` only
allocates the three boxes, so the tweak shadows `Main.panel.set_allocation()`,
which the vfunc calls first, and allocates the background to the full panel
size there. On disable, the shadow is removed and the background destroyed.

The glass effect (`panelGlass.js`, ported from dash2dock, so it looks the
same as the dock) puts its own wallpaper (a `BackgroundManager` for the
primary monitor) into a pane below the black background, blurs that pane in
actor mode and shapes it with a GLSL shader (refraction near the lower edge,
more vivid colours, sheen from above, the rounded edge of the dock on the
lower edge only). Unlike the dock it shows no windows: they don't go behind
the bar, and cloning them only pulled the shadows and the changing top rows
of windows right below the bar into the glass.

### Glass menus

A shell theme can't blur what's behind an actor, so the glass is an actor of
its own (`menuGlass.js`). `BoxPointer.open()` and the corresponding methods of
OSDs, switchers, dialogs and quick settings submenus are wrapped: when a popup
opens, a pane is inserted right below the actor that has the theme's
background, and an inline style replaces that background with the dock's tint.
Once the popup is unmapped, the pane is destroyed and the style restored.

Like in dash2dock, the pane holds clones of the wallpaper, the windows and the
overview, blurred in actor mode and shaped by the shader it shares with the top
bar (`glassShader.js`). It takes the size, corner radii and animations from the
popup. Behind a dialog GNOME dims the screen with a lightbox; the pane clones
that too, so the glass is darker than its surroundings there as well.

### Window title

A `PanelMenu.Button` with GNOME's own `AppMenu` is added to the left box. It
follows `global.display`'s `focus-window` and the focused window's title, and
looks up the app with `Shell.WindowTracker`. Windows that skip the taskbar are
hidden, except modal dialogs and windows matching a rule.

### Start on the desktop

GNOME chooses the startup animation in
`LayoutManager._prepareStartupAnimation()` by reading
`Main.sessionMode.hasOverview`. That method runs from a low-priority idle
callback as soon as the background is loaded. Extensions are loaded
asynchronously, one `await` after another (import, then enable), in the order
the extension directories are listed in. With many extensions installed, the
startup animation, overview included, is often over before a given extension
is enabled. Just Perfection only changes `hasOverview` while
`Main.layoutManager._startingUp` is set, so then it does nothing.

Before loading, GNOME sorts the extensions by the number of session modes in
their metadata, most first. Panel Tweaks lists `user` and `unlock-dialog`, so
it is loaded ahead of every extension that lists only `user` (the default) and
is enabled while the startup is still being prepared. Because of that, GNOME
keeps it enabled on the lock screen; the extension takes all its tweaks down
while `Main.sessionMode.isLocked` is set and sets them up again on unlock.

The tweak handles every point at which it can be enabled:

- **Startup still being prepared:** it shadows
  `Main.overview.runStartupAnimation()` on the instance. GNOME calls that at
  the very end of the preparation. The replacement sets the overview controls
  back to `HIDDEN` (they start at `WINDOW_PICKER`) and runs the zoom-in
  animation GNOME uses without an overview. On `startup-complete` the shadow
  method is removed.
  Before the animation it waits (with the UI hidden and GNOME's input-blocking
  cover pane up) until every enabled extension is active and
  `St.ThemeContext` has not changed for 300 ms, at most 5 s. Otherwise the
  animation competes with the other extensions being imported and enabled on
  the main loop and stutters. While starting up, the pointer is warped to the
  centre of the primary monitor.
- **Overview startup animation running:** the overview is hidden right away;
  `Overview.runStartupAnimation()` handles being hidden meanwhile.
- **Startup already complete, overview shown:** the overview is hidden right
  away.

Only the first construction within 30 seconds after the module was loaded
counts as the login. Switching the tweak on later, re-enabling the extension or
unlocking the screen never closes an overview you opened yourself. The journal
shows which path was taken (`[panel-tweaks] startup: …`).

### Login command

`startupCommand.js` uses the same rule: only the first construction within 30
seconds after the module was loaded counts as the login. The module is loaded
once per shell process, so unlocking the screen, which sets the tweaks up
again, never runs the command a second time. If the startup is still running,
the command waits for `startup-complete`; otherwise it runs right away. It is
started with `Util.spawn(['/bin/sh', '-c', command])`.

## Development

Test in a nested GNOME Shell session (GNOME 49+):

```sh
dbus-run-session gnome-shell --devkit --wayland
```

On GNOME 46 – 48 use `dbus-run-session -- gnome-shell --nested --wayland` instead.

Watch the logs:

```sh
journalctl -f -o cat /usr/bin/gnome-shell
```

After changing the schema, recompile it with `glib-compile-schemas schemas/`.

## License and credits

Panel Tweaks is free software, licensed under the
[GNU General Public License, version 3 or later](LICENSE)
(`GPL-3.0-or-later`).

It builds on the work of others:

- **Window title** is based on
  [Window title is back](https://github.com/fthx/window-title-is-back) by fthx.
- **Transparent top bar** is a modified version of
  [Transparent Top Bar](https://github.com/zhanghai/gnome-shell-extension-transparent-top-bar)
  by Hai Zhang (GPL-2.0-or-later).
- **Workspace scroll** follows the idea of
  [Panel Workspace Scroll](https://github.com/PolyMeilex/gnome-shell-extension-panel-workspace-scroll)
  by PolyMeilex.
