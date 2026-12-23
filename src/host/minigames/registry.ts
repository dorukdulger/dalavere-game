import { ExpensiveCar, META as CAR } from './expensive-car';
import { ReverseEscalator, META as ESCALATOR } from './reverse-escalator';
import { BugInvasion, META as BUGS } from './bug-invasion';
import { GiftBomb, META as GIFT } from './gift-bomb';
import { ColorMemory, META as COLOR } from './color-memory';
import { QuickMath, META as MATH } from './quick-math';
import { FilmFrame, META as FRAME } from './film-frame';
import { Trivia, META as TRIVIA } from './trivia';
import { RareAnswer, META as RARE } from './rare-answer';
import { YearWrapped, META as WRAPPED } from './year-wrapped';
import { Gossip, META as GOSSIP } from './gossip';
import { Zoomies, META as ZOOMIES } from './zoomies';
import { Midnight, META as MIDNIGHT } from './midnight';
import { Series, YARIS } from './series';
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
  /** Kendi içinde bu kadar tur oynanır ve gece için tek oyun sayılır (aksiyon oyunları); yoksa oyun tek parçadır */
  rounds?: number;
  /** rounds: iç tur sayısı (yalnız rounds'u olan oyunlarda) */
  make: (rounds: number) => MiniGame;
}

/** Açık mini oyunlar. Yeni oyun = yeni klasör + buraya bir satır. */
export const MINI_GAMES: MiniGameEntry[] = [
  { ...CAR, kind: 'action', hold: 'landscape', rounds: 3, make: (n) => new Series(() => new ExpensiveCar(), n, YARIS) },
  { ...ESCALATOR, kind: 'action', hold: 'landscape', rounds: 3, make: (n) => new Series(() => new ReverseEscalator(), n) },
  { ...BUGS, kind: 'action', hold: 'landscape', rounds: 3, make: (n) => new Series(() => new BugInvasion(), n) },
  { ...GIFT, kind: 'action', hold: 'landscape', rounds: 3, make: (n) => new Series(() => new GiftBomb(), n) },
  { ...ZOOMIES, kind: 'action', hold: 'landscape', rounds: 5, make: (n) => new Zoomies(n) },
  { ...COLOR, kind: 'quick', hold: 'portrait', make: () => new ColorMemory() },
  { ...MATH, kind: 'quick', hold: 'portrait', make: () => new QuickMath() },
  { ...FRAME, kind: 'quick', hold: 'portrait', make: () => new FilmFrame() },
  { ...TRIVIA, kind: 'quick', hold: 'portrait', make: () => new Trivia() },
  { ...MIDNIGHT, kind: 'quick', hold: 'portrait', make: () => new Midnight() },
  { ...RARE, kind: 'social', hold: 'portrait', make: () => new RareAnswer() },
  { ...WRAPPED, kind: 'social', hold: 'portrait', make: () => new YearWrapped() },
  { ...GOSSIP, kind: 'social', hold: 'portrait', make: () => new Gossip() },
];

/** Birincinin gece puanı: sakin oyun 1-1,5 dk, aksiyon oyunu 2-3,5 dk sürer */
const WIN_POINTS = { calm: 20, action: 30 };

/** Gecenin sırasındaki bir oyun: "id" ya da iç tur sayısıyla "id*5" */
/** Sıradaki oyunun içinde kaç tur var (sakin oyunlarda 1) */
export const innerRounds = (turn: string) => Number(turn.split('*')[1]) || (gameById(turn)?.rounds ?? 1);
/** Bu oyunun birincisi kaç puan alır (2 kat hariç). İç tur sayısı değiştirilmişse onunla orantılı: 10 yarış 3 yarıştan değerli */
export const winPoints = (turn: string) => {
  const usual = gameById(turn)?.rounds;
  return usual ? Math.round((WIN_POINTS.action * innerRounds(turn)) / usual) : WIN_POINTS.calm;
};
export const turnOf = (id: string, rounds?: number) => (rounds ? `${id}*${rounds}` : id);

/** Hem "id" hem "id*5" ile çalışır */
export const gameById = (turn: string) => MINI_GAMES.find((g) => g.id === turn.split('*')[0]);

export const makeGame = (turn: string) => {
  const g = gameById(turn)!;
  return g.make(innerRounds(turn));
};
