import { describe, expect, it } from 'vitest';
import { mostReady } from '../src/host/ready';

describe('tanıtım geri sayımı', () => {
  it('yarısından fazlası hazır olunca başlar', () => {
    expect(mostReady(0, 0)).toBe(false);
    expect(mostReady(1, 3)).toBe(false);
    expect(mostReady(2, 3)).toBe(true);
    expect(mostReady(3, 6)).toBe(false);
    expect(mostReady(4, 6)).toBe(true);
  });
});
