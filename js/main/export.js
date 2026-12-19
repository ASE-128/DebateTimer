const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const YAML = require('yaml');
const embeddedBinaries = require('../../vendor/embedded-binaries');
const pkg = require('../../package.json');
const builtInTemplates = require('./built-in-templates');
const { THEME_PRESETS } = require('./theme-presets');
const displaySettings = require('../display-settings');
const { getFonts2 } = require('font-list');
const subsetFont = require('subset-font');
const { trimElectronRuntime } = require('./runtime-trim');

const GENERIC_FONT_FAMILIES = new Set([
  'system-ui',
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'emoji',
  'math',
  'fangsong',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'ui-rounded'
]);

function splitFontFamilyList(value) {
  return String(value || '')
    .split(',')
    .map((part) => part.trim().replace(/^['"]+|['"]+$/g, ''))
    .filter(Boolean);
}

function collectUsedFontFamilies(config) {
  const families = new Set();
  const theme = config?.theme || {};
  const layout = config?.layout || {};

  splitFontFamilyList(theme.fontFamily).forEach((family) => families.add(family));
  splitFontFamilyList(theme.tokens?.timerFontFamily).forEach((family) => families.add(family));
  Object.values(layout).forEach((item) => {
    if (item && typeof item === 'object') {
      splitFontFamilyList(item.fontFamily).forEach((family) => families.add(family));
    }
  });

  return [...families].filter((family) => !GENERIC_FONT_FAMILIES.has(family.toLowerCase()));
}

function getWindowsFontRegistryEntries() {
  if (process.platform !== 'win32') return [];
  const script = [
    '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;',
    "$ErrorActionPreference='SilentlyContinue';",
    '$keys=@(',
    "  'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts',",
    "  'HKCU:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'",
    ');',
    '$items=@();',
    'foreach($k in $keys){',
    '  $p=Get-ItemProperty -Path $k;',
    '  if(-not $p){ continue }',
    '  $p.PSObject.Properties | Where-Object { $_.Name -notlike "PS*" } | ForEach-Object {',
    '    $items += [pscustomobject]@{ name = [string]$_.Name; file = [string]$_.Value }',
    '  }',
    '}',
    '$items | ConvertTo-Json -Compress -Depth 4'
  ].join(' ');

  try {
    const result = childProcess.spawnSync('powershell', ['-NoProfile', '-Command', script], {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024
    });
    if (result.status !== 0 || !result.stdout) return [];
    const parsed = JSON.parse(result.stdout.trim() || '[]');
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch (error) {
    log('warn', `读取系统字体注册表失败: ${error.message}`);
    return [];
  }
}

function resolveFontFilePath(fileValue) {
  const raw = String(fileValue || '').trim();
  if (!raw) return '';
  if (path.isAbsolute(raw)) return raw;
  const winDir = process.env.WINDIR || 'C:\\Windows';
  const systemFonts = path.join(winDir, 'Fonts', raw);
  if (fs.existsSync(systemFonts)) return systemFonts;
  const localFonts = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts', raw);
  if (localFonts && fs.existsSync(localFonts)) return localFonts;
  return systemFonts;
}

// 字体显示名与 Windows 字体注册表名称不一致时的匹配别名（小写）
const FONT_FAMILY_ALIASES = {
  新宋体: ['nsimsun']
};

const COMMON_CHINESE_CHARS = (() => {
  const decoder = new TextDecoder('gbk');
  let chars = '';
  // GB2312 一级汉字（16-55 区）即常用汉字 3755 字
  for (let row = 16; row <= 55; row++) {
    for (let col = 1; col <= 94; col++) {
      const ch = decoder.decode(Buffer.from([0xa0 + row, 0xa0 + col]));
      const code = ch.codePointAt(0);
      if (code >= 0x4e00 && code <= 0x9fff) chars += ch;
    }
  }
  return chars;
})();

const BASE_SUBSET_CHARS = (() => {
  let chars = '';
  for (let code = 0x20; code <= 0x7e; code++) chars += String.fromCharCode(code);
  return (
    chars +
    COMMON_CHINESE_CHARS +
    '，。！？：；、（）【】《》“”‘’…—·～￥％＋－＝／＼｜＜＞＠＃＆＊０１２３４５６７８９' +
    '赛前设置选择预设赛程或手动输入下方信息正方队伍辩题反方评委一二三开始计时环节跳转时间分秒确认取消返回队伍设置启动停止重置设结束全屏当前发言中辩论器赛事名称开场中立'
  );
})();

function collectUsedText(config) {
  const texts = [];
  const add = (value) => {
    if (typeof value === 'string' && !value.startsWith('data:')) texts.push(value);
  };
  add(config.eventName);
  Object.values(config.teams || {}).forEach(add);
  Object.values(config.topics || {}).forEach(add);
  Object.values(config.layout || {}).forEach((item) => add(item?.text));
  (config.segments || []).forEach((segment) => add(segment?.name));
  (config.judges || []).forEach(add);
  (config.schedule || []).forEach((item) => {
    add(item?.name);
    add(item?.affirmativeTeam);
    add(item?.negativeTeam);
    add(item?.affirmativeTopic);
    add(item?.negativeTopic);
    (item?.judges || []).forEach(add);
  });
  return texts.join('');
}

function getFontSubsetText(config) {
  return BASE_SUBSET_CHARS + collectUsedText(config);
}

function extractTtcFace(buffer) {
  if (buffer.length < 12 || buffer.toString('latin1', 0, 4) !== 'ttcf') return buffer;
  const numFonts = buffer.readUInt32BE(8);
  if (numFonts < 1) throw new Error('TTC 字体不包含任何字形');
  const faceOffset = buffer.readUInt32BE(12);
  const numTables = buffer.readUInt16BE(faceOffset + 4);
  const tables = [];
  let total = 12 + numTables * 16;
  for (let i = 0; i < numTables; i++) {
    const record = faceOffset + 12 + i * 16;
    const table = {
      tag: buffer.readUInt32BE(record),
      checksum: buffer.readUInt32BE(record + 4),
      offset: buffer.readUInt32BE(record + 8),
      length: buffer.readUInt32BE(record + 12)
    };
    table.newOffset = total;
    total += (table.length + 3) & ~3;
    tables.push(table);
  }
  const out = Buffer.alloc(total);
  out.writeUInt32BE(buffer.readUInt32BE(faceOffset), 0);
  out.writeUInt16BE(numTables, 4);
  buffer.copy(out, 6, faceOffset + 6, faceOffset + 12);
  tables.forEach((table, index) => {
    const record = 12 + index * 16;
    out.writeUInt32BE(table.tag, record);
    out.writeUInt32BE(table.checksum, record + 4);
    out.writeUInt32BE(table.newOffset, record + 8);
    out.writeUInt32BE(table.length, record + 12);
    buffer.copy(out, table.newOffset, table.offset, table.offset + table.length);
  });
  return out;
}

function parseFontDataUri(dataUri) {
  const match = /^data:font\/(ttf|otf|woff2);base64,([\s\S]+)$/i.exec(String(dataUri || ''));
  if (!match) return null;
  return { mime: match[1].toLowerCase(), buffer: Buffer.from(match[2], 'base64') };
}

async function subsetFontBuffer(buffer, text) {
  const faceBuffer = extractTtcFace(buffer);
  const subset = await subsetFont(faceBuffer, text, { targetFormat: 'woff2' });
  return { buffer: subset, data: `data:font/woff2;base64,${subset.toString('base64')}` };
}

function fontMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return (
    {
      '.ttf': 'font/ttf',
      '.otf': 'font/otf',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
      '.ttc': 'font/ttf'
    }[ext] || ''
  );
}

function collectSystemFontFilesForFamilies(families) {
  const wanted = new Map();
  families.forEach((family) => {
    const key = String(family || '')
      .trim()
      .toLowerCase();
    if (key) wanted.set(key, String(family).trim());
  });
  if (wanted.size === 0) return new Map();

  const entries = getWindowsFontRegistryEntries();
  const matches = new Map();
  wanted.forEach((_family, key) => matches.set(key, []));

  for (const entry of entries) {
    const name = String(entry?.name || '');
    const nameLower = name.toLowerCase();
    for (const [key, family] of wanted.entries()) {
      const aliases = FONT_FAMILY_ALIASES[key] || [];
      if (![key, ...aliases].some((term) => nameLower.includes(term))) continue;
      const filePath = resolveFontFilePath(entry?.file);
      const mime = fontMimeType(filePath);
      if (!filePath || !mime || !fs.existsSync(filePath)) continue;
      matches.get(key).push({ family, filePath, mime, registryName: name });
    }
  }

  return matches;
}

async function embedUsedSystemFonts(config) {
  const normalized = validateConfig(config);
  const usedFamilies = collectUsedFontFamilies(normalized);
  if (usedFamilies.length === 0) return { config: normalized, embeddedFamilies: [], missingFamilies: [] };

  const existing = new Map(
    (Array.isArray(normalized.theme?.embeddedFonts) ? normalized.theme.embeddedFonts : []).map((font) => [
      String(font.family || '')
        .trim()
        .toLowerCase(),
      font
    ])
  );
  const missingFamilies = [];
  const embeddedFamilies = [];
  const matchesByFamily = collectSystemFontFilesForFamilies(usedFamilies);
  const subsetText = getFontSubsetText(normalized);

  for (const [key, font] of existing) {
    const parsed = parseFontDataUri(font.data);
    if (!parsed || parsed.buffer.length === 0) continue;
    try {
      const subset = await subsetFontBuffer(parsed.buffer, subsetText);
      if (subset.buffer.length < parsed.buffer.length) {
        existing.set(key, { family: font.family, data: subset.data });
        log(
          'info',
          `已裁剪导入字体 ${font.family}: ${Math.round(parsed.buffer.length / 1024)}KB -> ${Math.round(subset.buffer.length / 1024)}KB`
        );
      }
    } catch (error) {
      log('warn', `裁剪导入字体失败 ${font.family}: ${error.message}`);
    }
  }

  for (const family of usedFamilies) {
    const key = family.toLowerCase();
    if (existing.has(key)) continue;
    const matches = matchesByFamily.get(key) || [];
    if (matches.length === 0) {
      missingFamilies.push(family);
      continue;
    }

    // Pick the best match for the family: prefer exact-ish regular face, then first.
    const scored = matches
      .map((match) => {
        const name = match.registryName.toLowerCase();
        let score = 0;
        if (name === key || name === `${key} (truetype)`) score += 100;
        if (name.startsWith(key + ' (') || name.startsWith(key + ' &')) score += 40;
        if (name.includes('regular')) score += 20;
        if (
          name.includes('bold') ||
          name.includes('italic') ||
          name.includes('light') ||
          name.includes('black') ||
          name.includes('semibold')
        ) {
          score -= 10;
        }
        return { ...match, score };
      })
      .sort((a, b) => b.score - a.score || a.registryName.localeCompare(b.registryName));
    const chosen = scored[0];

    try {
      const data = fs.readFileSync(chosen.filePath);
      // Guard against absurdly large font bundles bloating the installer too much.
      if (data.length > 30 * 1024 * 1024) {
        log('warn', `跳过字体 ${family}：文件过大 (${chosen.filePath})`);
        missingFamilies.push(family);
        continue;
      }
      let dataUri = `data:${chosen.mime};base64,${data.toString('base64')}`;
      try {
        const subset = await subsetFontBuffer(data, subsetText);
        if (subset.buffer.length < data.length) {
          dataUri = subset.data;
          log(
            'info',
            `已打包系统字体: ${family} <- ${chosen.filePath} (${Math.round(data.length / 1024)}KB -> ${Math.round(subset.buffer.length / 1024)}KB)`
          );
        } else {
          log('info', `已打包系统字体: ${family} <- ${chosen.filePath}`);
        }
      } catch (error) {
        log('warn', `裁剪字体失败 ${family}，回退完整字体: ${error.message}`);
        log('info', `已打包系统字体: ${family} <- ${chosen.filePath}`);
      }
      existing.set(key, { family, data: dataUri });
      embeddedFamilies.push(family);
    } catch (error) {
      log('warn', `打包系统字体失败 ${family}: ${error.message}`);
      missingFamilies.push(family);
    }
  }

  normalized.theme.embeddedFonts = [...existing.values()];
  return { config: normalized, embeddedFamilies, missingFamilies };
}

const projectRoot = path.join(__dirname, '..', '..');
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
const PREVIEW_ZOOMS = [0, 50, 75, 100, 125, 150];

const isElectron = !!(process.versions && process.versions.electron);
const isMainApp = isElectron && process.env.DEBATE_TIMER_TEST_MODE !== 'export';

const appDataRoot = isElectron
  ? path.join(app.getPath('appData'), 'DebateTimer')
  : path.join(require('os').homedir(), 'AppData', 'Roaming', 'DebateTimer');
if (isElectron) {
  app.setPath('userData', appDataRoot);
  app.setPath('cache', path.join(appDataRoot, 'cache'));
  app.setPath('temp', path.join(appDataRoot, 'temp'));
}

const userDataPath = isElectron ? app.getPath('userData') : appDataRoot;

function getLogDir() {
  return path.join(userDataPath, 'logs');
}

function getLogPath() {
  const logDir = getLogDir();
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const filename = `${y}${m}${d}.log`;
  return path.join(logDir, filename);
}

function log(level, message) {
  const now = new Date();
  const timestamp = now.toISOString().replace('T', ' ').slice(0, 23);
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  const fullTimestamp = `${timestamp}.${ms}`;
  const line = `[${fullTimestamp}] [${level.toUpperCase()}] ${message}\n`;
  try {
    const logPath = getLogPath();
    const logDir = path.dirname(logPath);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    fs.appendFileSync(logPath, line, 'utf8');
  } catch (e) {
    console.error('日志写入失败:', e.message);
  }
}

const configPath = path.join(userDataPath, 'config.json');

function ensureUserDataDir() {
  for (const target of [
    userDataPath,
    path.join(userDataPath, 'cache'),
    path.join(userDataPath, 'temp'),
    path.join(userDataPath, 'logs')
  ]) {
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
  }
}

function defaultConfig() {
  return {
    version: 5,
    display: { aspectRatio: displaySettings.DEFAULT_ASPECT_RATIO, previewZoom: 0 },
    eventName: '新建辩论赛事',
    teams: { affirmative: '正方', negative: '反方' },
    topics: { affirmative: '正方辩题', negative: '反方辩题' },
    theme: {
      preset: 'classic',
      colorMode: 'dark',
      backgroundType: 'color',
      backgroundImage: '',
      backgroundColor: '#07080b',
      backgroundGradient: { start: '#11141b', end: '#07080b', angle: 135 },
      fontFamily: 'system-ui',
      fontSizeScale: 1,
      customFont: '',
      customFontName: '',
      embeddedFonts: [],
      colors: {
        affirmative: '#e0473d',
        negative: '#3f7fe0',
        title: '#8fb0ff',
        text: '#f4f1ea',
        neutral: '#f4f1ea'
      },
      statusBar: {
        height: 80,
        background: 'linear-gradient(90deg, rgba(224, 71, 61, 0.22) 0%, rgba(63, 127, 224, 0.22) 100%)',
        color: ''
      },
      backgroundImageSettings: {
        opacity: 1,
        scaleX: 100,
        scaleY: 100,
        offsetX: 0,
        offsetY: 0
      },
      tokens: {
        radius: '16px',
        progressHeight: '4px',
        progressStyle: 'solid',
        controlStyle: 'default',
        motionEnabled: true,
        statusBarStyle: 'block',
        fwDisplay: 700,
        fwTitle: 900,
        fwBody: 700,
        fwCap: 600,
        fsCap: '11px',
        capTransform: 'uppercase',
        capSpacing: '2px',
        shadowLevel: 'default',
        timerFontFamily:
          "'Bahnschrift', 'DIN Alternate', 'JetBrains Mono', 'SF Mono', 'Cascadia Code', Consolas, 'Courier New', monospace",
        timerFontWeight: 0
      }
    },
    layout: {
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
        text: '正方发言中'
      },
      negativeSideLabel: {
        x: 0,
        y: 0,
        fontSize: 0,
        fontFamily: '',
        color: '',
        text: '反方发言中'
      },
      neutralSideLabel: {
        x: 0,
        y: 0,
        fontSize: 0,
        fontFamily: '',
        color: '',
        text: '中立计时中'
      },
      watermark: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '', text: '辩论计时器' },
      judges: { x: 0, y: 0, fontSize: 0, fontFamily: '', color: '' }
    },
    segments: [
      { id: 1, name: '开场', type: 'none', duration: 0 },
      { id: 2, name: '正方一辩·开篇陈词', type: 'single_speech', duration: 180, side: 'affirmative' },
      { id: 3, name: '反方一辩·开篇陈词', type: 'single_speech', duration: 180, side: 'negative' }
    ],
    logos: { affirmative: '', negative: '' },
    judges: [],
    showJudges: true,
    schedule: []
  };
}

function normalizeLayout(inputLayout, fallbackLayout) {
  if (!inputLayout || typeof inputLayout !== 'object') return fallbackLayout;
  const layout = Object.fromEntries(
    Object.entries(inputLayout).map(([key, val]) => [
      key,
      {
        x: Number(val?.x || 0),
        y: Number(val?.y || 0),
        fontSize: Number(val?.fontSize || 0),
        fontFamily: String(val?.fontFamily || ''),
        fontWeight: Number(val?.fontWeight || 0),
        color: String(val?.color || ''),
        text: String(val?.text || '')
      }
    ])
  );
  const sharedSettings = layout.sideLabel || fallbackLayout.sideLabel;
  Object.entries(SIDE_LABEL_LAYOUT_KEYS).forEach(([side, key]) => {
    if (!layout[key]) {
      layout[key] = {
        ...fallbackLayout[key],
        ...sharedSettings,
        text: SIDE_LABEL_DEFAULTS[side]
      };
    }
  });
  return layout;
}

function normalizeJudges(value) {
  const list = Array.isArray(value) ? value : [];
  return [0, 1, 2].map((index) => String(list[index] ?? '').trim());
}

function validateConfig(input) {
  const def = defaultConfig();
  if (!input || typeof input !== 'object') return def;
  const theme = input.theme || {};
  const display = input.display || {};
  const defTheme = def.theme;
  const aspectRatio =
    display.aspectRatio ||
    (display.width && display.height
      ? displaySettings.getNearestAspectRatio(display.width, display.height)
      : def.display.aspectRatio);
  const previewZoom = Number(display.previewZoom ?? 0);
  const normalized = {
    version: 5,
    display: {
      aspectRatio: displaySettings.normalizeAspectRatio(aspectRatio),
      previewZoom: PREVIEW_ZOOMS.includes(previewZoom) ? previewZoom : def.display.previewZoom
    },
    eventName: String(input.eventName || def.eventName),
    teams: {
      affirmative: String(input.teams?.affirmative || def.teams.affirmative),
      negative: String(input.teams?.negative || def.teams.negative)
    },
    topics: {
      affirmative: String(input.topics?.affirmative || def.topics.affirmative),
      negative: String(input.topics?.negative || def.topics.negative)
    },
    logos:
      input.logos && typeof input.logos === 'object'
        ? {
            affirmative: String(input.logos.affirmative || ''),
            negative: String(input.logos.negative || '')
          }
        : { affirmative: '', negative: '' },
    theme: {
      preset: ['classic', 'broadcast', 'restrained', 'vibrant'].includes(theme.preset) ? theme.preset : defTheme.preset,
      colorMode: ['dark', 'light'].includes(theme.colorMode) ? theme.colorMode : defTheme.colorMode,
      backgroundType: ['color', 'image', 'gradient'].includes(theme.backgroundType)
        ? theme.backgroundType
        : defTheme.backgroundType,
      backgroundImage: String(theme.backgroundImage || defTheme.backgroundImage),
      backgroundColor: String(theme.backgroundColor || defTheme.backgroundColor),
      backgroundGradient:
        theme.backgroundGradient && typeof theme.backgroundGradient === 'object'
          ? {
              start: String(theme.backgroundGradient.start || '#11141b'),
              end: String(theme.backgroundGradient.end || '#07080b'),
              angle: Number(theme.backgroundGradient.angle || 135)
            }
          : defTheme.backgroundGradient,
      fontFamily: String(theme.fontFamily || defTheme.fontFamily),
      fontSizeScale: Number(theme.fontSizeScale || defTheme.fontSizeScale),
      customFont: String(theme.customFont || defTheme.customFont),
      customFontName: String(theme.customFontName || defTheme.customFontName),
      embeddedFonts: Array.isArray(theme.embeddedFonts)
        ? theme.embeddedFonts
            .filter((font) => font && typeof font === 'object')
            .map((font) => ({
              family: String(font.family || ''),
              data: String(font.data || '')
            }))
            .filter(
              (font) =>
                /^[\p{L}\p{N}_ -]{1,80}$/u.test(font.family) && /^data:font\/(?:ttf|otf|woff2);base64,/i.test(font.data)
            )
        : [],
      colors: {
        affirmative: String(theme.colors?.affirmative || defTheme.colors.affirmative),
        negative: String(theme.colors?.negative || defTheme.colors.negative),
        title: String(theme.colors?.title || defTheme.colors.title),
        text: String(theme.colors?.text || defTheme.colors.text),
        neutral: String(theme.colors?.neutral || defTheme.colors.neutral)
      },
      statusBar:
        theme.statusBar && typeof theme.statusBar === 'object'
          ? {
              height: Number(theme.statusBar.height || 80),
              background: String(
                theme.statusBar.background ||
                  'linear-gradient(90deg, rgba(224, 71, 61, 0.22) 0%, rgba(63, 127, 224, 0.22) 100%)'
              ),
              color: String(theme.statusBar.color || '')
            }
          : defTheme.statusBar,
      backgroundImageSettings:
        theme.backgroundImageSettings && typeof theme.backgroundImageSettings === 'object'
          ? {
              opacity: Number(theme.backgroundImageSettings.opacity ?? 1),
              scaleX: Number(theme.backgroundImageSettings.scaleX ?? 100),
              scaleY: Number(theme.backgroundImageSettings.scaleY ?? 100),
              offsetX: Number(theme.backgroundImageSettings.offsetX ?? 0),
              offsetY: Number(theme.backgroundImageSettings.offsetY ?? 0)
            }
          : defTheme.backgroundImageSettings,
      tokens:
        theme.tokens && typeof theme.tokens === 'object'
          ? {
              radius: String(theme.tokens.radius || defTheme.tokens.radius),
              progressHeight: String(theme.tokens.progressHeight || defTheme.tokens.progressHeight),
              progressStyle: ['solid', 'gradient', 'line'].includes(theme.tokens.progressStyle)
                ? theme.tokens.progressStyle
                : defTheme.tokens.progressStyle,
              controlStyle: ['default', 'capsule', 'text', 'round-icon'].includes(theme.tokens.controlStyle)
                ? theme.tokens.controlStyle
                : defTheme.tokens.controlStyle,
              motionEnabled: Boolean(theme.tokens.motionEnabled ?? defTheme.tokens.motionEnabled),
              statusBarStyle: ['block', 'line', 'pill'].includes(theme.tokens.statusBarStyle)
                ? theme.tokens.statusBarStyle
                : defTheme.tokens.statusBarStyle,
              fwDisplay: Number(theme.tokens.fwDisplay || defTheme.tokens.fwDisplay),
              fwTitle: Number(theme.tokens.fwTitle || defTheme.tokens.fwTitle),
              fwBody: Number(theme.tokens.fwBody || defTheme.tokens.fwBody),
              fwCap: Number(theme.tokens.fwCap || defTheme.tokens.fwCap),
              fsCap: String(theme.tokens.fsCap || defTheme.tokens.fsCap),
              capTransform: ['uppercase', 'none'].includes(theme.tokens.capTransform)
                ? theme.tokens.capTransform
                : defTheme.tokens.capTransform,
              capSpacing: String(theme.tokens.capSpacing || defTheme.tokens.capSpacing),
              shadowLevel: ['none', 'light', 'layered', 'default'].includes(theme.tokens.shadowLevel)
                ? theme.tokens.shadowLevel
                : defTheme.tokens.shadowLevel,
              timerFontFamily: String(theme.tokens.timerFontFamily || defTheme.tokens.timerFontFamily),
              timerFontWeight: [100, 200, 300, 400, 500, 600, 700, 800, 900].includes(
                Number(theme.tokens.timerFontWeight)
              )
                ? Number(theme.tokens.timerFontWeight)
                : 0
            }
          : defTheme.tokens
    },
    layout: normalizeLayout(input.layout, def.layout),
    judges: normalizeJudges(input.judges),
    showJudges: input.showJudges !== false,
    segments: Array.isArray(input.segments)
      ? input.segments.map((seg, i) => ({
          id: i + 1,
          name: String(seg.name || '未命名环节'),
          type: ['none', 'single_speech', 'single_question', 'dual_debate', 'neutral_timer'].includes(seg.type)
            ? seg.type
            : 'none',
          duration: Math.max(0, Number(seg.duration || 0)),
          side: ['affirmative', 'negative', 'neutral'].includes(seg.side) ? seg.side : undefined
        }))
      : def.segments,
    schedule: Array.isArray(input.schedule)
      ? input.schedule.map((item, index) => ({
          id: String(item.id || `schedule-${index + 1}`),
          name: String(item.name || `赛程 ${index + 1}`),
          affirmativeTeam: String(item.affirmativeTeam || ''),
          negativeTeam: String(item.negativeTeam || ''),
          affirmativeTopic: String(item.affirmativeTopic || ''),
          negativeTopic: String(item.negativeTopic || ''),
          affirmativeLogo: String(item.affirmativeLogo || ''),
          negativeLogo: String(item.negativeLogo || ''),
          judges: normalizeJudges(item.judges)
        }))
      : []
  };

  // 旧版配置或仅导入赛程的配置没有顶层评委字段时，用首个已配置评委的赛程补全，
  // 让预览页和计时页能显示评委信息；显式保存为空数组时不回填。
  if (!Array.isArray(input.judges)) {
    const seed = normalized.schedule.find((item) => item.judges.some(Boolean));
    if (seed) normalized.judges = seed.judges.slice(0, 3);
  }
  return normalized;
}

function serializeConfig(config, filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.yaml' || ext === '.yml') {
    return YAML.stringify(config, { indent: 2 });
  }
  return JSON.stringify(config, null, 2);
}

function validateConfigWithWarnings(input) {
  const warnings = [];
  if (!input || typeof input !== 'object') {
    warnings.push('配置对象为空或无效，已使用默认配置');
    return { config: validateConfig(input), warnings };
  }

  if (!input.eventName) warnings.push('缺少 eventName，已使用默认赛事名称');
  if (!input.teams || typeof input.teams !== 'object') warnings.push('缺少 teams，已使用默认队伍名称');
  if (!input.topics || typeof input.topics !== 'object') warnings.push('缺少 topics，已使用默认辩题');
  if (!Array.isArray(input.segments)) warnings.push('缺少 segments，已使用默认环节列表');
  if (input.schedule !== undefined && !Array.isArray(input.schedule)) {
    warnings.push('schedule 字段不是数组，已重置为空数组');
  }

  const config = validateConfig(input);
  const validTypes = ['none', 'single_speech', 'single_question', 'dual_debate', 'neutral_timer'];
  const validSides = ['', 'affirmative', 'negative'];

  if (Array.isArray(input.segments)) {
    config.segments = input.segments.map((seg, i) => {
      const original = seg && typeof seg === 'object' ? seg : {};
      if (!validTypes.includes(original.type)) {
        warnings.push(`第 ${i + 1} 个环节 type 非法，已重置为 none`);
      }
      const duration = Number(original.duration);
      if (!Number.isFinite(duration) || duration < 0) {
        warnings.push(`第 ${i + 1} 个环节 duration 非法，已重置为 0`);
      }
      if (original.side !== undefined && !validSides.includes(original.side)) {
        warnings.push(`第 ${i + 1} 个环节 side 非法，已重置为空`);
      }
      return {
        id: i + 1,
        name: String(original.name || '未命名环节'),
        type: validTypes.includes(original.type) ? original.type : 'none',
        duration: Number.isFinite(duration) ? Math.max(0, duration) : 0,
        side: validSides.includes(original.side) ? original.side : ''
      };
    });
  }

  return { config, warnings };
}

function parseConfig(content, filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  let parsed;
  if (ext === '.yaml' || ext === '.yml') {
    try {
      parsed = YAML.parse(content);
    } catch (err) {
      throw new Error(`YAML 解析失败: ${err.message}`);
    }
  } else {
    try {
      parsed = JSON.parse(content);
    } catch (err) {
      throw new Error(`JSON 解析失败: ${err.message}`);
    }
  }
  return validateConfigWithWarnings(parsed);
}

function getBuiltInTemplates() {
  return builtInTemplates.getBuiltInTemplates(defaultConfig);
}

function slugify(name) {
  return (
    String(name)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'template'
  );
}

function getTemplatesDirectory(baseDir = userDataPath) {
  return path.join(baseDir, 'templates');
}

function ensureTemplatesDirectory(baseDir = userDataPath) {
  const dir = getTemplatesDirectory(baseDir);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

const getCustomTemplatesDir = getTemplatesDirectory;

function readCustomTemplates(baseDir = userDataPath) {
  const dir = ensureTemplatesDirectory(baseDir);
  const entries = fs.readdirSync(dir);
  const templates = [];
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    const filePath = path.join(dir, entry);
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const data = JSON.parse(raw);
      templates.push({
        id: String(data.id || path.basename(entry, '.json')),
        name: String(data.name || data.id || path.basename(entry, '.json')),
        description: String(data.description || ''),
        builtin: false,
        config: validateConfig(data.config)
      });
    } catch (e) {
      log('warn', `读取自定义模板失败 ${entry}: ${e.message}`);
    }
  }
  return templates;
}

function saveTemplate(id, name, description, config, baseDir = userDataPath) {
  if (!id || typeof id !== 'string' || id.trim() === '') {
    return { ok: false, error: '模板 ID 不能为空' };
  }
  const dir = ensureTemplatesDirectory(baseDir);
  const filePath = path.join(dir, `${id}.json`);
  const overwritten = fs.existsSync(filePath);
  const template = {
    id,
    name: String(name || id),
    description: String(description || ''),
    config: validateConfig(config)
  };
  fs.writeFileSync(filePath, JSON.stringify(template, null, 2), 'utf8');
  log('info', `模板已保存: ${filePath}`);
  return { ok: true, id, overwritten };
}

function deleteTemplate(id, baseDir = userDataPath) {
  if (!id || typeof id !== 'string') {
    return { ok: false, error: '模板 ID 不能为空' };
  }
  const dir = getTemplatesDirectory(baseDir);
  const filePath = path.join(dir, `${id}.json`);
  const builtInIds = new Set(getBuiltInTemplates().map((t) => t.id));
  const isBuiltIn = builtInIds.has(id);

  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
    log('info', `模板已删除: ${filePath}`);
    return { ok: true, restored: isBuiltIn };
  }

  if (!isBuiltIn) {
    return { ok: false, error: '模板不存在' };
  }
  return { ok: true, restored: false };
}

function saveCustomTemplate(name, config, baseDir = userDataPath) {
  return saveTemplate(slugify(name), name, '', config, baseDir);
}

function deleteCustomTemplate(nameOrId, baseDir = userDataPath) {
  const dir = getTemplatesDirectory(baseDir);
  if (!fs.existsSync(dir)) {
    return { ok: false, error: '模板目录不存在' };
  }
  const safeName = slugify(nameOrId);
  const directPath = path.join(dir, `${safeName}.json`);
  if (fs.existsSync(directPath)) {
    return deleteTemplate(safeName, baseDir);
  }
  const templates = readCustomTemplates(baseDir);
  const match = templates.find((t) => t.id === nameOrId || t.name === nameOrId);
  if (match) {
    return deleteTemplate(match.id, baseDir);
  }
  return { ok: false, error: '模板不存在' };
}

function getAllTemplates(baseDir = userDataPath) {
  const builtIns = getBuiltInTemplates();
  const custom = readCustomTemplates(baseDir);
  const customMap = new Map();
  for (const c of custom) {
    customMap.set(c.id, c);
  }

  const result = [];
  for (const t of builtIns) {
    const override = customMap.get(t.id);
    result.push({
      id: t.id,
      name: override ? override.name : t.name,
      description: override ? override.description : t.description,
      builtin: true,
      overridden: !!override,
      config: override ? override.config : t.config
    });
    customMap.delete(t.id);
  }

  for (const c of customMap.values()) {
    result.push({
      id: c.id,
      name: c.name,
      description: c.description,
      builtin: false,
      overridden: false,
      config: c.config
    });
  }

  return result;
}

let lastMigrationInfo = null;

function migrateConfigToV5(oldConfig) {
  if (!oldConfig || typeof oldConfig !== 'object') {
    return defaultConfig();
  }

  const cloned = JSON.parse(JSON.stringify(oldConfig));
  if (cloned.display && !cloned.display.aspectRatio && cloned.display.width && cloned.display.height) {
    cloned.display.aspectRatio = displaySettings.getNearestAspectRatio(cloned.display.width, cloned.display.height);
  }
  if (cloned.display) {
    delete cloned.display.width;
    delete cloned.display.height;
  }

  const bgSettings = cloned.theme?.backgroundImageSettings;
  if (bgSettings && typeof bgSettings === 'object' && bgSettings.scale !== undefined) {
    const scaleValue = (Number(bgSettings.scale) || 1) * 100;
    if (bgSettings.scaleX === undefined) bgSettings.scaleX = scaleValue;
    if (bgSettings.scaleY === undefined) bgSettings.scaleY = scaleValue;
    delete bgSettings.scale;
  }

  const deprecatedFields = ['sfxEnabled', 'sfxScript', 'sfxConfig', 'useSfx', 'winrarSfx', 'standaloneSfx'];
  for (const field of deprecatedFields) {
    if (cloned[field] !== undefined) {
      delete cloned[field];
    }
  }

  cloned.version = 5;
  return validateConfig(cloned);
}

function readConfig() {
  ensureUserDataDir();
  let migrated = false;
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, JSON.stringify(defaultConfig(), null, 2));
    log('info', '创建默认配置文件');
  } else {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (!raw.version || raw.version < 5) {
      const backupVersion = raw.version || 2;
      const backupPath = `${configPath}.v${backupVersion}.bak`;
      fs.writeFileSync(backupPath, JSON.stringify(raw, null, 2));
      log('info', `检测到旧版配置 (version=${raw.version ?? 'none'})，已备份到 ${backupPath}`);
      const migratedConfig = migrateConfigToV5(raw);
      fs.writeFileSync(configPath, JSON.stringify(migratedConfig, null, 2));
      log('info', '配置已迁移到 5.0 格式');
      lastMigrationInfo = { fromVersion: raw.version ?? null, backupPath };
      migrated = true;
    }
  }
  const config = validateConfig(JSON.parse(fs.readFileSync(configPath, 'utf8')));
  if (!migrated) {
    lastMigrationInfo = null;
  }
  log('info', '配置已加载');
  return config;
}

function writeConfig(data) {
  ensureUserDataDir();
  fs.writeFileSync(configPath, JSON.stringify(data, null, 2));
  log('info', '配置已保存');
  return readConfig();
}

function consumeMigrationInfo() {
  const info = lastMigrationInfo;
  lastMigrationInfo = null;
  return info;
}

function readAsset(...segments) {
  return fs.readFileSync(path.join(projectRoot, ...segments), 'utf8');
}

async function getSystemFonts() {
  const fonts = await getFonts2({ disableQuoting: true });
  return [...new Set(fonts.map((font) => String(font.familyName || '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
}

function getLatestChangelog() {
  const changelogPath = path.join(projectRoot, 'CHANGELOG.md');
  try {
    const content = fs.readFileSync(changelogPath, 'utf8');
    const lines = content.split(/\r?\n/);
    let start = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^##\s*\[\d+\.\d+\.\d+\]/.test(lines[i])) {
        start = i;
        break;
      }
    }
    if (start === -1) return '';

    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      if (/^##\s*\[\d+\.\d+\.\d+\]/.test(lines[i])) {
        end = i;
        break;
      }
    }

    return lines.slice(start, end).join('\n').trim();
  } catch (e) {
    log('error', `读取 CHANGELOG.md 失败: ${e.message}`);
    return '';
  }
}

function extractBody(html) {
  const match = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  const body = match ? match[1].trim() : html;
  return body.replace(/<script[\s\S]*?<\/script>/gi, '').trim();
}

function copyDir(src, dest, ignore = []) {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const lowerName = entry.name.toLowerCase();
    if (ignore.includes(lowerName)) continue;
    if (lowerName === 'uninst.exe' || lowerName.startsWith('uninstall')) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    try {
      if (entry.isDirectory()) {
        copyDir(srcPath, destPath, ignore);
      } else if (lowerName === 'default_app.asar') {
        continue;
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
    } catch (e) {
      log('warn', `复制 ${srcPath} -> ${destPath} 失败: ${e.message}`);
      throw new Error(`复制文件失败: ${srcPath} -> ${destPath}: ${e.message}`);
    }
  }
}

function stripControlChars(str) {
  let out = '';
  for (const ch of String(str || '')) {
    out += ch.codePointAt(0) < 0x20 ? ' ' : ch;
  }
  return out;
}

function getStandaloneDisplayName(config) {
  const eventName = stripControlChars((config && config.eventName) || '').trim();
  return eventName ? `${eventName}-辩论计时器` : '辩论计时器';
}

function sanitizeFileName(name) {
  const cleaned = stripControlChars(name)
    .replace(/[\\/:*?"<>|,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.\s]+$/, '');
  return cleaned.slice(0, 80) || 'debate-timer';
}

function generateStandaloneAppFiles(config, appDir) {
  config = validateConfig(config);
  fs.mkdirSync(path.join(appDir, 'styles'), { recursive: true });
  fs.mkdirSync(path.join(appDir, 'js'), { recursive: true });

  fs.writeFileSync(
    path.join(appDir, 'package.json'),
    JSON.stringify(
      {
        name: 'debate-timer-standalone',
        version: pkg.version || '1.0.0',
        main: 'main.js'
      },
      null,
      2
    )
  );

  const mainJs = `const { app, BrowserWindow, ipcMain } = require('electron');\nconst path = require('path');\nconst fs = require('fs');\nconst url = require('url');\n\napp.disableHardwareAcceleration();\napp.commandLine.appendSwitch('disable-gpu');\napp.commandLine.appendSwitch('disable-software-rasterizer');\napp.commandLine.appendSwitch('disable-gpu-compositing');\napp.commandLine.appendSwitch('disable-gpu-rasterization');\napp.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');\n\nconst userDataRoot = path.join(app.getPath('appData'), 'DebateTimerStandalone');\nconst cacheRoot = path.join(userDataRoot, 'Cache');\n\nfunction ensureDir(dir) {\n  try {\n    fs.mkdirSync(dir, { recursive: true });\n  } catch (e) {\n    console.error('Failed to create directory:', dir, e.message);\n  }\n}\n\nensureDir(userDataRoot);\nensureDir(cacheRoot);\napp.setPath('userData', userDataRoot);\napp.setPath('cache', cacheRoot);\napp.setAppUserModelId('DebateTimerStandalone');\n\nconsole.log('Standalone userData:', userDataRoot);\nconsole.log('Standalone cache:', cacheRoot);\n\nfunction createWindow() {\n  const timerHtmlPath = path.join(__dirname, 'timer.html');\n  if (!fs.existsSync(timerHtmlPath)) {\n    console.error('timer.html not found:', timerHtmlPath);\n  }\n\n  const win = new BrowserWindow({\n    width: 1500,\n    height: 950,\n    fullscreen: false,\n    autoHideMenuBar: true,\n    show: false,\n    icon: path.join(__dirname, 'electron-icon.ico'),\n    webPreferences: {\n      preload: path.join(__dirname, 'preload.js'),\n      contextIsolation: true,\n      nodeIntegration: false,\n      sandbox: false,\n      webSecurity: false,\n      allowRunningInsecureContent: true\n    }\n  });\n\n  win.once('ready-to-show', () => win.show());\n\n  win.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {\n    console.error('Page load failed:', errorCode, errorDescription);\n  });\n\n  win.webContents.on('render-process-gone', (event, details) => {\n    console.error('Renderer process gone:', details);\n  });\n\n  win.webContents.on('crashed', (event, killed) => {\n    console.error('Renderer crashed, killed:', killed);\n  });\n\n  const fileUrl = url.pathToFileURL(timerHtmlPath).href;\n  console.log('Loading URL:', fileUrl);\n  win.loadURL(fileUrl).catch((err) => {\n    console.error('loadURL failed:', err.message);\n  });\n\n  if (process.env.DEBATE_TIMER_DEVTOOLS === '1') {\n    win.webContents.openDevTools();\n  }\n}\n\napp.whenReady().then(() => {\n  ipcMain.handle('toggle-fullscreen', () => {\n    const win = BrowserWindow.getFocusedWindow();\n    if (win) win.setFullScreen(!win.isFullScreen());\n  });\n  createWindow();\n});\n\nprocess.on('uncaughtException', (err) => {\n  console.error('Uncaught exception:', err);\n});\n\napp.on('window-all-closed', () => {\n  if (process.platform !== 'darwin') app.quit();\n});\n`;
  const scaleOverride = "app.commandLine.appendSwitch('force-device-scale-factor', '1');";
  const standaloneMainJs = mainJs.replace(
    'app.disableHardwareAcceleration();',
    `${scaleOverride}\napp.disableHardwareAcceleration();`
  );
  if (standaloneMainJs === mainJs) {
    throw new Error('Standalone main process scale override insertion point was not found');
  }
  fs.writeFileSync(path.join(appDir, 'main.js'), standaloneMainJs);

  const preloadJs =
    "const { contextBridge, ipcRenderer } = require('electron');\n" +
    'const embeddedConfig = ' +
    JSON.stringify(config) +
    ';\n' +
    "contextBridge.exposeInMainWorld('electronAPI', {\n" +
    '  loadConfig: () => Promise.resolve(embeddedConfig),\n' +
    '  openEditor: () => Promise.resolve(),\n' +
    "  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),\n" +
    '  log: () => Promise.resolve(),\n' +
    '  onConfigUpdated: () => () => {}\n' +
    '});\n';
  fs.writeFileSync(path.join(appDir, 'preload.js'), preloadJs);

  const timerHtml = readAsset('timer.html');
  const bodyContent = extractBody(timerHtml)
    .replace(/<div[^>]*id=["']standaloneSetup["'][^>]*>[\s\S]*?<\/div>\s*<\/div>/i, '')
    .trim();

  function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  const standaloneProductName = getStandaloneDisplayName(config);
  const standaloneAuthor = pkg.author || 'DebateTimer';
  const standaloneTimerHtml =
    '<!doctype html>\n' +
    '<html lang="zh-CN">\n' +
    '<head>\n' +
    '  <meta charset="UTF-8">\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
    '  <meta name="author" content="' +
    standaloneAuthor +
    '">\n' +
    '  <title>' +
    standaloneProductName +
    '</title>\n' +
    '  <link rel="stylesheet" href="styles/variables.css">\n' +
    '  <link rel="stylesheet" href="styles/timer.css">\n' +
    '</head>\n' +
    '<body>\n' +
    '  ' +
    bodyContent +
    '\n' +
    '  <div id="standaloneSetup" class="standalone-setup">\n' +
    '    <div class="box">\n' +
    '      <h2>' +
    escapeHtml('赛前设置') +
    '</h2>\n' +
    '      <div id="ssScheduleSection" class="ss-schedule-section" style="display:none;">\n' +
    '        <h3>' +
    escapeHtml('选择预设赛程') +
    '</h3>\n' +
    '        <div id="ssScheduleList" class="ss-schedule-list"></div>\n' +
    '        <p class="ss-schedule-or">' +
    escapeHtml('或手动输入下方信息') +
    '</p>\n' +
    '      </div>\n' +
    '      <label>' +
    escapeHtml('正方队伍') +
    '<input id="ssAffirmativeTeam" type="text" value="' +
    escapeHtml(config.teams?.affirmative || '') +
    '"></label>\n' +
    '      <label>' +
    escapeHtml('正方辩题') +
    '<input id="ssAffirmativeTopic" type="text" value="' +
    escapeHtml(config.topics?.affirmative || '') +
    '"></label>\n' +
    '      <label>' +
    escapeHtml('反方队伍') +
    '<input id="ssNegativeTeam" type="text" value="' +
    escapeHtml(config.teams?.negative || '') +
    '"></label>\n' +
    '      <label>' +
    escapeHtml('反方辩题') +
    '<input id="ssNegativeTopic" type="text" value="' +
    escapeHtml(config.topics?.negative || '') +
    '"></label>\n' +
    '      <div class="ss-judge-group">\n' +
    '        <label>' +
    escapeHtml('评委一') +
    '<input id="ssJudge1" type="text"></label>\n' +
    '        <label>' +
    escapeHtml('评委二') +
    '<input id="ssJudge2" type="text"></label>\n' +
    '        <label>' +
    escapeHtml('评委三') +
    '<input id="ssJudge3" type="text"></label>\n' +
    '      </div>\n' +
    '      <button id="ssStartBtn">' +
    escapeHtml('开始计时') +
    '</button>\n' +
    '    </div>\n' +
    '  </div>\n' +
    '  <script>window.__STANDALONE_APP__ = true;</script>\n' +
    '  <script>window.__THEME_PRESETS__ = ' +
    JSON.stringify(THEME_PRESETS) +
    ';</script>\n' +
    '  <script src="js/toast.js"></script>\n' +
    '  <script src="js/audio.js"></script>\n' +
    '  <script src="js/timer-core.js"></script>\n' +
    '  <script src="js/display-settings.js"></script>\n' +
    '  <script src="js/timer-app.js"></script>\n' +
    '</body>\n' +
    '</html>';

  fs.writeFileSync(path.join(appDir, 'timer.html'), standaloneTimerHtml);
  fs.writeFileSync(path.join(appDir, 'styles', 'variables.css'), readAsset('styles', 'variables.css'));
  fs.writeFileSync(path.join(appDir, 'styles', 'timer.css'), readAsset('styles', 'timer.css'));
  fs.writeFileSync(path.join(appDir, 'js', 'display-settings.js'), readAsset('js', 'display-settings.js'));
  fs.writeFileSync(path.join(appDir, 'js', 'toast.js'), readAsset('js', 'toast.js'));
  fs.writeFileSync(path.join(appDir, 'js', 'audio.js'), readAsset('js', 'audio.js'));
  fs.writeFileSync(path.join(appDir, 'js', 'timer-core.js'), readAsset('js', 'timer-core.js'));
  fs.writeFileSync(path.join(appDir, 'js', 'timer-app.js'), readAsset('js', 'timer-app.js'));
}

function cleanupTemp(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    console.error('清理临时目录失败:', e.message);
  }
}

function findISCC(tempBase) {
  const candidates = [];
  if (app && app.isPackaged) {
    candidates.push(path.join(process.resourcesPath, 'app.asar.unpacked', 'vendor', 'innosetup', 'ISCC.exe'));
  }
  candidates.push(path.join(projectRoot, 'vendor', 'innosetup', 'ISCC.exe'));
  candidates.push(path.join(projectRoot, 'vendor', 'ISCC.exe'));

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      log('info', `使用 vendor/innosetup 目录下的 ISCC.exe: ${p}`);
      return p;
    }
  }

  const pathEnv = process.env.PATH || process.env.Path || '';
  const dirs = pathEnv.split(path.delimiter);
  for (const dir of dirs) {
    if (!dir) continue;
    const p = path.join(dir.trim(), 'ISCC.exe');
    if (fs.existsSync(p)) {
      log('info', `从 PATH 找到 ISCC.exe: ${p}`);
      return p;
    }
  }

  if (embeddedBinaries && embeddedBinaries.isccBase64) {
    const embeddedPath = path.join(tempBase, 'ISCC.exe');
    fs.writeFileSync(embeddedPath, Buffer.from(embeddedBinaries.isccBase64, 'base64'));
    log('info', '使用内嵌的 ISCC.exe');
    return embeddedPath;
  }

  throw new Error(
    '未找到 ISCC.exe。推荐将完整 Inno Setup 目录复制到 vendor/innosetup/，或放置 ISCC.exe 于 vendor/ISCC.exe，或安装 Inno Setup 并加入 PATH，亦或在 vendor/embedded-binaries.js 中提供 isccBase64。'
  );
}

function toVersionQuad(version) {
  const parts = String(version || '0.0.0')
    .split('.')
    .map((p) => parseInt(p, 10) || 0);
  while (parts.length < 4) parts.push(0);
  return parts.slice(0, 4).join('.');
}

function generateInnoScript(issPath, packageDir, displayName, outputBaseName, appExeName, iconName) {
  const appVersion = pkg.version || '1.0.0';
  const authorName = pkg.author || 'DebateTimer';
  const workDir = path.dirname(issPath);
  const script = [
    '; Inno Setup script generated by DebateTimer',
    '',
    '[Setup]',
    'AppId=DebateTimer-Standalone',
    `AppName=${displayName}`,
    `AppVersion=${appVersion}`,
    `AppVerName=${displayName} ${appVersion}`,
    `AppPublisher=${authorName}`,
    'DefaultDirName={localappdata}\\DebateTimer-Standalone',
    `DefaultGroupName=${outputBaseName}`,
    'DisableProgramGroupPage=yes',
    'PrivilegesRequired=lowest',
    `OutputDir=${workDir}`,
    `OutputBaseFilename=${outputBaseName}-Setup`,
    'Compression=lzma2/ultra64',
    'SolidCompression=yes',
    `SetupIconFile=${path.join(workDir, iconName)}`,
    `UninstallDisplayIcon={app}\\${iconName}`,
    'WizardStyle=modern',
    `VersionInfoVersion=${toVersionQuad(appVersion)}`,
    `VersionInfoProductName=${displayName}`,
    `VersionInfoProductVersion=${appVersion}`,
    `VersionInfoCompany=${authorName}`,
    `VersionInfoDescription=${displayName}安装程序`,
    '',
    '[Languages]',
    'Name: "chinesesimplified"; MessagesFile: "compiler:Languages\\ChineseSimplified.isl"',
    '',
    '[Files]',
    `Source: "${packageDir}\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs`,
    '',
    '[Icons]',
    `Name: "{autoprograms}\\${outputBaseName}"; Filename: "{app}\\${appExeName}"; IconFilename: "{app}\\${iconName}"`,
    `Name: "{autodesktop}\\${outputBaseName}"; Filename: "{app}\\${appExeName}"; IconFilename: "{app}\\${iconName}"`,
    '',
    '[Registry]',
    'Root: HKCU; Subkey: "Software\\DebateTimer-Standalone"; ValueType: string; ValueName: "InstallPath"; ValueData: "{app}"; Flags: uninsdeletekey',
    `Root: HKCU; Subkey: "Software\\DebateTimer-Standalone"; ValueType: string; ValueName: "Version"; ValueData: "${appVersion}"`,
    '',
    '[Run]',
    `Filename: "{app}\\${appExeName}"; Description: "{cm:LaunchProgram,${outputBaseName}}"; Flags: nowait postinstall skipifsilent`,
    '',
    '[Code]',
    'function DetectedInstallPath(): String;',
    'var',
    '  P: String;',
    'begin',
    "  Result := '';",
    "  if RegQueryStringValue(HKCU, 'Software\\DebateTimer-Standalone', 'InstallPath', P) then",
    '    Result := P',
    "  else if RegQueryStringValue(HKCU, 'Software\\辩论赛计时器', 'InstallPath', P) then",
    '    Result := P;',
    'end;',
    '',
    'function InitializeSetup(): Boolean;',
    'var',
    '  OldPath: String;',
    '  Uninstaller: String;',
    '  ResultCode: Integer;',
    'begin',
    '  Result := True;',
    '  OldPath := DetectedInstallPath();',
    "  if OldPath <> '' then",
    '  begin',
    `    if FileExists(AddBackslash(OldPath) + '${appExeName}') then`,
    '    begin',
    "      if MsgBox('检测到已安装版本（' + OldPath + '），是否先卸载旧版本？', mbConfirmation, MB_YESNO) = IDYES then",
    '      begin',
    "        Uninstaller := AddBackslash(OldPath) + 'unins000.exe';",
    '        if not FileExists(Uninstaller) then',
    "          Uninstaller := AddBackslash(OldPath) + 'uninst.exe';",
    '        if FileExists(Uninstaller) then',
    "          Exec(Uninstaller, '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '', SW_SHOW, ewWaitUntilTerminated, ResultCode);",
    '      end',
    '      else',
    '      begin',
    '        Result := False;',
    '      end;',
    '    end;',
    '  end;',
    'end;',
    '',
    'procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);',
    'var',
    '  DataDir: String;',
    'begin',
    '  if CurUninstallStep = usPostUninstall then',
    '  begin',
    "    DataDir := ExpandConstant('{userappdata}\\DebateTimerStandalone');",
    '    if DirExists(DataDir) then',
    '    begin',
    "      if SuppressibleMsgBox('是否同时删除用户数据？' + #13#10 + #13#10 + DataDir, mbConfirmation, MB_YESNO, IDNO) = IDYES then",
    '        DelTree(DataDir, True, True, True);',
    '    end;',
    '  end;',
    'end;'
  ].join('\r\n');
  fs.writeFileSync(issPath, '\ufeff' + script, 'utf8');
}

function getElectronDist() {
  const devPath = path.join(projectRoot, 'node_modules', 'electron', 'dist');
  if (fs.existsSync(devPath)) {
    return devPath;
  }
  if (app.isPackaged) {
    const packedDir = path.dirname(process.execPath);
    if (fs.existsSync(packedDir)) return packedDir;
  }
  throw new Error('未找到 Electron 运行时，请确保已执行 npm install');
}

function writeIconToTemp(tempBase) {
  const iconPath = path.join(tempBase, 'electron-icon.ico');
  let sourceIcon = null;
  try {
    const execDir = path.dirname(process.execPath || '');
    const candidates = [];
    if (app && app.isPackaged) {
      candidates.push(path.join(execDir, 'electron-icon.ico'));
      candidates.push(path.join(execDir, path.basename(process.execPath, '.exe') + '.ico'));
      candidates.push(path.join(execDir, 'icon.ico'));
      candidates.push(path.join(execDir, 'resources', 'electron-icon.ico'));
      candidates.push(path.join(execDir, 'resources', 'app.asar.unpacked', 'icon.ico'));
      candidates.push(path.join(projectRoot, 'icon.ico'));
    }
    candidates.push(path.join(projectRoot, 'icon.ico'));
    candidates.push(path.join(projectRoot, 'electron-icon.ico'));
    candidates.push(path.join(projectRoot, 'resources', 'electron-icon.ico'));
    candidates.push(path.join(projectRoot, 'resources', 'app.asar.unpacked', 'icon.ico'));
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        sourceIcon = c;
        break;
      }
    }
  } catch (e) {
    sourceIcon = null;
  }
  if (sourceIcon) {
    try {
      fs.copyFileSync(sourceIcon, iconPath);
    } catch (e) {
      fs.writeFileSync(iconPath, Buffer.from(embeddedBinaries.electronIconBase64, 'base64'));
    }
  } else {
    fs.writeFileSync(iconPath, Buffer.from(embeddedBinaries.electronIconBase64, 'base64'));
  }
  return iconPath;
}

function generateStandaloneExe(config, savePath, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    let tempBase = null;
    const run = async () => {
      try {
        onProgress(2, '准备临时目录...');
        const appVersion = pkg.version || '1.0.0';
        tempBase = path.join(
          app.getPath('temp'),
          `DebateTimer-standalone-${appVersion}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        );
        fs.mkdirSync(tempBase, { recursive: true });
        log('info', `创建临时目录: ${tempBase}`);

        onProgress(5, '复制 Electron 运行时...');
        const packageDir = path.join(tempBase, 'package');
        const electronDist = getElectronDist();
        copyDir(electronDist, packageDir, ['app.asar', 'app.asar.unpacked']);
        log('info', 'Electron 运行时复制完成');

        onProgress(25, '清理运行时冗余文件...');
        trimElectronRuntime(packageDir, log);

        if (!fs.existsSync(path.join(packageDir, 'electron.exe'))) {
          const appExeName = path.basename(process.execPath);
          const appExePath = path.join(packageDir, appExeName);
          if (fs.existsSync(appExePath)) {
            fs.copyFileSync(appExePath, path.join(packageDir, 'electron.exe'));
            log('info', `从 ${appExeName} 复制一份 electron.exe`);
          }
        }

        onProgress(35, '收集并裁剪字体...');
        const fontResult = await embedUsedSystemFonts(config);
        const exportConfig = fontResult.config;
        if (fontResult.embeddedFamilies.length > 0) {
          log(
            'info',
            `已打包本机字体 ${fontResult.embeddedFamilies.length} 个: ${fontResult.embeddedFamilies.join(', ')}`
          );
        }
        if (fontResult.missingFamilies.length > 0) {
          log('warn', `未找到可打包的本机字体: ${fontResult.missingFamilies.join(', ')}`);
        }

        onProgress(40, '生成应用文件...');
        const appDir = path.join(packageDir, 'resources', 'app');
        generateStandaloneAppFiles(exportConfig, appDir);
        log('info', '应用文件生成完成');

        onProgress(45, '准备可执行文件...');
        const appExeName = 'DebateTimer.exe';
        const srcExe = path.join(packageDir, 'electron.exe');
        const destExe = path.join(packageDir, appExeName);
        if (fs.existsSync(srcExe)) {
          if (fs.existsSync(destExe) && srcExe !== destExe) {
            fs.rmSync(destExe, { force: true });
          }
          fs.renameSync(srcExe, destExe);
          log('info', `已将 electron.exe 重命名为 ${appExeName}`);
        }

        onProgress(50, '准备图标...');
        const iconName = 'electron-icon.ico';
        const iconPath = writeIconToTemp(tempBase);
        fs.copyFileSync(iconPath, path.join(packageDir, iconName));
        log('info', '图标准备完成');

        onProgress(55, '准备安装程序编译器...');
        const isccExe = findISCC(tempBase);

        onProgress(60, '生成安装脚本...');
        const standaloneName = getStandaloneDisplayName(config);
        const outputBaseName = sanitizeFileName(standaloneName);
        const issPath = path.join(tempBase, 'installer.iss');
        generateInnoScript(issPath, packageDir, standaloneName, outputBaseName, appExeName, iconName);
        log('info', `Inno Setup 脚本生成完成: ${issPath}`);

        onProgress(65, '编译安装程序（耗时较长）...');
        const tmpExe = path.join(tempBase, `${outputBaseName}-Setup.exe`);
        const child = childProcess.spawn(isccExe, [issPath], {
          cwd: tempBase,
          windowsHide: true
        });

        let stderr = '';
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (data) => {
          stderr += data;
        });

        child.on('error', (err) => {
          cleanupTemp(tempBase);
          log('error', `ISCC.exe 启动失败: ${err.message}`);
          reject(new Error(`ISCC.exe 启动失败: ${err.message}`));
        });

        child.on('close', (code) => {
          if (code !== 0) {
            cleanupTemp(tempBase);
            log('error', `ISCC.exe 执行失败（退出码 ${code}）${stderr ? ': ' + stderr : ''}`);
            reject(new Error(`ISCC.exe 执行失败（退出码 ${code}）${stderr ? ': ' + stderr : ''}`));
            return;
          }
          if (!fs.existsSync(tmpExe)) {
            cleanupTemp(tempBase);
            log('error', 'Inno Setup 安装程序生成失败，输出文件不存在');
            reject(new Error('Inno Setup 安装程序生成失败，输出文件不存在'));
            return;
          }
          try {
            onProgress(95, '复制安装程序到目标位置...');
            fs.copyFileSync(tmpExe, savePath);
            onProgress(100, '完成');
            cleanupTemp(tempBase);
            log('info', `安装程序复制到目标路径: ${savePath}`);
            const result = { ok: true, path: savePath };
            if (fontResult.missingFamilies.length > 0) {
              result.message =
                `独立计时器已导出，但以下字体未能从本机打包：${fontResult.missingFamilies.join('、')}\n` +
                '目标设备若未安装同名字体，将回退为默认字体。';
            }
            resolve(result);
          } catch (err) {
            cleanupTemp(tempBase);
            log('error', `复制安装程序到目标路径失败: ${err.message}`);
            reject(new Error(`复制安装程序到目标路径失败: ${err.message}`));
          }
        });
      } catch (err) {
        cleanupTemp(tempBase);
        log('error', `生成独立 EXE 失败: ${err.message}`);
        reject(err);
      }
    };
    run();
  });
}

module.exports = {
  isElectron,
  isMainApp,
  appDataRoot,
  userDataPath,
  log,
  ensureUserDataDir,
  defaultConfig,
  validateConfig,
  validateConfigWithWarnings,
  migrateConfigToV5,
  serializeConfig,
  parseConfig,
  getBuiltInTemplates,
  getTemplatesDirectory,
  ensureTemplatesDirectory,
  getCustomTemplatesDir,
  readCustomTemplates,
  saveTemplate,
  deleteTemplate,
  saveCustomTemplate,
  deleteCustomTemplate,
  getAllTemplates,
  readConfig,
  writeConfig,
  consumeMigrationInfo,
  readAsset,
  getSystemFonts,
  getLatestChangelog,
  extractBody,
  copyDir,
  generateStandaloneAppFiles,
  generateInnoScript,
  getStandaloneDisplayName,
  sanitizeFileName,
  generateStandaloneExe,
  getFontSubsetText,
  subsetFontBuffer,
  embedUsedSystemFonts
};
