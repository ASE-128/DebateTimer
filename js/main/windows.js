const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const { log } = require('./export');

const projectRoot = path.join(__dirname, '..', '..');

let editorWindow;
let timerWindow;

function calculateWindowGeometry() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primaryDisplay.workAreaSize;
  const margin = 0.9;
  const width = Math.round(screenW * margin);
  const height = Math.round(screenH * margin);
  return { width, height };
}

function createEditorWindow() {
  log('info', '创建编辑窗口');
  const { width, height } = calculateWindowGeometry();

  editorWindow = new BrowserWindow({
    width,
    height,
    webPreferences: {
      preload: path.join(projectRoot, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  editorWindow.on('closed', () => {
    editorWindow = null;
    if (timerWindow && !timerWindow.isDestroyed()) {
      timerWindow.close();
    }
    app.quit();
  });
  editorWindow.loadFile(path.join(projectRoot, 'editor.html'));
}

function createTimerWindow() {
  log('info', '创建计时窗口');
  const { width, height } = calculateWindowGeometry();

  timerWindow = new BrowserWindow({
    width,
    height,
    // 计时窗用于比赛投屏/外接大屏，打开即原生全屏，16:9 舞台在 16:9 屏上
    // 精确铺满；现场仍可用应用内「全屏 F」按钮退回窗口模式（黑边居中）。
    fullscreen: true,
    autoHideMenuBar: true,
    // 画布模式按 contain 缩放时舞台外可能存在黑边，窗口底色保持黑色，
    // 同时消除页面 CSS 加载前的白屏闪烁。
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(projectRoot, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  timerWindow.on('closed', () => {
    timerWindow = null;
    if (editorWindow && !editorWindow.isDestroyed()) {
      editorWindow.close();
    }
    app.quit();
  });
  timerWindow.loadFile(path.join(projectRoot, 'timer.html'));
}

function refreshTimerWindow() {
  if (!timerWindow || timerWindow.isDestroyed()) {
    createTimerWindow();
    return;
  }

  timerWindow.reload();
  timerWindow.show();
  timerWindow.focus();
}

function getEditorWindow() {
  return editorWindow;
}

function getTimerWindow() {
  return timerWindow;
}

module.exports = {
  createEditorWindow,
  createTimerWindow,
  refreshTimerWindow,
  getEditorWindow,
  getTimerWindow
};
