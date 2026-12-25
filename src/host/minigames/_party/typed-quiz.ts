/**
 * Soru motoru: Hızlı Hesap, Film Karesi, Bilgi Yarışması.
 * Cevap yazılır (isteğe bağlı öneri listesiyle), şıklardan seçilir ya da harf kutularına bakılarak bulunur.
 */
import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import { PartyGame, esc, type PartyStep } from './base';
import { isCorrect, type Gradable } from './grade';
import { letterCount, openLetters, wordCells } from './word';

export interface TypedQuestion extends Gradable {
  prompt: string;
  style: 'huge' | 'text';
  /** Sorunun üstünde küçük not (kategori vb.) */
  sub?: string;
  suggestions?: string[];
  /** Film kareleri, zordan kolaya: süre ilerledikçe sırayla açılır (prompt yerine) */
  frames?: string[];
  /** Aynı serinin diğer filmleri: bunlardan biri yazılırsa kısmi puan */
  related?: string[];
  /** Şıklar: verilirse yazı yerine dört düğme çıkar (biri answer ile aynı) */
  options?: string[];
  /** Şaka sorusu: hangi şık seçilirse seçilsin doğru */
  allRight?: boolean;
  /** Sonuçta şıkların altında çıkan espri ya da bilgi */
  note?: string;
  /** Sonucun ekranda kalma süresi (verilmezse oyununki) */
  reveal?: number;
  /** Kelime sorusu: harf sayısı kutularla verilir, harfler bu sırayla açılır; yanlış yazan yeniden deneyebilir */
  letterOrder?: number[];
  /** Bu sorunun süresi (verilmezse oyununki) */
  time?: number;
  /** Sonuçta gösterilecek cevap (ör. "Arabalar 2 · Cars 2") */
  shown?: string;
}

/** Seri doğru ama film yanlışsa verilen puanın oranı */
const PARTIAL = 0.3;

const MAX_POINTS = 1000;
const LETTERS = ['A', 'B', 'C', 'D'];
/** Şık renkleri: TV ve telefonda aynı (shared/theme.css pastelleri) */
const OPTION_TINTS = ['#ff9ecb', '#8fe3fa', '#ffdc85', '#a9f3cf'];
/** Cevap uzunluğu: en uzun film adı 54 harf; sunucu 60'ta keser (protocol.ts) */
const MAX_ANSWER = 60;
/** Bu kadar saniye kala gelen doğru cevap "son saniye" sayılır */
const LAST_SECOND = 1.5;
/** Bu kadar soru üst üste doğru bilen için köşe klibi (oyun başına 1) */
export const STREAK_MEME = 3;

/**
 * Soru sonunda doğru serilerini günceller (tam doğru +1, gerisi 0).
 * Serisi tam STREAK_MEME'ye ulaşan ilk oyuncuyu döndürür.
 */
export function advanceStreaks(streak: Map<string, number>, ids: string[], ok: (pid: string) => boolean): string | undefined {
  let hit: string | undefined;
  for (const id of ids) {
    const n = ok(id) ? (streak.get(id) ?? 0) + 1 : 0;
    streak.set(id, n);
    if (n === STREAK_MEME && !hit) hit = id;
  }
  return hit;
}

export abstract class TypedQuizGame extends PartyGame {
  protected questionTime = 20;
  protected revealTime = 4;
  /** Yanlış cevap verene çalan köşe klibi (oyun başına 1); boşsa çalmaz */
  protected wrongMeme = '';
  protected questions: TypedQuestion[] = [];
  private current = -1;
  private answers = new Map<string, { text: string; at: number; ok: boolean; partial: boolean }>();
  private askedAt = 0;
  private bots = new Map<string, { at: number; smart: number }>();
  /** Oyuncu başına üst üste doğru cevap sayısı (3 olunca köşe klibi) */
  private streak = new Map<string, number>();
  private streakMemed = false;
  private wrongMemed = false;
  /** Bu soruda açılmış kare sayısı */
  private framesOpen = 0;
  /** Kelime sorusunda açılmış harf sayısı */
  private lettersOpen = 0;
  /** Kelime sorusunda bilemeyenlerin son denemesi (sonuçta gösterilir) */
  private tries = new Map<string, string>();

  layout: ControlLayout = {
    text: { placeholder: 'Cevabını yaz…', maxLength: MAX_ANSWER },
    buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff6fb5' }],
  };

  protected abstract makeQuestions(): TypedQuestion[];
  /** Otopilot için yanlış cevap üretir */
  protected abstract wrongGuess(q: TypedQuestion): string;

  protected maxScore() {
    return this.questions.length * MAX_POINTS;
  }

  protected buildSteps(): PartyStep[] {
    this.questions = this.makeQuestions();
    const steps: PartyStep[] = [];
    this.questions.forEach((q, i) => {
      steps.push({ duration: this.timeOf(q), timer: true, enter: () => this.ask(i), tick: (_dt, t) => (q.letterOrder ? this.tickLetters(q, t) : this.tickFrames(q, t)), done: () => this.answers.size >= this.players.length });
      steps.push({ duration: q.reveal ?? this.revealTime, enter: () => this.reveal(q) });
    });
    return steps;
  }

  private timeOf(q: TypedQuestion) {
    return q.time ?? this.questionTime;
  }

  /** Kelime sorusu: harfler zamanla açılır, en az iki harf hep kapalı kalır */
  private tickLetters(q: TypedQuestion, t: number) {
    const n = openLetters(letterCount(q.answer), t / this.timeOf(q));
    if (n === this.lettersOpen) return;
    this.lettersOpen = n;
    // Yalnız yeni açılan kutu değişsin: açık olanlar yeniden canlanmasın
    const cells = wordCells(q.answer, q.letterOrder!, n).flat();
    this.main.querySelectorAll<HTMLElement>('.wboxes i').forEach((el, i) => {
      if (!cells[i] || el.textContent) return;
      el.textContent = cells[i]!;
      el.className = 'on';
    });
    this.ctx.sfx.tick();
  }

  /** Soru yazısı: uzun soru küçük puntoyla, şıklar ve espri satırı ekrana sığsın */
  private promptText(q: TypedQuestion): string {
    const n = q.prompt.length;
    return `<div class="qprompt ${q.style}${n > 110 ? ' cok-uzun' : n > 55 ? ' uzun' : ''}">${esc(q.prompt)}</div>`;
  }

  private boxes(q: TypedQuestion): string {
    return wordCells(q.answer, q.letterOrder!, this.lettersOpen)
      .map((word) => `<span>${word.map((c) => `<i${c ? ' class="on"' : ''}>${esc(c ?? '')}</i>`).join('')}</span>`)
      .join('');
  }

  private optionCards(q: TypedQuestion, extra: (o: string) => { cls: string; html: string } = () => ({ cls: '', html: '' })): string {
    return `<div class="qopts">${q
      .options!.map((o, i) => {
        const x = extra(o);
        return `<div class="${x.cls}${o.length > 20 ? ' uzun' : ''}" style="--c:${OPTION_TINTS[i]}"><b>${LETTERS[i]}</b><span>${esc(o)}</span>${x.html}</div>`;
      })
      .join('')}</div>`;
  }

  /** Kareler sorunun ilk %75'ine eşit yayılır; sonuncudan sonra düşünme süresi kalır */
  private tickFrames(q: TypedQuestion, t: number) {
    if (!q.frames) return;
    const n = Math.min(q.frames.length, 1 + Math.floor(t / ((this.questionTime * 0.75) / q.frames.length)));
    if (n === this.framesOpen) return;
    this.framesOpen = n;
    this.main.querySelector<HTMLImageElement>('.frame-big')!.src = q.frames[n - 1]!;
    this.main.querySelectorAll<HTMLElement>('.frame-strip > *').forEach((el, i) => {
      el.className = i < n - 1 ? 'old' : i === n - 1 ? 'now' : '';
      if (i < n) el.style.backgroundImage = `url("${q.frames![i]}")`;
      el.textContent = i < n ? '' : '?';
    });
    if (n > 1) this.ctx.sfx.tick();
  }

  private ask(i: number) {
    this.current = i;
    this.answers.clear();
    this.tries.clear();
    this.lettersOpen = 0;
    this.bots.clear();
    this.askedAt = performance.now();
    const q = this.questions[i]!;
    this.setLabel(`Soru ${i + 1} / ${this.questions.length}`);
    this.framesOpen = 0;
    const prompt = q.frames
      ? `<div class="frame-stage"><img class="frame-big" alt=""><div class="frame-strip">${'<i>?</i>'.repeat(q.frames.length)}</div></div>`
      : this.promptText(q);
    const answerArea = q.options ? this.optionCards(q) : q.letterOrder ? `<div class="wboxes">${this.boxes(q)}</div>` : '';
    const how = q.options ? 'Telefonundan seç' : q.letterOrder ? 'Harfler zamanla açılır, yanlışta tekrar dene' : q.numeric ? 'Sayıyı yaz' : 'Yaz ya da listeden seç';
    this.setMain(`${q.sub ? `<div class="qsub">${esc(q.sub)}</div>` : ''}${prompt}${answerArea}<div class="psub">${how} · hızlı olan fazla puan alır</div>`);
    this.renderChips((pid) => (this.answers.has(pid) ? '✓' : undefined));
    this.ctx.sfx.beep();
    if (q.options) {
      this.controlsAll({
        key: `${this.id}-q${i}`,
        grid: true,
        buttons: q.options.map((o, k) => ({ id: `opt-${k}`, label: `${LETTERS[k]}\n${o}`, side: 'right' as const, color: OPTION_TINTS[k]! })),
      }, q.prompt);
      return;
    }
    const n = q.letterOrder ? letterCount(q.answer) : 0;
    const layout: ControlLayout = {
      key: `${this.id}-q${i}`,
      text: { placeholder: n ? `${n} harfli cevap…` : q.numeric ? 'Sayı…' : 'Cevabını yaz…', maxLength: MAX_ANSWER, numeric: q.numeric, suggestions: q.suggestions },
      buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff6fb5' }],
    };
    this.controlsAll(layout, n ? `${q.prompt} (${n} harf)` : q.numeric ? 'Sayıyı yaz, GÖNDER' : 'Yaz, listeden doğru olanı seç, GÖNDER');
  }

  protected onPress(pid: string, button: string, input: PlayerInput) {
    const q = this.questions[this.current];
    if (!q || this.answers.has(pid)) return;
    if (q.options ? !button.startsWith('opt-') : button !== 'submit') return;
    const text = q.options ? (q.options[Number(button.slice(4))] ?? '') : (input.text ?? '').trim();
    if (!text) return;
    const ok = q.options ? !!q.allRight || text === q.answer : isCorrect(q, text);
    if (q.letterOrder && !ok) {
      // Kelime sorusunda yanlış cevap kilitlemez: yazı kutusu açık kalır, ipucu satırı söyler
      this.tries.set(pid, text);
      const n = letterCount(q.answer);
      this.ctx.setHint(pid, letterCount(text) === n ? `"${text}" değil, tekrar dene` : `${n} harf olmalı, "${text}" ${letterCount(text)} harf`, true);
      return;
    }
    const partial = !ok && !!q.related?.some((t) => isCorrect({ answer: t }, text));
    this.answers.set(pid, { text, at: (performance.now() - this.askedAt) / 1000, ok, partial });
    this.lock(pid, `Gönderildi\n"${text}"`);
    this.renderChips((p) => (this.answers.has(p) ? '✓' : undefined));
    this.ctx.sfx.tick();
  }

  private reveal(q: TypedQuestion) {
    // Kelimeyi bulamayanların son denemesi de sonuçta görünsün
    for (const [pid, text] of this.tries) if (!this.answers.has(pid)) this.answers.set(pid, { text, at: this.timeOf(q), ok: false, partial: false });
    const gained = new Map<string, number>();
    for (const [pid, a] of this.answers) {
      if (!a.ok && !a.partial) continue;
      const full = MAX_POINTS / 2 + (MAX_POINTS / 2) * Math.max(0, 1 - a.at / this.timeOf(q));
      const pts = Math.round(a.ok ? full : full * PARTIAL);
      gained.set(pid, pts);
      this.addScore(pid, pts);
    }
    const rows = this.players
      .map((p) => ({ pid: p.id, a: this.answers.get(p.id), pts: gained.get(p.id) ?? 0 }))
      .sort((x, y) => y.pts - x.pts || (x.a ? 0 : 1) - (y.a ? 0 : 1));
    if (q.options) {
      // Şıklı soruda liste yerine şıklar kalır: doğru parlar, her şıkkın altında onu seçenler
      this.setMain(`${this.promptText(q)}${this.optionCards(q, (o) => ({
        cls: q.allRight || o === q.answer ? 'right' : 'off',
        html: `<em>${rows.filter((r) => r.a?.text === o).map((r) => this.av(r.pid)).join('')}</em>`,
      }))}${q.note ? `<div class="qnote">${esc(q.note)}</div>` : ''}`);
    } else this.setMain(`
      ${q.frames ? `<img class="frame-end" alt="" src="${q.frames[q.frames.length - 1]}">` : q.style === 'huge' ? `<div class="qprompt huge" style="font-size:4.5rem">${esc(q.prompt)}</div>` : `<div class="qsub">${esc(q.prompt.length > 70 ? q.prompt.slice(0, 70) + '…' : q.prompt)}</div>`}
      <div class="qanswer${(q.shown ?? q.answer).length > 34 ? ' long' : ''}">${esc(q.shown ?? q.answer)}</div>
      <div class="qlist">${rows
        .map((r) => `<div class="${r.a?.ok ? 'ok' : r.a?.partial ? 'part' : r.a ? 'bad' : 'none'}">${this.av(r.pid)}<span class="nm">${esc(this.name(r.pid))}</span><span class="tx">${r.a ? esc(r.a.text) : '—'}</span><b>${r.pts ? `${r.a?.partial ? '≈' : ''}+${r.pts}` : r.a ? '✗' : ''}</b></div>`)
        .join('')}</div>`);
    this.renderChips((pid) => (gained.has(pid) ? `+${gained.get(pid)}` : this.answers.has(pid) ? '✗' : '—'));
    for (const p of this.players) {
      const g = gained.get(p.id);
      const a = this.answers.get(p.id);
      const right = q.allRight ? 'hepsi' : (q.shown ?? q.answer);
      this.lock(p.id, a?.ok ? `Doğru! +${g}` : a?.partial ? `Seri doğru, film yanlış +${g}\nSen: ${a.text}\nDoğrusu: ${right}` : a ? `Yanlış\nSen: ${a.text}\nDoğrusu: ${right}` : `Süre doldu\nDoğrusu: ${right}`);
    }
    if (gained.size) this.ctx.sfx.pickup();
    // Doğru serisi: tam doğru seriyi uzatır, gerisi sıfırlar
    const hot = advanceStreaks(this.streak, this.players.map((p) => p.id), (pid) => !!this.answers.get(pid)?.ok);
    const onFire = this.streakMemed ? undefined : hot;
    // Köşe klipleri: yanlış cevap (yalnız Hızlı Hesap) · son saniyede doğru cevap · süre doldu, cevap yok
    const late = rows.find((r) => r.a?.ok && r.a.at >= this.timeOf(q) - LAST_SECOND);
    const wrong = this.wrongMeme && !this.wrongMemed ? rows.find((r) => r.a && !r.a.ok) : undefined;
    const silent = rows.find((r) => !r.a && this.ctx.isConnected(r.pid));
    if (onFire) {
      this.streakMemed = true;
      this.memeOnce('seri-dogru', onFire);
    }
    else if (wrong) {
      this.wrongMemed = true;
      this.memeOnce(this.wrongMeme, wrong.pid);
    } else if (late) this.memeOnce('son-saniye', late.pid);
    else if (silent) this.memeOnce('cevapsiz', silent.pid);
  }

  protected bot(pid: string): PlayerInput | null {
    const q = this.questions[this.current];
    if (!q || this.answers.has(pid)) return null;
    let b = this.bots.get(pid);
    if (!b) {
      b = { at: this.rng.range(2.5, this.timeOf(q) * 0.7), smart: this.rng.next() };
      this.bots.set(pid, b);
    }
    if ((performance.now() - this.askedAt) / 1000 < b.at) return null;
    const text = b.smart < 0.55 ? q.answer : this.wrongGuess(q);
    if (q.options) return this.botPress(pid, `opt-${q.options.indexOf(text)}`);
    // Kelime sorusunda yanlış yazan bot da biraz sonra yeniden dener
    b.at += 5;
    b.smart -= 0.2;
    return this.botPress(pid, 'submit', { text });
  }
}
