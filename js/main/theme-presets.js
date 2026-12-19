'use strict';

/**
 * 主题风格预设数据模块
 *
 * 提供 4 个风格方向：classic（经典）、broadcast（广播竞技）、
 * restrained（专业克制）、vibrant（活力校园）。每个预设含 dark/light 两个色彩变体
 * 与一组形态 token。CSS 侧通过在 .timer-shell / #timerPreview 上设置
 * data-preset-active="<preset>" 属性触发对应覆盖规则。
 *
 * 品牌色板与 site/portal.css 对齐：墨黑 #07080b、纸白 #f4f1ea、
 * 正红 #e0473d、反蓝 #3f7fe0；四套预设共享同一品牌色板，差异主要由形态 token 表达。
 */

const VALID_PRESETS = ['classic', 'broadcast', 'restrained', 'vibrant'];
const VALID_COLOR_MODES = ['dark', 'light'];

// 记分牌数字栈：Windows 10+ 优先 Bahnschrift（DIN 风格），macOS 回退 DIN Alternate
const TIMER_FONT_STACK =
  "'Bahnschrift', 'DIN Alternate', 'JetBrains Mono', 'SF Mono', 'Cascadia Code', Consolas, 'Courier New', monospace";

const DEFAULT_TOKENS = {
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
  timerFontFamily: TIMER_FONT_STACK,
  timerFontWeight: 0
};

const THEME_PRESETS = {
  // 经典：品牌色板下的稳妥默认，红蓝均衡、适合大多数赛场投影
  classic: {
    label: '经典',
    dark: {
      colors: {
        affirmative: '#e0473d',
        negative: '#3f7fe0',
        title: '#8fb0ff',
        text: '#f4f1ea',
        neutral: '#f4f1ea'
      },
      backgroundColor: '#07080b',
      statusBar: {
        background: 'linear-gradient(90deg, rgba(224, 71, 61, 0.22) 0%, rgba(63, 127, 224, 0.22) 100%)',
        color: ''
      }
    },
    light: {
      colors: {
        affirmative: '#c93a31',
        negative: '#2f6bd6',
        title: '#2f6bd6',
        text: '#1a1d24',
        neutral: '#1a1d24'
      },
      backgroundColor: '#f4f1ea',
      statusBar: {
        background: 'linear-gradient(90deg, rgba(224, 71, 61, 0.1) 0%, rgba(63, 127, 224, 0.12) 100%)',
        color: ''
      }
    },
    tokens: { ...DEFAULT_TOKENS }
  },

  // 广播竞技风：锐利、克制、电竞转播图形语言
  broadcast: {
    label: '广播竞技',
    dark: {
      colors: {
        affirmative: '#e0473d',
        negative: '#3f7fe0',
        title: '#9cc0ff',
        text: '#f4f1ea',
        neutral: '#f4f1ea'
      },
      backgroundColor: '#07080b',
      statusBar: {
        background: 'linear-gradient(90deg, rgba(224, 71, 61, 0.28) 0%, rgba(63, 127, 224, 0.28) 100%)',
        color: ''
      }
    },
    light: {
      colors: {
        affirmative: '#c93a31',
        negative: '#1d4ed8',
        title: '#1d4ed8',
        text: '#1a1d24',
        neutral: '#1a1d24'
      },
      backgroundColor: '#f4f1ea',
      statusBar: {
        background: 'linear-gradient(90deg, rgba(224, 71, 61, 0.15) 0%, rgba(29, 78, 216, 0.15) 100%)',
        color: ''
      }
    },
    tokens: {
      ...DEFAULT_TOKENS,
      radius: '4px',
      progressHeight: '5px',
      progressStyle: 'solid',
      controlStyle: 'capsule',
      motionEnabled: false,
      statusBarStyle: 'block',
      fwDisplay: 900,
      fwTitle: 900,
      fwBody: 700,
      fwCap: 700,
      shadowLevel: 'light'
    }
  },

  // 专业克制风：学术辩论、AV 控台、细线分隔、无动效
  restrained: {
    label: '专业克制',
    dark: {
      colors: {
        affirmative: '#e0473d',
        negative: '#3f7fe0',
        title: '#f4f1ea',
        text: '#e6e3dc',
        neutral: '#8a877e'
      },
      backgroundColor: '#11141b',
      statusBar: {
        background: 'transparent',
        color: '#4a4f5a'
      }
    },
    light: {
      colors: {
        affirmative: '#c43a2c',
        negative: '#1d4ed8',
        title: '#1a1d24',
        text: '#1a1d24',
        neutral: '#6b7280'
      },
      backgroundColor: '#f4f1ea',
      statusBar: {
        background: 'transparent',
        color: '#e3e6ec'
      }
    },
    tokens: {
      ...DEFAULT_TOKENS,
      radius: '2px',
      progressHeight: '2px',
      progressStyle: 'line',
      controlStyle: 'text',
      motionEnabled: false,
      statusBarStyle: 'line',
      fwDisplay: 500,
      fwTitle: 600,
      fwBody: 600,
      fwCap: 400,
      capTransform: 'none',
      capSpacing: '1px',
      shadowLevel: 'none'
    }
  },

  // 活力校园风：明快对比、大圆角、圆润几何、明显动效
  vibrant: {
    label: '活力校园',
    dark: {
      colors: {
        affirmative: '#e0473d',
        negative: '#3f7fe0',
        title: '#f4f1ea',
        text: '#f4f1ea',
        neutral: '#f4f1ea'
      },
      backgroundColor: '#14171f',
      statusBar: {
        background: 'rgba(244, 241, 234, 0.08)',
        color: ''
      }
    },
    light: {
      colors: {
        affirmative: '#c93a31',
        negative: '#2f6bd6',
        title: '#1a1d24',
        text: '#1a1d24',
        neutral: '#1a1d24'
      },
      backgroundColor: '#fbf7ef',
      statusBar: {
        background: 'rgba(7, 8, 11, 0.05)',
        color: ''
      }
    },
    tokens: {
      ...DEFAULT_TOKENS,
      radius: '20px',
      progressHeight: '12px',
      progressStyle: 'gradient',
      controlStyle: 'round-icon',
      motionEnabled: true,
      statusBarStyle: 'pill',
      fwDisplay: 900,
      fwTitle: 800,
      fwBody: 700,
      fwCap: 600,
      capTransform: 'none',
      capSpacing: '1px',
      shadowLevel: 'layered'
    }
  }
};

/**
 * 根据预设名和色彩模式返回解析后的主题覆盖值。
 * 返回 { colors, backgroundColor, statusBar, tokens }；preset 非法时回退 classic。
 * 不包含 backgroundType / backgroundImage / fontFamily 等用户自定义字段。
 */
function resolvePreset(preset, colorMode) {
  const key = VALID_PRESETS.includes(preset) ? preset : 'classic';
  const mode = VALID_COLOR_MODES.includes(colorMode) ? colorMode : 'dark';
  const p = THEME_PRESETS[key];
  const variant = p[mode];
  return {
    colors: { ...variant.colors },
    backgroundColor: variant.backgroundColor,
    statusBar: { ...variant.statusBar },
    tokens: { ...p.tokens }
  };
}

module.exports = {
  THEME_PRESETS,
  VALID_PRESETS,
  VALID_COLOR_MODES,
  DEFAULT_TOKENS,
  TIMER_FONT_STACK,
  resolvePreset
};
