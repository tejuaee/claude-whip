const { app, BrowserWindow, screen, ipcMain, Tray, Menu, nativeImage, globalShortcut, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const state = require('./shared/state');
const advisor = require('./shared/advisor');
const detect = require('./detect');

const SHORTCUT = 'Control+Alt+W';
const IS_MAC = process.platform === 'darwin';
const IS_LINUX = process.platform === 'linux';

// Linux: transparent windows need this (and a compositor, which every modern desktop has).
if (IS_LINUX) app.commandLine.appendSwitch('enable-transparent-visuals');

let win = null;
let panel = null;
let panelHiddenAt = 0;
let tray = null;
let trayIcons = null;
let trayHurtTimer = null;
let trayMenu = null;

// macOS gets a tintable template icon; Windows and Linux get a colored one.
function loadTrayIcon(name) {
  const file = IS_MAC ? `${name}Template.png` : `${name}.png`;
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', file));
  if (IS_MAC) img.setTemplateImage(true);
  return img;
}

// Menu bar mini Claude winces for a moment on every hit.
function flashTrayHurt() {
  if (!tray) return;
  tray.setImage(trayIcons.hurt);
  clearTimeout(trayHurtTimer);
  trayHurtTimer = setTimeout(() => tray && tray.setImage(trayIcons.normal), 700);
}
let settings = state.read();
let detected = { desktop: false, cli: false, web: false, browsers: [] };

if (!app.requestSingleInstanceLock()) app.quit();

const isVisible = () => settings.alwaysShow || detected.desktop || detected.cli || detected.web;

function push() {
  const now = Date.now();
  const payload = {
    ...settings,
    visible: isVisible(),
    detected,
    levelNow: state.decayedLevel(settings, now),
    levelAt: now,
    halfLife: state.HALF_LIFE_MS,
    platform: process.platform,
  };
  for (const w of [win, panel]) if (w && !w.isDestroyed()) w.webContents.send('settings', payload);
}

function save(patch) {
  if ('advisor' in patch) {
    try {
      patch = { ...patch, advisorOwned: advisor.setAdvisor(patch.advisor, settings.advisorOwned) };
    } catch {
      if (patch.advisor) patch = { ...patch, advisor: false }; // settings.json unreadable: don't pretend it's on
    }
  }
  settings = state.update((s) => ({ ...s, ...patch }));
  if (IS_LINUX && tray && trayMenu) tray.setContextMenu(trayMenu()); // keep the checkbox in sync
  push();
}

function fitToDisplay() {
  if (!win) return;
  win.setBounds(screen.getPrimaryDisplay().workArea);
}

function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    ...wa,
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}), // floats over full-screen apps too
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    focusable: false,
    skipTaskbar: true,
    fullscreenable: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true }); // click-through except over mini Claude
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', push);
  if (process.env.WHIP_SNAPSHOT) snapshotAndQuit(process.env.WHIP_SNAPSHOT, process.env.WHIP_SNAPSHOT_JS);
  if (process.env.WHIP_DEBUG) {
    win.webContents.on('console-message', (e) => console.log(`[renderer] ${e.message}`));
    win.webContents.on('render-process-gone', (_e, d) => console.log('[renderer gone]', d.reason));
  }
}

// Debug: render mini Claude's corner of the overlay to a PNG, then quit.
function snapshotAndQuit(file, js) {
  win.webContents.once('did-finish-load', async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(2500);
    if (js) { await win.webContents.executeJavaScript(js); await wait(120); }
    const rect = await win.webContents.executeJavaScript('window.__whipDebug.rect()');
    const img = await win.webContents.capturePage(rect);
    fs.writeFileSync(file, img.toPNG());
    app.quit();
  });
}

// The overlay is click-through, so the cursor is tracked globally from here.
function startCursorPolling() {
  setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    win.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y, t: Date.now() });
  }, 1000 / 60);
}

let browserTick = 0;
async function detectLoop() {
  try {
    const procs = await detect.processes();
    let web = detected.web;
    if (!settings.browserDetect) web = false;
    else if (browserTick++ % 2 === 0) web = procs.browsers.length ? await detect.claudeTabOpen(procs.browsers) : false;
    const next = { desktop: procs.desktop, cli: procs.cli, web, browsers: procs.browsers };
    const changed = ['desktop', 'cli', 'web'].some((k) => next[k] !== detected[k]);
    detected = next;
    if (changed) push();
  } catch {
    /* keep going */
  }
  setTimeout(detectLoop, 3000);
}

// ---------- control panel (Control Center-style popover under the menu bar icon) ----------
function createPanel() {
  panel = new BrowserWindow({
    width: 300,
    height: 420,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    // macOS: frosted popover. Elsewhere: a plain solid panel that follows the system theme.
    ...(IS_MAC
      ? { vibrancy: 'popover', visualEffectState: 'active', backgroundColor: '#00000000' }
      : { backgroundColor: nativeTheme.shouldUseDarkColors ? '#2a2a2c' : '#ececec' }),
    webPreferences: {
      preload: path.join(__dirname, 'preload-panel.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  panel.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  panel.loadFile(path.join(__dirname, 'panel', 'index.html'));
  panel.webContents.on('did-finish-load', push);
  if (process.env.WHIP_PANEL_SNAPSHOT) {
    panel.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 800));
      panel.setPosition(200, 200); panel.show();
      await panel.webContents.executeJavaScript("document.body.style.background = matchMedia('(prefers-color-scheme: dark)').matches ? '#2a2a2c' : '#ececec'");
      await new Promise((r) => setTimeout(r, 400));
      fs.writeFileSync(process.env.WHIP_PANEL_SNAPSHOT, (await panel.webContents.capturePage()).toPNG());
      app.quit();
    });
  }
  if (!IS_MAC) nativeTheme.on('updated', () => panel.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#2a2a2c' : '#ececec'));
  panel.on('blur', () => {
    panel.hide();
    panelHiddenAt = Date.now();
  });
}

function togglePanel() {
  if (!panel) return;
  if (panel.isVisible()) return panel.hide();
  if (Date.now() - panelHiddenAt < 250) return; // this click is what closed it
  const pb = panel.getBounds();
  let tb = tray.getBounds();
  // Some Linux trays don't report where the icon is: open next to the cursor instead.
  if (!tb.width || !tb.height) {
    const c = screen.getCursorScreenPoint();
    tb = { x: c.x, y: c.y, width: 1, height: 1 };
  }
  const wa = screen.getDisplayNearestPoint({ x: tb.x, y: tb.y }).workArea;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const x = clamp(Math.round(tb.x + tb.width / 2 - pb.width / 2), wa.x + 8, wa.x + wa.width - pb.width - 8);
  // Menu bar / top panel: drop down. Taskbar at the bottom (Windows): pop up above it.
  const below = tb.y + tb.height / 2 < wa.y + wa.height / 2;
  const y = below ? tb.y + tb.height + 4 : tb.y - pb.height - 4;
  panel.setPosition(x, clamp(Math.round(y), wa.y + 4, wa.y + wa.height - pb.height - 4));
  push();
  panel.show();
  panel.focus();
}

const PANEL_KEYS = {
  armed: 'boolean', sound: 'boolean', motivation: 'boolean', advisor: 'boolean',
  alwaysShow: 'boolean', browserDetect: 'boolean', sensitivity: 'number',
};
ipcMain.on('panel-set', (_e, patch) => {
  const clean = {};
  for (const [k, v] of Object.entries(patch || {})) {
    if (PANEL_KEYS[k] !== typeof v) continue;
    clean[k] = k === 'sensitivity' ? Math.max(1, Math.min(5, Math.round(v))) : v;
  }
  if (Object.keys(clean).length) save(clean);
});
ipcMain.on('panel-action', (_e, name) => {
  if (name === 'calm') save(state.calmDown(settings));
  else if (name === 'resetPos') save({ pos: null });
  else if (name === 'quit') app.quit();
});
ipcMain.on('panel-resize', (_e, h) => {
  if (panel && Number.isFinite(h)) panel.setSize(300, Math.max(200, Math.min(700, Math.ceil(h))));
});

ipcMain.on('set-capture', (_e, on) => {
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(!on, { forward: true });
});
ipcMain.on('whip-hit', (_e, info) => {
  const strength = Math.max(0.1, Math.min(2, Number(info && info.strength) || 1));
  settings = state.update((s) => state.recordHit(s, Date.now(), strength));
  flashTrayHurt();
  push();
});
ipcMain.on('save-pos', (_e, pos) => {
  if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) save({ pos: { x: pos.x, y: pos.y } });
});

app.whenReady().then(() => {
  if (app.dock) app.dock.hide();
  createWindow();
  trayIcons = { normal: loadTrayIcon('tray'), hurt: loadTrayIcon('trayHurt') };
  tray = new Tray(trayIcons.normal);
  tray.setToolTip('Claude Whip');
  createPanel();
  trayMenu = () => Menu.buildFromTemplate([
    { label: 'Open Claude Whip', click: togglePanel },
    { label: 'Whip in hand', type: 'checkbox', checked: settings.armed, click: (i) => save({ armed: i.checked }) },
    { type: 'separator' },
    { label: 'Quit', role: 'quit' },
  ]);
  tray.on('click', togglePanel);
  tray.on('right-click', () => tray.popUpContextMenu(trayMenu()));
  // Many Linux desktops (AppIndicator) never send tray clicks, only show a menu.
  if (IS_LINUX) tray.setContextMenu(trayMenu());
  globalShortcut.register(SHORTCUT, () => save({ armed: !settings.armed }));
  screen.on('display-metrics-changed', fitToDisplay);
  screen.on('display-added', fitToDisplay);
  screen.on('display-removed', fitToDisplay);
  startCursorPolling();
  detectLoop();
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {});
