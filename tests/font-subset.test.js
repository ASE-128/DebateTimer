import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import exportModule from '../js/main/export.js';

const { getFontSubsetText, subsetFontBuffer } = exportModule;

describe('字体子集化', () => {
  it('子集字符包含常用字、基础字符与配置中使用的文字', () => {
    const config = {
      eventName: '测试生僻字龘',
      teams: { affirmative: '甲队', negative: '乙队' },
      topics: { affirmative: '辩题一', negative: '辩题二' },
      theme: {
        fontFamily: 'system-ui',
        embeddedFonts: [{ family: 'Big Font', data: `data:font/ttf;base64,${'A'.repeat(5000)}` }]
      }
    };
    const text = getFontSubsetText(config);

    expect(text).toContain('辩');
    expect(text).toContain('龘');
    expect(text).toContain('甲队');
    expect(text).toContain('A');
    expect([...text].length).toBeLessThan(5000);
  });

  const fixture = path.join(process.cwd(), 'node_modules', 'fontverter', 'testdata', 'Roboto-400.ttf');
  it.skipIf(!fs.existsSync(fixture))('裁剪真实字体并输出 WOFF2 数据 URI', async () => {
    const original = fs.readFileSync(fixture);
    const result = await subsetFontBuffer(original, 'Hello 辩论计时器');

    expect(result.buffer.length).toBeLessThan(original.length);
    expect(result.buffer.toString('latin1', 0, 4)).toBe('wOF2');
    expect(result.data.startsWith('data:font/woff2;base64,')).toBe(true);
  });
});
