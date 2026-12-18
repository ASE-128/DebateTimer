import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import exportModule from '../js/main/export.js';
import displaySettings from '../js/display-settings.js';

const {
  defaultConfig,
  validateConfig,
  validateConfigWithWarnings,
  parseConfig,
  migrateConfigToV5,
  generateStandaloneAppFiles
} = exportModule;

describe('配置校验与警告', () => {
  it('按画面比例得到相同比例的参考布局坐标，不固定输出分辨率', () => {
    expect(displaySettings.getDesignSize('16:9')).toEqual({ width: 1600, height: 900 });
    expect(displaySettings.getDesignSize('4:3')).toEqual({ width: 1200, height: 900 });
    expect(displaySettings.getNearestAspectRatio(2560, 1080)).toBe('21:9');
  });

  it('为配置补齐画面比例与预览缩放，并拒绝非法取值', () => {
    const defaults = defaultConfig();
    const configured = validateConfig({ display: { aspectRatio: '4:3', previewZoom: 75 } });
    const invalid = validateConfig({ display: { aspectRatio: 'invalid', previewZoom: 999 } });

    expect(defaults.version).toBe(5);
    expect(defaults.display).toEqual({ aspectRatio: '16:9', previewZoom: 0 });
    expect(defaults.display).not.toHaveProperty('width');
    expect(defaults.display).not.toHaveProperty('height');
    expect(configured.display).toEqual({ aspectRatio: '4:3', previewZoom: 75 });
    expect(invalid.display).toEqual(defaults.display);
  });

  it('直接校验旧版宽高字段时自动转换为最接近的比例', () => {
    const config = validateConfig({ display: { width: 1280, height: 800, previewZoom: 50 } });
    expect(config.display).toEqual({ aspectRatio: '16:10', previewZoom: 50 });
  });

  it('迁移旧版配置时保留内容并转换分辨率为画面比例', () => {
    const migrated = migrateConfigToV5({
      version: 4,
      display: { width: 1920, height: 1080, previewZoom: 75 },
      eventName: '迁移赛事',
      teams: { affirmative: '甲队', negative: '乙队' },
      topics: { affirmative: '立论', negative: '反驳' }
    });

    expect(migrated.version).toBe(5);
    expect(migrated.display).toEqual({ aspectRatio: '16:9', previewZoom: 75 });
    expect(migrated.eventName).toBe('迁移赛事');
  });

  it('独立包保存画面比例设置并在启动前覆盖系统设备缩放', () => {
    const appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-timer-display-'));
    try {
      generateStandaloneAppFiles({ display: { aspectRatio: '16:10', previewZoom: 75 } }, appDir);
      const mainJs = fs.readFileSync(path.join(appDir, 'main.js'), 'utf8');
      const preloadJs = fs.readFileSync(path.join(appDir, 'preload.js'), 'utf8');
      const timerHtml = fs.readFileSync(path.join(appDir, 'timer.html'), 'utf8');

      expect(mainJs).toContain("appendSwitch('force-device-scale-factor', '1')");
      expect(mainJs.indexOf('force-device-scale-factor')).toBeLessThan(mainJs.indexOf('app.whenReady'));
      expect(preloadJs).toContain('"display":{"aspectRatio":"16:10","previewZoom":75}');
      expect(timerHtml).toContain('<script src="js/display-settings.js"></script>');
      expect(fs.existsSync(path.join(appDir, 'js', 'display-settings.js'))).toBe(true);
    } finally {
      fs.rmSync(appDir, { recursive: true, force: true });
    }
  });

  it('独立包配置保留已授权导入字体并过滤无效字体', () => {
    const fonts = [
      { family: 'Open Font', data: 'data:font/ttf;base64,Zm9udA==' },
      { family: 'Bad Font', data: 'data:image/png;base64,Zm9udA==' }
    ];
    const config = validateConfig({ theme: { embeddedFonts: fonts } });
    const appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-timer-fonts-'));
    try {
      generateStandaloneAppFiles(config, appDir);
      const preloadJs = fs.readFileSync(path.join(appDir, 'preload.js'), 'utf8');
      const timerHtml = fs.readFileSync(path.join(appDir, 'timer.html'), 'utf8');

      expect(config.theme.embeddedFonts).toEqual([fonts[0]]);
      expect(preloadJs).toContain('"embeddedFonts":[{"family":"Open Font","data":"data:font/ttf;base64,Zm9udA=="}]');
      expect(timerHtml).toContain('window.__STANDALONE_APP__ = true');
      expect(timerHtml).not.toContain('data:font/ttf;base64,Zm9udA==');
    } finally {
      fs.rmSync(appDir, { recursive: true, force: true });
    }
  });

  it('缺失字段时使用默认值并生成 warning', () => {
    const { config, warnings } = validateConfigWithWarnings({});
    const def = defaultConfig();

    expect(config.eventName).toBe(def.eventName);
    expect(config.teams).toEqual(def.teams);
    expect(config.topics).toEqual(def.topics);
    expect(config.segments).toEqual(def.segments);

    expect(warnings).toContain('缺少 eventName，已使用默认赛事名称');
    expect(warnings).toContain('缺少 teams，已使用默认队伍名称');
    expect(warnings).toContain('缺少 topics，已使用默认辩题');
    expect(warnings).toContain('缺少 segments，已使用默认环节列表');
  });

  it('非法 segment type 回退为 none 并生成 warning', () => {
    const input = {
      eventName: '测试赛',
      teams: { affirmative: '正方', negative: '反方' },
      topics: { affirmative: '正', negative: '反' },
      segments: [{ id: 1, name: '坏环节', type: 'unknown_type', duration: 10, side: 'affirmative' }]
    };
    const { config, warnings } = validateConfigWithWarnings(input);

    expect(config.segments[0].type).toBe('none');
    expect(warnings).toContain('第 1 个环节 type 非法，已重置为 none');
  });

  it('非法或负 segment duration 回退为 0 并生成 warning', () => {
    const input = {
      eventName: '测试赛',
      teams: { affirmative: '正方', negative: '反方' },
      topics: { affirmative: '正', negative: '反' },
      segments: [
        { id: 1, name: '负时长', type: 'single_speech', duration: -10, side: 'affirmative' },
        { id: 2, name: '非法时长', type: 'single_speech', duration: 'abc', side: 'affirmative' }
      ]
    };
    const { config, warnings } = validateConfigWithWarnings(input);

    expect(config.segments[0].duration).toBe(0);
    expect(config.segments[1].duration).toBe(0);
    expect(warnings).toContain('第 1 个环节 duration 非法，已重置为 0');
    expect(warnings).toContain('第 2 个环节 duration 非法，已重置为 0');
  });

  it('非法 segment side 回退为空并生成 warning', () => {
    const input = {
      eventName: '测试赛',
      teams: { affirmative: '正方', negative: '反方' },
      topics: { affirmative: '正', negative: '反' },
      segments: [
        { id: 1, name: '坏 side', type: 'single_speech', duration: 10, side: 'neutral' },
        { id: 2, name: '空 side', type: 'single_speech', duration: 10, side: '' }
      ]
    };
    const { config, warnings } = validateConfigWithWarnings(input);

    expect(config.segments[0].side).toBe('');
    expect(config.segments[1].side).toBe('');
    expect(warnings).toContain('第 1 个环节 side 非法，已重置为空');
    expect(warnings).not.toContain('第 2 个环节 side 非法，已重置为空');
  });

  it('合法 segment 各字段保持原值且无 warning', () => {
    const input = {
      eventName: '测试赛',
      teams: { affirmative: '正方', negative: '反方' },
      topics: { affirmative: '正', negative: '反' },
      segments: [
        { id: 1, name: '开场', type: 'none', duration: 0 },
        { id: 2, name: '正方陈词', type: 'single_speech', duration: 180, side: 'affirmative' },
        { id: 3, name: '反方陈词', type: 'single_speech', duration: 180, side: 'negative' },
        { id: 4, name: '质询', type: 'single_question', duration: 120, side: '' },
        { id: 5, name: '自由辩论', type: 'dual_debate', duration: 240, side: 'affirmative' },
        { id: 6, name: '中场休息', type: 'neutral_timer', duration: 60 }
      ]
    };
    const { config, warnings } = validateConfigWithWarnings(input);

    expect(config.segments.length).toBe(input.segments.length);
    for (let i = 0; i < input.segments.length; i++) {
      expect(config.segments[i].type).toBe(input.segments[i].type);
      expect(config.segments[i].duration).toBe(input.segments[i].duration);
      expect(config.segments[i].side).toBe(input.segments[i].side ?? '');
    }
    expect(warnings).toEqual([]);
  });

  it('parseConfig 返回 { config, warnings } 且合法 JSON 无警告', () => {
    const input = {
      eventName: 'JSON 测试赛',
      teams: { affirmative: '正方', negative: '反方' },
      topics: { affirmative: '正', negative: '反' },
      segments: [{ id: 1, name: '陈词', type: 'single_speech', duration: 180, side: 'affirmative' }]
    };
    const { config, warnings } = parseConfig(JSON.stringify(input), 'config.json');
    expect(config.eventName).toBe('JSON 测试赛');
    expect(config.segments[0].type).toBe('single_speech');
    expect(warnings).toEqual([]);
  });

  it('parseConfig 对非法字段返回 warnings', () => {
    const input = {
      segments: [{ id: 1, name: '坏环节', type: 'bad', duration: -5, side: 'bad_side' }]
    };
    const { config, warnings } = parseConfig(JSON.stringify(input), 'config.json');
    expect(config.segments[0].type).toBe('none');
    expect(config.segments[0].duration).toBe(0);
    expect(config.segments[0].side).toBe('');
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.some((w) => w.includes('type 非法'))).toBe(true);
    expect(warnings.some((w) => w.includes('duration 非法'))).toBe(true);
    expect(warnings.some((w) => w.includes('side 非法'))).toBe(true);
  });

  it('validateConfig 保留 schedule 数组并填充缺失字段', () => {
    const input = {
      eventName: '测试赛',
      teams: { affirmative: '正方', negative: '反方' },
      topics: { affirmative: '正', negative: '反' },
      segments: [],
      schedule: [
        {
          id: 'match-1',
          name: '初赛',
          affirmativeTeam: 'A队',
          negativeTeam: 'B队',
          affirmativeTopic: '正方辩题',
          negativeTopic: '反方辩题'
        },
        {
          name: '复赛',
          affirmativeTeam: 'C队'
        }
      ]
    };
    const config = validateConfig(input);

    expect(config.schedule).toHaveLength(2);
    expect(config.schedule[0]).toEqual({
      id: 'match-1',
      name: '初赛',
      affirmativeTeam: 'A队',
      negativeTeam: 'B队',
      affirmativeTopic: '正方辩题',
      negativeTopic: '反方辩题',
      affirmativeLogo: '',
      negativeLogo: '',
      judges: ['', '', '']
    });
    expect(config.schedule[1]).toEqual({
      id: 'schedule-2',
      name: '复赛',
      affirmativeTeam: 'C队',
      negativeTeam: '',
      affirmativeTopic: '',
      negativeTopic: '',
      affirmativeLogo: '',
      negativeLogo: '',
      judges: ['', '', '']
    });
  });

  it('validateConfig 规范化全局与赛程评委字段', () => {
    const config = validateConfig({
      judges: [' 张三 ', '', '李四', '王五'],
      schedule: [{ name: '决赛', judges: [' 甲 ', null, '乙'] }]
    });

    expect(config.judges).toEqual(['张三', '', '李四']);
    expect(config.schedule[0].judges).toEqual(['甲', '', '乙']);
    expect(validateConfig({}).judges).toEqual(['', '', '']);
    expect(validateConfig({}).showJudges).toBe(true);
    expect(validateConfig({ showJudges: false }).showJudges).toBe(false);
    expect(validateConfig({ schedule: [{ name: '首场', judges: [' 甲 ', '乙', ''] }] }).judges).toEqual([
      '甲',
      '乙',
      ''
    ]);
  });

  it('validateConfig 对非数组 schedule 返回空数组', () => {
    const input = {
      eventName: '测试赛',
      teams: { affirmative: '正方', negative: '反方' },
      topics: { affirmative: '正', negative: '反' },
      segments: [],
      schedule: 'not-an-array'
    };
    const config = validateConfig(input);
    expect(config.schedule).toEqual([]);
  });

  it('validateConfigWithWarnings 对非数组 schedule 生成警告', () => {
    const input = {
      eventName: '测试赛',
      teams: { affirmative: '正方', negative: '反方' },
      topics: { affirmative: '正', negative: '反' },
      segments: [],
      schedule: { invalid: true }
    };
    const { config, warnings } = validateConfigWithWarnings(input);
    expect(config.schedule).toEqual([]);
    expect(warnings).toContain('schedule 字段不是数组，已重置为空数组');
  });

  it('validateConfig 默认 logos 为空字符串', () => {
    const config = validateConfig({});
    expect(config.logos).toEqual({ affirmative: '', negative: '' });
  });

  it('validateConfig 保留输入的 logos', () => {
    const input = {
      logos: { affirmative: 'data:image/png;base64,abc', negative: 'path/to/neg.png' }
    };
    const config = validateConfig(input);
    expect(config.logos).toEqual({
      affirmative: 'data:image/png;base64,abc',
      negative: 'path/to/neg.png'
    });
  });

  it('validateConfig schedule 项包含 affirmativeLogo / negativeLogo', () => {
    const input = {
      schedule: [{ affirmativeLogo: 'aff-logo', negativeLogo: 'neg-logo' }]
    };
    const config = validateConfig(input);
    expect(config.schedule[0].affirmativeLogo).toBe('aff-logo');
    expect(config.schedule[0].negativeLogo).toBe('neg-logo');
  });

  it('validateConfig 分开保存正反方发言状态样式', () => {
    const input = {
      layout: {
        affirmativeSideLabel: {
          color: '#ff0000',
          text: '正方正在发言'
        },
        negativeSideLabel: {
          color: '#0000ff',
          text: '反方正在发言'
        }
      }
    };
    const config = validateConfig(input);

    expect(config.layout.affirmativeSideLabel.color).toBe('#ff0000');
    expect(config.layout.affirmativeSideLabel.text).toBe('正方正在发言');
    expect(config.layout.negativeSideLabel.color).toBe('#0000ff');
    expect(config.layout.negativeSideLabel.text).toBe('反方正在发言');
  });

  it('validateConfig 保留亮色模式与主题形态 token', () => {
    const config = validateConfig({
      theme: {
        preset: 'vibrant',
        colorMode: 'light',
        tokens: {
          controlStyle: 'round-icon'
        }
      }
    });

    expect(config.theme.colorMode).toBe('light');
    expect(config.theme.tokens.controlStyle).toBe('round-icon');
  });

  it('旧版统一 sideLabel 样式会迁移到三种发言状态', () => {
    const input = {
      layout: {
        sideLabel: {
          x: 12,
          y: 4,
          color: '#123456',
          text: ''
        }
      }
    };
    const config = validateConfig(input);

    for (const key of ['affirmativeSideLabel', 'negativeSideLabel', 'neutralSideLabel']) {
      expect(config.layout[key].x).toBe(12);
      expect(config.layout[key].y).toBe(4);
      expect(config.layout[key].color).toBe('#123456');
    }
    expect(config.layout.affirmativeSideLabel.text).toBe('正方发言中');
    expect(config.layout.negativeSideLabel.text).toBe('反方发言中');
    expect(config.layout.neutralSideLabel.text).toBe('中立计时中');
  });
});
