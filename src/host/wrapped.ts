/** Gecenin Özeti (Spotify Wrapped tadında). Özet hesaplama saftır; sunum DOM ile. */

export interface RoundRecord {
  gameId: string;
  title: string;
  icon: string;
  ranking: string[][];
  places: Record<string, number>;
  performance: Record<string, number>;
  points: Record<string, number>;
}

export interface Slide {
  kicker: string;
  big: string;
  sub?: string;
  list?: { left: string; right: string; color?: string }[];
  theme: number;
}

export interface SummaryPlayer { id: string; name: string; color: string }

export interface NightSummary {
  slides: Slide[];
  /** oyuncuya özel telefon satırları */
  personal: Record<string, string[]>;
}

function topBy<T>(items: T[], score: (t: T) => number): { item: T; value: number } | null {
  let best: { item: T; value: number } | null = null;
  for (const it of items) {
    const v = score(it);
    if (!best || v > best.value) best = { item: it, value: v };
  }
  return best;
}

export function nightSummary(history: RoundRecord[], players: SummaryPlayer[], standings: { id: string; total: number; place: number }[]): NightSummary {
  const name = (id: string) => players.find((p) => p.id === id)?.name ?? '?';
  const color = (id: string) => players.find((p) => p.id === id)?.color;
  const count = (id: string, pred: (r: RoundRecord) => boolean) => history.filter((r) => r.places[id] !== undefined && pred(r)).length;
  const wins = (id: string) => count(id, (r) => r.places[id] === 1);
  const seconds = (id: string) => count(id, (r) => r.places[id] === 2);
  const lasts = (id: string) => count(id, (r) => Object.keys(r.places).length > 1 && r.places[id] === Math.max(...Object.values(r.places)) && r.ranking[r.ranking.length - 1]!.length === 1);

  const slides: Slide[] = [];
  const games = new Map<string, { title: string; icon: string; n: number }>();
  for (const r of history) {
    const g = games.get(r.gameId) ?? { title: r.title, icon: r.icon, n: 0 };
    g.n++;
    games.set(r.gameId, g);
  }
  slides.push({ kicker: 'Yılbaşı Partisi · 2026', big: 'Gecenin Özeti', sub: `${history.length} tur · ${players.length} oyuncu · ${games.size} farklı oyun`, theme: 1 });

  const fav = topBy([...games.values()], (g) => g.n);
  if (fav && games.size > 1 && fav.value >= 2) slides.push({ kicker: 'Bu gece en çok oynanan', big: `${fav.item.icon} ${fav.item.title}`, sub: `${fav.value} tur`, theme: 2 });

  const king = topBy(players, (p) => wins(p.id));
  if (king && king.value > 0) slides.push({ kicker: 'Tur birinciliği kralı 👑', big: king.item.name, sub: `${king.value} tur birincisi`, theme: 3 });

  const silver = topBy(players.filter((p) => p.id !== king?.item.id), (p) => seconds(p.id));
  if (silver && silver.value > 1) slides.push({ kicker: 'Hep bir adım geride 🥈', big: silver.item.name, sub: `${silver.value} kez ikinci`, theme: 4 });

  // Bir turda genel sıralamada en çok yükselen
  let climb: { id: string; d: number; game: string } | null = null;
  const totals: Record<string, number> = {};
  const rank = () => {
    const s = [...players].sort((a, b) => (totals[b.id] ?? 0) - (totals[a.id] ?? 0));
    return Object.fromEntries(s.map((p, i) => [p.id, i + 1])) as Record<string, number>;
  };
  for (const r of history) {
    const before = rank();
    for (const [id, pts] of Object.entries(r.points)) totals[id] = (totals[id] ?? 0) + pts;
    const after = rank();
    for (const p of players) {
      const d = (before[p.id] ?? 0) - (after[p.id] ?? 0);
      if (d >= 2 && (!climb || d > climb.d)) climb = { id: p.id, d, game: `${r.icon} ${r.title}` };
    }
  }
  if (climb) slides.push({ kicker: 'Gecenin yükselişi 🚀', big: name(climb.id), sub: `${climb.game} turunda tek seferde ${climb.d} sıra tırmandı`, theme: 5 });

  const loser = topBy(players, (p) => lasts(p.id));
  if (loser && loser.value >= 2) slides.push({ kicker: 'Sonunculuk abonesi 🫠', big: loser.item.name, sub: `${loser.value} kez tek başına sonuncu`, theme: 2 });

  // Oyun ustaları: her oyunda ortalama performansı en yüksek olan
  const masters: Slide['list'] = [];
  for (const [gid, g] of games) {
    const rounds = history.filter((r) => r.gameId === gid);
    const best = topBy(players, (p) => {
      const perf = rounds.map((r) => r.performance[p.id]).filter((v): v is number => v !== undefined);
      return perf.length ? perf.reduce((a, b) => a + b, 0) / perf.length : -1;
    });
    if (best && best.value >= 0) masters.push({ left: `${g.icon} ${g.title}`, right: best.item.name, color: color(best.item.id) });
  }
  if (masters.length) slides.push({ kicker: 'Oyun ustaları', big: 'Kim neyin ustası?', list: masters.slice(0, 7), theme: 3 });

  slides.push({
    kicker: 'Gecenin ilk 5\'i',
    big: '🏆',
    list: standings.slice(0, 5).map((s) => ({ left: `${s.place}. ${name(s.id)}`, right: `${s.total} puan`, color: color(s.id) })),
    theme: 1,
  });

  // Kişisel telefon özeti
  const personal: Record<string, string[]> = {};
  for (const p of players) {
    const st = standings.find((s) => s.id === p.id);
    const mine = history.filter((r) => r.performance[p.id] !== undefined);
    const perGame = new Map<string, { label: string; sum: number; n: number }>();
    for (const r of mine) {
      const g = perGame.get(r.gameId) ?? { label: `${r.icon} ${r.title}`, sum: 0, n: 0 };
      g.sum += r.performance[p.id]!;
      g.n++;
      perGame.set(r.gameId, g);
    }
    const ranked = [...perGame.values()].map((g) => ({ label: g.label, avg: g.sum / g.n })).sort((a, b) => b.avg - a.avg);
    const lines = [`🏁 ${st?.place ?? '?'}. oldun · ${st?.total ?? 0} puan`, `🎮 ${mine.length} tur oynadın`];
    const w = wins(p.id);
    lines.push(w ? `🥇 ${w} tur birinciliği` : '🥇 Birincilik yok… ama gönüllerin birincisi');
    if (ranked[0] && ranked[0].avg >= 10) {
      lines.push(`💪 En iyi oyunun: ${ranked[0].label} (%${Math.round(ranked[0].avg)})`);
      if (ranked.length > 1) lines.push(`🙈 En zorlandığın: ${ranked[ranked.length - 1]!.label}`);
    } else if (mine.length) lines.push('🫠 Zor bir geceydi… seneye!');
    if (climb?.id === p.id) lines.push('🚀 Gecenin yükselişi sensin!');
    personal[p.id] = lines;
  }
  return { slides, personal };
}

/** Slaytları sırayla oynatır. Boşluk: sonraki. Bitince onDone. */
export function playSlides(container: HTMLElement, slides: Slide[], onDone: () => void, seconds = 5): { skip(): void; stop(): void } {
  let i = -1;
  let timer = 0;
  const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  const next = () => {
    clearTimeout(timer);
    i++;
    if (i >= slides.length) {
      container.innerHTML = '';
      onDone();
      return;
    }
    const s = slides[i]!;
    const list = s.list
      ? `<div class="wlist">${s.list.map((r, k) => `<div style="animation-delay:${0.25 + k * 0.12}s"><span>${esc(r.left)}</span><b style="${r.color ? `color:${r.color}` : ''}">${esc(r.right)}</b></div>`).join('')}</div>`
      : '';
    container.innerHTML = `<div class="wslides"><div class="wrapped w${s.theme}"><div class="wblobs"><i></i><i></i><i></i></div>
      <div class="wk">${esc(s.kicker)}</div><div class="wbig">${esc(s.big)}</div>${s.sub ? `<div class="wsub">${esc(s.sub)}</div>` : ''}${list}
      <div class="wdots">${slides.map((_, k) => `<i class="${k === i ? 'on' : k < i ? 'done' : ''}"></i>`).join('')}</div></div></div>`;
    timer = window.setTimeout(next, (s.list ? seconds + 2 : seconds) * 1000);
  };
  next();
  return { skip: next, stop: () => clearTimeout(timer) };
}
