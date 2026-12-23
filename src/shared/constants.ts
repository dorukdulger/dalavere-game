export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 3;
export const INPUT_HZ = 30;
/** Game Show uzunlukları. İlki oyun sayısı kadar: her oyun tam bir kez (test denetler) */
export const ROUND_OPTIONS = [13, 20, 26] as const;
export const DEFAULT_ROUNDS = ROUND_OPTIONS[0];
export const NAME_MAX_LENGTH = 12;
/** Lobide kopan oyuncu bu süre içinde dönmezse listeden silinir. */
export const LOBBY_DROP_MS = 2 * 60_000;
export const DEFAULT_PORT = 3000;

export const PLAYER_COLORS: readonly { hex: string; name: string }[] = [
  { hex: '#ff3355', name: 'Kırmızı' },
  { hex: '#ff8c1a', name: 'Turuncu' },
  { hex: '#ffd600', name: 'Sarı' },
  { hex: '#7be03a', name: 'Yeşil' },
  { hex: '#00c48c', name: 'Zümrüt' },
  { hex: '#23d5ff', name: 'Turkuaz' },
  { hex: '#2f6bff', name: 'Mavi' },
  { hex: '#8a4dff', name: 'Mor' },
  { hex: '#ff4fd8', name: 'Pembe' },
  { hex: '#f4f4f4', name: 'Beyaz' },
  { hex: '#a0652e', name: 'Kahve' },
  { hex: '#8e98b0', name: 'Gri' },
];

export const HAT_NAMES: readonly string[] = [
  'Noel Baba', 'Silindir', 'Taç', 'Bere', 'Pervaneli', 'Geyik',
  'Parti', 'Aşçı', 'Hale', 'Viking', 'Kovboy', 'Fiyonk',
];

export const EMOJIS: readonly string[] = ['😂', '😱', '🔥', '👏', '🤡', '❤️'];

export const FAKE_NAMES: readonly string[] = [
  'Kemal', 'Ayşe', 'Fadime', 'Rıza', 'Necla', 'Cemil',
  'Hayri', 'Sevim', 'Tuncay', 'Zerrin', 'Oktay', 'Bahar',
];

/** Oyuna göre telefon tutuşu (tanıtımda TV'de ve telefonda aynı söz) */
export const HOLD_TEXT = { landscape: 'Telefonu yan çevir', portrait: 'Telefonu dik tut' } as const;
