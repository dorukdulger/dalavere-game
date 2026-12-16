import { ExpensiveCar, META as CAR } from './expensive-car';
import { ReverseEscalator, META as ESCALATOR } from './reverse-escalator';
import { BugInvasion, META as BUGS } from './bug-invasion';
import { ColorMemory, META as COLOR } from './color-memory';
import { QuickMath, META as MATH } from './quick-math';
import { EmojiFilm, META as EMOJI } from './emoji-film';
import { Trivia, META as TRIVIA } from './trivia';
import { RareAnswer, META as RARE } from './rare-answer';
import { YearWrapped, META as WRAPPED } from './year-wrapped';
import { CardsAgainst, META as CARDS } from './cards-against';
import { Zoomies, META as ZOOMIES } from './zoomies';
import type { MiniGame } from './types';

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
  make: () => MiniGame;
}

/** Açık mini oyunlar. Yeni oyun = yeni klasör + buraya bir satır. */
export const MINI_GAMES: MiniGameEntry[] = [
  { ...CAR, kind: 'action', make: () => new ExpensiveCar() },
  { ...ESCALATOR, kind: 'action', make: () => new ReverseEscalator() },
  { ...BUGS, kind: 'action', make: () => new BugInvasion() },
  { ...ZOOMIES, kind: 'action', make: () => new Zoomies() },
  { ...COLOR, kind: 'quick', make: () => new ColorMemory() },
  { ...MATH, kind: 'quick', make: () => new QuickMath() },
  { ...EMOJI, kind: 'quick', make: () => new EmojiFilm() },
  { ...TRIVIA, kind: 'quick', make: () => new Trivia() },
  { ...RARE, kind: 'social', make: () => new RareAnswer() },
  { ...WRAPPED, kind: 'social', make: () => new YearWrapped() },
  { ...CARDS, kind: 'social', make: () => new CardsAgainst() },
];

export const gameById = (id: string) => MINI_GAMES.find((g) => g.id === id);
