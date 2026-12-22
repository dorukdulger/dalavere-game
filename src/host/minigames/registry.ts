import { ExpensiveCar, META as CAR } from './expensive-car';
import { ReverseEscalator, META as ESCALATOR } from './reverse-escalator';
import { BugInvasion, META as BUGS } from './bug-invasion';
import { ColorMemory, META as COLOR } from './color-memory';
import { QuickMath, META as MATH } from './quick-math';
import { FilmFrame, META as FRAME } from './film-frame';
import { Trivia, META as TRIVIA } from './trivia';
import { RareAnswer, META as RARE } from './rare-answer';
import { YearWrapped, META as WRAPPED } from './year-wrapped';
import { Gossip, META as GOSSIP } from './gossip';
import { Zoomies, META as ZOOMIES } from './zoomies';
import { Midnight, META as MIDNIGHT } from './midnight';
import type { MiniGame } from './types';
import type { PhoneHold } from '../../shared/protocol';

export interface MiniGameMeta {
  id: string;
  title: string;
  rule: string;
  icon: string;
  tags: string[];
}

export interface MiniGameEntry extends MiniGameMeta {
  /** Hub'da hangi grupta görünsün */
  kind: 'action' | 'quick' | 'social';
  /** Rahat telefon tutuşu: iki başparmakla oynananlar yan, yazı ve tek düğme dik */
  hold: PhoneHold;
  /** Seçilince en az bu kadar tur oynanır (kullanıcı isteği: aksiyon 3). Zoomies'in bir turu zaten kendi içinde 5 tur. */
  minRounds: number;
  make: () => MiniGame;
}

/** Açık mini oyunlar. Yeni oyun = yeni klasör + buraya bir satır. */
export const MINI_GAMES: MiniGameEntry[] = [
  { ...CAR, kind: 'action', hold: 'landscape', minRounds: 3, make: () => new ExpensiveCar() },
  { ...ESCALATOR, kind: 'action', hold: 'landscape', minRounds: 3, make: () => new ReverseEscalator() },
  { ...BUGS, kind: 'action', hold: 'landscape', minRounds: 3, make: () => new BugInvasion() },
  { ...ZOOMIES, kind: 'action', hold: 'landscape', minRounds: 1, make: () => new Zoomies() },
  { ...COLOR, kind: 'quick', hold: 'portrait', minRounds: 1, make: () => new ColorMemory() },
  { ...MATH, kind: 'quick', hold: 'portrait', minRounds: 1, make: () => new QuickMath() },
  { ...FRAME, kind: 'quick', hold: 'portrait', minRounds: 1, make: () => new FilmFrame() },
  { ...TRIVIA, kind: 'quick', hold: 'portrait', minRounds: 1, make: () => new Trivia() },
  { ...MIDNIGHT, kind: 'quick', hold: 'portrait', minRounds: 1, make: () => new Midnight() },
  { ...RARE, kind: 'social', hold: 'portrait', minRounds: 1, make: () => new RareAnswer() },
  { ...WRAPPED, kind: 'social', hold: 'portrait', minRounds: 1, make: () => new YearWrapped() },
  { ...GOSSIP, kind: 'social', hold: 'portrait', minRounds: 1, make: () => new Gossip() },
];

export const gameById = (id: string) => MINI_GAMES.find((g) => g.id === id);
