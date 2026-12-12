const { app, BrowserWindow, WebContentsView, ipcMain, shell } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200, height: 800, minWidth: 480, minHeight: 360,
    backgroundColor: '#000000', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const views = {};
  const loaded = {};
  let activeTarget = 'media';
  let visible = false;
  let lastBounds = { x: 0, y: 0, width: 0, height: 0 };

  function getView(target) {
    if (views[target]) return views[target];
    const v = new WebContentsView();
    v.setBackgroundColor('#000000');
    v.webContents.setWindowOpenHandler(({ url }) => {
      v.webContents.loadURL(url);
      return { action: 'deny' };
    });
    const notify = () => {
      const title = JSON.stringify(v.webContents.getTitle() || '');
      const url = JSON.stringify(v.webContents.getURL() || '');
      const src = JSON.stringify(target);
      win.webContents.executeJavaScript(`window.onMediaNavStateChanged && window.onMediaNavStateChanged(${title}, ${url}, ${src})`).catch(() => {});
    };
    v.webContents.on('did-navigate', notify);
    v.webContents.on('did-navigate-in-page', notify);
    v.webContents.on('page-title-updated', notify);
    views[target] = v;
    return v;
  }

  function syncViews() {
    for (const [key, v] of Object.entries(views)) {
      if (visible && key === activeTarget && lastBounds.width > 10 && lastBounds.height > 10) {
        if (!win.contentView.children.includes(v)) win.contentView.addChildView(v);
        v.setBounds(lastBounds);
      } else if (win.contentView.children.includes(v)) {
        win.contentView.removeChildView(v);
      }
    }
  }

  ipcMain.on('media-nav', (_e, msg) => {
    if (!msg || !msg.action) return;
    const target = msg.target || activeTarget;
    if (msg.action === 'updateFrame') {
      visible = !!msg.visible;
      if (msg.target) activeTarget = msg.target;
      if (msg.bounds) lastBounds = msg.bounds;
      if (visible && !loaded[activeTarget]) {
        loaded[activeTarget] = true;
        getView(activeTarget).webContents.loadURL(activeTarget === 'browser' ? 'https://www.google.com' : 'https://www.youtube.com');
      }
      syncViews();
    } else if (msg.action === 'switchTarget') {
      activeTarget = target;
      if (!loaded[activeTarget]) {
        loaded[activeTarget] = true;
        getView(activeTarget).webContents.loadURL(activeTarget === 'browser' ? 'https://www.google.com' : 'https://www.youtube.com');
      }
      syncViews();
    } else if (msg.action === 'load' && msg.url) {
      loaded[target] = true;
      getView(target).webContents.loadURL(msg.url);
    } else if (msg.action === 'back' && views[target]?.webContents.canGoBack()) {
      views[target].webContents.goBack();
    } else if (msg.action === 'forward' && views[target]?.webContents.canGoForward()) {
      views[target].webContents.goForward();
    } else if (msg.action === 'reload' && views[target]) {
      views[target].webContents.reload();
    } else if (msg.action === 'pause' && views.media) {
      views.media.webContents.executeJavaScript("document.querySelectorAll('video,audio').forEach(e=>e.pause())").catch(() => {});
    } else if (msg.action === 'closeMedia' && views.media) {
      views.media.webContents.loadURL('about:blank');
      loaded.media = false;
    }
  });

  win.loadFile(path.join(__dirname, '..', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
