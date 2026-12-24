import type { ControlLayout, PlayerInput, Summary } from '../../../shared/protocol';
import type { GameContext } from '../types';
import { PartyGame, esc, type PartyStep } from '../_party/base';
import { loadContent } from '../_party/content';
import { capitalizeFirst, isSuffix, withSuffix } from '../../../shared/turkish';

export const META = {
  id: 'gossip',
  title: 'Dedikodu',
  rule: 'Aranızdan birileri hakkındaki cümlenin boşluğunu doldur; sonra herkes en komik cevabı oylar (kendine oy yok).',
  icon: '💬',
  tags: ['Sosyal', 'Yazı'],
};

/**
 * content/gossip.json: cümlelerde {1}, {2}, {3} oyuncu adı, ____ boşluk.
 * Adın ardına hâl eki: {1:in} Ali'nin, {1:i} Ali'yi, {1:e} Ali'ye, {1:de} Ali'de, {1:den} Ali'den, {1:le} Ali'yle.
 */
interface Deck { prompts: string[] }

/** Cümledeki ad yuvaları ve boşluk */
const SLOT = /\{(\d)(?::([a-z]+))?\}|_{3,}/g;

/** Cümlede kaç farklı oyuncu adı geçiyor ({1}..{n}) */
export function castSize(prompt: string): number {
  let n = 0;
  for (const m of prompt.matchAll(SLOT)) if (m[1]) n = Math.max(n, Number(m[1]));
  return n;
}

/**
 * Cümleyi kur: adlar (ekleriyle) ve boşluk yerine cevap (yoksa çizgi).
 * html: adlar oyuncu renginde, cevap vurgulu; değilse düz metin (telefon).
 */
export function renderPrompt(
  prompt: string,
  cast: { name: string; color: string }[],
  opts: { html: boolean; answer?: string },
): string {
  const lit = (t: string) => (opts.html ? esc(t) : t);
  let out = '';
  let last = 0;
  for (const m of prompt.matchAll(SLOT)) {
    out += lit(prompt.slice(last, m.index));
    if (m[1]) {
      const p = cast[Number(m[1]) - 1] ?? { name: '?', color: '#fff' };
      let text = m[2] && isSuffix(m[2]) ? withSuffix(p.name, m[2]) : p.name;
      // Cümle başındaki ad büyük harfle (adlar "ayak yalarım" gibi küçük de yazılmış olabilir)
      if (/^\s*$|[.!?]\s+$/.test(prompt.slice(0, m.index))) text = capitalizeFirst(text);
      out += opts.html ? `<span class="gossip-who" style="--c:${p.color}">${esc(text)}</span>` : text;
    } else if (opts.html) {
      out += opts.answer ? `<b class="fill">${esc(opts.answer)}</b>` : '<u class="blank"></u>';
    } else {
      out += opts.answer ?? '____';
    }
    last = m.index + m[0].length;
  }
  return out + lit(prompt.slice(last));
}

/** Cevap yazma süresi (sn) */
const WRITE = 45;
/** Okuma: cevaplar TV'de tek tek açılır (sn / cevap) */
const READ_EACH = 2.2;
/** Oylama süresi (sn) */
const VOTE = 30;
/**
 * Oy sayımı (Aralık 24, kullanıcı: "oylama bir anda bitiyor"): "Oylama bitti" yazısı → oylar kartlara tek tek düşer
 * → kısa bekleyiş → kazanan parlar. Saniye; çok oyda aralık kısalır ki sayım uzamasın.
 */
const COUNT = { stamp: 1.3, gap: 0.45, all: 3.4, hush: 0.7, win: 2 };
/** Bir oyunda kaç cümle */
const ROUNDS = 5;

/** Otopilot: gerçek oyuncu değil, sadece geliştirme sahte telefonları için örnek cevaplar */
const BOT_FILLERS = [
  'bir tabak dolusu pişmanlık', 'amcasının bıyığı', 'gizli bir Netflix hesabı', 'üç kilo baklava',
  'beklenmedik bir fatura', 'komşunun köpeği', 'bitmeyen bir toplantı', 'soğuk çay', 'trafik', 'kayıp bir çorap',
];

/**
 * Gece boyunca oynanan cümleler: oyun tekrar seçilse de aynı cümle bir daha gelmez.
 * (Sayfa yenilenirse sıfırlanır. Cümleler gerçekten yetmezse baştan karılır.)
 */
const usedPrompts = new Set<string>();

/** Bir oyundaki cümle sayısı (bu kadar cümle yoksa kısılır) */
export function roundsFor(availablePrompts: number): number {
  return Math.max(0, Math.min(ROUNDS, availablePrompts));
}

/**
 * Oyları say: her cevabın yazarına kim oy verdi. Kendi cevabına verilen ve geçersiz oylar sayılmaz.
 * authors[k]: k. cevabın yazarı · votes: oy veren → cevap sırası
 */
export function tallyVotes(authors: string[], votes: ReadonlyMap<string, number>): Map<string, string[]> {
  const by = new Map<string, string[]>(authors.map((a) => [a, []]));
  for (const [voter, k] of votes) {
    const author = authors[k];
    if (author === undefined || author === voter) continue;
    by.get(author)!.push(voter);
  }
  return by;
}

/** En çok oy alan cevap(lar): oy yoksa boş, berabere olabilir */
export function topAnswers(votes: number[]): number[] {
  const most = Math.max(0, ...votes);
  return most ? votes.flatMap((n, k) => (n === most ? [k] : [])) : [];
}

/**
 * Oyların açılma sırası (cevap numaraları): karışık, ama son oy kazananındır; kimin kazandığı sona dek belli olmasın.
 * votes[k]: k. cevabın oy sayısı
 */
export function countOrder(votes: number[], shuffle: (a: number[]) => number[]): number[] {
  const [last] = shuffle(topAnswers(votes));
  if (last === undefined) return [];
  const rest = votes.flatMap((n, k) => Array<number>(k === last ? n - 1 : n).fill(k));
  return [...shuffle(rest), last];
}

/** Sonuç ekranı: geri sayım (sn) ve kimse basmasa da başladığı an */
const OK_LEFT = 20;
const OK_LATEST = 90;

/** Kalanlar için geri sayım başlasın mı: bağlıların yarısı TAMAM dedi ya da çok beklendi */
export const okCountdown = (ok: number, connected: number, elapsed: number) => (ok > 0 && ok * 2 >= connected) || elapsed >= OK_LATEST;

type Phase = 'idle' | 'write' | 'vote' | 'results';

export class Gossip extends PartyGame {
  id = META.id;
  title = META.title;
  rule = META.rule;
  controlsLegend = ['Cümlenin boşluğunu *en komik* şekilde doldur', 'Sonra herkes oy verir, *kendine oy yok*', 'Cevabına gelen her oy *1 puan*'];
  layout: ControlLayout = {
    key: 'gossip-practice',
    text: { placeholder: 'Cevabını yaz…', maxLength: 60 },
    buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff6fb5' }],
  };
  private deck!: Deck;
  private rounds = ROUNDS;
  private prompts: string[] = [];
  private round = -1;
  /** Bu turun cümlesindeki {1}, {2}, ... oyuncuları */
  private cast: string[] = [];
  /** Oyun boyunca kim kaç cümlede geçti: adı az geçen önce seçilir */
  private mentions = new Map<string, number>();
  private phase: Phase = 'idle';
  private answers = new Map<string, string>();
  /** Cevaplar TV'deki sırayla (numaralar bu sıradan) */
  private order: { pid: string; answer: string }[] = [];
  /** oy veren → cevap sırası */
  private votes = new Map<string, number>();
  /** Bu turun puanları ve kime kim oy verdi (sonuç adımında dolar) */
  private gained = new Map<string, number>();
  private voters = new Map<string, string[]>();
  /** Sonuçtan sonra TAMAM diyenler */
  private oks = new Set<string>();
  private cardMemes = 0;
  private bots = new Map<string, number>();
  private stepStart = 0;

  isAvailable(ctx: Pick<GameContext, 'players'>) {
    return ctx.players.length >= 3;
  }

  async init(ctx: GameContext) {
    this.deck = await loadContent<Deck>('gossip');
    const n = ctx.players.length;
    // Oyuncu sayısından fazla ad isteyen cümleler bu oyunda çıkmaz
    const fits = this.deck.prompts.filter((p) => castSize(p) <= n);
    this.rounds = roundsFor(fits.length);
    if (this.rounds < 1) throw new Error('Dedikodu: yeterli cümle yok (content/gossip.json)');
    let fresh = fits.filter((p) => !usedPrompts.has(p));
    if (fresh.length < this.rounds) {
      for (const p of fits) usedPrompts.delete(p);
      fresh = [...fits];
    }
    await super.init(ctx);
    this.prompts = this.rng.shuffle(fresh).slice(0, this.rounds);
    this.mentions.clear();
  }

  protected maxScore() {
    // Herkes turda bir oy verir: ortalama oyuncu turda ~1 oy alır; bunun iki katı = tam performans
    return Math.max(1, 2 * this.rounds);
  }

  protected buildSteps(): PartyStep[] {
    const steps: PartyStep[] = [];
    for (let i = 0; i < this.rounds; i++) {
      steps.push({ duration: WRITE, timer: true, enter: () => this.startWrite(i), done: () => this.everyone((pid) => this.answers.has(pid)) });
      // Okuma süresi cevap sayısına göre: enter'da ayarlanır
      const read: PartyStep = { duration: 2, enter: () => (read.duration = this.startRead()), tick: (_dt, t) => this.readTick(t) };
      steps.push(read);
      steps.push({ duration: VOTE, timer: true, enter: () => this.startVote(), done: () => this.everyone((pid) => this.votes.has(pid) || !this.canVote(pid)) });
      const count: PartyStep = { duration: 2, enter: () => (count.duration = this.startCount()), tick: (_dt, t) => this.countTick(t) };
      steps.push(count);
      // Herkes TAMAM deyince (bağlantısı kopan beklenmez) sonraki cümle. Telefonunu bırakıp giden biri oyunu
      // kilitlemesin: yarısı TAMAM deyince kalanlar için geri sayım başlar
      steps.push({
        duration: Infinity,
        enter: () => this.showResults(),
        tick: (dt, t) => this.okTick(dt, t),
        done: () => this.okLeft <= 0 || this.everyone((pid) => this.oks.has(pid)),
      });
    }
    return steps;
  }

  /** Bağlı herkes için doğru mu (kopan oyuncu beklenmez) */
  private everyone(ok: (pid: string) => boolean) {
    return this.players.every((p) => ok(p.id) || !this.ctx.isConnected(p.id));
  }

  private get prompt() {
    return this.prompts[this.round] ?? '____';
  }

  /** Bu turun cümlesi: TV'de adlar renkli (html), telefonda düz metin */
  private sentence(html: boolean, answer?: string) {
    const cast = this.cast.map((pid) => ({ name: this.name(pid), color: this.color(pid) }));
    return renderPrompt(this.prompt, cast, { html, answer });
  }

  private promptCard(small = false) {
    return `<div class="gossip-card${small ? ' small' : ''}"><span>${this.sentence(true)}</span></div>`;
  }

  /** Cümleye girecek oyuncular: en az adı geçenler, eşitlikte rastgele */
  private pickCast() {
    const ids = this.rng.shuffle(this.players.map((p) => p.id));
    ids.sort((a, b) => (this.mentions.get(a) ?? 0) - (this.mentions.get(b) ?? 0));
    this.cast = this.rng.shuffle(ids.slice(0, castSize(this.prompt)));
    for (const pid of this.cast) this.mentions.set(pid, (this.mentions.get(pid) ?? 0) + 1);
  }

  private newStep(phase: Phase) {
    this.phase = phase;
    this.bots.clear();
    this.stepStart = performance.now();
  }

  // ------------------------------------------------------------ 1) herkes cevap yazar
  private startWrite(i: number) {
    this.round = i;
    this.answers.clear();
    this.order = [];
    this.votes.clear();
    this.oks.clear();
    this.newStep('write');
    usedPrompts.add(this.prompt);
    this.pickCast();
    this.setLabel(`Cümle ${i + 1} / ${this.rounds}`);
    this.setMain(`${this.promptCard()}<div class="psub">Boşluğa en komik cevabı yaz!</div>`);
    this.renderChips((pid) => (this.answers.has(pid) ? '✓' : undefined));
    this.controlsAll({
      key: `gossip-${i}`,
      text: { placeholder: 'Cevabını yaz…', maxLength: 60 },
      buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff6fb5' }],
    }, `${this.sentence(false)}`);
    this.ctx.sfx.beep();
  }

  // ------------------------------------------------------------ 2) cevaplar TV'de tek tek açılır
  private shown = 0;

  /** Okuma adımının süresini döndürür */
  private startRead(): number {
    this.newStep('idle');
    this.order = this.rng.shuffle([...this.answers.entries()].map(([pid, answer]) => ({ pid, answer })));
    this.shown = 0;
    this.lockAll('Ekrana bak!\nCevaplar açılıyor…');
    this.renderRead();
    return this.order.length ? 1.2 + READ_EACH * this.order.length : 0.1;
  }

  private readTick(t: number) {
    const want = Math.min(this.order.length, Math.floor((t + READ_EACH - 0.3) / READ_EACH));
    if (want !== this.shown) {
      this.shown = want;
      this.renderRead();
      this.ctx.sfx.tick();
    }
  }

  private renderRead() {
    const last = this.order[this.shown - 1];
    const cards = this.order
      .map((o, k) => (k < this.shown ? `<div class="gossip-answer pop"><b>${k + 1}</b><span>${esc(o.answer)}</span></div>` : '<div class="gossip-answer back"><span>?</span></div>'))
      .join('');
    this.setLabel(`Cümle ${this.round + 1} / ${this.rounds} · cevaplar`);
    this.setMain(`<div class="gossip-sentence">${this.sentence(true, last?.answer)}</div><div class="gossip-answers n${Math.min(this.order.length, 12)}">${cards}</div>`);
  }

  // ------------------------------------------------------------ 3) herkes oy verir (kendi cevabına değil)
  /** Oyuncunun oy verebileceği cevaplar (kendi cevabı hariç) */
  private options(pid: string) {
    return this.order.map((o, k) => ({ ...o, k })).filter((o) => o.pid !== pid);
  }

  private canVote(pid: string) {
    return this.options(pid).length > 0;
  }

  private startVote() {
    this.newStep('vote');
    this.setLabel(`Cümle ${this.round + 1} / ${this.rounds} · herkes oyluyor`);
    this.setMain(`${this.promptCard(true)}<div class="gossip-answers n${Math.min(this.order.length, 12)}">${this.order
      .map((o, k) => `<div class="gossip-answer"><b>${k + 1}</b><span>${esc(o.answer)}</span><div class="oylar"></div></div>`)
      .join('')}</div><div class="psub">En komik cevaba oy ver! Kendi cevabına oy veremezsin.</div>`);
    this.renderChips((pid) => (this.votes.has(pid) ? '✓' : undefined));
    const text = this.sentence(false);
    for (const p of this.players) {
      const opts = this.options(p.id);
      if (!opts.length) {
        this.lock(p.id, 'Oylanacak başka cevap yok\n\nDiğerleri oyluyor…');
        continue;
      }
      this.ctx.setControls(p.id, {
        key: `gossip-vote-${this.round}`,
        grid: true,
        buttons: opts.map((o) => ({ id: `v${o.k}`, label: `${o.k + 1}. ${o.answer}`, side: 'left' as const, variant: 'card' as const })),
      }, `En komiği hangisi? · ${text}`);
    }
    this.ctx.sfx.beep();
  }

  // ------------------------------------------------------------ 4) oylar kartlara düşer, kazanan parlar
  /** Oyların açılma sırası (cevap numaraları) */
  private drops: number[] = [];
  private dropped = 0;
  private dropGap = 0;
  private crowned = false;

  /** Sayım adımının süresini döndürür. Kartlar oylamadaki yerinde kalır; kimin oy verdiği TV'de görünmez. */
  private startCount(): number {
    this.newStep('idle');
    this.voters = tallyVotes(this.order.map((o) => o.pid), this.votes);
    this.drops = countOrder(this.order.map((o) => this.votesOf(o.pid)), (a) => this.rng.shuffle(a));
    this.dropped = 0;
    this.crowned = false;
    this.dropGap = Math.min(COUNT.gap, COUNT.all / Math.max(1, this.drops.length));
    if (!this.order.length) return 0.1;
    this.lockAll('Ekrana bak!\nOylar sayılıyor…');
    this.setLabel(`Cümle ${this.round + 1} / ${this.rounds} · oylar sayılıyor`);
    this.note(this.drops.length ? '' : 'Kimse oy vermedi');
    this.main.insertAdjacentHTML('beforeend', '<div class="gossip-bitti"><span>Oylama bitti!</span></div>');
    this.ctx.sfx.finish();
    if (!this.drops.length) return COUNT.stamp + 1;
    return this.crownAt + COUNT.win;
  }

  /** Kazananın parladığı an (sn) */
  private get crownAt() {
    return COUNT.stamp + this.dropGap * this.drops.length + COUNT.hush;
  }

  private countTick(t: number) {
    if (t >= COUNT.stamp) this.main.querySelector('.gossip-bitti')?.remove();
    const want = Math.min(this.drops.length, Math.floor((t - COUNT.stamp) / this.dropGap));
    const cards = this.main.querySelectorAll('.gossip-answer');
    while (this.dropped < want) {
      cards[this.drops[this.dropped++]!]?.querySelector('.oylar')?.insertAdjacentHTML('beforeend', '<i></i>');
      // Her oyda biraz daha ince
      this.ctx.sfx.tone(520 + 45 * Math.min(this.dropped, 12), 0.09, 'triangle', 0.22);
    }
    if (this.crowned || !this.drops.length || t < this.crownAt) return;
    this.crowned = true;
    const tops = topAnswers(this.order.map((o) => this.votesOf(o.pid)));
    cards.forEach((c, k) => c.classList.add(tops.includes(k) ? 'win' : 'dim'));
    this.note(tops.length > 1 ? 'Berabere!' : 'En komik cevap!');
    this.ctx.sfx.fanfare();
  }

  /** Kartların altındaki yazı */
  private note(text: string) {
    const el = this.main.querySelector('.psub');
    if (el) el.textContent = text || '\u00a0'; // boşken de yeri kalsın, kartlar oynamasın
  }

  // ------------------------------------------------------------ 5) sonuç: kim neyi yazdı, kime kim oy verdi
  private showResults() {
    this.newStep('results');
    this.okLeft = Infinity;
    this.gained.clear();
    for (const p of this.players) {
      const n = this.voters.get(p.id)?.length ?? 0;
      this.gained.set(p.id, n);
      if (n) this.addScore(p.id, n);
    }
    // En çok oy alan cevap (tek başına önde ise klip ve fanfar)
    const ranked = [...this.order].sort((a, b) => this.votesOf(b.pid) - this.votesOf(a.pid));
    const top = ranked[0];
    const topVotes = top ? this.votesOf(top.pid) : 0;
    const soloTop = top && topVotes > 0 && (ranked[1] ? this.votesOf(ranked[1].pid) < topVotes : true) ? top : null;
    // En çok oyu alanlar (berabere olabilir): TV'de vurgulanır
    const tops = topVotes > 0 ? ranked.filter((o) => this.votesOf(o.pid) === topVotes) : [];

    this.setLabel(`Cümle ${this.round + 1} / ${this.rounds} · sonuç`);
    // TV'de kime kim oy verdi GÖSTERİLMEZ: cevap, yazarı ve aldığı oy sayısı. Kim oy verdi yalnız yazarın telefonunda.
    const rows = ranked
      .map((o) => {
        const n = this.votesOf(o.pid);
        return `<div class="gr-row${tops.includes(o) ? ' win' : ''}"><b class="gr-pts">${n ? `+${n}` : '0'}</b>`
          + `<div class="gr-body"><span class="gr-ans">${esc(o.answer)}</span>`
          + `<span class="gr-by">${this.av(o.pid)}<span>${esc(this.name(o.pid))}</span> · ${n ? `${n} oy` : 'oy yok'}</span></div></div>`;
      })
      .join('');
    const board = [...this.scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, sc]) => {
        const g = this.gained.get(id) ?? 0;
        return `<div>${this.av(id)}<span>${esc(this.name(id))}</span><b>${sc}${g ? ` <small>+${g}</small>` : ''}</b></div>`;
      })
      .join('');
    // En çok oy alan(lar) listede altın renkli; ayrıca yazılmaz
    const head = soloTop ? `<div class="gossip-sentence">${this.sentence(true, soloTop.answer)}</div>` : this.promptCard(true);
    this.setMain(`${head}<div class="gossip-res"><div class="gr-list">${rows || '<div class="psub">Kimse cevap yazmadı</div>'}</div>`
      + `<div class="gr-board"><h3>Puan durumu</h3><div class="pboard">${board}</div></div></div>`
      + `<div class="psub gr-wait"></div>`);
    this.renderOks();
    for (const p of this.players) this.sendResult(p.id);
    // Köşe klibi: oyunun ilk üç tek başına önde biten cevabında (üç klip var; sonrası tekrar olur)
    if (soloTop && this.cardMemes < 3) {
      this.cardMemes++;
      this.ctx.emit('kart-kazandi', soloTop.pid);
    }
  }

  private votesOf(pid: string) {
    return this.voters.get(pid)?.length ?? 0;
  }

  /** Kalanlar için geri sayım (sn); başlamadıysa Infinity */
  private okLeft = Infinity;

  private okTick(dt: number, t: number) {
    const on = this.players.filter((p) => this.ctx.isConnected(p.id));
    const ok = on.filter((p) => this.oks.has(p.id)).length;
    const before = Math.ceil(this.okLeft);
    if (this.okLeft !== Infinity) this.okLeft -= dt;
    else if (okCountdown(ok, on.length, t)) this.okLeft = OK_LEFT;
    if (Math.ceil(this.okLeft) !== before) this.renderOkText();
  }

  private renderOkText() {
    const wait = this.main.querySelector('.gr-wait');
    const n = this.players.filter((p) => this.oks.has(p.id)).length;
    if (wait) {
      wait.textContent = this.okLeft === Infinity
        ? `Telefondan TAMAM deyince sonraki cümleye geçiyoruz (${n}/${this.players.length})`
        : `${n}/${this.players.length} TAMAM · ${Math.max(0, Math.ceil(this.okLeft))} sn sonra devam`;
    }
  }

  /** TV'de kimler TAMAM dedi */
  private renderOks() {
    this.renderChips((pid) => (this.oks.has(pid) ? '✅' : !this.ctx.isConnected(pid) ? '📴' : '⏳'));
    this.renderOkText();
  }

  /** Telefonda bu turun sonucu: kazanılan puan, sana kim oy verdi (en üstte, renkli), cevabın, kime oy verdin */
  private sendResult(pid: string) {
    const g = this.gained.get(pid) ?? 0;
    const mine = this.answers.get(pid);
    const vs = this.voters.get(pid) ?? [];
    const myVote = this.votes.get(pid);
    const votedFor = myVote !== undefined ? this.order[myVote] : undefined;
    const chip = (id: string) => ({ label: this.name(id), color: this.color(id) });
    const rows: NonNullable<Summary['rows']> = [];
    if (mine) {
      rows.push(vs.length ? { label: 'SANA OY VERENLER', chips: vs.map(chip) } : { label: 'SANA OY VERENLER', text: 'Kimse oy vermedi' });
      rows.push({ label: 'CEVABIN', text: mine, quote: true });
    }
    if (votedFor) rows.push({ label: 'SENİN OYUN', chips: [chip(votedFor.pid)], text: votedFor.answer, small: true });
    const total = this.scores.get(pid) ?? 0;
    const place = 1 + [...this.scores.values()].filter((sc) => sc > total).length;
    const ready = this.oks.has(pid);
    const n = this.players.filter((p) => this.oks.has(p.id)).length;
    const summary: Summary = {
      big: g ? `+${g} puan` : mine ? 'Bu tur puan yok' : 'Cevap yazmadın',
      dim: !g,
      rows,
      foot: ready ? `Hazırsın · ${n}/${this.players.length} · diğerleri bekleniyor` : `Toplam ${total} puan · ${place}. sıradasın`,
    };
    this.ctx.setControls(pid, {
      key: `gossip-res-${this.round}`,
      summary,
      buttons: ready ? [] : [{ id: 'ok', label: 'TAMAM', side: 'right', color: '#ff6fb5' }],
    }, `Cümle ${this.round + 1} / ${this.rounds} sonucu`);
  }

  // ------------------------------------------------------------ girdi
  protected onPress(pid: string, button: string, input: PlayerInput) {
    if (this.phase === 'write' && !this.answers.has(pid) && button === 'submit') {
      const text = (input.text ?? '').trim();
      if (!text) return;
      this.answers.set(pid, text);
      this.lock(pid, `Gönderildi\n\n${text}`);
      this.renderChips((id) => (this.answers.has(id) ? '✓' : undefined));
      this.ctx.sfx.tick();
      return;
    }
    if (this.phase === 'vote' && !this.votes.has(pid) && /^v\d+$/.test(button)) {
      const k = Number(button.slice(1));
      const o = this.order[k];
      if (!o || o.pid === pid) return;
      this.votes.set(pid, k);
      this.lock(pid, `Oyun alındı\n\n${o.answer}`);
      this.renderChips((id) => (this.votes.has(id) ? '✓' : undefined));
      this.ctx.sfx.tick();
      return;
    }
    if (this.phase === 'results' && button === 'ok' && !this.oks.has(pid)) {
      this.oks.add(pid);
      // Bekleyenlerin sayacı da güncellensin
      for (const id of this.oks) this.sendResult(id);
      this.renderOks();
      this.ctx.sfx.tick();
    }
  }

  protected bot(pid: string): PlayerInput | null {
    const elapsed = (performance.now() - this.stepStart) / 1000;
    let at = this.bots.get(pid);
    if (at === undefined) {
      at = this.rng.range(1.5, 6);
      this.bots.set(pid, at);
    }
    if (elapsed < at) return null;
    if (this.phase === 'write' && !this.answers.has(pid)) {
      return this.botPress(pid, 'submit', { text: BOT_FILLERS[this.rng.int(0, BOT_FILLERS.length - 1)] });
    }
    if (this.phase === 'vote' && !this.votes.has(pid)) {
      const opts = this.options(pid);
      if (opts.length) return this.botPress(pid, `v${opts[this.rng.int(0, opts.length - 1)]!.k}`);
    }
    if (this.phase === 'results' && !this.oks.has(pid)) return this.botPress(pid, 'ok');
    return null;
  }
}

/** Testler için: gece hafızasını sıfırla */
export function resetGossipNight() {
  usedPrompts.clear();
}
