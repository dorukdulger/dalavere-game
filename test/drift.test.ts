import { describe, expect, it } from 'vitest';
import { NO_DRIFT, addBoost, driftLevel, isWrongWay, spinAngle, stepMotion, type Motion, type StepEvents } from '../src/shared/expensive-car/physics';
import type { Track } from '../src/shared/expensive-car/track';
import { CAR_TUNING as T } from '../src/shared/expensive-car/tuning';

/** Geometrisiz sahte pist: yön hep +z, yanal uzaklık sabit (0 = yolun ortası, 25 = duvarın dışı) */
const flat = (lateral = 0): Track => {
  const n = 10;
  return {
    n,
    px: new Float32Array(n),
    pz: new Float32Array(n),
    tx: new Float32Array(n),
    tz: new Float32Array(n).fill(1),
    length: 1e6,
    locate: (_x, z) => ({ i: 0, s: z, lateral }),
    index: () => 0,
  };
};

const car = (speed: number = T.maxSpeed): Motion => ({
  x: 0, z: 0, heading: 0, vx: 0, vz: speed, speed, hint: 0, s: 0, lap: 0, lateral: 0, offroad: false,
  boostT: 0, slowT: 0, spinT: 0, spinDir: 1, iceT: 0, ...NO_DRIFT,
});

const DT = 1 / 60;
function run(c: Motion, steer: number, seconds: number, track = flat()): StepEvents[] {
  const out: StepEvents[] = [];
  for (let t = 0; t < seconds - 1e-9; t += DT) out.push(stepMotion(c, steer, DT, { track, pads: [], behind: 0, stopped: false }));
  return out;
}

describe('Pahalı Araba otomatik drift', () => {
  it('hızlıyken aynı yöne 0,4 sn basılı tutunca drift başlar', () => {
    const c = car();
    run(c, 1, 0.3);
    expect(c.drift).toBe(0);
    run(c, 1, 0.15);
    expect(c.drift).toBe(1);
  });

  it('yavaşken drift başlamaz', () => {
    const c = car(10);
    run(c, -1, 0.45);
    expect(c.drift).toBe(0);
  });

  it('bırakınca seviyesine göre mini-turbo: mavi ve mor', () => {
    const blue = car();
    run(blue, 1, 0.4 + 0.9);
    expect(driftLevel(blue.driftT)).toBe(1);
    const ev = run(blue, 0, DT);
    expect(ev[0]!.turbo).toBe(1);
    expect(blue.drift).toBe(0);
    expect(blue.boostT).toBeCloseTo(T.miniTurbo[0]!, 1);

    const purple = car();
    run(purple, -1, 0.4 + T.driftLevels[2]! + 0.1);
    expect(driftLevel(purple.driftT)).toBe(3);
    expect(run(purple, 0, DT)[0]!.turbo).toBe(3);
    expect(purple.boostT).toBeCloseTo(T.miniTurbo[2]!, 1);
  });

  it('karşı yöne kısa dokunuş drifti bozmaz, uzun basış bitirir', () => {
    const c = car();
    run(c, 1, 0.5);
    expect(c.drift).toBe(1);
    run(c, -1, 0.1);
    expect(c.drift).toBe(1);
    run(c, -1, 0.1);
    expect(c.drift).toBe(0);
  });

  it('duvara sürtünen drift ödülsüz biter', () => {
    const c = car();
    run(c, 1, 0.4 + 1.0);
    expect(driftLevel(c.driftT)).toBeGreaterThan(0);
    const ev = run(c, 1, DT, flat(T.roadHalfWidth + T.snowWidth + 5));
    expect(c.drift).toBe(0);
    expect(ev[0]!.turbo).toBe(0);
    expect(c.boostT).toBe(0);
  });

  it('hızlanmalar üst üste birikir ama en fazla boostMax', () => {
    const c = car();
    addBoost(c, 1.2);
    addBoost(c, 1.0);
    expect(c.boostT).toBeCloseTo(2.2);
    addBoost(c, 5);
    expect(c.boostT).toBe(T.boostMax);
  });

  it('savrulma yönü değiştirmez (Mario Kart gibi), sonunda gövde eski yöne döner', () => {
    const c = car();
    c.spinT = 0.9;
    c.spinDir = 1;
    run(c, 1, 0.5);
    expect(c.heading).toBe(0);
    expect(spinAngle(c)).not.toBe(0);
    expect(isWrongWay({ ...c, vz: -20, vx: 0, speed: 20 }, flat())).toBe(false);
    run(c, 0, 0.5);
    expect(c.spinT).toBe(0);
    expect(spinAngle(c)).toBeCloseTo(0);
    expect(c.heading).toBe(0);
  });

  it('ters yön: pistin tersine giderken, yavaşken sayılmaz', () => {
    const track = flat();
    expect(isWrongWay({ vx: 0, vz: 20, speed: 20, hint: 0, spinT: 0 }, track)).toBe(false);
    expect(isWrongWay({ vx: 0, vz: -20, speed: 20, hint: 0, spinT: 0 }, track)).toBe(true);
    expect(isWrongWay({ vx: 0, vz: -2, speed: 2, hint: 0, spinT: 0 }, track)).toBe(false);
  });
});
