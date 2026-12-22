import { randomBytes } from 'node:crypto';
import {
  FAKE_NAMES, HAT_NAMES, LOBBY_DROP_MS, MAX_PLAYERS, NAME_MAX_LENGTH, PLAYER_COLORS,
} from '../shared/constants';
import type { Phase, PlayerInfo } from '../shared/protocol';

export interface PlayerRecord extends PlayerInfo {
  lastSeen: number;
}

export type JoinResult =
  | { ok: true; player: PlayerRecord; resumed: boolean }
  | { ok: false; reason: 'room_full'; message: string };

const defaultId = () => randomBytes(9).toString('base64url');

export function cleanName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX_LENGTH)
    .trim();
}

/** Oyuncu kaydı. Ağdan bağımsız, saf mantık; birim testleri bunu kullanır. */
export class Room {
  phase: Phase = 'lobby';
  private players = new Map<string, PlayerRecord>();
  private fakeCounter = 0;

  constructor(private makeId: () => string = defaultId) {}

  get size(): number {
    return this.players.size;
  }

  get(id: string): PlayerRecord | undefined {
    return this.players.get(id);
  }

  list(): PlayerInfo[] {
    return [...this.players.values()].map(({ lastSeen: _ignored, ...info }) => info);
  }

  join(requestedId: string | undefined, now: number, fake = false): JoinResult {
    if (requestedId) {
      const existing = this.players.get(requestedId);
      if (existing) {
        existing.connected = true;
        existing.lastSeen = now;
        return { ok: true, player: existing, resumed: true };
      }
    }
    if (this.players.size >= MAX_PLAYERS) this.prune(now);
    if (this.players.size >= MAX_PLAYERS) {
      return {
        ok: false,
        reason: 'room_full',
        message: `Oda dolu (${MAX_PLAYERS}/${MAX_PLAYERS}). Biri çıkınca tekrar dene.`,
      };
    }
    const id = this.makeId();
    const name = fake ? this.uniqueName(`Sahte ${FAKE_NAMES[this.fakeCounter++ % FAKE_NAMES.length]}`) : this.defaultName();
    const player: PlayerRecord = {
      id,
      name,
      colorIndex: this.firstFree('colorIndex', PLAYER_COLORS.length),
      hat: this.firstFree('hat', HAT_NAMES.length),
      ready: fake,
      connected: true,
      fake,
      lastSeen: now,
    };
    this.players.set(id, player);
    return { ok: true, player, resumed: false };
  }

  disconnect(id: string, now: number): void {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = false;
    p.lastSeen = now;
  }

  remove(id: string): boolean {
    return this.players.delete(id);
  }

  setProfile(id: string, profile: { name?: unknown; colorIndex?: unknown; hat?: unknown }): boolean {
    const p = this.players.get(id);
    if (!p) return false;
    let changed = false;
    if (typeof profile.name === 'string') {
      const name = cleanName(profile.name);
      if (name && name !== p.name) {
        p.name = this.uniqueName(name, id);
        changed = true;
      }
    }
    // Renk ve şapka tek kişilik: iki oyuncu aynı renge de aynı şapkaya da giremez
    const pick = (key: 'colorIndex' | 'hat', value: unknown, count: number) => {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= count || value === p[key]) return;
      if ([...this.players.values()].some((o) => o.id !== id && o[key] === value)) return;
      p[key] = value;
      changed = true;
    };
    pick('colorIndex', profile.colorIndex, PLAYER_COLORS.length);
    pick('hat', profile.hat, HAT_NAMES.length);
    return changed;
  }

  setReady(id: string, ready: boolean): boolean {
    const p = this.players.get(id);
    if (!p || p.ready === ready) return false;
    p.ready = ready;
    return true;
  }

  /** Lobide uzun süre kopuk kalanları siler. Oyun sırasında kimse silinmez. */
  prune(now: number): string[] {
    if (this.phase !== 'lobby') return [];
    const removed: string[] = [];
    for (const p of this.players.values()) {
      if (!p.connected && now - p.lastSeen > LOBBY_DROP_MS) removed.push(p.id);
    }
    removed.forEach((id) => this.players.delete(id));
    return removed;
  }

  fakeIds(): string[] {
    return [...this.players.values()].filter((p) => p.fake).map((p) => p.id);
  }

  private defaultName(): string {
    for (let n = 1; ; n++) {
      const name = `Oyuncu ${n}`;
      if (!this.nameTaken(name)) return name;
    }
  }

  private nameTaken(name: string, exceptId?: string): boolean {
    const lower = name.toLocaleLowerCase('tr');
    return [...this.players.values()].some((p) => p.id !== exceptId && p.name.toLocaleLowerCase('tr') === lower);
  }

  private uniqueName(name: string, exceptId?: string): string {
    if (!this.nameTaken(name, exceptId)) return name;
    for (let n = 2; ; n++) {
      const suffix = ` ${n}`;
      const candidate = name.slice(0, NAME_MAX_LENGTH - suffix.length).trim() + suffix;
      if (!this.nameTaken(candidate, exceptId)) return candidate;
    }
  }

  private firstFree(key: 'colorIndex' | 'hat', count: number): number {
    const used = new Set([...this.players.values()].map((p) => p[key]));
    for (let i = 0; i < count; i++) if (!used.has(i)) return i;
    return 0;
  }
}
