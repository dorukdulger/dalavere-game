import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { MINI_GAMES } from '../src/host/minigames/registry';
import { pickColors } from '../src/host/minigames/color-memory';
import { applyRound } from '../src/host/scoring';
import { markHtml } from '../src/shared/mark';
import { makeRng } from '../src/shared/rng';

it('anlatımda vurgu: düğme ve önemli söz renkli, gerisi kaçışlı', () => {
  expect(markHtml('[GÜÇ] ile *hızlı kalk* <b>')).toBe('<b class="tus">GÜÇ</b> ile <b class="vurgu">hızlı kalk</b> &#60;b&#62;');
});

it('her oyunun anlatımında en az bir vurgu var, işaretler çift', () => {
  for (const g of MINI_GAMES) {
    const src = readFileSync(`src/host/minigames/${g.id}/index.ts`, 'utf8');
    const legend = /controlsLegend = \[([\s\S]*?)\];\r?\n/.exec(src)?.[1]!.replace(/\$\{[^}]*\}/g, '7');
    const html = markHtml(legend ?? '');
    expect(html, g.id).toMatch(/class="(tus|vurgu)"/);
    expect(html, g.id).not.toMatch(/[[\]*]/);
  }
});

it('Renk Hafızası: art arda gelen renklerin tonu en az 60 derece ayrı, hiçbiri soluk değil', () => {
  for (let seed = 0; seed < 300; seed++) {
    const list = pickColors(makeRng(seed));
    list.forEach((c, i) => {
      if (!i) return;
      const d = Math.abs(c.h - list[i - 1]!.h) * 360;
      expect(Math.min(d, 360 - d)).toBeGreaterThanOrEqual(59.9);
    });
  }
});

it('koz: seçenin puanı 1,5 kat, ötekilerinki aynı', () => {
  const a = { totals: {}, places: {} };
  const b = { totals: {}, places: {} };
  const plain = applyRound(a, [['x'], ['y'], ['z']], 60, 1);
  const koz = applyRound(b, [['x'], ['y'], ['z']], 60, 1, { y: 1.5 });
  expect(koz).toEqual({ ...plain, y: Math.round(plain.y! * 1.5) });
  expect((b.totals as Record<string, number>).y).toBe(koz.y);
});
