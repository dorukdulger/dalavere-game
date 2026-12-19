import { describe, expect, it } from 'vitest';
import { ITEM_IDS, ITEM_ODDS, ITEM_NAMES, ITEM_HELP, oddsFor, rollItem, type ItemId } from '../src/shared/expensive-car/items';

describe('Pahalı Araba eşya ihtimalleri', () => {
  it('her sıra bandının ihtimalleri toplamı 1', () => {
    for (const band of ITEM_ODDS) {
      const sum = Object.values(band.odds).reduce((a, p) => a + (p ?? 0), 0);
      expect(sum, `upTo ${band.upTo}`).toBeCloseTo(1, 6);
    }
  });

  it('lidere güçlü eşya çıkmaz; sondakine buz ve düz kartopu çıkmaz', () => {
    const lead = oddsFor(0);
    for (const id of ['nazar', 'metrobus', 'zabita', 'elektrik', 'purna3'] as ItemId[]) expect(lead[id] ?? 0, id).toBe(0);
    const last = oddsFor(1);
    for (const id of ['buz', 'kartopu', 'bozukluk'] as ItemId[]) expect(last[id] ?? 0, id).toBe(0);
  });

  it('rollItem belirleyicidir ve hariç tutulanı vermez', () => {
    for (let r = 0; r < 1; r += 0.01) {
      expect(rollItem(0.8, r)).toBe(rollItem(0.8, r));
      const got = rollItem(1, r, new Set<ItemId>(['zabita', 'elektrik']));
      expect(got).not.toBe('zabita');
      expect(got).not.toBe('elektrik');
    }
  });

  it('her eşyanın adı ve açıklaması var', () => {
    for (const id of ITEM_IDS) {
      expect(ITEM_NAMES[id]).toBeTruthy();
      expect(ITEM_HELP[id]).toBeTruthy();
    }
  });
});
