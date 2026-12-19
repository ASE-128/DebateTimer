/* global showToast:readonly */

function log(level, message) {
  if (window.electronAPI?.log) {
    window.electronAPI.log(level, message);
  }
}

const fonts = ['system-ui', 'SimSun', 'Microsoft YaHei', 'KaiTi', 'Segoe UI', 'Inter', 'Noto Sans SC'];
let systemFonts = [];
const DEFAULT_DISPLAY_SETTINGS = {
  aspectRatio: window.DebateTimerDisplay.DEFAULT_ASPECT_RATIO,
  previewZoom: 0
};
const SIDE_LABEL_DEFAULTS = {
  affirmative: '正方发言中',
  negative: '反方发言中',
  neutral: '中立计时中'
};
const SIDE_LABEL_LAYOUT_KEYS = {
  affirmative: 'affirmativeSideLabel',
  negative: 'negativeSideLabel',
  neutral: 'neutralSideLabel'
};
const PERSISTED_TEXT_LAYOUT_KEYS = new Set([
  'watermark',
  'affirmativeLabel',
  'negativeLabel',
  'affirmativeSideLabel',
  'negativeSideLabel',
  'neutralSideLabel'
]);

function normalizeJudgeList(value) {
  const list = Array.isArray(value) ? value : [];
  return [0, 1, 2].map((index) => (typeof list[index] === 'string' ? list[index] : String(list[index] ?? '')));
}

const JUDGE_PLACEHOLDER_TEXT = '评委：张三\u3000李四\u3000王五';

let currentConfig = null;
let editingElement = null;
let editingLayoutKey = null;
let isBackgroundEditMode = false;
let isResizingStatusBar = false;
let statusBarStartHeight = 0;
let resizeStartY = 0;

// 预览区缩放与环节切换状态
let previewScale = 1;
let timerBaseSize = window.DebateTimerDisplay.getDesignSize(DEFAULT_DISPLAY_SETTINGS.aspectRatio);
let currentPreviewSegmentIndex = 0;

// 高频 DOM 引用缓存，避免在 renderSegments / renderSegmentNav 等热路径中反复查询
const dom = {};

function cacheDom() {
  dom.editorPreviewWrapper = document.getElementById('editorPreviewWrapper');
  dom.timerPreview = document.getElementById('timerPreview');
  dom.previewSegmentName = document.getElementById('previewSegmentName');
  dom.previewTimerDisplay = document.getElementById('previewTimerDisplay');
  dom.previewSingleTimer = document.getElementById('previewSingleTimer');
  dom.previewDualTimer = document.getElementById('previewDualTimer');
  dom.previewSideLabel = document.getElementById('previewSideLabel');
  dom.previewAffirmativeTime = document.getElementById('previewAffirmativeTime');
  dom.previewNegativeTime = document.getElementById('previewNegativeTime');
  dom.previewTimerProgressBar = document.getElementById('previewTimerProgressBar');
  dom.previewEventName = document.getElementById('previewEventName');
  dom.previewAffirmativeTeamName = document.getElementById('previewAffirmativeTeamName');
  dom.previewNegativeTeamName = document.getElementById('previewNegativeTeamName');
  dom.previewAffirmativeLogo = document.getElementById('previewAffirmativeLogo');
  dom.previewNegativeLogo = document.getElementById('previewNegativeLogo');
  dom.previewAffirmativeTopic = document.getElementById('previewAffirmativeTopic');
  dom.previewNegativeTopic = document.getElementById('previewNegativeTopic');
  dom.previewWatermark = document.getElementById('previewWatermark');
  dom.previewJudgeBar = document.getElementById('previewJudgeBar');
  dom.previewAffirmativeLabel = document.getElementById('previewAffirmativeLabel');
  dom.previewNegativeLabel = document.getElementById('previewNegativeLabel');
  dom.previewTopBand = document.getElementById('previewTopBand');
  dom.previewSegmentSelect = document.getElementById('previewSegmentSelect');
  dom.previewAspectRatioSelect = document.getElementById('previewAspectRatioSelect');
  dom.previewZoomSelect = document.getElementById('previewZoomSelect');
  dom.segmentsRoot = document.getElementById('segments');
  dom.segmentNav = document.getElementById('segmentNav');
  dom.textEditToolbar = document.getElementById('textEditToolbar');
  dom.timerFontToolbar = document.getElementById('timerFontToolbar');
  dom.timerFontToolbarClose = document.getElementById('timerFontToolbarClose');
  dom.timerFontFamilySelect = document.getElementById('timerFontFamilySelect');
  dom.timerFontWeightSelect = document.getElementById('timerFontWeightSelect');
  dom.statusBarToolbar = document.getElementById('statusBarToolbar');
  dom.backgroundToolbar = document.getElementById('backgroundToolbar');
  dom.topBandResizeHandle = document.getElementById('topBandResizeHandle');
  dom.editBackgroundBtn = document.getElementById('editBackgroundBtn');
  dom.saveBtn = document.getElementById('saveBtn');
  dom.importConfigBtn = document.getElementById('importConfigBtn');
  dom.exportConfigBtn = document.getElementById('exportConfigBtn');
  dom.exportTimerBtn = document.getElementById('exportTimerBtn');
  dom.openTimerBtn = document.getElementById('openTimerBtn');
  dom.addNoneBtn = document.getElementById('addNoneBtn');
  dom.addSpeechBtn = document.getElementById('addSpeechBtn');
  dom.addQuestionBtn = document.getElementById('addQuestionBtn');
  dom.addNeutralBtn = document.getElementById('addNeutralBtn');
  dom.addDebateBtn = document.getElementById('addDebateBtn');
  dom.addFreeDebateBtn = document.getElementById('addFreeDebateBtn');
  dom.migrationNotification = document.getElementById('migrationNotification');
  dom.migrationBackupPath = document.getElementById('migrationBackupPath');
  dom.migrationCloseBtn = document.getElementById('migrationCloseBtn');
  dom.schedulePanel = document.getElementById('panel-schedule');
  dom.scheduleList = document.getElementById('scheduleList');
  dom.addScheduleItemBtn = document.getElementById('addScheduleItemBtn');
  dom.showJudgesToggle = document.getElementById('showJudgesToggle');
  dom.globalJudgeInputs = [1, 2, 3].map((index) => document.getElementById(`globalJudge${index}`));
  dom.exportProgressOverlay = document.getElementById('exportProgressOverlay');
  dom.exportProgressBar = document.getElementById('exportProgressBar');
  dom.exportProgressText = document.getElementById('exportProgressText');
  dom.aboutOverlay = document.getElementById('aboutOverlay');
  dom.aboutVersion = document.getElementById('aboutVersion');
  dom.aboutCloseBtn = document.getElementById('aboutCloseBtn');
  dom.aboutBtn = document.getElementById('aboutBtn');
  dom.loadTemplateBtn = document.getElementById('loadTemplateBtn');
  dom.saveTemplateBtn = document.getElementById('saveTemplateBtn');
  dom.templateModal = document.getElementById('templateModal');
  dom.templateModalClose = document.getElementById('templateModalClose');
  dom.templateList = document.getElementById('templateList');
  dom.updateNotification = document.getElementById('updateNotification');
  dom.updateVersion = document.getElementById('updateVersion');
  dom.updateChangelog = document.getElementById('updateChangelog');
  dom.updateDownloadBtn = document.getElementById('updateDownloadBtn');
  dom.updateRestartBtn = document.getElementById('updateRestartBtn');
  dom.updateLaterBtn = document.getElementById('updateLaterBtn');
  dom.updateSkipBtn = document.getElementById('updateSkipBtn');
  dom.updateErrorText = document.getElementById('updateErrorText');
  dom.toolbarTextContent = document.getElementById('toolbarTextContent');
  dom.toolbarTextContentLabel = document.getElementById('toolbarTextContentLabel');
  dom.toolbarFontFamily = document.getElementById('toolbarFontFamily');
  dom.toolbarFontWeight = document.getElementById('toolbarFontWeight');
  dom.refreshSystemFontsBtn = document.getElementById('refreshSystemFontsBtn');
  dom.embeddedFontFiles = document.getElementById('embeddedFontFiles');
  dom.toolbarFontSize = document.getElementById('toolbarFontSize');
  dom.toolbarTextColor = document.getElementById('toolbarTextColor');
  dom.toolbarStatusBarColor = document.getElementById('toolbarStatusBarColor');
  dom.toolbarStatusBarOpacity = document.getElementById('toolbarStatusBarOpacity');
  dom.toolbarStatusBarColor2 = document.getElementById('toolbarStatusBarColor2');
  dom.toolbarStatusBarGradient = document.getElementById('toolbarStatusBarGradient');
  dom.toolbarBgType = document.getElementById('toolbarBgType');
  dom.toolbarBgColor = document.getElementById('toolbarBgColor');
  dom.toolbarBgGradientStart = document.getElementById('toolbarBgGradientStart');
  dom.toolbarBgGradientEnd = document.getElementById('toolbarBgGradientEnd');
  dom.toolbarBgGradientAngle = document.getElementById('toolbarBgGradientAngle');
  dom.toolbarBgImageOpacity = document.getElementById('toolbarBgImageOpacity');
  dom.toolbarBgImageScaleX = document.getElementById('toolbarBgImageScaleX');
  dom.toolbarBgImageScaleY = document.getElementById('toolbarBgImageScaleY');
  dom.toolbarBgImageOffsetX = document.getElementById('toolbarBgImageOffsetX');
  dom.toolbarBgImageOffsetY = document.getElementById('toolbarBgImageOffsetY');
  dom.toolbarBgImage = document.getElementById('toolbarBgImage');
  dom.bgColorPanel = document.getElementById('bgColorPanel');
  dom.bgGradientPanel = document.getElementById('bgGradientPanel');
  dom.bgImagePanel = document.getElementById('bgImagePanel');
  dom.textToolbarClose = document.getElementById('textToolbarClose');
  dom.statusBarToolbarClose = document.getElementById('statusBarToolbarClose');
  dom.bgToolbarClose = document.getElementById('bgToolbarClose');
  dom.previewCustomFontFace = document.getElementById('preview-custom-font-face');
  dom.themeSwitcher = document.getElementById('themeSwitcher');
  dom.themePresetBtn = document.getElementById('themePresetBtn');
  dom.themePresetLabel = document.getElementById('themePresetLabel');
  dom.themeDropdown = document.getElementById('themeDropdown');
  dom.themeColorModeBtn = document.getElementById('themeColorModeBtn');
  dom.themeColorModeLabel = document.getElementById('themeColorModeLabel');
}

function renderFonts() {
  const selects = document.querySelectorAll('#toolbarFontFamily, #fontFamily');
  selects.forEach((select) => {
    if (!select) return;
    const currentVal = select.value;
    select.innerHTML = '';
    const embeddedFonts = (currentConfig?.theme?.embeddedFonts || []).filter(
      (font) => font && typeof font.family === 'string'
    );
    const availableFonts = [...new Set([...fonts, ...systemFonts, ...embeddedFonts.map((font) => font.family)])];
    if (currentVal && !availableFonts.includes(currentVal)) availableFonts.push(currentVal);
    availableFonts.sort((a, b) => {
      const aIndex = fonts.indexOf(a);
      const bIndex = fonts.indexOf(b);
      return (aIndex < 0 ? fonts.length : aIndex) - (bIndex < 0 ? fonts.length : bIndex) || a.localeCompare(b);
    });
    availableFonts.forEach((font) => {
      const option = document.createElement('option');
      option.value = font;
      option.textContent = font;
      select.appendChild(option);
    });
    if (currentVal) select.value = currentVal;
  });

  const timerFontSelect = dom.timerFontFamilySelect;
  if (timerFontSelect) {
    const embeddedFonts = (currentConfig?.theme?.embeddedFonts || []).filter(
      (font) => font && typeof font.family === 'string'
    );
    const availableFonts = [...new Set([...fonts, ...systemFonts, ...embeddedFonts.map((font) => font.family)])];
    const prevValue = timerFontSelect.value;
    timerFontSelect.innerHTML = '';
    const defaultOption = document.createElement('option');
    defaultOption.value = '';
    defaultOption.textContent = '默认（随预设）';
    timerFontSelect.appendChild(defaultOption);
    availableFonts.forEach((font) => {
      const option = document.createElement('option');
      option.value = font;
      option.textContent = font;
      timerFontSelect.appendChild(option);
    });
    if (prevValue && !availableFonts.includes(prevValue)) {
      const option = document.createElement('option');
      option.value = prevValue;
      option.textContent = prevValue;
      timerFontSelect.appendChild(option);
    }
    if (prevValue) timerFontSelect.value = prevValue;
  }
}

async function loadSystemFonts(userInitiated = false) {
  try {
    if (window.electronAPI?.isDesktopApp && window.electronAPI.getSystemFonts) {
      systemFonts = await window.electronAPI.getSystemFonts();
    } else if (userInitiated && typeof window.queryLocalFonts === 'function') {
      const localFonts = await window.queryLocalFonts();
      systemFonts = [...new Set(localFonts.map((font) => String(font.family || '').trim()).filter(Boolean))];
    } else if (userInitiated) {
      showToast('当前浏览器不支持读取本机字体，请使用桌面版编辑器', 'warning');
      return;
    } else {
      return;
    }
    renderFonts();
    showToast(`已读取 ${systemFonts.length} 种本机字体`, 'info');
  } catch (error) {
    log('error', `读取本机字体失败: ${error.message}`);
    showToast(`读取本机字体失败：${error.message}`, 'error');
  }
}

function readEmbeddedFont(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  const mimeType = { ttf: 'font/ttf', otf: 'font/otf', woff2: 'font/woff2' }[extension];
  if (!mimeType) throw new Error(`不支持的字体格式: ${file.name}`);
  const family = file.name
    .replace(/\.(ttf|otf|woff2)$/i, '')
    .replace(/[^\p{L}\p{N}_ -]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!family) throw new Error(`无法从文件名生成字体名称: ${file.name}`);

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`读取字体文件失败: ${file.name}`));
    reader.onload = () => {
      const result = String(reader.result || '');
      const separator = result.indexOf(',');
      if (separator < 0) {
        reject(new Error(`字体文件编码失败: ${file.name}`));
        return;
      }
      resolve({ family, data: `data:${mimeType};base64,${result.slice(separator + 1)}` });
    };
    reader.readAsDataURL(file);
  });
}

function defaultLayout() {
  return {
    affirmativeTeamName: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' },
    negativeTeamName: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' },
    affirmativeTopic: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' },
    negativeTopic: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' },
    affirmativeLabel: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '', text: '正方' },
    negativeLabel: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '', text: '反方' },
    eventName: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' },
    segmentName: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' },
    sideLabel: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' },
    affirmativeSideLabel: {
      x: 0,
      y: 0,
      fontSize: 0,
      fontFamily: '',
      color: '',
      text: SIDE_LABEL_DEFAULTS.affirmative
    },
    negativeSideLabel: {
      x: 0,
      y: 0,
      fontSize: 0,
      fontFamily: '',
      color: '',
      text: SIDE_LABEL_DEFAULTS.negative
    },
    neutralSideLabel: {
      x: 0,
      y: 0,
      fontSize: 0,
      fontFamily: '',
      color: '',
      text: SIDE_LABEL_DEFAULTS.neutral
    },
    watermark: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '', text: '辩论计时器' },
    judges: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' }
  };
}

function defaultStatusBar() {
  return {
    height: 80,
    background: 'linear-gradient(90deg, rgba(224, 71, 61, 0.22) 0%, rgba(63, 127, 224, 0.22) 100%)',
    color: ''
  };
}

function defaultBackgroundImageSettings() {
  return {
    opacity: 1,
    scaleX: 100,
    scaleY: 100,
    offsetX: 0,
    offsetY: 0
  };
}

function defaultBackgroundGradient() {
  return { start: '#11141b', end: '#07080b', angle: 135 };
}

function getSymmetricKey(key) {
  const map = {
    affirmativeTeamName: 'negativeTeamName',
    negativeTeamName: 'affirmativeTeamName',
    affirmativeTopic: 'negativeTopic',
    negativeTopic: 'affirmativeTopic',
    affirmativeLabel: 'negativeLabel',
    negativeLabel: 'affirmativeLabel'
  };
  return map[key] || null;
}

function getSideLabelLayoutKey(side = 'affirmative') {
  return SIDE_LABEL_LAYOUT_KEYS[side] || SIDE_LABEL_LAYOUT_KEYS.affirmative;
}

function ensureSideLabelLayouts(layout) {
  if (!layout || typeof layout !== 'object') return;
  const sharedSettings = layout.sideLabel || {};
  Object.entries(SIDE_LABEL_LAYOUT_KEYS).forEach(([side, key]) => {
    layout[key] = {
      ...sharedSettings,
      ...(layout[key] || {}),
      text: typeof layout[key]?.text === 'string' ? layout[key].text : SIDE_LABEL_DEFAULTS[side]
    };
  });
}

function applyElementLayoutSettings(el, settings = {}) {
  if (!el) return;
  if (settings.x !== undefined && settings.x !== 0) {
    el.style.transform = `translate(${settings.x}px, ${settings.y || 0}px)`;
  } else if (settings.y !== undefined && settings.y !== 0) {
    el.style.transform = `translate(0px, ${settings.y}px)`;
  } else {
    el.style.transform = '';
  }
  if (settings.fontSize && settings.fontSize > 0) {
    el.style.fontSize = `${settings.fontSize}px`;
  } else {
    el.style.fontSize = '';
  }
  if (settings.fontFamily) {
    el.style.fontFamily = settings.fontFamily;
  } else {
    el.style.fontFamily = '';
  }
  if (settings.fontWeight && Number(settings.fontWeight) > 0) {
    el.style.fontWeight = String(settings.fontWeight);
  } else {
    el.style.fontWeight = '';
  }
  if (settings.color) {
    el.style.color = settings.color;
  } else {
    el.style.color = '';
  }
}

function applyTimerFontToPreview(tokens = {}) {
  const preview = dom.timerPreview;
  if (!preview) return;
  if (tokens.timerFontFamily) {
    preview.style.setProperty('--font-timer', tokens.timerFontFamily);
  } else {
    preview.style.removeProperty('--font-timer');
  }
  if (tokens.timerFontWeight && Number(tokens.timerFontWeight) > 0) {
    preview.style.setProperty('--font-timer-weight', String(tokens.timerFontWeight));
  } else {
    preview.style.removeProperty('--font-timer-weight');
  }
}

function applyLayoutToPreview(layout = {}) {
  const preview = dom.timerPreview;
  if (!preview) return;
  const elements = preview.querySelectorAll('[data-layout-key]');
  elements.forEach((el) => {
    const key = el.getAttribute('data-layout-key');
    const settings = layout[key] || {};
    applyElementLayoutSettings(el, settings);
  });
}

function applyStatusBarToPreview(statusBar = {}) {
  const topBand = dom.previewTopBand;
  if (!topBand) return;
  if (statusBar.height && statusBar.height > 0) {
    topBand.style.height = '';
    topBand.style.minHeight = `${statusBar.height}px`;
  }
  if (statusBar.background) {
    topBand.style.background = statusBar.background;
  }
  if (statusBar.color) {
    topBand.style.color = statusBar.color;
  }
}

function applyBackgroundToPreview(theme = {}) {
  const preview = dom.timerPreview;
  if (!preview) return;
  const bgLayer = preview.querySelector('.bg-layer');
  const bgType = theme.backgroundType || 'color';
  const bgImageSettings = theme.backgroundImageSettings || defaultBackgroundImageSettings();

  // 将背景设置在 timerPreview 上（最外层 .timer-shell），并确保子元素透明
  preview.style.background = 'transparent';
  preview.style.opacity = 1;

  if (bgType === 'image' && theme.backgroundImage && bgLayer) {
    bgLayer.style.backgroundImage = `url(${theme.backgroundImage})`;
    bgLayer.style.backgroundSize = `${bgImageSettings.scaleX || 100}% ${bgImageSettings.scaleY || 100}%`;
    bgLayer.style.backgroundPosition = `calc(50% + ${bgImageSettings.offsetX || 0}%) calc(50% + ${bgImageSettings.offsetY || 0}%)`;
    bgLayer.style.backgroundRepeat = 'no-repeat';
    bgLayer.style.backgroundColor = theme.backgroundColor || '#07080b';
    bgLayer.style.opacity = bgImageSettings.opacity !== undefined ? bgImageSettings.opacity : 1;
  } else if (bgType === 'gradient' && theme.backgroundGradient && bgLayer) {
    const grad = theme.backgroundGradient;
    bgLayer.style.backgroundImage = `linear-gradient(${grad.angle}deg, ${grad.start}, ${grad.end})`;
    bgLayer.style.backgroundSize = '';
    bgLayer.style.backgroundPosition = '';
    bgLayer.style.backgroundRepeat = '';
    bgLayer.style.backgroundColor = '';
    bgLayer.style.opacity = 1;
  } else if (bgLayer) {
    bgLayer.style.backgroundImage = '';
    bgLayer.style.background = theme.backgroundColor || '#07080b';
    bgLayer.style.backgroundSize = '';
    bgLayer.style.backgroundPosition = '';
    bgLayer.style.backgroundRepeat = '';
    bgLayer.style.opacity = 1;
  }
}

function applyThemeToPreview(theme = {}) {
  const preview = dom.timerPreview;
  if (!preview) return;

  const preset = theme.preset || 'classic';
  const colorMode = theme.colorMode || 'dark';
  const colors = theme.colors || {};
  const backgroundColor = theme.backgroundColor;
  const statusBar = theme.statusBar;

  const root = preview;

  root.style.setProperty('--accent-affirmative', colors.affirmative || '#e0473d');
  root.style.setProperty('--accent-negative', colors.negative || '#3f7fe0');
  root.style.setProperty('--accent-neutral', colors.neutral || '#f4f1ea');
  root.style.setProperty('--accent-title', colors.title || '#8fb0ff');
  root.style.setProperty('--text-color', colors.text || '#f4f1ea');
  root.style.setProperty('--bg-color', backgroundColor || '#07080b');
  root.style.setProperty('--font-family', theme.fontFamily || 'system-ui');
  root.style.setProperty('--font-scale', theme.fontSizeScale || 1);
  applyTimerFontToPreview(theme.tokens || {});

  // 在预览根上标记当前预设与色彩模式，触发 timer.css 的方向覆盖规则
  root.setAttribute('data-preset-active', preset);
  root.setAttribute('data-color-mode', colorMode);

  applyBackgroundToPreview({ ...theme, backgroundColor });
  applyStatusBarToPreview(statusBar || defaultStatusBar());
  applyLayoutToPreview(currentConfig?.layout || defaultLayout());
  applyCustomFontToPreview(theme);
}

function applyCustomFontToPreview(theme = {}) {
  const preview = dom.timerPreview;
  if (!preview) return;
  const customFontUrl = theme?.customFont;
  const customFontName = theme?.customFontName || 'CustomFont';
  const baseFont = theme?.fontFamily || 'system-ui';

  let style = dom.previewCustomFontFace;
  if (!style) {
    style = document.createElement('style');
    style.id = 'preview-custom-font-face';
    document.head.appendChild(style);
    dom.previewCustomFontFace = style;
  }

  const faces = (Array.isArray(theme.embeddedFonts) ? theme.embeddedFonts : [])
    .filter((font) => font?.family && font?.data)
    .map((font) => `@font-face { font-family: '${font.family}'; src: url('${font.data}'); font-display: block; }`);
  if (customFontUrl) {
    faces.unshift(
      `@font-face { font-family: '${customFontName}'; src: url('${customFontUrl}'); font-display: block; }`
    );
    style.textContent = faces.join('\n');
    preview.style.setProperty('--text-font-family', `'${customFontName}', ${baseFont}`);
  } else {
    style.textContent = faces.join('\n');
    preview.style.setProperty('--text-font-family', baseFont);
  }
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60)
    .toString()
    .padStart(2, '0');
  const s = (total % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function initPreviewScale() {
  const preview = dom.timerPreview;
  const wrapper = dom.editorPreviewWrapper;
  if (!preview || !wrapper) return;

  preview.classList.add('display-canvas-mode');
  preview.style.width = `${timerBaseSize.width}px`;
  preview.style.height = `${timerBaseSize.height}px`;
  preview.style.minHeight = 'auto';
  updatePreviewScale();

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => updatePreviewScale()).observe(wrapper);
  } else {
    window.addEventListener('resize', updatePreviewScale);
  }
}

function applyPreviewDisplaySettings(settings = DEFAULT_DISPLAY_SETTINGS) {
  const aspectRatio = window.DebateTimerDisplay.normalizeAspectRatio(settings.aspectRatio);
  const { width, height } = window.DebateTimerDisplay.getDesignSize(aspectRatio);
  timerBaseSize = { width, height };

  const preview = dom.timerPreview;
  if (!preview) return;
  preview.classList.add('display-canvas-mode');
  preview.style.width = `${width}px`;
  preview.style.height = `${height}px`;
  preview.style.setProperty('--canvas-width', `${width}px`);
  preview.style.setProperty('--canvas-height', `${height}px`);
  if (dom.previewAspectRatioSelect) dom.previewAspectRatioSelect.value = aspectRatio;
  if (dom.previewZoomSelect) dom.previewZoomSelect.value = String(Number(settings.previewZoom) || 0);
  updatePreviewScale();
}

function updatePreviewScale() {
  const wrapper = dom.editorPreviewWrapper;
  const preview = dom.timerPreview;
  if (!wrapper || !preview) return;
  const fitScale = Math.min(wrapper.clientWidth / timerBaseSize.width, wrapper.clientHeight / timerBaseSize.height);
  const zoom = Number(dom.previewZoomSelect?.value ?? currentConfig?.display?.previewZoom ?? 0);
  const scale = zoom > 0 ? zoom / 100 : fitScale;
  previewScale = scale;
  preview.style.setProperty('--preview-scale', scale);
}

function updatePreviewSegmentSelect() {
  const select = dom.previewSegmentSelect;
  if (!select) return;
  const segments = currentConfig?.segments || [];
  select.innerHTML = '';
  segments.forEach((segment, index) => {
    const option = document.createElement('option');
    option.value = index;
    option.textContent = segment.name || `环节 ${index + 1}`;
    select.appendChild(option);
  });
  if (currentPreviewSegmentIndex >= segments.length) {
    currentPreviewSegmentIndex = Math.max(0, segments.length - 1);
  }
  select.value = currentPreviewSegmentIndex;
  updatePreviewForSegment(currentPreviewSegmentIndex);
}

function setSegmentNameAt(index, name, options = {}) {
  const { syncCard = true, syncPreview = true } = options;
  const displayName = name || '未命名环节';
  const segments = currentConfig?.segments;
  if (segments?.[index]) {
    segments[index].name = name;
  }

  if (syncCard) {
    const card = dom.segmentsRoot?.children[index];
    const nameInput = card?.querySelector('[data-field="name"]');
    if (nameInput) nameInput.value = name;
  }

  const option = dom.previewSegmentSelect?.options[index];
  if (option) option.textContent = displayName;

  if (syncPreview && index === currentPreviewSegmentIndex && dom.previewSegmentName) {
    dom.previewSegmentName.textContent = displayName;
  }

  renderSegmentNav();
}

function readSegmentsFromCards() {
  return Array.from(dom.segmentsRoot?.children || []).map((card, index) => ({
    id: index + 1,
    name: card.querySelector('[data-field="name"]')?.value || '',
    type: card.querySelector('[data-field="type"]')?.value || 'none',
    duration: Number(card.querySelector('[data-field="duration"]')?.value || 0),
    side: card.querySelector('[data-field="side"]')?.value || undefined
  }));
}

function syncSegmentCardsToConfig() {
  if (currentConfig) currentConfig.segments = readSegmentsFromCards();
}

function refreshSegmentPreviewState(preferredCard = null) {
  const cards = Array.from(dom.segmentsRoot?.children || []);
  const preferredIndex = preferredCard ? cards.indexOf(preferredCard) : -1;
  if (preferredIndex >= 0) currentPreviewSegmentIndex = preferredIndex;
  currentPreviewSegmentIndex = Math.max(0, Math.min(currentPreviewSegmentIndex, cards.length - 1));

  syncSegmentCardsToConfig();
  updateCardIndices();
  renderSegmentNav();
  updatePreviewSegmentSelect();
}

function updateSegmentCardVisibility(card) {
  if (!card) return;
  const type = card.querySelector('[data-field="type"]')?.value || 'none';
  const durationRow = card.querySelector('.duration-row');
  const sideRow = card.querySelector('.side-row');
  if (durationRow) durationRow.style.display = type === 'none' ? 'none' : '';
  if (sideRow) sideRow.style.display = type === 'none' || type === 'neutral_timer' ? 'none' : '';
}

function isDualSegmentType(type) {
  return type === 'dual_debate';
}

function isNoTimerSegmentType(type) {
  return type === 'none';
}

function getSegmentActiveSide(segment) {
  if (!segment) return 'affirmative';
  if (segment.type === 'neutral_timer') return 'neutral';
  if (segment.side) return segment.side;
  return 'affirmative';
}

function updatePreviewJudgeBar() {
  const judgeBar = dom.previewJudgeBar;
  if (!judgeBar) return;
  const showJudges = currentConfig?.showJudges !== false;
  const text = currentPreviewSegmentIndex === 0 && showJudges ? JUDGE_PLACEHOLDER_TEXT : '';
  judgeBar.textContent = text;
  judgeBar.style.display = text ? '' : 'none';
  if (dom.previewWatermark) {
    dom.previewWatermark.style.display = text ? 'none' : '';
  }
}

function updatePreviewForSegment(index) {
  const segments = currentConfig?.segments || [];
  const segment = segments[index];
  if (!segment) return;
  currentPreviewSegmentIndex = index;

  const previewSegmentName = dom.previewSegmentName;
  const timerDisplay = dom.previewTimerDisplay;
  const singleTimer = dom.previewSingleTimer;
  const dualTimer = dom.previewDualTimer;
  const sideLabel = dom.previewSideLabel;
  const affirmativeTime = dom.previewAffirmativeTime;
  const negativeTime = dom.previewNegativeTime;
  const progressBar = dom.previewTimerProgressBar;

  const isNoTimer = isNoTimerSegmentType(segment.type);
  const isDual = isDualSegmentType(segment.type);
  const activeSide = getSegmentActiveSide(segment);

  if (previewSegmentName) {
    previewSegmentName.textContent = segment.name || '未命名环节';
    previewSegmentName.classList.toggle('segment-name-large', isNoTimer);
    if (isNoTimer) {
      adjustPreviewSegmentNameFontSize();
    } else {
      previewSegmentName.style.fontSize = '';
    }
  }

  if (timerDisplay) {
    timerDisplay.style.display = isNoTimer ? 'none' : '';
  }

  if (singleTimer) {
    singleTimer.style.display = isDual ? 'none' : '';
    singleTimer.textContent = formatDuration(segment.duration);
    singleTimer.classList.remove('affirmative', 'negative', 'neutral');
    if (!isDual) {
      singleTimer.classList.add(activeSide);
    }
  }

  if (dualTimer) {
    dualTimer.style.display = isDual ? 'flex' : 'none';
  }

  if (affirmativeTime) affirmativeTime.textContent = formatDuration(segment.duration);
  if (negativeTime) negativeTime.textContent = formatDuration(segment.duration);

  if (sideLabel) {
    sideLabel.classList.remove('affirmative', 'negative', 'neutral');
    sideLabel.style.display = isNoTimer ? 'none' : '';
    if (!isNoTimer) {
      const sideLabelKey = getSideLabelLayoutKey(activeSide);
      const sideLabelSettings = currentConfig?.layout?.[sideLabelKey] || {};
      sideLabel.classList.add(activeSide);
      sideLabel.setAttribute('data-layout-key', sideLabelKey);
      sideLabel.textContent =
        typeof sideLabelSettings.text === 'string'
          ? sideLabelSettings.text
          : SIDE_LABEL_DEFAULTS[activeSide] || SIDE_LABEL_DEFAULTS.affirmative;
      applyElementLayoutSettings(sideLabel, sideLabelSettings);
    }
  }

  if (progressBar) {
    progressBar.style.width = isNoTimer ? '0%' : '60%';
    progressBar.style.setProperty(
      '--progress-bar-bg',
      activeSide === 'affirmative'
        ? 'var(--accent-affirmative)'
        : activeSide === 'negative'
          ? 'var(--accent-negative)'
          : 'var(--accent-neutral)'
    );
  }

  // 对辩预览工具栏
  const duelGroup = document.getElementById('previewDuelSideGroup');
  const duelAffBtn = document.getElementById('previewDuelSideAffirmativeBtn');
  const duelNegBtn = document.getElementById('previewDuelSideNegativeBtn');
  if (duelGroup) {
    duelGroup.style.display = isDual ? '' : 'none';
  }
  if (duelAffBtn) {
    duelAffBtn.classList.toggle('active', isDual && activeSide === 'affirmative');
  }
  if (duelNegBtn) {
    duelNegBtn.classList.toggle('active', isDual && activeSide === 'negative');
  }

  const select = dom.previewSegmentSelect;
  if (select) select.value = currentPreviewSegmentIndex;
  updatePreviewJudgeBar();
}

function adjustPreviewSegmentNameFontSize() {
  const el = dom.previewSegmentName;
  if (!el || !el.classList.contains('segment-name-large')) {
    if (el) el.style.fontSize = '';
    return;
  }
  const configuredSize = Number(currentConfig?.layout?.segmentName?.fontSize || 0);
  el.style.fontSize = configuredSize > 0 ? `${configuredSize}px` : '';
}

function fillEditorUI(config) {
  if (!config) return;
  currentConfig = config;
  const display = config.display || {};
  currentConfig.display = {
    ...DEFAULT_DISPLAY_SETTINGS,
    ...display,
    aspectRatio: window.DebateTimerDisplay.normalizeAspectRatio(
      display.aspectRatio ||
        (display.width && display.height
          ? window.DebateTimerDisplay.getNearestAspectRatio(display.width, display.height)
          : DEFAULT_DISPLAY_SETTINGS.aspectRatio)
    )
  };
  delete currentConfig.display.width;
  delete currentConfig.display.height;
  applyPreviewDisplaySettings(currentConfig.display);
  renderFonts();
  if (!Array.isArray(currentConfig.schedule)) {
    currentConfig.schedule = [];
  }
  currentConfig.judges = normalizeJudgeList(currentConfig.judges);
  currentConfig.showJudges = currentConfig.showJudges !== false;
  if (dom.showJudgesToggle) dom.showJudgesToggle.checked = currentConfig.showJudges;
  dom.globalJudgeInputs?.forEach((input, index) => {
    if (input) input.value = currentConfig.judges[index] || '';
  });
  currentConfig.schedule.forEach((item) => {
    item.judges = normalizeJudgeList(item.judges);
  });
  currentConfig.layout = currentConfig.layout || defaultLayout();
  ensureSideLabelLayouts(currentConfig.layout);
  currentConfig.logos = config.logos || { affirmative: '', negative: '' };
  updatePreviewLogos();

  dom.previewEventName.textContent = config.eventName || '赛事名称';
  dom.previewAffirmativeTeamName.textContent = config.teams?.affirmative || '正方队';
  dom.previewNegativeTeamName.textContent = config.teams?.negative || '反方队';
  dom.previewAffirmativeTopic.textContent = config.topics?.affirmative || '正方辩题';
  dom.previewNegativeTopic.textContent = config.topics?.negative || '反方辩题';
  dom.previewWatermark.textContent = config.layout?.watermark?.text || '辩论计时器';
  dom.previewAffirmativeLabel.textContent = config.layout?.affirmativeLabel?.text || '正方';
  dom.previewNegativeLabel.textContent = config.layout?.negativeLabel?.text || '反方';

  applyThemeToPreview(config.theme || {});
  applyLayoutToPreview(config.layout || defaultLayout());

  const theme = config.theme || {};
  const bgType = theme.backgroundType || 'color';
  const bgImageSettings = theme.backgroundImageSettings || defaultBackgroundImageSettings();
  dom.toolbarBgType.value = bgType;
  dom.toolbarBgColor.value = theme.backgroundColor || '#07080b';
  if (theme.backgroundGradient) {
    dom.toolbarBgGradientStart.value = theme.backgroundGradient.start || '#11141b';
    dom.toolbarBgGradientEnd.value = theme.backgroundGradient.end || '#07080b';
    dom.toolbarBgGradientAngle.value = theme.backgroundGradient.angle || 135;
  }
  dom.toolbarBgImageOpacity.value = Math.round(
    (bgImageSettings.opacity !== undefined ? bgImageSettings.opacity : 1) * 100
  );
  dom.toolbarBgImageScaleX.value = bgImageSettings.scaleX || 100;
  dom.toolbarBgImageScaleY.value = bgImageSettings.scaleY || 100;
  dom.toolbarBgImageOffsetX.value = bgImageSettings.offsetX || 0;
  dom.toolbarBgImageOffsetY.value = bgImageSettings.offsetY || 0;

  dom.bgColorPanel.style.display = bgType === 'color' ? 'block' : 'none';
  dom.bgGradientPanel.style.display = bgType === 'gradient' ? 'block' : 'none';
  dom.bgImagePanel.style.display = bgType === 'image' ? 'block' : 'none';

  renderSegments(config.segments || []);
  renderSegmentNav();
  renderSchedule(currentConfig.schedule);
  updatePreviewSegmentSelect();
  initThemeSwitcher();
}

// ==================== 主题风格切换器 ====================
const PRESET_LABELS = {
  classic: '经典',
  broadcast: '广播竞技',
  restrained: '专业克制',
  vibrant: '活力校园'
};

function initThemeSwitcher() {
  if (!dom.themeSwitcher) return;
  const theme = currentConfig?.theme || {};
  const preset = theme.preset || 'classic';
  const colorMode = theme.colorMode || 'dark';
  updateSwitcherUI(preset, colorMode);

  dom.themePresetBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isVisible = dom.themeDropdown.style.display !== 'none';
    dom.themeDropdown.style.display = isVisible ? 'none' : 'block';
  });

  document.addEventListener('click', () => {
    dom.themeDropdown.style.display = 'none';
  });
  dom.themeDropdown.addEventListener('click', (e) => e.stopPropagation());

  dom.themeDropdown.querySelectorAll('.theme-option[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const newPreset = btn.getAttribute('data-preset');
      const currentMode = currentConfig?.theme?.colorMode || 'dark';
      switchPreset(newPreset, currentMode);
    });
  });

  dom.themeColorModeBtn.addEventListener('click', () => {
    const newMode = (currentConfig?.theme?.colorMode || 'dark') === 'dark' ? 'light' : 'dark';
    const currentPreset = currentConfig?.theme?.preset || 'classic';
    switchPreset(currentPreset, newMode);
  });
}

async function switchPreset(preset, colorMode) {
  const resolved = window.electronAPI?.resolvePreset ? await window.electronAPI.resolvePreset(preset, colorMode) : null;
  if (!resolved) return;

  if (!currentConfig) currentConfig = {};
  if (!currentConfig.theme) currentConfig.theme = {};
  currentConfig.theme.preset = preset;
  currentConfig.theme.colorMode = colorMode;
  currentConfig.theme.colors = { ...resolved.colors };
  const prevTokens = currentConfig.theme.tokens || {};
  currentConfig.theme.tokens = { ...resolved.tokens };
  // 计时数字字体与字重为独立设置，切换风格预设时保留用户自定义值
  if (prevTokens.timerFontFamily) currentConfig.theme.tokens.timerFontFamily = prevTokens.timerFontFamily;
  if (prevTokens.timerFontWeight) currentConfig.theme.tokens.timerFontWeight = prevTokens.timerFontWeight;

  applyThemeToPreview(currentConfig.theme);
  updateSwitcherUI(preset, colorMode);
}

function updateSwitcherUI(preset, colorMode) {
  if (dom.themePresetLabel) {
    dom.themePresetLabel.textContent = PRESET_LABELS[preset] || '经典';
  }
  if (dom.themeColorModeLabel) {
    dom.themeColorModeLabel.textContent = colorMode === 'dark' ? '暗色模式' : '亮色模式';
  }
  if (dom.themeDropdown) {
    dom.themeDropdown.querySelectorAll('.theme-option[data-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-preset') === preset);
    });
    dom.themeDropdown.style.display = 'none';
  }
}

async function loadConfig() {
  const config = await window.electronAPI.loadConfig();
  fillEditorUI(config);
}

async function showMigrationNoticeIfNeeded() {
  if (!window.electronAPI?.consumeMigrationInfo) return;
  try {
    const info = await window.electronAPI.consumeMigrationInfo();
    if (!info) return;
    const notification = dom.migrationNotification;
    const backupPathEl = dom.migrationBackupPath;
    if (!notification) return;
    if (backupPathEl && info.backupPath) {
      backupPathEl.textContent = info.backupPath;
    }
    notification.style.display = 'block';
    log('info', `已展示配置迁移提示：从版本 ${info.fromVersion ?? 'none'} 迁移`);
  } catch (e) {
    log('error', `获取迁移信息失败: ${e.message}`);
  }
}

function hideMigrationNotification() {
  const notification = dom.migrationNotification;
  if (notification) notification.style.display = 'none';
}

async function loadConfigFromImport(config) {
  fillEditorUI(config);
}

function switchPanel(panelId) {
  document.querySelectorAll('.editor-panel').forEach((p) => p.classList.remove('active'));
  document.querySelectorAll('.editor-nav-item').forEach((n) => {
    n.classList.remove('active');
    n.removeAttribute('aria-current');
  });

  const panel = document.getElementById('panel-' + panelId);
  if (panel) panel.classList.add('active');

  const nav = document.querySelector(`.editor-nav-item[data-panel="${panelId}"]`);
  if (nav) {
    nav.classList.add('active');
    nav.setAttribute('aria-current', 'page');
  }
}

function renderSegments(segments) {
  const root = dom.segmentsRoot;
  const existingCards = Array.from(root.children);
  const targetCount = segments.length;
  const existingCount = existingCards.length;

  for (let i = 0; i < Math.min(existingCount, targetCount); i++) {
    const card = existingCards[i];
    const segment = segments[i];
    const nameInput = card.querySelector('[data-field="name"]');
    const typeSelect = card.querySelector('[data-field="type"]');
    const durationInput = card.querySelector('[data-field="duration"]');
    const sideSelect = card.querySelector('[data-field="side"]');
    const indexLabel = card.querySelector('.segment-name-row strong');

    if (indexLabel) indexLabel.textContent = i + 1;
    if (nameInput && nameInput.value !== (segment.name || '')) nameInput.value = segment.name || '';
    if (typeSelect && typeSelect.value !== segment.type) {
      typeSelect.value = segment.type;
      updateNameTemplateSelect(card, segment.type || 'single_speech');
    }
    if (durationInput) {
      durationInput.value = segment.duration || 0;
      const durationRow = card.querySelector('.duration-row');
      if (durationRow) durationRow.style.display = segment.type === 'none' ? 'none' : '';
    }
    if (sideSelect) {
      sideSelect.value = segment.side || '';
      const sideRow = card.querySelector('.side-row');
      if (sideRow) sideRow.style.display = segment.type === 'none' || segment.type === 'neutral_timer' ? 'none' : '';
    }
  }

  for (let i = existingCount; i < targetCount; i++) {
    const segment = segments[i];
    const card = document.createElement('article');
    card.className = 'segment-card';
    card.innerHTML = `
      <div class="row segment-name-row"><strong>${i + 1}</strong><input data-field="name" value="${segment.name || ''}" /></div>
      <div class="row"><select data-field="type"><option value="none" ${segment.type === 'none' ? 'selected' : ''}>无计时</option><option value="single_speech" ${segment.type === 'single_speech' ? 'selected' : ''}>单边计时</option><option value="single_question" ${segment.type === 'single_question' ? 'selected' : ''}>单边发问</option><option value="neutral_timer" ${segment.type === 'neutral_timer' ? 'selected' : ''}>中立计时</option><option value="dual_debate" ${segment.type === 'dual_debate' ? 'selected' : ''}>双边对辩</option></select></div>
      <div class="row name-template-row">
        <select data-name-side class="name-template"></select>
        <select data-name-position class="name-template"></select>
        <select data-name-template class="name-template"></select>
        <select data-name-side2 class="name-template" style="display:none"></select>
        <select data-name-position2 class="name-template" style="display:none" multiple></select>
        <select data-name-option2 class="name-template"></select>
        <button type="button" data-action="apply-name">确认名称</button>
      </div>
      <div class="row duration-row" ${segment.type === 'none' ? 'style="display:none"' : ''}><input data-field="duration" type="number" value="${segment.duration || 0}" min="0" step="5" /></div>
      <div class="row action-row"><button data-action="up">上移</button><button data-action="down">下移</button><button data-action="del">删除</button></div>
      <div class="row side-row" ${segment.type === 'none' || segment.type === 'neutral_timer' ? 'style="display:none"' : ''}><select data-field="side"><option value="" ${!segment.side ? 'selected' : ''}>默认</option><option value="affirmative" ${segment.side === 'affirmative' ? 'selected' : ''}>正方</option><option value="negative" ${segment.side === 'negative' ? 'selected' : ''}>反方</option></select></div>
    `;
    root.appendChild(card);
    updateNameTemplateSelect(card, segment.type || 'single_speech');
  }

  for (let i = existingCount - 1; i >= targetCount; i--) {
    existingCards[i].remove();
  }

  updatePreviewSegmentSelect();
}

function moveSegmentCard(index, direction) {
  const root = dom.segmentsRoot;
  const cards = Array.from(root.children);
  const previewCard = cards[currentPreviewSegmentIndex] || null;
  if (direction === 'up' && index > 0) {
    root.insertBefore(cards[index], cards[index - 1]);
  } else if (direction === 'down' && index < cards.length - 1) {
    root.insertBefore(cards[index + 1], cards[index]);
  }
  refreshSegmentPreviewState(previewCard);
}

function deleteSegmentCard(index) {
  const cards = Array.from(dom.segmentsRoot.children);
  const previewCard = cards[currentPreviewSegmentIndex] || null;
  const deletedCard = cards[index];
  if (!deletedCard) return;

  deletedCard.remove();
  if (previewCard === deletedCard) {
    currentPreviewSegmentIndex = Math.max(0, index - 1);
    refreshSegmentPreviewState();
  } else {
    if (index < currentPreviewSegmentIndex) currentPreviewSegmentIndex--;
    refreshSegmentPreviewState(previewCard);
  }
}

function updateCardIndices() {
  document.querySelectorAll('.segment-card').forEach((card, i) => {
    const strong = card.querySelector('.segment-name-row strong');
    if (strong) strong.textContent = i + 1;
  });
}

function renderSegmentNav() {
  const navContainer = dom.segmentNav;
  if (!navContainer) return;
  const cards = document.querySelectorAll('.segment-card');
  const existingItems = navContainer.querySelectorAll('.segment-nav-item');
  const targetCount = cards.length;
  const existingCount = existingItems.length;

  for (let i = 0; i < Math.min(existingCount, targetCount); i++) {
    const item = existingItems[i];
    const name = cards[i].querySelector('[data-field="name"]').value || `环节 ${i + 1}`;
    const indexSpan = item.querySelector('.nav-index');
    const nameSpan = item.querySelector('.nav-name');
    if (indexSpan) indexSpan.textContent = `${i + 1}.`;
    if (nameSpan) nameSpan.textContent = name;
    item.setAttribute('data-index', i);
  }

  for (let i = existingCount; i < targetCount; i++) {
    const name = cards[i].querySelector('[data-field="name"]').value || `环节 ${i + 1}`;
    const item = document.createElement('div');
    item.className = 'segment-nav-item';
    item.setAttribute('data-index', i);
    item.innerHTML = `<span class="drag-handle">⋮⋮</span><span class="nav-index">${i + 1}.</span><span class="nav-name">${name}</span>`;
    navContainer.appendChild(item);
  }

  for (let i = existingCount - 1; i >= targetCount; i--) {
    existingItems[i].remove();
  }
}

function bindSegmentNavDragDrop() {
  const navContainer = dom.segmentNav;
  if (!navContainer) return;

  let draggedItem = null;
  let draggedIndex = null;
  let placeholder = null;
  let isDragging = false;
  let dragPreview = null;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  function createPlaceholder() {
    const ph = document.createElement('div');
    ph.className = 'segment-nav-placeholder';
    return ph;
  }

  function createDragPreview(item) {
    const preview = item.cloneNode(true);
    preview.classList.remove('dragging');
    preview.classList.add('drag-preview');
    const rect = item.getBoundingClientRect();
    preview.style.left = `${rect.left}px`;
    preview.style.top = `${rect.top}px`;
    preview.style.width = `${rect.width}px`;
    dragOffsetX = 0;
    dragOffsetY = 0;
    document.body.appendChild(preview);
    return preview;
  }

  function getInsertionIndex(clientY) {
    const items = Array.from(navContainer.querySelectorAll('.segment-nav-item'));
    for (let i = 0; i < items.length; i++) {
      if (items[i] === draggedItem) continue;
      const rect = items[i].getBoundingClientRect();
      const midpoint = rect.top + rect.height / 2;
      if (clientY < midpoint) return i;
    }
    return items.length;
  }

  function updatePlaceholder(clientY) {
    const insertIndex = getInsertionIndex(clientY);

    let beforeNode = null;
    let itemCount = 0;
    for (const child of navContainer.children) {
      if (child === placeholder) continue;
      if (child.classList.contains('segment-nav-item')) {
        if (itemCount === insertIndex) {
          beforeNode = child;
          break;
        }
        itemCount++;
      }
    }

    if (beforeNode) {
      if (placeholder.nextSibling !== beforeNode) {
        navContainer.insertBefore(placeholder, beforeNode);
      }
    } else {
      if (navContainer.lastChild !== placeholder) {
        navContainer.appendChild(placeholder);
      }
    }
  }

  navContainer.addEventListener('mousedown', (e) => {
    const item = e.target.closest('.segment-nav-item');
    if (!item) return;
    if (e.button !== 0) return;
    e.preventDefault();

    draggedItem = item;
    draggedIndex = parseInt(item.getAttribute('data-index'), 10);
    isDragging = true;

    item.classList.add('dragging');

    placeholder = createPlaceholder();
    navContainer.insertBefore(placeholder, item.nextSibling);

    dragPreview = createDragPreview(item);

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  });

  function onMouseMove(e) {
    if (!isDragging) return;
    e.preventDefault();

    if (dragPreview) {
      dragPreview.style.left = `${e.clientX - dragOffsetX}px`;
      dragPreview.style.top = `${e.clientY - dragOffsetY}px`;
    }

    updatePlaceholder(e.clientY);
  }

  function onMouseUp(_e) {
    if (!isDragging) return;
    isDragging = false;

    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);

    if (dragPreview) {
      dragPreview.remove();
      dragPreview = null;
    }

    if (draggedItem) {
      draggedItem.classList.remove('dragging');
    }

    let insertIndex = 0;
    if (placeholder) {
      const children = Array.from(navContainer.children);
      let count = 0;
      for (const child of children) {
        if (child === placeholder) break;
        if (child === draggedItem) continue;
        if (child.classList.contains('segment-nav-item')) count++;
      }
      insertIndex = count;
      placeholder.remove();
      placeholder = null;
    }

    if (draggedIndex !== null && insertIndex !== draggedIndex) {
      const root = dom.segmentsRoot;
      const cards = Array.from(root.children);
      const previewCard = cards[currentPreviewSegmentIndex] || null;
      const draggedCard = cards[draggedIndex];
      draggedCard.remove();

      const remainingCards = Array.from(root.children);
      if (insertIndex >= remainingCards.length) {
        root.appendChild(draggedCard);
      } else {
        root.insertBefore(draggedCard, remainingCards[insertIndex]);
      }

      refreshSegmentPreviewState(previewCard);
    }

    draggedItem = null;
    draggedIndex = null;
  }

  // 右键菜单
  let contextMenu = document.getElementById('segmentNavContextMenu');
  if (!contextMenu) {
    contextMenu = document.createElement('div');
    contextMenu.id = 'segmentNavContextMenu';
    contextMenu.style.cssText =
      'position:fixed;display:none;z-index:1000;background:var(--bg-card);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);box-shadow:var(--shadow-md);padding:4px 0;min-width:140px;overflow:hidden;';
    contextMenu.innerHTML = `
      <div class="ctx-item" data-ctx="scroll" style="padding:6px 14px;font-size:13px;cursor:pointer;transition:background var(--duration-fast);color:var(--text-primary);">定位到该环节</div>
      <div class="ctx-item" data-ctx="up" style="padding:6px 14px;font-size:13px;cursor:pointer;transition:background var(--duration-fast);color:var(--text-primary);">上移</div>
      <div class="ctx-item" data-ctx="down" style="padding:6px 14px;font-size:13px;cursor:pointer;transition:background var(--duration-fast);color:var(--text-primary);">下移</div>
      <div class="ctx-divider" style="height:1px;background:var(--border-subtle);margin:4px 0;"></div>
      <div class="ctx-item" data-ctx="del" style="padding:6px 14px;font-size:13px;cursor:pointer;transition:background var(--duration-fast);color:var(--danger);">删除</div>
    `;
    document.body.appendChild(contextMenu);

    contextMenu.addEventListener('mouseover', (e) => {
      if (e.target.classList.contains('ctx-item')) {
        e.target.style.background = 'var(--bg-card-hover)';
      }
    });
    contextMenu.addEventListener('mouseout', (e) => {
      if (e.target.classList.contains('ctx-item')) {
        e.target.style.background = '';
      }
    });
  }

  function hideContextMenu() {
    contextMenu.style.display = 'none';
  }

  navContainer.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const item = e.target.closest('.segment-nav-item');
    if (!item) return;
    const index = parseInt(item.getAttribute('data-index'), 10);
    const cards = Array.from(document.querySelectorAll('.segment-card'));

    const rect = document.body.getBoundingClientRect();
    let x = e.clientX;
    let y = e.clientY;
    const menuWidth = 160;
    const menuHeight = 160;
    if (x + menuWidth > rect.width) x = rect.width - menuWidth - 8;
    if (y + menuHeight > rect.height) y = rect.height - menuHeight - 8;

    contextMenu.style.left = `${x}px`;
    contextMenu.style.top = `${y}px`;
    contextMenu.style.display = 'block';

    contextMenu.querySelectorAll('.ctx-item').forEach((el) => {
      el.onclick = () => {
        hideContextMenu();
        const action = el.getAttribute('data-ctx');
        if (action === 'scroll' && cards[index]) {
          cards[index].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (action === 'up' && index > 0) {
          moveSegmentCard(index, 'up');
        }
        if (action === 'down' && index < cards.length - 1) {
          moveSegmentCard(index, 'down');
        }
        if (action === 'del') {
          deleteSegmentCard(index);
        }
      };
    });
  });

  document.addEventListener('click', (e) => {
    if (!contextMenu.contains(e.target)) hideContextMenu();
  });
}

function updateNameTemplateSelect(card, type) {
  const sideSelect = card.querySelector('[data-name-side]');
  const positionSelect = card.querySelector('[data-name-position]');
  const templateSelect = card.querySelector('[data-name-template]');
  const side2Select = card.querySelector('[data-name-side2]');
  const position2Select = card.querySelector('[data-name-position2]');
  const option2Select = card.querySelector('[data-name-option2]');
  const durationRow = card.querySelector('.duration-row');
  const sideRow = card.querySelector('.side-row');
  if (durationRow) durationRow.style.display = type === 'none' ? 'none' : '';
  if (sideRow) sideRow.style.display = type === 'none' || type === 'neutral_timer' ? 'none' : '';

  const sideOptions = [
    ['持方', ''],
    ['正方', '正方'],
    ['反方', '反方'],
    ['双方', '双方']
  ];
  const positionOptions = [
    ['辩位', ''],
    ['一辩', '一辩'],
    ['二辩', '二辩'],
    ['三辩', '三辩'],
    ['四辩', '四辩'],
    ['全体', '全体'],
    ['无', '无']
  ];
  const templateOptions = {
    none: [
      ['请选择模板', ''],
      ['开场', '开场'],
      ['评委介绍', '评委介绍'],
      ['双方介绍', '双方介绍'],
      ['提示音介绍', '提示音介绍'],
      ['评委点评', '评委点评'],
      ['赛果公示', '赛果公示']
    ],
    single_speech: [
      ['请选择模板', ''],
      ['陈词', '陈词'],
      ['申论', '申论'],
      ['发言', '发言'],
      ['总结陈词', '总结陈词'],
      ['结辩', '结辩']
    ],
    single_question: [
      ['请选择模板', ''],
      ['质询', '质询'],
      ['盘问', '盘问']
    ],
    neutral_timer: [
      ['请选择模板', ''],
      ['中场暂停', '中场暂停'],
      ['评委述票', '评委述票'],
      ['休息', '休息'],
      ['准备时间', '准备时间']
    ],
    dual_debate: [
      ['请选择模板', ''],
      ['对辩', '对辩'],
      ['自由辩论', '自由辩论'],
      ['交锋', '交锋']
    ]
  };
  const option2Options = [
    ['（附加）', ''],
    ['开篇', '开篇'],
    ['攻辩', '攻辩'],
    ['小结', '小结'],
    ['总结', '总结'],
    ['结辩', '结辩'],
    ['自由', '自由']
  ];
  const side2Options = [
    ['对方持方', ''],
    ['正方', '正方'],
    ['反方', '反方']
  ];
  const position2Options = [
    ['对方辩手', ''],
    ['一辩', '一辩'],
    ['二辩', '二辩'],
    ['三辩', '三辩'],
    ['四辩', '四辩'],
    ['全体', '全体']
  ];

  sideSelect.innerHTML = sideOptions.map(([label, value]) => `<option value="${value}">${label}</option>`).join('');
  sideSelect.value = '';
  positionSelect.innerHTML = positionOptions
    .map(([label, value]) => `<option value="${value}">${label}</option>`)
    .join('');
  positionSelect.value = '';
  templateSelect.innerHTML = (templateOptions[type] || templateOptions.single_speech)
    .map(([label, value]) => `<option value="${value}">${label}</option>`)
    .join('');
  templateSelect.value = type === 'none' ? '' : '';
  side2Select.innerHTML = side2Options.map(([label, value]) => `<option value="${value}">${label}</option>`).join('');
  side2Select.value = '';
  position2Select.innerHTML = position2Options
    .map(([label, value]) => `<option value="${value}">${label}</option>`)
    .join('');
  for (const opt of position2Select.options) {
    opt.selected = false;
  }
  option2Select.innerHTML = option2Options
    .map(([label, value]) => `<option value="${value}">${label}</option>`)
    .join('');
  option2Select.value = '';

  const show = (el, v) => {
    if (el) el.style.display = v ? '' : 'none';
  };
  if (type === 'none') {
    show(sideSelect, false);
    show(positionSelect, false);
    show(templateSelect, true);
    show(side2Select, false);
    show(position2Select, false);
    show(option2Select, false);
  } else if (type === 'single_question') {
    show(sideSelect, true);
    show(positionSelect, true);
    show(templateSelect, true);
    show(side2Select, true);
    show(position2Select, true);
    show(option2Select, false);
  } else {
    show(sideSelect, true);
    show(positionSelect, true);
    show(templateSelect, true);
    show(side2Select, false);
    show(position2Select, false);
    show(option2Select, true);
  }
}

function createScheduleInput(item, index, field, placeholder) {
  const input = document.createElement('input');
  input.type = 'text';
  input.dataset.field = field;
  input.dataset.index = String(index);
  input.placeholder = placeholder;
  input.value = item[field] || '';
  return input;
}

function createScheduleField(item, index, field, placeholder) {
  const label = document.createElement('label');
  label.textContent = placeholder;
  const input = createScheduleInput(item, index, field, placeholder);
  label.appendChild(input);
  return label;
}

function createScheduleJudgeField(item, index, judgeIndex, labelText) {
  const label = document.createElement('label');
  label.textContent = labelText;
  const input = document.createElement('input');
  input.type = 'text';
  input.dataset.field = 'judges';
  input.dataset.index = String(index);
  input.dataset.judgeIndex = String(judgeIndex);
  input.placeholder = '评委姓名';
  input.value = normalizeJudgeList(item.judges)[judgeIndex] || '';
  label.appendChild(input);
  return label;
}

function createScheduleLogoField(item, index, field, labelText) {
  const wrapper = document.createElement('div');
  wrapper.className = 'schedule-logo-field';

  const label = document.createElement('label');
  label.textContent = labelText;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
  input.dataset.field = field;
  input.dataset.index = String(index);
  label.appendChild(input);

  const preview = document.createElement('img');
  preview.className = 'schedule-logo-preview';
  preview.alt = `${labelText}预览`;
  if (item[field]) {
    preview.src = item[field];
    preview.style.display = '';
  } else {
    preview.style.display = 'none';
  }

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn';
  clearBtn.dataset.logoClearIndex = String(index);
  clearBtn.dataset.logoClearField = field;
  clearBtn.textContent = '清除队徽';

  wrapper.appendChild(label);
  wrapper.appendChild(preview);
  wrapper.appendChild(clearBtn);
  return wrapper;
}

function renderSchedule(schedule) {
  const list = dom.scheduleList;
  if (!list) return;
  list.innerHTML = '';
  (schedule || []).forEach((item, index) => {
    const card = document.createElement('article');
    card.className = 'schedule-card';

    const header = document.createElement('div');
    header.className = 'schedule-card-header';
    const indexBadge = document.createElement('span');
    indexBadge.className = 'schedule-index';
    indexBadge.textContent = index + 1;
    const nameInput = createScheduleInput(item, index, 'name', '赛程名称');
    header.appendChild(indexBadge);
    header.appendChild(nameInput);

    const fields = document.createElement('div');
    fields.className = 'schedule-fields';
    fields.appendChild(createScheduleField(item, index, 'affirmativeTeam', '正方队伍'));
    fields.appendChild(createScheduleField(item, index, 'negativeTeam', '反方队伍'));
    const affirmativeTopicField = createScheduleField(item, index, 'affirmativeTopic', '正方辩题');
    affirmativeTopicField.classList.add('schedule-field-full');
    const negativeTopicField = createScheduleField(item, index, 'negativeTopic', '反方辩题');
    negativeTopicField.classList.add('schedule-field-full');
    fields.appendChild(affirmativeTopicField);
    fields.appendChild(negativeTopicField);

    const judgeGroup = document.createElement('div');
    judgeGroup.className = 'schedule-judge-group schedule-field-full';
    judgeGroup.appendChild(createScheduleJudgeField(item, index, 0, '评委一'));
    judgeGroup.appendChild(createScheduleJudgeField(item, index, 1, '评委二'));
    judgeGroup.appendChild(createScheduleJudgeField(item, index, 2, '评委三'));
    fields.appendChild(judgeGroup);

    const logoRow = document.createElement('div');
    logoRow.className = 'schedule-logo-row';
    logoRow.appendChild(createScheduleLogoField(item, index, 'affirmativeLogo', '正方队徽'));
    logoRow.appendChild(createScheduleLogoField(item, index, 'negativeLogo', '反方队徽'));

    const actions = document.createElement('div');
    actions.className = 'schedule-actions';
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.dataset.index = String(index);
    deleteBtn.textContent = '删除';
    actions.appendChild(deleteBtn);

    card.appendChild(header);
    card.appendChild(fields);
    card.appendChild(logoRow);
    card.appendChild(actions);
    list.appendChild(card);
  });
}

function addScheduleItem() {
  if (!currentConfig) currentConfig = {};
  if (!Array.isArray(currentConfig.schedule)) currentConfig.schedule = [];
  currentConfig.schedule.push({
    id: `schedule-${Date.now()}`,
    name: `赛程 ${currentConfig.schedule.length + 1}`,
    affirmativeTeam: '',
    negativeTeam: '',
    affirmativeTopic: '',
    negativeTopic: '',
    affirmativeLogo: '',
    negativeLogo: '',
    judges: ['', '', '']
  });
  renderSchedule(currentConfig.schedule);
}

function removeScheduleItem(index) {
  if (!confirm('确定删除该赛程吗？')) return;
  if (!currentConfig?.schedule) return;
  currentConfig.schedule.splice(index, 1);
  renderSchedule(currentConfig.schedule);
}

function updatePreviewLogos() {
  const logos = currentConfig?.logos || { affirmative: '', negative: '' };
  if (dom.previewAffirmativeLogo) {
    dom.previewAffirmativeLogo.src = logos.affirmative || '';
    dom.previewAffirmativeLogo.style.display = logos.affirmative ? '' : 'none';
  }
  if (dom.previewNegativeLogo) {
    dom.previewNegativeLogo.src = logos.negative || '';
    dom.previewNegativeLogo.style.display = logos.negative ? '' : 'none';
  }
}

function handleLogoFileSelect(index, field, file) {
  if (!file || !file.type.startsWith('image/')) {
    alert('请选择有效的图片文件');
    return;
  }
  if (file.size > 500 * 1024) {
    alert('队徽图片建议小于 500KB，请压缩后重新选择');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (!currentConfig?.schedule?.[index]) return;
    currentConfig.schedule[index][field] = reader.result || '';
    renderSchedule(currentConfig.schedule);
  };
  reader.readAsDataURL(file);
}

function gatherConfig() {
  const theme = currentConfig?.theme || {};
  const layout = currentConfig?.layout ? JSON.parse(JSON.stringify(currentConfig.layout)) : defaultLayout();
  const statusBar = currentConfig?.theme?.statusBar
    ? JSON.parse(JSON.stringify(currentConfig.theme.statusBar))
    : defaultStatusBar();
  const bgImageSettings = currentConfig?.theme?.backgroundImageSettings
    ? JSON.parse(JSON.stringify(currentConfig.theme.backgroundImageSettings))
    : defaultBackgroundImageSettings();
  const bgGradient = currentConfig?.theme?.backgroundGradient
    ? JSON.parse(JSON.stringify(currentConfig.theme.backgroundGradient))
    : defaultBackgroundGradient();

  const preview = dom.timerPreview;
  if (preview) {
    preview.querySelectorAll('[data-layout-key]').forEach((el) => {
      const key = el.getAttribute('data-layout-key');
      if (!layout[key]) layout[key] = {};
      const transform = el.style.transform;
      const match = transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
      if (match) {
        layout[key].x = parseFloat(match[1]);
        layout[key].y = parseFloat(match[2]);
      }
      const fontSize = parseFloat(el.style.fontSize);
      if (fontSize > 0) layout[key].fontSize = fontSize;
      if (el.style.fontFamily) layout[key].fontFamily = el.style.fontFamily;
      const fontWeight = parseFloat(el.style.fontWeight);
      if (fontWeight > 0) layout[key].fontWeight = fontWeight;
      else delete layout[key].fontWeight;
      if (el.style.color) layout[key].color = el.style.color;
      if (PERSISTED_TEXT_LAYOUT_KEYS.has(key)) {
        layout[key].text = el.textContent || '';
      }
    });
  }

  const topBand = dom.previewTopBand;
  if (topBand) {
    const h = parseFloat(topBand.style.minHeight);
    if (h > 0) statusBar.height = h;
    if (topBand.style.background) statusBar.background = topBand.style.background;
    if (topBand.style.color) statusBar.color = topBand.style.color;
  }

  // 收集背景设置 - 优先从 currentConfig.theme 读取（已被 updateBackgroundToolbar 更新）
  const bgType = theme.backgroundType || 'color';
  const bgColor = theme.backgroundColor || '#07080b';
  const bgImage = theme.backgroundImage || '';

  return {
    version: 5,
    display: {
      aspectRatio: window.DebateTimerDisplay.normalizeAspectRatio(
        dom.previewAspectRatioSelect?.value || currentConfig?.display?.aspectRatio
      ),
      previewZoom: Number(dom.previewZoomSelect?.value || 0)
    },
    eventName: dom.previewEventName?.textContent || '新建辩论赛事',
    teams: {
      affirmative: dom.previewAffirmativeTeamName?.textContent || '正方',
      negative: dom.previewNegativeTeamName?.textContent || '反方'
    },
    topics: {
      affirmative: dom.previewAffirmativeTopic?.textContent || '正方辩题',
      negative: dom.previewNegativeTopic?.textContent || '反方辩题'
    },
    theme: {
      preset: theme.preset || 'classic',
      colorMode: theme.colorMode || 'dark',
      backgroundType: bgType,
      backgroundImage: bgImage,
      backgroundColor: bgColor,
      backgroundGradient: bgGradient,
      fontFamily: theme.fontFamily || 'system-ui',
      fontSizeScale: theme.fontSizeScale || 1,
      customFont: theme.customFont || '',
      customFontName: theme.customFontName || '',
      embeddedFonts: Array.isArray(theme.embeddedFonts) ? theme.embeddedFonts : [],
      colors: theme.colors || {
        affirmative: '#e0473d',
        negative: '#3f7fe0',
        neutral: '#f4f1ea',
        title: '#8fb0ff',
        text: '#f4f1ea'
      },
      statusBar: statusBar,
      backgroundImageSettings: bgImageSettings,
      tokens: theme.tokens || {}
    },
    layout: layout,
    judges: normalizeJudgeList(currentConfig?.judges),
    showJudges: currentConfig?.showJudges !== false,
    segments: readSegmentsFromCards(),
    logos: currentConfig?.logos || { affirmative: '', negative: '' },
    schedule: currentConfig?.schedule || []
  };
}

async function saveConfig() {
  const saveBtn = dom.saveBtn;
  saveBtn.textContent = '保存中...';
  log('info', '保存配置');
  await window.electronAPI.saveConfig(gatherConfig());
  saveBtn.textContent = '已保存';
  setTimeout(() => {
    saveBtn.textContent = '保存配置';
  }, 1200);
}

function bindSegmentActions() {
  dom.segmentsRoot.addEventListener('click', async (event) => {
    const action = event.target.getAttribute('data-action');
    if (!action) return;
    const cards = Array.from(document.querySelectorAll('.segment-card'));
    const index = cards.indexOf(event.target.closest('.segment-card'));
    if (index < 0) return;
    if (action === 'up' && index > 0) {
      moveSegmentCard(index, 'up');
    }
    if (action === 'down' && index < cards.length - 1) {
      moveSegmentCard(index, 'down');
    }
    if (action === 'del') {
      deleteSegmentCard(index);
    }
    if (action === 'apply-name') {
      const card = event.target.closest('.segment-card');
      const type = card.querySelector('[data-field="type"]').value;
      const template = card.querySelector('[data-name-template]').value;
      const nameInput = card.querySelector('[data-field="name"]');
      let name = '';

      if (type === 'none') {
        name = template || nameInput.value || '新环节';
      } else if (type === 'single_question') {
        const side = card.querySelector('[data-name-side]').value;
        const position = card.querySelector('[data-name-position]').value;
        const side2 = card.querySelector('[data-name-side2]').value;
        const position2Select = card.querySelector('[data-name-position2]');
        const selectedPositions = Array.from(position2Select.selectedOptions)
          .map((o) => o.value)
          .filter(Boolean);
        const position2 = selectedPositions.length ? selectedPositions.join('/') : '';
        const prefix = [side, position].filter(Boolean).join('');
        const target = [side2, position2].filter(Boolean).join('');
        if (template) {
          name = prefix ? `${prefix}·${template}` : template;
          if (target) name = `${name}·${target}`;
        }
      } else {
        const side = card.querySelector('[data-name-side]').value;
        const position = card.querySelector('[data-name-position]').value;
        const option2 = card.querySelector('[data-name-option2]').value;
        const prefixParts = [side, position].filter(Boolean);
        const prefix = prefixParts.join('');
        if (template) {
          name = prefix ? `${prefix}·${template}` : template;
          if (option2) {
            name = `${name}（${option2}）`;
          }
        }
      }
      nameInput.value = name || nameInput.value || '新环节';
      setSegmentNameAt(index, nameInput.value, { syncCard: false });
    }
  });

  dom.segmentsRoot.addEventListener('input', (event) => {
    const card = event.target.closest('.segment-card');
    if (!card) return;
    const index = Array.from(dom.segmentsRoot.children).indexOf(card);
    if (event.target.matches('[data-field="type"]')) {
      updateNameTemplateSelect(card, event.target.value);
      updateSegmentCardVisibility(card);
    }
    if (event.target.matches('[data-field="name"]')) {
      setSegmentNameAt(index, event.target.value, { syncCard: false });
      return;
    }
    syncSegmentCardsToConfig();
    renderSegmentNav();
    if (index === currentPreviewSegmentIndex) updatePreviewForSegment(index);
  });
}

function addSegmentPreset(type, name, duration, side) {
  const root = dom.segmentsRoot;
  const previewCard = Array.from(root.children)[currentPreviewSegmentIndex] || null;
  const card = document.createElement('article');
  card.className = 'segment-card';
  card.innerHTML = `
    <div class="row segment-name-row"><strong>${root.children.length + 1}</strong><input data-field="name" value="${name}" /></div>
    <div class="row"><select data-field="type"><option value="none" ${type === 'none' ? 'selected' : ''}>无计时</option><option value="single_speech" ${type === 'single_speech' ? 'selected' : ''}>单边计时</option><option value="single_question" ${type === 'single_question' ? 'selected' : ''}>单边发问</option><option value="neutral_timer" ${type === 'neutral_timer' ? 'selected' : ''}>中立计时</option><option value="dual_debate" ${type === 'dual_debate' ? 'selected' : ''}>双边对辩</option></select></div>
    <div class="row name-template-row">
      <select data-name-side class="name-template"></select>
      <select data-name-position class="name-template"></select>
      <select data-name-template class="name-template"></select>
      <select data-name-side2 class="name-template" style="display:none"></select>
      <select data-name-position2 class="name-template" style="display:none" multiple></select>
      <select data-name-option2 class="name-template"></select>
      <button type="button" data-action="apply-name">确认名称</button>
    </div>
    <div class="row duration-row" ${type === 'none' ? 'style="display:none"' : ''}><input data-field="duration" type="number" value="${duration}" min="0" step="5" /></div>
    <div class="row action-row"><button data-action="up">上移</button><button data-action="down">下移</button><button data-action="del">删除</button></div>
    <div class="row side-row" ${type === 'none' || type === 'neutral_timer' ? 'style="display:none"' : ''}><select data-field="side"><option value="" ${!side ? 'selected' : ''}>默认</option><option value="affirmative" ${side === 'affirmative' ? 'selected' : ''}>正方</option><option value="negative" ${side === 'negative' ? 'selected' : ''}>反方</option></select></div>
  `;
  root.appendChild(card);
  updateNameTemplateSelect(card, type);
  updateSegmentCardVisibility(card);
  refreshSegmentPreviewState(previewCard);
}

// ==================== 计时数字字体工具栏 ====================
function showTimerFontToolbar(element) {
  const toolbar = dom.timerFontToolbar;
  if (!toolbar) return;
  hideTextToolbar();

  const tokens = currentConfig?.theme?.tokens || {};
  const timerFontSelect = dom.timerFontFamilySelect;
  const timerWeightSelect = dom.timerFontWeightSelect;

  if (timerFontSelect) {
    const tokenFont = tokens.timerFontFamily || '';
    // 含逗号或引号的是预设字体栈（如 Bahnschrift 回退链），视为“默认”而不是单个字体
    const isDefault = !tokenFont || tokenFont.includes(',') || /Bahnschrift|DIN Alternate/.test(tokenFont);
    const value = isDefault ? '' : tokenFont;
    if (value && ![...timerFontSelect.options].some((option) => option.value === value)) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      timerFontSelect.appendChild(option);
    }
    timerFontSelect.value = value;
  }

  if (timerWeightSelect) {
    const weight = Number(tokens.timerFontWeight || 0);
    const value = weight > 0 ? String(weight) : '';
    timerWeightSelect.value = [...timerWeightSelect.options].some((option) => option.value === value) ? value : '';
  }

  const rect = element.getBoundingClientRect();
  toolbar.style.display = 'block';
  const toolbarWidth = toolbar.offsetWidth || 220;
  const toolbarHeight = toolbar.offsetHeight || 140;
  let left = rect.left;
  let top = rect.bottom + 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (left + toolbarWidth > vw) left = vw - toolbarWidth - 8;
  if (left < 8) left = 8;
  if (top + toolbarHeight > vh) top = rect.top - toolbarHeight - 8;
  if (top < 8) top = 8;
  toolbar.style.left = `${left}px`;
  toolbar.style.top = `${top}px`;
}

function hideTimerFontToolbar() {
  if (dom.timerFontToolbar) dom.timerFontToolbar.style.display = 'none';
}

function updateTimerFontToolbar() {
  if (!currentConfig) return;
  currentConfig.theme = currentConfig.theme || {};
  currentConfig.theme.tokens = currentConfig.theme.tokens || {};
  const tokens = currentConfig.theme.tokens;

  if (dom.timerFontFamilySelect) {
    const family = dom.timerFontFamilySelect.value;
    if (family) tokens.timerFontFamily = family;
    else delete tokens.timerFontFamily;
  }
  if (dom.timerFontWeightSelect) {
    const weight = dom.timerFontWeightSelect.value;
    if (weight) tokens.timerFontWeight = Number(weight);
    else delete tokens.timerFontWeight;
  }
  applyTimerFontToPreview(tokens);
}

// ==================== 文本编辑工具栏 ====================
function showTextToolbar(element, layoutKey) {
  const toolbar = dom.textEditToolbar;
  if (!toolbar) return;
  hideTimerFontToolbar();

  editingElement = element;
  editingLayoutKey = layoutKey;

  const contentInput = dom.toolbarTextContent;
  const fontSelect = dom.toolbarFontFamily;
  const weightSelect = dom.toolbarFontWeight;
  const sizeInput = dom.toolbarFontSize;
  const colorInput = dom.toolbarTextColor;

  if (contentInput) contentInput.value = element.textContent || '';
  if (dom.toolbarTextContentLabel) {
    dom.toolbarTextContentLabel.style.display = layoutKey === 'judges' ? 'none' : '';
  }
  if (fontSelect) {
    const selectedFont = element.style.fontFamily || currentConfig?.theme?.fontFamily || 'system-ui';
    if (![...fontSelect.options].some((option) => option.value === selectedFont)) {
      const option = document.createElement('option');
      option.value = selectedFont;
      option.textContent = selectedFont;
      fontSelect.appendChild(option);
    }
    fontSelect.value = selectedFont;
  }

  const computedSize = parseFloat(element.style.fontSize) || parseFloat(getComputedStyle(element).fontSize);
  if (sizeInput) sizeInput.value = Math.round(computedSize);

  if (weightSelect) {
    const inlineWeight = element.style.fontWeight ? String(parseInt(element.style.fontWeight, 10) || '') : '';
    weightSelect.value = [...weightSelect.options].some((option) => option.value === inlineWeight) ? inlineWeight : '';
  }

  const rgb = getComputedStyle(element).color;
  const hex = rgbToHex(rgb);
  if (colorInput) colorInput.value = hex;

  const rect = element.getBoundingClientRect();
  toolbar.style.display = 'block';
  const toolbarWidth = toolbar.offsetWidth || 220;
  const toolbarHeight = toolbar.offsetHeight || 180;
  let left = rect.left;
  let top = rect.bottom + 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (left + toolbarWidth > vw) left = vw - toolbarWidth - 8;
  if (left < 8) left = 8;
  if (top + toolbarHeight > vh) top = rect.top - toolbarHeight - 8;
  if (top < 8) top = 8;
  toolbar.style.left = `${left}px`;
  toolbar.style.top = `${top}px`;

  element.classList.add('editing');
}

function hideTextToolbar() {
  const toolbar = dom.textEditToolbar;
  if (toolbar) toolbar.style.display = 'none';
  if (editingElement) {
    editingElement.classList.remove('editing');
    editingElement = null;
  }
  editingLayoutKey = null;
}

function rgbToHex(rgb) {
  if (!rgb || rgb.startsWith('#')) return rgb || '#ffffff';
  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return '#ffffff';
  return (
    '#' +
    [match[1], match[2], match[3]]
      .map((x) => {
        const hex = parseInt(x).toString(16);
        return hex.length === 1 ? '0' + hex : hex;
      })
      .join('')
  );
}

function updateTextToolbar() {
  if (!editingElement) return;
  const content = dom.toolbarTextContent?.value;
  const font = dom.toolbarFontFamily?.value;
  const weight = dom.toolbarFontWeight?.value;
  const size = dom.toolbarFontSize?.value;
  const color = dom.toolbarTextColor?.value;
  const canEditContent = editingLayoutKey !== 'judges';

  if (content !== undefined && canEditContent) {
    editingElement.textContent = content;
  }
  if (font) editingElement.style.fontFamily = font;
  if (weight) editingElement.style.fontWeight = weight;
  else if (dom.toolbarFontWeight) editingElement.style.fontWeight = '';
  if (size) editingElement.style.fontSize = `${size}px`;
  if (color) editingElement.style.color = color;

  // 对称元素只同步字体、字重、字号和颜色，文字内容各自独立。
  if (currentConfig?.layout && editingLayoutKey) {
    const settings = (currentConfig.layout[editingLayoutKey] ||= {});
    if (font) settings.fontFamily = font;
    if (weight) settings.fontWeight = Number(weight);
    else delete settings.fontWeight;
    if (size) settings.fontSize = Number(size);
    if (color) settings.color = color;
    if (content !== undefined && canEditContent && PERSISTED_TEXT_LAYOUT_KEYS.has(editingLayoutKey)) {
      settings.text = content;
    }
  }

  const symKey = getSymmetricKey(editingLayoutKey);
  if (symKey) {
    const symEl = document.querySelector(`[data-layout-key="${symKey}"]`);
    const symSettings = currentConfig?.layout ? (currentConfig.layout[symKey] ||= {}) : null;
    if (symEl) {
      if (font) symEl.style.fontFamily = font;
      if (weight) symEl.style.fontWeight = weight;
      else if (dom.toolbarFontWeight) symEl.style.fontWeight = '';
      if (size) symEl.style.fontSize = `${size}px`;
      if (color) symEl.style.color = color;
    }
    if (symSettings) {
      if (font) symSettings.fontFamily = font;
      if (weight) symSettings.fontWeight = Number(weight);
      else delete symSettings.fontWeight;
      if (size) symSettings.fontSize = Number(size);
      if (color) symSettings.color = color;
    }
  }

  if (editingLayoutKey === 'segmentName' && content !== undefined) {
    setSegmentNameAt(currentPreviewSegmentIndex, content);
  }
}

// ==================== 状态栏工具栏 ====================
function showStatusBarToolbar() {
  const toolbar = dom.statusBarToolbar;
  if (!toolbar) return;
  const topBand = dom.previewTopBand;
  if (!topBand) return;

  const rect = topBand.getBoundingClientRect();
  toolbar.style.display = 'block';
  const toolbarWidth = toolbar.offsetWidth || 220;
  const toolbarHeight = toolbar.offsetHeight || 180;
  let left = rect.left + 20;
  let top = rect.bottom + 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (left + toolbarWidth > vw) left = vw - toolbarWidth - 8;
  if (left < 8) left = 8;
  if (top + toolbarHeight > vh) top = rect.top - toolbarHeight - 8;
  if (top < 8) top = 8;
  toolbar.style.left = `${left}px`;
  toolbar.style.top = `${top}px`;
}

function hideStatusBarToolbar() {
  const toolbar = dom.statusBarToolbar;
  if (toolbar) toolbar.style.display = 'none';
}

function updateStatusBarToolbar() {
  const topBand = dom.previewTopBand;
  if (!topBand) return;
  const color = dom.toolbarStatusBarColor?.value || '#e0473d';
  const color2 = dom.toolbarStatusBarColor2?.value || '#3f7fe0';
  const opacity = dom.toolbarStatusBarOpacity?.value || 25;
  const useGradient = dom.toolbarStatusBarGradient?.checked;

  const alpha = opacity / 100;
  const hexToRgba = (hex, a) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  };

  let background;
  if (useGradient) {
    background = `linear-gradient(90deg, ${hexToRgba(color, alpha)} 0%, ${hexToRgba(color2, alpha)} 100%)`;
  } else {
    background = hexToRgba(color, alpha);
  }
  topBand.style.background = background;

  // 同步到 currentConfig
  if (!currentConfig) currentConfig = {};
  if (!currentConfig.theme) currentConfig.theme = {};
  if (!currentConfig.theme.statusBar) currentConfig.theme.statusBar = {};
  currentConfig.theme.statusBar.background = background;
  currentConfig.theme.statusBar.color = dom.toolbarStatusBarColor?.value || '';
}

// ==================== 背景工具栏 ====================
function showBackgroundToolbar() {
  const toolbar = dom.backgroundToolbar;
  if (!toolbar) return;
  toolbar.style.display = 'block';
  const toolbarWidth = toolbar.offsetWidth || 220;
  const toolbarHeight = toolbar.offsetHeight || 240;
  let left = 20;
  let top = 80;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (left + toolbarWidth > vw) left = vw - toolbarWidth - 8;
  if (left < 8) left = 8;
  if (top + toolbarHeight > vh) top = vh - toolbarHeight - 8;
  if (top < 8) top = 8;
  toolbar.style.left = `${left}px`;
  toolbar.style.top = `${top}px`;
}

function hideBackgroundToolbar() {
  const toolbar = dom.backgroundToolbar;
  if (toolbar) toolbar.style.display = 'none';
}

function updateBackgroundToolbar() {
  const bgType = dom.toolbarBgType?.value || 'color';
  dom.bgColorPanel.style.display = bgType === 'color' ? 'block' : 'none';
  dom.bgGradientPanel.style.display = bgType === 'gradient' ? 'block' : 'none';
  dom.bgImagePanel.style.display = bgType === 'image' ? 'block' : 'none';

  if (!currentConfig) currentConfig = {};
  if (!currentConfig.theme) currentConfig.theme = {};
  const theme = currentConfig.theme;
  theme.backgroundType = bgType;

  if (bgType === 'color') {
    theme.backgroundColor = dom.toolbarBgColor?.value || '#07080b';
  } else if (bgType === 'gradient') {
    if (!theme.backgroundGradient) theme.backgroundGradient = {};
    theme.backgroundGradient.start = dom.toolbarBgGradientStart?.value || '#11141b';
    theme.backgroundGradient.end = dom.toolbarBgGradientEnd?.value || '#07080b';
    theme.backgroundGradient.angle = Number(dom.toolbarBgGradientAngle?.value || 135);
  } else if (bgType === 'image') {
    if (!theme.backgroundImageSettings) theme.backgroundImageSettings = {};
    theme.backgroundImageSettings.opacity = Number(dom.toolbarBgImageOpacity?.value || 100) / 100;
    theme.backgroundImageSettings.scaleX = Number(dom.toolbarBgImageScaleX?.value || 100);
    theme.backgroundImageSettings.scaleY = Number(dom.toolbarBgImageScaleY?.value || 100);
    theme.backgroundImageSettings.offsetX = Number(dom.toolbarBgImageOffsetX?.value || 0);
    theme.backgroundImageSettings.offsetY = Number(dom.toolbarBgImageOffsetY?.value || 0);
  }

  applyBackgroundToPreview(theme);
}

// ==================== 文本拖动 ====================
function bindTextDragAndEdit() {
  const preview = dom.timerPreview;
  if (!preview) return;

  let dragLayoutKey = null;
  let startX = 0;
  let startY = 0;
  let elStartX = 0;
  let elStartY = 0;

  preview.addEventListener('mousedown', (e) => {
    const editable = e.target.closest('[data-editable="text"]');
    if (!editable) return;
    if (isBackgroundEditMode) return; // 背景编辑模式下禁用文本编辑

    e.preventDefault();

    // 判断是点击还是拖动（根据移动距离）
    let isClick = true;

    dragLayoutKey = editable.getAttribute('data-layout-key');
    startX = e.clientX;
    startY = e.clientY;

    const transform = editable.style.transform;
    const match = transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
    elStartX = match ? parseFloat(match[1]) : 0;
    elStartY = match ? parseFloat(match[2]) : 0;

    let symElStartX = 0;
    let symElStartY = 0;
    const symKey = getSymmetricKey(dragLayoutKey);
    const symEl = symKey ? document.querySelector(`[data-layout-key="${symKey}"]`) : null;
    if (symEl) {
      const symTransform = symEl.style.transform;
      const symMatch = symTransform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
      symElStartX = symMatch ? parseFloat(symMatch[1]) : 0;
      symElStartY = symMatch ? parseFloat(symMatch[2]) : 0;
    }

    editable.classList.add('dragging');

    function onMove(ev) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        isClick = false;
      }

      // 边界限制（按预览缩放比例折算为设计坐标）
      const scale = previewScale || 1;
      const wrapper = dom.editorPreviewWrapper;
      const wrapperRect = wrapper.getBoundingClientRect();
      const elRect = editable.getBoundingClientRect();

      let newX = elStartX + dx / scale;
      let newY = elStartY + dy / scale;

      const topBand = dom.previewTopBand;
      const isInStatusBar = topBand && topBand.contains(editable);

      if (isInStatusBar) {
        const bandRect = topBand.getBoundingClientRect();
        const minX = (-elRect.left + bandRect.left) / scale + elStartX;
        const maxX = (bandRect.right - elRect.right) / scale + elStartX;
        const minY = (-elRect.top + bandRect.top) / scale + elStartY;
        const maxY = (bandRect.bottom - elRect.bottom) / scale + elStartY;
        newX = Math.max(minX, Math.min(maxX, newX));
        newY = Math.max(minY, Math.min(maxY, newY));
      } else {
        const minX = (-elRect.left + wrapperRect.left) / scale + elStartX;
        const maxX = (wrapperRect.right - elRect.right) / scale + elStartX;
        const minY = (-elRect.top + wrapperRect.top) / scale + elStartY;
        const maxY = (wrapperRect.bottom - elRect.bottom) / scale + elStartY;
        newX = Math.max(minX, Math.min(maxX, newX));
        newY = Math.max(minY, Math.min(maxY, newY));
      }

      editable.style.transform = `translate(${newX}px, ${newY}px)`;

      // 对称移动：基于实际移动距离（考虑边界限制后）
      if (symEl) {
        // 实际水平位移 = 边界限制后的新位置 - 起始位置
        const actualDx = newX - elStartX;
        // 镜像移动：对称元素向相反方向移动相同距离
        const symNewX = symElStartX - actualDx;
        const symNewY = symElStartY + (newY - elStartY);
        symEl.style.transform = `translate(${symNewX}px, ${symNewY}px)`;
      }
    }

    function onUp(_ev) {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      editable.classList.remove('dragging');

      if (isClick) {
        showTextToolbar(editable, dragLayoutKey);
      }

      dragLayoutKey = null;
    }

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  preview.addEventListener('click', (e) => {
    if (isBackgroundEditMode) return;
    const timerEl = e.target.closest('.single-timer, .dual-time');
    if (!timerEl || !preview.contains(timerEl)) return;
    showTimerFontToolbar(timerEl);
  });
}

// ==================== 状态栏高度拖拽 ====================
function bindStatusBarResize() {
  const handle = dom.topBandResizeHandle;
  const topBand = dom.previewTopBand;
  if (!handle || !topBand) return;

  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    isResizingStatusBar = true;
    statusBarStartHeight = parseFloat(getComputedStyle(topBand).height);
    resizeStartY = e.clientY;

    function onMove(ev) {
      if (!isResizingStatusBar) return;
      const scale = previewScale || 1;
      const dy = (ev.clientY - resizeStartY) / scale;
      const newHeight = Math.max(40, Math.min(200, statusBarStartHeight + dy));
      topBand.style.height = '';
      topBand.style.minHeight = `${newHeight}px`;
    }

    function onUp() {
      isResizingStatusBar = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  // 点击状态栏空白区域显示工具栏
  topBand.addEventListener('click', (e) => {
    if (e.target.closest('[data-editable="text"]') || e.target === handle) return;
    if (isBackgroundEditMode) return;
    showStatusBarToolbar();
  });
}

// ==================== 背景编辑模式 ====================
function bindBackgroundEditMode() {
  const btn = dom.editBackgroundBtn;
  const wrapper = dom.editorPreviewWrapper;
  if (!btn || !wrapper) return;

  btn.addEventListener('click', () => {
    isBackgroundEditMode = !isBackgroundEditMode;
    wrapper.classList.toggle('bg-edit-mode', isBackgroundEditMode);
    btn.setAttribute('aria-pressed', String(isBackgroundEditMode));
    btn.textContent = isBackgroundEditMode ? '退出背景编辑' : '修改背景相关设置';

    if (isBackgroundEditMode) {
      showBackgroundToolbar();
      hideTextToolbar();
      hideStatusBarToolbar();
    } else {
      hideBackgroundToolbar();
    }
  });
}

function restoreDefaultPreviewLayout() {
  if (!currentConfig) return;
  const savedText = currentConfig.layout || {};
  const layout = defaultLayout();

  Object.entries(savedText).forEach(([key, settings]) => {
    if (typeof settings?.text === 'string') {
      layout[key] = { ...(layout[key] || {}), text: settings.text };
    }
  });

  currentConfig.layout = layout;
  applyLayoutToPreview(layout);
  showToast('已恢复预览文字默认布局，文字内容已保留', 'info');
}

// ==================== 工具栏拖动 ====================
function bindToolbarDrag(toolbarId, headerSelector) {
  const toolbar = document.getElementById(toolbarId);
  if (!toolbar) return;
  const header = toolbar.querySelector(headerSelector);
  if (!header) return;

  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let toolbarStartX = 0;
  let toolbarStartY = 0;

  header.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    const rect = toolbar.getBoundingClientRect();
    toolbarStartX = rect.left;
    toolbarStartY = rect.top;

    function onMove(ev) {
      if (!isDragging) return;
      const dx = ev.clientX - dragStartX;
      const dy = ev.clientY - dragStartY;
      toolbar.style.left = `${toolbarStartX + dx}px`;
      toolbar.style.top = `${toolbarStartY + dy}px`;
      toolbar.style.right = 'auto';
    }

    function onUp() {
      isDragging = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

// ==================== 初始化绑定 ====================
cacheDom();
initPreviewScale();
renderFonts();
loadConfig().then(showMigrationNoticeIfNeeded);
if (window.electronAPI?.isDesktopApp) loadSystemFonts();
bindSegmentActions();
bindSegmentNavDragDrop();
bindTextDragAndEdit();
bindStatusBarResize();
bindBackgroundEditMode();
document.getElementById('resetPreviewLayoutBtn')?.addEventListener('click', restoreDefaultPreviewLayout);

bindToolbarDrag('textEditToolbar', '.toolbar-header');
bindToolbarDrag('timerFontToolbar', '.toolbar-header');
bindToolbarDrag('statusBarToolbar', '.toolbar-header');
bindToolbarDrag('backgroundToolbar', '.toolbar-header');

dom.textToolbarClose?.addEventListener('click', hideTextToolbar);
dom.timerFontToolbarClose?.addEventListener('click', hideTimerFontToolbar);
dom.statusBarToolbarClose?.addEventListener('click', hideStatusBarToolbar);
dom.bgToolbarClose?.addEventListener('click', hideBackgroundToolbar);
dom.migrationCloseBtn?.addEventListener('click', hideMigrationNotification);

dom.toolbarTextContent?.addEventListener('input', updateTextToolbar);
dom.toolbarFontFamily?.addEventListener('change', updateTextToolbar);
dom.toolbarFontWeight?.addEventListener('change', updateTextToolbar);
dom.toolbarFontSize?.addEventListener('input', updateTextToolbar);
dom.toolbarTextColor?.addEventListener('input', updateTextToolbar);
dom.timerFontFamilySelect?.addEventListener('change', updateTimerFontToolbar);
dom.timerFontWeightSelect?.addEventListener('change', updateTimerFontToolbar);

dom.toolbarStatusBarColor?.addEventListener('input', updateStatusBarToolbar);
dom.toolbarStatusBarOpacity?.addEventListener('input', updateStatusBarToolbar);
dom.toolbarStatusBarColor2?.addEventListener('input', updateStatusBarToolbar);
dom.toolbarStatusBarGradient?.addEventListener('change', updateStatusBarToolbar);

dom.toolbarBgType?.addEventListener('change', updateBackgroundToolbar);
dom.toolbarBgColor?.addEventListener('input', updateBackgroundToolbar);
dom.toolbarBgGradientStart?.addEventListener('input', updateBackgroundToolbar);
dom.toolbarBgGradientEnd?.addEventListener('input', updateBackgroundToolbar);
dom.toolbarBgGradientAngle?.addEventListener('input', updateBackgroundToolbar);
dom.toolbarBgImageOpacity?.addEventListener('input', updateBackgroundToolbar);
dom.toolbarBgImageScaleX?.addEventListener('input', updateBackgroundToolbar);
dom.toolbarBgImageScaleY?.addEventListener('input', updateBackgroundToolbar);
dom.toolbarBgImageOffsetX?.addEventListener('input', updateBackgroundToolbar);
dom.toolbarBgImageOffsetY?.addEventListener('input', updateBackgroundToolbar);

dom.previewSegmentSelect?.addEventListener('change', (event) => {
  const index = parseInt(event.target.value, 10);
  if (!Number.isNaN(index)) updatePreviewForSegment(index);
});

dom.previewAspectRatioSelect?.addEventListener('change', (event) => {
  if (!currentConfig) return;
  currentConfig.display = {
    ...DEFAULT_DISPLAY_SETTINGS,
    ...currentConfig.display,
    aspectRatio: window.DebateTimerDisplay.normalizeAspectRatio(event.target.value)
  };
  applyPreviewDisplaySettings(currentConfig.display);
});

dom.previewZoomSelect?.addEventListener('change', (event) => {
  if (!currentConfig) return;
  currentConfig.display = {
    ...DEFAULT_DISPLAY_SETTINGS,
    ...currentConfig.display,
    previewZoom: Number(event.target.value)
  };
  updatePreviewScale();
});

dom.toolbarBgImage?.addEventListener('change', (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (!currentConfig) currentConfig = {};
    if (!currentConfig.theme) currentConfig.theme = {};
    currentConfig.theme.backgroundImage = reader.result;
    // 新图片导入时自动铺满全屏
    if (!currentConfig.theme.backgroundImageSettings) currentConfig.theme.backgroundImageSettings = {};
    currentConfig.theme.backgroundImageSettings.scaleX = 100;
    currentConfig.theme.backgroundImageSettings.scaleY = 100;
    // 同步更新工具栏滑块
    const scaleXInput = dom.toolbarBgImageScaleX;
    const scaleYInput = dom.toolbarBgImageScaleY;
    if (scaleXInput) scaleXInput.value = 100;
    if (scaleYInput) scaleYInput.value = 100;
    applyBackgroundToPreview(currentConfig.theme);
  };
  reader.readAsDataURL(file);
});

dom.refreshSystemFontsBtn?.addEventListener('click', () => loadSystemFonts(true));

dom.embeddedFontFiles?.addEventListener('change', async (event) => {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  if (!files.length) return;
  const accepted = window.confirm(
    '请确认这些字体的许可允许将字体文件嵌入并随独立计时器分发。系统自带字体通常不允许再分发；仅继续导入您有权分发的字体。'
  );
  if (!accepted) return;
  try {
    const importedFonts = await Promise.all(files.map(readEmbeddedFont));
    if (!currentConfig) throw new Error('配置尚未加载，无法导入字体');
    currentConfig.theme = currentConfig.theme || {};
    const embeddedFonts = new Map(
      (Array.isArray(currentConfig.theme.embeddedFonts) ? currentConfig.theme.embeddedFonts : []).map((font) => [
        font.family,
        font
      ])
    );
    importedFonts.forEach((font) => embeddedFonts.set(font.family, font));
    currentConfig.theme.embeddedFonts = [...embeddedFonts.values()];
    renderFonts();
    applyCustomFontToPreview(currentConfig.theme);
    showToast(`已导入 ${importedFonts.length} 种字体，可在字体列表中选择`, 'info');
  } catch (error) {
    log('error', `导入字体失败: ${error.message}`);
    showToast(`导入字体失败：${error.message}`, 'error');
  }
});

// 点击空白处关闭工具栏
document.addEventListener('click', (e) => {
  if (!e.target.closest('#textEditToolbar') && !e.target.closest('[data-editable="text"]')) {
    hideTextToolbar();
  }
  if (
    !e.target.closest('#timerFontToolbar') &&
    !e.target.closest('#timerPreview .single-timer') &&
    !e.target.closest('#timerPreview .dual-time')
  ) {
    hideTimerFontToolbar();
  }
  if (!e.target.closest('#statusBarToolbar') && !e.target.closest('#previewTopBand')) {
    hideStatusBarToolbar();
  }
});

document.querySelectorAll('.editor-nav-item').forEach((el) => {
  el.addEventListener('click', () => {
    const panel = el.getAttribute('data-panel');
    if (panel) switchPanel(panel);
  });
});

const topbarActionsMenu = document.getElementById('topbarActionsMenu');
document.addEventListener('click', (event) => {
  if (topbarActionsMenu?.open && !topbarActionsMenu.contains(event.target)) {
    topbarActionsMenu.open = false;
  }
});
topbarActionsMenu?.addEventListener('click', (event) => {
  if (event.target.closest('button')) topbarActionsMenu.open = false;
});

dom.addScheduleItemBtn?.addEventListener('click', addScheduleItem);
dom.showJudgesToggle?.addEventListener('change', () => {
  if (!currentConfig) return;
  currentConfig.showJudges = dom.showJudgesToggle.checked;
  updatePreviewJudgeBar();
});
dom.globalJudgeInputs?.forEach((input, judgeIndex) => {
  input?.addEventListener('input', () => {
    if (!currentConfig) return;
    currentConfig.judges = normalizeJudgeList(currentConfig.judges);
    currentConfig.judges[judgeIndex] = input.value;
  });
});
dom.scheduleList?.addEventListener('input', (event) => {
  const input = event.target.closest('[data-field]');
  if (!input || input.type === 'file') return;
  const index = parseInt(input.dataset.index, 10);
  const field = input.dataset.field;
  if (!currentConfig?.schedule || Number.isNaN(index) || !field) return;
  if (field === 'judges' && input.dataset.judgeIndex !== undefined) {
    const judgeIndex = parseInt(input.dataset.judgeIndex, 10);
    if (Number.isNaN(judgeIndex)) return;
    const item = currentConfig.schedule[index];
    item.judges = normalizeJudgeList(item.judges);
    item.judges[judgeIndex] = input.value;
    return;
  }
  currentConfig.schedule[index][field] = input.value;
});
dom.scheduleList?.addEventListener('change', (event) => {
  const input = event.target.closest('input[type="file"][data-field]');
  if (!input) return;
  const field = input.dataset.field;
  if (field !== 'affirmativeLogo' && field !== 'negativeLogo') return;
  const index = parseInt(input.dataset.index, 10);
  const file = input.files?.[0];
  if (Number.isNaN(index) || !file) return;
  handleLogoFileSelect(index, field, file);
  input.value = '';
});
dom.scheduleList?.addEventListener('click', (event) => {
  const clearBtn = event.target.closest('button[data-logo-clear-index]');
  if (clearBtn) {
    const index = parseInt(clearBtn.dataset.logoClearIndex, 10);
    const field = clearBtn.dataset.logoClearField;
    if (!Number.isNaN(index) && field && currentConfig?.schedule?.[index]) {
      currentConfig.schedule[index][field] = '';
      renderSchedule(currentConfig.schedule);
    }
    return;
  }
  const btn = event.target.closest('button[data-action]');
  if (!btn) return;
  const index = parseInt(btn.dataset.index, 10);
  if (Number.isNaN(index)) return;
  const action = btn.dataset.action;
  if (action === 'delete') {
    removeScheduleItem(index);
  }
});

dom.saveBtn.addEventListener('click', saveConfig);
dom.importConfigBtn.addEventListener('click', async () => {
  log('info', '导入配置');
  const result = await window.electronAPI.importConfig();
  if (result?.ok) {
    log('info', `配置已导入: ${result.path}`);
    if (result.warnings && result.warnings.length > 0) {
      const message = `配置已导入，但存在以下问题：\n\n${result.warnings.join('\n')}`;
      if (typeof showToast === 'function') {
        showToast(message.replace(/\n/g, '<br>'), 'warning', 6000);
      } else {
        alert(message);
      }
    } else {
      alert(`配置已导入：${result.path}`);
    }
    await loadConfigFromImport(result.config);
  } else {
    log('warn', `导入配置失败: ${result?.error || '未知错误'}`);
    alert(`导入失败：${result?.error || '未知错误'}`);
  }
});

dom.exportConfigBtn.addEventListener('click', async () => {
  log('info', '导出配置');
  const result = await window.electronAPI.exportConfig(gatherConfig());
  if (result?.ok) {
    log('info', `配置已导出: ${result.path}`);
    alert(`配置已导出到：${result.path}`);
  }
});

const exportProgressOverlay = dom.exportProgressOverlay;
const exportProgressBar = dom.exportProgressBar;
const exportProgressText = dom.exportProgressText;

if (window.electronAPI?.onExportProgress) {
  window.electronAPI.onExportProgress(({ percent, message }) => {
    if (!exportProgressOverlay || !exportProgressBar || !exportProgressText) return;
    exportProgressBar.style.width = `${percent}%`;
    exportProgressText.textContent = message || '';
    if (percent >= 100) {
      setTimeout(() => exportProgressOverlay.classList.remove('active'), 400);
    }
  });
}

dom.exportTimerBtn.addEventListener('click', async () => {
  log('info', '导出独立计时器');
  if (exportProgressOverlay) {
    exportProgressBar.style.width = '0%';
    exportProgressText.textContent = '准备中...';
    exportProgressOverlay.classList.add('active');
  }
  try {
    const config = gatherConfig();
    const embeddedFonts = config.theme.embeddedFonts || [];
    if (
      (embeddedFonts.length || config.theme.customFont) &&
      !window.confirm('独立计时器将内嵌配置中的字体文件。请确认您有权将这些字体随软件一同分发。')
    ) {
      return;
    }
    const embeddedFamilies = new Set(embeddedFonts.map((font) => font.family));
    if (config.theme.customFont) embeddedFamilies.add(config.theme.customFontName || 'CustomFont');
    const timerFontFamily = String(config.theme.tokens?.timerFontFamily || '').trim();
    // 含逗号的是预设字体栈（如 Bahnschrift 回退链），只有单个自定义字体需要提醒
    const customTimerFonts =
      timerFontFamily && !timerFontFamily.includes(',') ? [timerFontFamily.replace(/^['"]+|['"]+$/g, '')] : [];
    const usedFonts = new Set([
      config.theme.fontFamily,
      ...(config.theme.customFont ? [config.theme.customFontName || 'CustomFont'] : []),
      ...customTimerFonts,
      ...Object.values(config.layout || {})
        .map((item) => item?.fontFamily)
        .filter(Boolean)
    ]);
    const nonEmbeddedFonts = [...usedFonts].filter(
      (font) => font && !embeddedFamilies.has(font) && !['system-ui', 'sans-serif', 'serif', 'monospace'].includes(font)
    );
    if (
      nonEmbeddedFonts.length &&
      !window.confirm(
        `以下字体尚未嵌入配置，导出时会尝试从本机字体目录自动打包：${nonEmbeddedFonts.join('、')}\n若本机找不到对应字体文件，目标设备将回退为默认字体而无法保持相同外观。是否继续导出？`
      )
    ) {
      return;
    }
    const result = await window.electronAPI.exportStandalone(config);
    if (result?.ok) {
      log('info', `独立计时器已导出: ${result.path}`);
      if (result.message) {
        alert(result.message);
        return;
      }
      let changelogLine = '';
      try {
        const summary = await window.electronAPI.getLatestChangelog();
        if (summary) {
          const firstLine = (summary.split(/\r?\n/)[0] || '').replace(/^#+\s*/, '').trim();
          changelogLine = `\n\n最新更新日志：${firstLine}（可在顶部更新提示中查看完整摘要）`;
        }
      } catch (e) {
        log('warn', `获取最新更新日志失败: ${e.message}`);
      }
      alert(
        `独立计时器已导出到：${result.path}\n说明：这是一个安装程序，运行后会在本地安装并创建桌面和开始菜单快捷方式。${changelogLine}`
      );
    } else {
      log('error', `导出独立计时器失败: ${result?.error || '未知错误'}`);
      alert(`导出失败：${result?.error || '未知错误'}`);
    }
  } finally {
    if (exportProgressOverlay) {
      exportProgressOverlay.classList.remove('active');
    }
  }
});

dom.addNoneBtn.addEventListener('click', () => addSegmentPreset('none', '无计时', 0, undefined));
dom.addSpeechBtn.addEventListener('click', () => addSegmentPreset('single_speech', '陈词', 180, 'affirmative'));
dom.addQuestionBtn.addEventListener('click', () => addSegmentPreset('single_question', '质询', 60, 'affirmative'));
dom.addNeutralBtn.addEventListener('click', () => addSegmentPreset('neutral_timer', '中场暂停', 300, undefined));
dom.addDebateBtn.addEventListener('click', () => addSegmentPreset('dual_debate', '对辩', 120, 'affirmative'));
dom.addFreeDebateBtn.addEventListener('click', () => addSegmentPreset('dual_debate', '自由辩论', 240, 'affirmative'));
dom.openTimerBtn.addEventListener('click', () => window.electronAPI.openTimer());

const aboutOverlay = dom.aboutOverlay;
const aboutVersion = dom.aboutVersion;
const aboutCloseBtn = dom.aboutCloseBtn;
const aboutBtn = dom.aboutBtn;

async function showAbout() {
  if (!aboutOverlay || !aboutVersion) return;
  try {
    const version = await window.electronAPI.getAppVersion();
    aboutVersion.textContent = `版本号：${version}`;
  } catch (e) {
    aboutVersion.textContent = '版本号：未知';
  }
  aboutOverlay.classList.add('active');
}

function hideAbout() {
  if (aboutOverlay) aboutOverlay.classList.remove('active');
}

aboutBtn?.addEventListener('click', showAbout);
aboutCloseBtn?.addEventListener('click', hideAbout);
aboutOverlay?.addEventListener('click', (e) => {
  if (e.target === aboutOverlay) hideAbout();
});

// ==================== 模板功能 ====================
const templateModal = dom.templateModal;
const templateList = dom.templateList;

function showTemplateModal() {
  if (!templateModal) return;
  templateModal.classList.add('active');
  loadAndRenderTemplates();
}

function hideTemplateModal() {
  if (!templateModal) return;
  templateModal.classList.remove('active');
}

function slugifyName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function createTemplateItem(template) {
  const item = document.createElement('div');
  item.className = 'template-item';
  const overriddenBadge = template.overridden ? '<span class="template-overridden">（已覆盖）</span>' : '';
  const canDelete = !template.builtin || template.overridden;
  item.innerHTML = `
    <div class="template-info">
      <strong>${escapeHtml(template.name)}${overriddenBadge}</strong>
      <span>${escapeHtml(template.description || '')}</span>
    </div>
    <div class="template-actions">
      <button class="btn btn-accent" type="button" data-template-id="${escapeHtml(template.id)}">载入</button>
      ${canDelete ? `<button class="btn" type="button" data-template-delete-id="${escapeHtml(template.id)}">删除</button>` : ''}
    </div>
  `;
  return item;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadAndRenderTemplates() {
  if (!templateList) return;
  templateList.innerHTML = '<p class="template-loading">加载中...</p>';

  try {
    const templates = await window.electronAPI.getTemplates();
    const sorted = templates.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-CN'));

    templateList.innerHTML = '';

    if (sorted.length === 0) {
      templateList.innerHTML = '<p class="template-empty">暂无模板</p>';
    } else {
      sorted.forEach((template) => {
        templateList.appendChild(createTemplateItem(template));
      });
    }
  } catch (err) {
    log('error', `加载模板列表失败: ${err?.message || err}`);
    templateList.innerHTML = '<p class="template-empty">加载失败</p>';
  }
}

async function applyTemplateById(id) {
  try {
    const result = await window.electronAPI.applyTemplate(id);
    if (!result?.ok || !result.config) {
      alert(`载入模板失败：${result?.error || '未知错误'}`);
      return;
    }
    const confirmed = confirm('载入模板将覆盖当前配置，是否继续？');
    if (!confirmed) return;
    await loadConfigFromImport(result.config);
    hideTemplateModal();
    showToast('模板已载入', 'info');
    log('info', `已载入模板: ${id}`);
  } catch (err) {
    log('error', `载入模板失败: ${err?.message || err}`);
    alert(`载入模板失败：${err?.message || err}`);
  }
}

async function deleteTemplateById(id) {
  const confirmed = confirm('确定删除该模板吗？');
  if (!confirmed) return;
  try {
    const result = await window.electronAPI.deleteTemplate(id);
    if (!result?.ok) {
      alert(`删除失败：${result?.error || '未知错误'}`);
      return;
    }
    await loadAndRenderTemplates();
    if (result.restored) {
      showToast('已恢复默认模板', 'info');
      log('info', `已恢复默认模板: ${id}`);
    } else {
      showToast('模板已删除', 'info');
      log('info', `已删除模板: ${id}`);
    }
  } catch (err) {
    log('error', `删除模板失败: ${err?.message || err}`);
    alert(`删除失败：${err?.message || err}`);
  }
}

async function saveCurrentAsTemplate() {
  const name = prompt('请输入模板名称（同名模板将被覆盖）：');
  if (!name || !name.trim()) return;
  const id = slugifyName(name.trim());
  if (!id) {
    alert('模板名称无效，请使用字母、数字或中文');
    return;
  }
  try {
    const templates = await window.electronAPI.getTemplates();
    const existing = templates.find((template) => template.id === id);
    if (existing) {
      const message =
        existing.builtin && !existing.overridden
          ? `「${existing.name}」是内置模板，覆盖后将保存为你的自定义版本，是否继续？`
          : `模板「${existing.name}」已存在，是否覆盖？`;
      if (!confirm(message)) return;
    }
    const result = await window.electronAPI.saveTemplate(id, name.trim(), '', gatherConfig());
    if (!result?.ok) {
      alert(`保存失败：${result?.error || '未知错误'}`);
      return;
    }
    showToast(existing ? '模板已覆盖' : '模板已保存', 'info');
    log('info', `${existing ? '已覆盖' : '已保存'}模板: ${id}`);
  } catch (err) {
    log('error', `保存模板失败: ${err?.message || err}`);
    alert(`保存失败：${err?.message || err}`);
  }
}

if (templateModal) {
  templateModal.addEventListener('click', (e) => {
    if (e.target === templateModal) hideTemplateModal();
  });
}

templateModal?.querySelector('.template-modal-body')?.addEventListener('click', (e) => {
  const applyBtn = e.target.closest('[data-template-id]');
  const deleteBtn = e.target.closest('[data-template-delete-id]');
  if (applyBtn) {
    applyTemplateById(applyBtn.getAttribute('data-template-id'));
  } else if (deleteBtn) {
    deleteTemplateById(deleteBtn.getAttribute('data-template-delete-id'));
  }
});

dom.templateModalClose?.addEventListener('click', hideTemplateModal);
dom.loadTemplateBtn?.addEventListener('click', showTemplateModal);
dom.saveTemplateBtn?.addEventListener('click', saveCurrentAsTemplate);

// ==================== 自动更新提示 ====================
const updateNotification = dom.updateNotification;
const updateVersion = dom.updateVersion;
const updateChangelog = dom.updateChangelog;
const updateDownloadBtn = dom.updateDownloadBtn;
const updateRestartBtn = dom.updateRestartBtn;
const updateLaterBtn = dom.updateLaterBtn;
const updateSkipBtn = dom.updateSkipBtn;
const updateErrorText = dom.updateErrorText;

let pendingUpdateVersion = null;

function renderMarkdownToHtml(markdown) {
  if (!markdown) return '';
  const lines = markdown.trim().split(/\r?\n/);
  const out = [];
  let listItems = [];

  function flushList() {
    if (listItems.length === 0) return;
    out.push(`<ul style="margin:0;padding-left:16px;">${listItems.join('')}</ul>`);
    listItems = [];
  }

  for (const line of lines) {
    if (line.startsWith('- ')) {
      listItems.push(`<li>${line.slice(2).trim()}</li>`);
      continue;
    }
    flushList();
    const headingMatch = line.match(/^#{1,6}\s+(.*)$/);
    if (headingMatch) {
      out.push(`<strong>${headingMatch[1].trim()}</strong>`);
    } else if (line.trim() === '') {
      out.push('<br>');
    } else {
      out.push(line);
    }
  }
  flushList();
  return out.join('<br>');
}

function showUpdateNotification(version) {
  if (!updateNotification || !updateVersion) return;
  pendingUpdateVersion = version;
  updateVersion.textContent = version;
  if (updateChangelog) updateChangelog.innerHTML = '正在加载更新日志...';
  if (updateErrorText) updateErrorText.textContent = '';
  if (updateDownloadBtn) {
    updateDownloadBtn.style.display = '';
    updateDownloadBtn.textContent = '立即更新';
    updateDownloadBtn.disabled = false;
  }
  if (updateLaterBtn) updateLaterBtn.style.display = '';
  if (updateRestartBtn) updateRestartBtn.style.display = 'none';
  if (updateSkipBtn) updateSkipBtn.style.display = '';
  updateNotification.style.display = 'block';

  if (window.electronAPI?.getLatestChangelog) {
    window.electronAPI
      .getLatestChangelog()
      .then((summary) => {
        if (updateChangelog) {
          updateChangelog.innerHTML = summary ? renderMarkdownToHtml(summary) : '暂无更新日志摘要';
        }
      })
      .catch((e) => {
        log('error', `获取更新日志失败: ${e.message}`);
        if (updateChangelog) updateChangelog.textContent = '更新日志加载失败';
      });
  }
}

function hideUpdateNotification() {
  if (updateNotification) updateNotification.style.display = 'none';
}

if (window.electronAPI?.onUpdateAvailable) {
  window.electronAPI.onUpdateAvailable(({ version }) => {
    log('info', `收到可用更新: ${version}`);
    showUpdateNotification(version);
  });
}

if (window.electronAPI?.onUpdateDownloaded) {
  window.electronAPI.onUpdateDownloaded(() => {
    log('info', '更新已下载');
    if (updateDownloadBtn) updateDownloadBtn.style.display = 'none';
    if (updateLaterBtn) updateLaterBtn.style.display = 'none';
    if (updateSkipBtn) updateSkipBtn.style.display = 'none';
    if (updateRestartBtn) updateRestartBtn.style.display = '';
    if (updateErrorText) updateErrorText.textContent = '更新已下载，重启后安装';
  });
}

if (window.electronAPI?.onUpdateError) {
  window.electronAPI.onUpdateError(({ message }) => {
    log('error', `更新错误: ${message}`);
    if (updateErrorText) updateErrorText.textContent = `更新检查失败：${message}`;
  });
}

updateDownloadBtn?.addEventListener('click', async () => {
  if (!window.electronAPI?.startDownloadUpdate) return;
  updateDownloadBtn.textContent = '下载中...';
  updateDownloadBtn.disabled = true;
  try {
    await window.electronAPI.startDownloadUpdate();
  } catch (e) {
    log('error', `开始下载更新失败: ${e.message}`);
    if (updateErrorText) updateErrorText.textContent = `开始下载失败：${e.message}`;
    updateDownloadBtn.textContent = '立即更新';
    updateDownloadBtn.disabled = false;
  }
});

updateRestartBtn?.addEventListener('click', () => {
  if (!window.electronAPI?.quitAndInstall) return;
  window.electronAPI.quitAndInstall();
});

updateLaterBtn?.addEventListener('click', () => {
  hideUpdateNotification();
});

updateSkipBtn?.addEventListener('click', () => {
  if (window.electronAPI?.skipUpdate && pendingUpdateVersion) {
    window.electronAPI.skipUpdate(pendingUpdateVersion);
  }
  hideUpdateNotification();
});
