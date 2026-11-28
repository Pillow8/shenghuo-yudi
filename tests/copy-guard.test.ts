import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { archetypes, formatArchetypeId, quadrants } from '../src/data/archetypes';

const root = fileURLToPath(new URL('..', import.meta.url));
const forbidden = [
  '城中村', 'BOSS', '啃老', '2026精确版', '皮质醇', '边际成本', '沉没成本', '网贷', '借钱', '收益承诺', 'knew',
];

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : /\.(?:css|html|ts)$/.test(entry.name) ? [path] : [];
  });
}

describe('public copy guard', () => {
  it('checks all source and entry HTML for forbidden text, internal codes, and emoji', () => {
    const files = [...sourceFiles(join(root, 'src')), join(root, 'index.html')];
    expect(files.length).toBeGreaterThan(10);
    const problems: string[] = [];
    for (const file of files) {
      const code = readFileSync(file, 'utf8');
      for (const word of forbidden) {
        if (code.toLowerCase().includes(word.toLowerCase())) problems.push(`${file}: ${word}`);
      }
      const exposed = code.match(/\b(?:[ML][FB][CV][SE]|ABCD)\b/g);
      if (exposed) problems.push(`${file}: ${exposed.join(', ')}`);
      const emoji = code.match(/[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u20E3]/gu);
      if (emoji) problems.push(`${file}: ${emoji.join(' ')}`);
    }
    expect(problems).toEqual([]);
  });

  it('checks exact titles, two-digit identifiers, image paths and quadrant styling', () => {
    expect(archetypes.map(({ title }) => title)).toEqual([
      '安全区原住民', '单核体面人', '重装蓄水池', '时间换粮人',
      '带伞野路子', '单排淘金客', '燃命赏金手', '钢丝狂飙手',
      '超级省电模式', '极简守界人', '隐形承重墙', '缝隙生存家',
      '悬心钓鱼佬', '空窗漂流者', '双线熬渡人', '薄冰赶路人',
    ]);
    expect(quadrants.map(({ label, accent, tint }) => [label, accent, tint])).toEqual([
      ['钱够·心稳', '#2D6A4F', '#F0F5F2'], ['钱够·心悬', '#B45309', '#FAF4EE'],
      ['钱紧·心稳', '#3B5B8A', '#F0F3F8'], ['钱紧·心悬', '#8E3B59', '#F8F1F4'],
    ]);
    archetypes.forEach((profile, index) => {
      expect(profile.id).toBe(index + 1);
      expect(formatArchetypeId(profile.id)).toMatch(/^\d{2}$/);
      expect(profile.image).toBe(`/images/archetypes/${String(index + 1).padStart(2, '0')}.png`);
      expect(profile.quadrant).toBe(quadrants[Math.floor(index / 4)]);
      expect([profile.subtitle, profile.support, profile.tradeoff, profile.comment, profile.reminder].every(Boolean)).toBe(true);
      expect(Object.values(profile.bars).every((value) => Number.isInteger(value) && value >= 0 && value <= 100)).toBe(true);
    });
    expect(new Set(archetypes.map(({ bars }) => JSON.stringify(bars))).size).toBe(16);
  });
});
