/** Yazarak (ya da listeden seçerek) cevaplanan soru motoru: Hızlı Hesap, Film Karesi, Bilgi Yarışması. */
import type { ControlLayout, PlayerInput } from '../../../shared/protocol';
import { PartyGame, esc, type PartyStep } from './base';
import { isCorrect, type Gradable } from './grade';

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
  /** Sonuçta gösterilecek cevap (ör. "Arabalar 2 · Cars 2") */
  shown?: string;
}

/** Seri doğru ama film yanlışsa verilen puanın oranı */
const PARTIAL = 0.3;

const MAX_POINTS = 1000;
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
  protected questions: TypedQuestion[] = [];
  private current = -1;
  private answers = new Map<string, { text: string; at: number; ok: boolean; partial: boolean }>();
  private askedAt = 0;
  private bots = new Map<string, { at: number; smart: number }>();
  /** Oyuncu başına üst üste doğru cevap sayısı (3 olunca köşe klibi) */
  private streak = new Map<string, number>();
  private streakMemed = false;
  /** Bu soruda açılmış kare sayısı */
  private framesOpen = 0;

  layout: ControlLayout = {
    text: { placeholder: 'Cevabını yaz…', maxLength: MAX_ANSWER },
    buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff3fa4' }],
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
      steps.push({ duration: this.questionTime, timer: true, enter: () => this.ask(i), tick: (_dt, t) => this.tickFrames(q, t), done: () => this.answers.size >= this.players.length });
      steps.push({ duration: this.revealTime, enter: () => this.reveal(q) });
    });
    return steps;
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
    this.bots.clear();
    this.askedAt = performance.now();
    const q = this.questions[i]!;
    this.setLabel(`Soru ${i + 1} / ${this.questions.length}`);
    this.framesOpen = 0;
    const prompt = q.frames
      ? `<div class="frame-stage"><img class="frame-big" alt=""><div class="frame-strip">${'<i>?</i>'.repeat(q.frames.length)}</div></div>`
      : `<div class="qprompt ${q.style}">${esc(q.prompt)}</div>`;
    this.setMain(`${q.sub ? `<div class="qsub">${esc(q.sub)}</div>` : ''}${prompt}<div class="psub">${q.numeric ? '🔢 Sayıyı yaz' : '✍️ Yaz ya da listeden seç'} · hızlı olan fazla puan alır</div>`);
    this.renderChips((pid) => (this.answers.has(pid) ? '✓' : undefined));
    const layout: ControlLayout = {
      key: `${this.id}-q${i}`,
      text: { placeholder: q.numeric ? 'Sayı…' : 'Cevabını yaz…', maxLength: MAX_ANSWER, numeric: q.numeric, suggestions: q.suggestions },
      buttons: [{ id: 'submit', label: 'GÖNDER', side: 'right', color: '#ff3fa4' }],
    };
    this.controlsAll(layout, q.numeric ? 'Sayıyı yaz, GÖNDER' : 'Yaz, listeden doğru olanı seç, GÖNDER');
    this.ctx.sfx.beep();
  }

  protected onPress(pid: string, button: string, input: PlayerInput) {
    const q = this.questions[this.current];
    if (!q || button !== 'submit' || this.answers.has(pid)) return;
    const text = (input.text ?? '').trim();
    if (!text) return;
    const ok = isCorrect(q, text);
    const partial = !ok && !!q.related?.some((t) => isCorrect({ answer: t }, text));
    this.answers.set(pid, { text, at: (performance.now() - this.askedAt) / 1000, ok, partial });
    this.lock(pid, `Gönderildi ✅\n"${text}"`);
    this.renderChips((p) => (this.answers.has(p) ? '✓' : undefined));
    this.ctx.sfx.tick();
  }

  private reveal(q: TypedQuestion) {
    const gained = new Map<string, number>();
    for (const [pid, a] of this.answers) {
      if (!a.ok && !a.partial) continue;
      const full = MAX_POINTS / 2 + (MAX_POINTS / 2) * Math.max(0, 1 - a.at / this.questionTime);
      const pts = Math.round(a.ok ? full : full * PARTIAL);
      gained.set(pid, pts);
      this.addScore(pid, pts);
    }
    const rows = this.players
      .map((p) => ({ pid: p.id, a: this.answers.get(p.id), pts: gained.get(p.id) ?? 0 }))
      .sort((x, y) => y.pts - x.pts || (x.a ? 0 : 1) - (y.a ? 0 : 1));
    this.setMain(`
      ${q.frames ? `<img class="frame-end" alt="" src="${q.frames[q.frames.length - 1]}">` : q.style === 'huge' ? `<div class="qprompt huge" style="font-size:4.5rem">${esc(q.prompt)}</div>` : `<div class="qsub">${esc(q.prompt.length > 70 ? q.prompt.slice(0, 70) + '…' : q.prompt)}</div>`}
      <div class="qanswer${(q.shown ?? q.answer).length > 34 ? ' long' : ''}">${esc(q.shown ?? q.answer)}</div>
      <div class="qlist">${rows
        .map((r) => `<div class="${r.a?.ok ? 'ok' : r.a?.partial ? 'part' : r.a ? 'bad' : 'none'}"><span class="sw" style="background:${this.color(r.pid)}"></span><span class="nm">${esc(this.name(r.pid))}</span><span class="tx">${r.a ? esc(r.a.text) : '—'}</span><b>${r.pts ? `${r.a?.partial ? '≈' : ''}+${r.pts}` : r.a ? '✗' : ''}</b></div>`)
        .join('')}</div>`);
    this.renderChips((pid) => (gained.has(pid) ? `+${gained.get(pid)}` : this.answers.has(pid) ? '✗' : '—'));
    for (const p of this.players) {
      const g = gained.get(p.id);
      const a = this.answers.get(p.id);
      const right = q.shown ?? q.answer;
      this.lock(p.id, a?.ok ? `Doğru! 🎉 +${g}` : a?.partial ? `Seri doğru, film yanlış 😅 +${g}\nSen: ${a.text}\nDoğrusu: ${right}` : a ? `Yanlış 😬\nSen: ${a.text}\nDoğrusu: ${right}` : `Süre doldu ⏰\nDoğrusu: ${right}`);
    }
    if (gained.size) this.ctx.sfx.pickup();
    // Doğru serisi: tam doğru seriyi uzatır, gerisi sıfırlar
    const hot = advanceStreaks(this.streak, this.players.map((p) => p.id), (pid) => !!this.answers.get(pid)?.ok);
    const onFire = this.streakMemed ? undefined : hot;
    // Köşe klipleri: son saniyede doğru cevap · süre doldu, cevap yok
    const late = rows.find((r) => r.a?.ok && r.a.at >= this.questionTime - LAST_SECOND);
    const silent = rows.find((r) => !r.a && this.ctx.isConnected(r.pid));
    if (onFire) {
      this.streakMemed = true;
      this.memeOnce('seri-dogru', onFire);
    }
    else if (late) this.memeOnce('son-saniye', late.pid);
    else if (silent) this.memeOnce('cevapsiz', silent.pid);
  }

  protected bot(pid: string): PlayerInput | null {
    const q = this.questions[this.current];
    if (!q || this.answers.has(pid)) return null;
    let b = this.bots.get(pid);
    if (!b) {
      b = { at: this.rng.range(2.5, this.questionTime * 0.7), smart: this.rng.next() };
      this.bots.set(pid, b);
    }
    if ((performance.now() - this.askedAt) / 1000 < b.at) return null;
    return this.botPress(pid, 'submit', { text: b.smart < 0.55 ? q.answer : this.wrongGuess(q) });
  }
}
