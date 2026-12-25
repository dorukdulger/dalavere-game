/**
 * Yarışma programı (Game Show; kullanıcı isteği, Aralık 23: "arka arkaya çok hızlı oyun, daha çok game show"):
 * oyunların arasındaki sahne. Açılışta yarışmacılar tek tek çağrılır, bölüm kartı, sıradaki oyunun seçimi,
 * bölüm sonunda sondan başa puanlar, reklam arası. Sırayı flow.ts kurar; burada her adımın kendi zaman çizgisi var.
 */
import type { Rng } from '../shared/rng';
import type { PlayerInfo } from '../shared/protocol';
import { avatarSvg } from '../shared/avatar';
import { MAX_CLIP_SECONDS } from '../shared/memes';
import type { HostApp } from './app';
import { boardHtml, escapeHtml, moveArrow, type BoardRow } from './board';
import { gameById } from './minigames/registry';
import { PICK_BONUS, type Section } from './night-sections';
import { withSuffix } from '../shared/turkish';
import { musicEnabled } from './settings';
import * as LINES from './show-lines';
import { ShowStage } from './show-stage';

/** Seçecek kişi bu sürede seçmezse kura çekilir; sahte ya da kopuk telefonda hemen */
const PICK_WAIT = 25;
const PICK_WAIT_AUTO = 2.4;
const PICKED_SECONDS = 4.2;
/** 1.5 → "1,5" */
const bonusText = String(PICK_BONUS).replace('.', ',');
export const BREAK_SECONDS = 90;
const AD_SECONDS = 8;
/** Süre dolunca oynayan reklam klibi sonuna kadar beklenir; takılan video geceyi tutmasın */
const AD_WAIT_MAX = MAX_CLIP_SECONDS + 5;

export interface StandingRow { id: string; place: number; total: number; /** Bu bölümde topladığı */ gain: number; /** Bölüm başındaki sırası */ from: number }

/** Süren adım: update her karede, skip yöneticinin "Geç"i, press telefondaki tek düğme */
interface Act { update(dt: number): void; skip(): void; press?(pid: string, choice?: string): void; /** Sahne ortada kapanırsa: video ve müzik sussun */ stop?(): void; pause?(on: boolean): void }

export class NightShow {
  private stage: ShowStage | null = null;
  private act: Act | null = null;
  private root = document.createElement('div');
  private said = new Set<string>();

  /** player: güncel bilgi (bağlı mı, sahte mi) */
  constructor(private app: HostApp, private rng: Rng, private player: (id: string) => PlayerInfo | undefined) {
    this.root.className = 'show';
  }

  update(dt: number) {
    this.stage?.update(dt);
    this.act?.update(dt);
  }

  skip() {
    this.act?.skip();
  }

  press(pid: string, choice?: string) {
    this.act?.press?.(pid, choice);
  }

  setPaused(on: boolean) {
    this.act?.pause?.(on);
  }

  /** Arkada dönen müzik (oyun müziği kapalıysa null) */
  private loop(name: string, volume: number): HTMLAudioElement | null {
    if (!musicEnabled()) return null;
    const a = new Audio(`/sounds/${name}.mp3`);
    a.loop = true;
    a.volume = volume;
    void a.play().catch(() => undefined);
    return a;
  }

  /** Sahne kapanır (oyun ya da klip geliyor) */
  close() {
    this.act?.stop?.();
    this.act = null;
    this.stage?.dispose();
    this.stage = null;
    this.root.remove();
  }

  // ------------------------------------------------------------ parçalar
  private open(ids: string[], onStage = true): ShowStage {
    if (!this.stage || ids.some((id) => !this.stage!.has(id))) {
      this.stage?.dispose();
      this.stage = new ShowStage(this.app.stage, ids.map((id) => this.player(id)!), onStage);
    }
    document.getElementById('overlay')!.append(this.root);
    return this.stage;
  }

  private name(id: string) {
    return this.player(id)?.name ?? '?';
  }

  /** Aynı söz gecede iki kez gelmesin; hepsi söylendiyse baştan */
  private pick<T>(list: readonly T[], key: string): T {
    const fresh = list.map((_, i) => i).filter((i) => !this.said.has(key + i));
    if (!fresh.length) list.forEach((_, i) => this.said.delete(key + i));
    const i = this.rng.pick(fresh.length ? fresh : list.map((_, k) => k));
    this.said.add(key + i);
    return list[i]!;
  }

  /** Sunucunun sözü: altta tek satır */
  private say(text: string) {
    let box = this.root.querySelector<HTMLElement>('.show-line');
    if (!box) {
      box = document.createElement('div');
      box.className = 'show-line';
      this.root.append(box);
    }
    box.innerHTML = `<b>Sunucu</b><span>${escapeHtml(text)}</span>`;
    box.style.animation = 'none';
    void box.offsetWidth;
    box.style.animation = '';
    this.stage?.speak(Math.min(4, 1 + text.length * 0.035));
  }

  /** Sırayla anlar: [saniye, ne olur]. Bitince done. */
  private timeline(beats: [number, () => void][], length: number, done: () => void, press?: (pid: string) => void): Act {
    let t = 0;
    let i = 0;
    return {
      update(dt) {
        t += dt;
        while (i < beats.length && beats[i]![0] <= t) beats[i++]![1]();
        if (t >= length) done();
      },
      skip: done,
      press,
    };
  }

  private start(act: Act) {
    this.act = act;
  }

  /** done bir kez çalışsın: süre ile "Geç" aynı kareye gelebilir */
  private once(done: () => void): () => void {
    return () => {
      this.act = null;
      done();
    };
  }

  // ------------------------------------------------------------ açılış
  opening(ids: string[], done: () => void) {
    this.close();
    const stage = this.open(ids, false);
    const { app } = this;
    this.root.innerHTML = '';
    stage.wide();
    stage.cut();
    app.viewAll({ screen: 'watch' });
    app.sfx.fanfare();
    const each = ids.length > 8 ? 2.1 : 2.8;
    const beats: [number, () => void][] = [[0.6, () => this.say(this.pick(LINES.WELCOME, 'w'))]];
    let t = 5;
    ids.forEach((id, i) => {
      beats.push([t, () => {
        const p = this.player(id)!;
        stage.focus(id);
        stage.enter(id);
        app.sfx.whoosh();
        this.root.querySelector('.show-name')?.remove();
        this.root.insertAdjacentHTML('afterbegin', `<div class="show-name"><small>${i + 1}. yarışmacı</small><h1>${escapeHtml(p.name)}</h1></div>`);
        this.say(LINES.BY_HAT[p.hat % LINES.BY_HAT.length]!);
        app.view(id, { screen: 'press', title: 'Sahnedesin!', button: 'Selam ver' });
      }]);
      t += each;
    });
    beats.push([t, () => {
      this.root.querySelector('.show-name')?.remove();
      stage.wide();
      this.say(this.pick(LINES.READY, 'r'));
      ids.forEach((id) => stage.cheer(id));
    }]);
    this.start(this.timeline(beats, t + 4, this.once(() => {
      ids.forEach((id) => stage.cheer(id, false));
      stage.enterAll();
      done();
    }), (pid) => stage.jump(pid)));
  }

  // ------------------------------------------------------------ bölüm kartı
  section(ids: string[], s: Section, index: number, done: () => void) {
    const stage = this.open(ids);
    stage.wide(false);
    this.app.viewAll({ screen: 'watch' });
    this.root.innerHTML = `<div class="show-card${s.final ? ' buyuk' : ''}"><small>${s.final ? '' : `${s.to - s.from} oyun`}</small><h1>${escapeHtml(s.title)}</h1><p>${escapeHtml(s.sub)}</p></div>`;
    this.app.sfx.fanfare();
    this.start(this.timeline([[1, () => this.say(s.final ? LINES.FINAL : LINES.SECTION[index % LINES.SECTION.length]!)]], 5.5, this.once(done)));
  }

  // ------------------------------------------------------------ oyun seçimi
  /** games: seçenekler (oyun kimlikleri). Seçilen oyun done'a gelir; seçenin o oyundaki puanı PICK_BONUS katıdır. */
  choose(ids: string[], o: { chooser: string; first: boolean; games: string[]; label: string }, done: (gameId: string) => void) {
    const { app } = this;
    const stage = this.open(ids);
    stage.focus(o.chooser, true);
    const name = this.name(o.chooser);
    const list = o.games.map((id) => gameById(id)!);
    this.root.innerHTML = `<div class="show-top">${escapeHtml(o.label)}</div>
      <div class="show-picks">${list.map((g) => `<div data-game="${g.id}"><h2>${escapeHtml(g.title)}</h2><p>${escapeHtml(g.rule)}</p></div>`).join('')}<em></em></div>`;
    const cards = [...this.root.querySelectorAll<HTMLElement>('.show-picks > div')];
    const clock = this.root.querySelector<HTMLElement>('.show-picks em')!;
    this.say(o.first ? LINES.PICK_FIRST(name) : list.length < 2 ? LINES.ONLY_ONE(name) : this.pick(LINES.PICK, 's')(name));
    for (const id of ids) {
      if (id === o.chooser) {
        app.view(id, {
          screen: 'press', kicker: 'Koz sende', title: 'Hangi oyun gelsin?', small: `Bu oyunda senin puanın ${bonusText} kat`,
          options: list.map((g) => ({ id: g.id, label: g.title, note: g.rule })),
        });
      } else app.view(id, { screen: 'spectate', title: `${name} oyunu seçiyor`, message: 'Tepki gönder:' });
    }

    let t = 0;
    let picked: string | null = null;
    const finish = this.once(() => done(picked!));
    const select = (gameId: string, auto: boolean) => {
      picked = gameId;
      t = 0;
      const g = gameById(gameId)!;
      stage.names();
      stage.jump(o.chooser);
      clock.remove();
      for (const c of cards) c.classList.add(c.dataset.game === gameId ? 'secildi' : 'sonuk');
      this.root.querySelector('.show-top')!.outerHTML = `<div class="show-won" data-game="${g.id}"><small>Koz ${escapeHtml(withSuffix(name, 'de'))}</small><h1>Puanı ${bonusText} kat</h1></div>`;
      app.view(o.chooser, { screen: 'watch' });
      app.sfx.sample('kazanan', { vol: 0.7 });
      this.say(auto ? LINES.TIMEOUT : this.pick(LINES.PICKED, 'l'));
    };
    const random = () => select(this.rng.pick(o.games), !this.player(o.chooser)?.fake);
    this.start({
      update: (dt) => {
        t += dt;
        if (picked) {
          if (t >= PICKED_SECONDS) finish();
          return;
        }
        const p = this.player(o.chooser);
        const wait = !p || p.fake || !p.connected ? PICK_WAIT_AUTO : PICK_WAIT;
        const left = Math.ceil(wait - t);
        clock.textContent = left <= 10 && wait === PICK_WAIT ? String(Math.max(0, left)) : '';
        if (t >= wait) random();
      },
      skip: () => (picked ? finish() : random()),
      press: (pid, choice) => {
        if (pid === o.chooser && !picked && choice && o.games.includes(choice)) select(choice, false);
      },
    });
  }

  // ------------------------------------------------------------ bölüm sonu
  /** rows: genel sıralama, birinciden sonuncuya · ids: sahnedeki sıra (puana göre dizilseler sonuç baştan belli olurdu) */
  standings(ids: string[], rows: StandingRow[], s: Section, left: string, done: () => void) {
    const { app } = this;
    const stage = this.open(ids);
    stage.left(0.54);
    app.viewAll({ screen: 'watch' });
    const max = Math.max(1, rows[0]!.total);
    this.root.innerHTML = `<div class="show-board">${boardHtml('Gecenin puan durumu', `${s.title} bitti · ${left}`, rows.map((r, index): BoardRow => ({
      info: this.player(r.id), place: r.place, gain: r.gain ? `+${r.gain}` : '', total: r.total, index, arrow: s.from > 0 ? moveArrow(r.from, r.place) : '',
    })), { scope: 'Genel' })}</div>`;
    const els = [...this.root.querySelectorAll<HTMLElement>('.rows .r')];
    const reveal = (i: number) => {
      const r = rows[i]!;
      els[i]!.classList.add('acik');
      els[i]!.querySelector('.arrow')?.classList.add('show');
      stage.raise(r.id, r.total / max);
      if (i > 0) return app.sfx.pickup();
      stage.cheer(r.id);
      stage.confetti(r.id);
    };
    const step = rows.length > 7 ? 0.8 : 1.1;
    const beats: [number, () => void][] = [[0.5, () => this.say(LINES.COUNTING)]];
    let t = 3.4;
    for (let i = rows.length - 1; i > 0; i--, t += step) beats.push([t, () => reveal(i)]);
    beats.push([t, () => app.sfx.drumroll(1.7)]);
    t += 1.8;
    beats.push([t, () => reveal(0)]);
    // Bölümün yıldızı tek kişiyse adı anılır
    const best = Math.max(...rows.map((r) => r.gain));
    const stars = rows.filter((r) => r.gain === best);
    beats.push([t + 2.2, () => {
      if (best > 0 && stars.length === 1) this.say(this.pick(LINES.STAR, 'y')(this.name(stars[0]!.id), best));
      for (const r of rows) app.view(r.id, { screen: 'result', kicker: 'Genel sıralama', title: `${s.title} bitti`, place: r.place, big: String(r.total), small: 'toplam puan' });
    }]);
    let shown = false;
    const act = this.timeline(beats, t + 7, this.once(() => {
      rows.forEach((r) => stage.cheer(r.id, false));
      done();
    }));
    // "Geç" önce tabloyu tamamlar, ikinci basış geçer
    const next = act.skip;
    act.skip = () => {
      if (shown || els[0]?.classList.contains('acik')) return next();
      shown = true;
      for (let i = rows.length - 1; i >= 0; i--) if (!els[i]!.classList.contains('acik')) reveal(i);
      act.update(0);
    };
    this.start(act);
  }

  /** Reklam arası: süre dolunca ya da herkes "Hazırım" deyince, oynayan klip bitince kapanır (Geç: hemen) */
  breakTime(ids: string[], nextTitle: string, done: () => void) {
    const { app } = this;
    const stage = this.open(ids);
    stage.wide(false);
    let t = 0;
    let clock = -1;
    let ad = -1;
    let closing = 0;
    /** Ara bitti, yalnız oynayan klibin sonu bekleniyor (sn) */
    let ending = 0;
    const ready = new Set<string>();
    const waitFor = () => ids.map((id) => this.player(id)).filter((p): p is PlayerInfo => !!p && p.connected && !p.fake);
    this.root.innerHTML = `<div class="show-break"><small>Reklam arası</small><h1></h1><div class="tv"></div><p></p><div class="chips"></div><em></em></div>`;
    const q = (sel: string) => this.root.querySelector<HTMLElement>(`.show-break ${sel}`)!;
    const chips = () => {
      q('.chips').innerHTML = ids.map((id) => {
        const p = this.player(id);
        return `<span class="chip${ready.has(id) || !p || p.fake || !p.connected ? ' ok' : ''}">${avatarSvg(p)}</span>`;
      }).join('');
    };
    this.say(LINES.BREAK);
    for (const id of ids) app.view(id, { screen: 'press', kicker: 'Reklam arası', title: 'Bir nefes al', button: 'Hazırım', small: 'Herkes hazır olunca devam', once: true });
    // Reklamlar: bu gece çıkmamış klipler, sırayla. Klip kalmayınca yazılı reklamlar döner
    const music = this.loop('muzik-ara', 0.22);
    let video: HTMLVideoElement | null = null;
    let over = false;
    const nextAd = () => {
      video?.remove();
      video = null;
      const clip = over || ending > 0 ? null : app.memes.takeAd();
      this.root.querySelector('.show-break')?.classList.toggle('klip', !!clip);
      if (music) music.volume = clip ? 0 : 0.22;
      if (!clip) return;
      const v = document.createElement('video');
      v.src = clip.url;
      v.playsInline = true;
      v.volume = 0.8;
      v.onended = v.onerror = () => v === video && nextAd();
      q('.tv').append((video = v));
      v.play().catch(() => {
        v.muted = true;
        v.play().catch(() => v === video && nextAd());
      });
    };
    const stop = () => {
      over = true;
      video?.pause();
      music?.pause();
    };
    const finish = this.once(() => {
      stop();
      done();
    });
    chips();
    nextAd();
    let connected = '';
    this.start({
      stop,
      pause: (on) => {
        for (const m of [video, music]) if (m) void (on ? m.pause() : m.play().catch(() => undefined));
      },
      update: (dt) => {
        t += dt;
        const left = Math.max(0, Math.ceil(BREAK_SECONDS - t));
        if (left !== clock) {
          clock = left;
          q('h1').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
        }
        const k = Math.floor(t / AD_SECONDS);
        if (k !== ad) {
          ad = k;
          q('p').textContent = this.pick(LINES.ADS, 'a');
        }
        const now = ids.map((id) => (this.player(id)?.connected ? 1 : 0)).join('');
        if (now !== connected) {
          connected = now;
          chips();
        }
        const all = t > 4 && waitFor().every((p) => ready.has(p.id));
        const wait = waitFor().length;
        q('em').textContent = all ? `Yayına dönüyoruz: ${nextTitle}` : `${[...ready].filter((id) => this.player(id)?.connected).length}/${wait} hazır · sırada ${nextTitle}`;
        if (all || left === 0) ending += dt;
        else if (ending > 0) {
          // Biri geri döndü ve hazır değil: ara sürüyor, klipler de
          ending = closing = 0;
          if (!video) nextAd();
        }
        if (ending > 0 && (!video || ending > AD_WAIT_MAX)) closing += dt;
        if (closing > 1.6) finish();
      },
      skip: finish,
      press: (pid) => {
        if (!ids.includes(pid) || ready.has(pid)) return;
        ready.add(pid);
        stage.jump(pid);
        app.sfx.join();
        chips();
        app.view(pid, { screen: 'spectate', title: 'Hazırsın', message: 'Diğerlerini beklerken tepki gönder:' });
      },
    });
  }

  /** Son oyundan sonra: genel tablo gösterilmez, şampiyon finale kalsın */
  theEnd(ids: string[], done: () => void) {
    const stage = this.open(ids);
    stage.wide(false);
    this.app.viewAll({ screen: 'watch' });
    this.root.innerHTML = '<div class="show-card buyuk"><small></small><h1>Puanlar sayılıyor</h1><p>Şampiyon gecenin özetinden sonra</p></div>';
    this.app.sfx.drumroll(2.4);
    this.start(this.timeline([[1, () => this.say(LINES.THE_END)]], 6.5, this.once(done)));
  }
}
