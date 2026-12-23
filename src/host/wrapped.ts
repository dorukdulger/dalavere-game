/** Gecenin Özeti (Spotify Wrapped tadında). Özet hesaplama saftır; sunum DOM ile. */

export interface RoundRecord {
  /** Gecenin kaçıncı oyunu (0'dan); iptal edilen oyunun kaydı olmaz, bu yüzden sıra numarası yetmez */
  round?: number;
  gameId: string;
  title: string;
  icon: string;
  ranking: string[][];
  places: Record<string, number>;
  performance: Record<string, number>;
  points: Record<string, number>;
  /** Game Show: oyunu seçip kozunu kullanan */
  koz?: string;
}

export interface Slide {
  kicker: string;
  big: string;
  sub?: string;
  /** id: satırın başında resmi · bar: 0-1, arkasında dolan çubuk */
  list?: { left: string; right: string; color?: string; id?: string; bar?: number }[];
  /** Slaydın kişisi: sağda dev karakter */
  who?: string;
  /** Sayarak artan dev rakam */
  stat?: { n: number; unit: string };
  /** Açılış sesi */
  sound?: 'kazanan' | 'dum-tis';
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
  slides.push({ kicker: 'Yılbaşı Partisi · 2026', big: 'Gecenin Özeti', sub: `${history.length} oyun · ${players.length} oyuncu${games.size < history.length ? ` · ${games.size} farklı oyun` : ''}`, theme: 1 });

  const fav = topBy([...games.values()], (g) => g.n);
  if (fav && games.size > 1 && fav.value >= 2) slides.push({ kicker: 'Bu gece en çok oynanan', big: fav.item.title, sub: `${fav.value} tur`, theme: 2 });

  const king = topBy(players, (p) => wins(p.id));
  if (king && king.value > 0) slides.push({ kicker: 'Birincilik kralı', big: king.item.name, who: king.item.id, stat: { n: king.value, unit: 'birincilik' }, sound: 'kazanan', theme: 3 });

  const silver = topBy(players.filter((p) => p.id !== king?.item.id), (p) => seconds(p.id));
  if (silver && silver.value > 1) slides.push({ kicker: 'Hep bir adım geride', big: silver.item.name, who: silver.item.id, stat: { n: silver.value, unit: 'kez ikinci' }, theme: 4 });

  // Bir turda genel sıralamada en çok yükselen
  let climb: { id: string; d: number; game: string } | null = null;
  const totals: Record<string, number> = {};
  const rank = () => {
    const s = [...players].sort((a, b) => (totals[b.id] ?? 0) - (totals[a.id] ?? 0));
    return Object.fromEntries(s.map((p, i) => [p.id, i + 1])) as Record<string, number>;
  };
  for (const [i, r] of history.entries()) {
    const before = rank();
    for (const [id, pts] of Object.entries(r.points)) totals[id] = (totals[id] ?? 0) + pts;
    const after = rank();
    for (const p of players) {
      const d = (before[p.id] ?? 0) - (after[p.id] ?? 0);
      // İlk oyundan önce sıra yok, o yüzden ilk oyunda yükseliş de yok
      if (i > 0 && d >= 2 && (!climb || d > climb.d)) climb = { id: p.id, d, game: r.title };
    }
  }
  if (climb) slides.push({ kicker: 'Gecenin yükselişi', big: name(climb.id), who: climb.id, stat: { n: climb.d, unit: 'sıra birden' }, sub: climb.game, theme: 5 });

  const loser = topBy(players, (p) => lasts(p.id));
  if (loser && loser.value >= 2) slides.push({ kicker: 'Sonunculuk abonesi', big: loser.item.name, who: loser.item.id, stat: { n: loser.value, unit: 'kez tek başına' }, sound: 'dum-tis', theme: 2 });

  // Kozunu en iyi kullanan: seçtiği oyunda en çok puanı toplayan
  const koz = topBy(history.filter((r) => r.koz), (r) => r.points[r.koz!] ?? 0);
  if (koz && koz.value > 0) slides.push({ kicker: 'Kozunu en iyi oynayan', big: name(koz.item.koz!), who: koz.item.koz, stat: { n: koz.value, unit: 'puan' }, sub: `Seçtiği oyun: ${koz.item.title}`, theme: 1 });

  // Tek oyunda en çok puan (koz slaydıyla aynı olaysa tekrar edilmez)
  const hits = history.flatMap((r) => Object.entries(r.points).map(([id, pts]) => ({ r, id, pts })));
  const hit = topBy(hits, (h) => h.pts);
  if (hit && hit.value > 0 && !(hit.item.r === koz?.item && hit.item.id === koz.item.koz)) slides.push({ kicker: 'Gecenin vurgunu', big: name(hit.item.id), who: hit.item.id, stat: { n: hit.value, unit: 'puan tek oyunda' }, sub: hit.item.r.title, theme: 5 });

  // Oyun ustaları: her oyunda ortalama performansı en yüksek olan
  const masters: Slide['list'] = [];
  for (const [gid, g] of games) {
    const rounds = history.filter((r) => r.gameId === gid);
    const best = topBy(players, (p) => {
      const perf = rounds.map((r) => r.performance[p.id]).filter((v): v is number => v !== undefined);
      return perf.length ? perf.reduce((a, b) => a + b, 0) / perf.length : -1;
    });
    if (best && best.value >= 0) masters.push({ left: g.title, right: best.item.name, color: color(best.item.id), id: best.item.id });
  }
  if (masters.length) slides.push({ kicker: 'Oyun ustaları', big: 'Kim neyin ustası?', list: masters.slice(0, 14), theme: 4 });

  slides.push({
    kicker: 'Gecenin ilk 5\'i',
    big: 'Büyük tablo',
    list: standings.slice(0, 5).map((s) => ({ left: `${s.place}. ${name(s.id)}`, right: `${s.total} puan`, color: color(s.id), id: s.id, bar: s.total / Math.max(1, standings[0]!.total) })),
    sound: 'kazanan',
    theme: 3,
  });

  // Kişisel telefon özeti
  const personal: Record<string, string[]> = {};
  for (const p of players) {
    const st = standings.find((s) => s.id === p.id);
    const mine = history.filter((r) => r.performance[p.id] !== undefined);
    const perGame = new Map<string, { label: string; sum: number; n: number }>();
    for (const r of mine) {
      const g = perGame.get(r.gameId) ?? { label: r.title, sum: 0, n: 0 };
      g.sum += r.performance[p.id]!;
      g.n++;
      perGame.set(r.gameId, g);
    }
    const ranked = [...perGame.values()].map((g) => ({ label: g.label, avg: g.sum / g.n })).sort((a, b) => b.avg - a.avg);
    const lines = [`${st?.place ?? '?'}. oldun · ${st?.total ?? 0} puan`, `${mine.length} tur oynadın`];
    const w = wins(p.id);
    lines.push(w ? `${w} tur birinciliği` : 'Birincilik yok… ama gönüllerin birincisi');
    if (ranked[0] && ranked[0].avg >= 10) {
      lines.push(`En iyi oyunun: ${ranked[0].label} (%${Math.round(ranked[0].avg)})`);
      if (ranked.length > 1) lines.push(`En zorlandığın: ${ranked[ranked.length - 1]!.label}`);
    } else if (mine.length) lines.push('Zor bir geceydi… seneye!');
    if (climb?.id === p.id) lines.push('Gecenin yükselişi sensin!');
    personal[p.id] = lines;
  }
  return { slides, personal };
}

/** Süs şekilleri: dönen güneş ışını, zikzak ve halkalar (temaya göre başka yerde ve hızda) */
const SHAPES = '<i class="isin"></i><i class="halka a"></i><i class="halka b"></i><i class="zikzak"></i>';
const CONFETTI = ['#ff6fb5', '#5cd6f7', '#ffdc85', '#8ff0c4', '#e2b0ff', '#ffffff'];

export interface SlideDeck { skip(): void; stop(): void; pause(on: boolean): void }

/**
 * Slaytları sırayla oynatır (kullanıcı, Aralık 23: "çok sade, daha şatafatlı"): renkli zemin, dönen şekiller,
 * dev karakter, sayan rakam, konfeti. Boşluk: sonraki. Bitince onDone.
 */
export function playSlides(
  container: HTMLElement, slides: Slide[], onDone: () => void,
  o: { avatar?: (id: string) => string; sound?: (s: NonNullable<Slide['sound']> | 'gecis') => void; music?: HTMLAudioElement | null } = {},
): SlideDeck {
  const { avatar = () => '', sound } = o;
  let i = -1;
  let left = 0;
  let last = 0;
  let frame = 0;
  let paused = false;
  let count: { el: HTMLElement; n: number; t: number } | null = null;
  const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  const stop = () => {
    cancelAnimationFrame(frame);
    o.music?.pause();
  };
  const next = () => {
    i++;
    if (i >= slides.length) {
      stop();
      container.innerHTML = '';
      onDone();
      return;
    }
    const s = slides[i]!;
    const list = s.list
      ? `<div class="wlist${s.list.some((r) => r.bar !== undefined) ? ' bars' : ''}">${s.list.map((r, k) => `<div style="--k:${s.list!.length - k};--v:${r.bar ?? 0}">${r.id ? avatar(r.id) : ''}<span>${esc(r.left)}</span><b>${esc(r.right)}</b></div>`).join('')}</div>`
      : '';
    const party = s.who || s.list || i === 0;
    const bits = party ? Array.from({ length: 46 }, (_, k) => `<u style="left:${(k * 37) % 100}%;background:${CONFETTI[k % CONFETTI.length]};animation-delay:${((k * 13) % 34) / 10}s;animation-duration:${3.2 + ((k * 7) % 20) / 10}s"></u>`).join('') : '';
    container.innerHTML = `<div class="wslides"><div class="wrapped sov w${s.theme}${s.who ? ' kisi' : ''}${s.list ? ' liste' : ''}">
      <div class="wsus">${SHAPES}</div><div class="wkonfeti">${bits}</div>
      <div class="wk">${esc(s.kicker)}</div><div class="wbig">${words(s.big, esc)}</div>
      ${s.stat ? `<div class="wstat"><b>0</b><span>${esc(s.stat.unit)}</span></div>` : ''}${s.sub ? `<div class="wsub">${esc(s.sub)}</div>` : ''}${list}
      ${s.who ? `<div class="wkim">${avatar(s.who)}</div>` : ''}
      <div class="wdots">${slides.map((_, k) => `<i class="${k === i ? 'on' : k < i ? 'done' : ''}"></i>`).join('')}</div></div></div>`;
    left = s.list ? 8 : s.who ? 6.5 : 5;
    container.querySelector<HTMLElement>('.wdots .on')!.style.animationDuration = `${left}s`;
    count = s.stat ? { el: container.querySelector<HTMLElement>('.wstat b')!, n: s.stat.n, t: 0 } : null;
    sound?.(s.sound ?? 'gecis');
  };
  /** Rakam 0,7 sn sonra saymaya başlar, 1,1 sn'de yerine oturur */
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.25, (now - (last || now)) / 1000);
    last = now;
    if (paused) return;
    if (count) {
      count.t += dt;
      const k = Math.max(0, Math.min(1, (count.t - 0.7) / 1.1));
      count.el.textContent = String(Math.round(count.n * (1 - (1 - k) ** 3)));
    }
    left -= dt;
    if (left <= 0) next();
  };
  next();
  if (i < slides.length) frame = requestAnimationFrame(tick);
  return {
    skip: next,
    stop,
    pause: (on) => {
      paused = on;
      container.querySelector('.wslides')?.classList.toggle('dur', on);
      if (o.music) void (on ? o.music.pause() : o.music.play().catch(() => undefined));
    },
  };
}

/** Kelimeler tek tek zıplayarak gelir */
function words(text: string, esc: (s: string) => string): string {
  return text.split(' ').map((w, k) => `<span style="animation-delay:${0.12 + k * 0.1}s">${esc(w)}</span>`).join(' ');
}
