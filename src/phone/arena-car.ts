/**
 * Pahalı Araba telefon görüntüsü: kendi arabanın ARKASINDAN 3B takip kamerası.
 * Parkur TV ile aynı tohumdan telefonda kurulur (createCourse); TV'den saniyede ~15 paket gelir.
 * Aradaki kareler TV ile AYNI fizikle (physics.ts) ilerletilir. Kendi direksiyonun anında uygulanır,
 * TV'nin konumu geldikçe aradaki fark yumuşakça kapanır (Zoomies'teki desen).
 */
import * as THREE from 'three';
import { PLAYER_COLORS } from '../shared/constants';
import { Character, makeLabel, sharedResources } from '../shared/characters';
import type { PlayerInfo } from '../shared/protocol';
import { disposeTree, type Snowfall } from '../shared/world';
import { themeParticles } from '../shared/expensive-car/decor';
import { THEMES, isNightTheme, themeScene, type ThemeId } from '../shared/expensive-car/themes';
import { Bursts } from '../shared/bursts';
import { SKID_GEO, SkidMarks } from '../shared/expensive-car/skid';
import { animateCar, animateItemFx, applyItemFx, carSharedResources, makeCarModel, type CarModel } from '../shared/expensive-car/car-model';
import { PROP_GEO, animateCourse, createCourse, makeBallMaterial, makeIceMaterial, makeZabitaMesh, type Course } from '../shared/expensive-car/course';
import { allItemIcons, itemIconUrl } from '../shared/expensive-car/icons';
import { DRIFT_COLORS, airHeight, roadHalfAt, driftLevel, type StepEvents, isWrongWay, progressOf, spinAngle, stepMotion, type Motion, type MotionEnv } from '../shared/expensive-car/physics';
import type { CarSnap, CarSnapCar } from '../shared/expensive-car/snap';
import { CAR_TUNING as T } from '../shared/expensive-car/tuning';
import type { Arena } from './arena';

/** Kamera: arabanın ne kadar arkası/üstü, ne kadar önüne bakar */
/**
 * Kullanıcı isteği (Aralık 20): kamera daha yukarıda, araba ekranın ortasında değil aşağıda (düğmelerin
 * hemen üstünde), önündeki yol daha çok görünsün.
 */
const CAM = { back: 9.5, height: 8.2, ahead: 10, lookY: 0.4, hFov: 74 };
/**
 * Ekran boyutuna uyum (Unity'deki ekran ölçekli tuval gibi): arabanın arka alt kenarı her telefonda
 * düğmelerin üst kenarının bu kadar (px) üstüne oturur. Görüntü gerektiği kadar yukarı ya da aşağı kayar.
 */
const ABOVE_BUTTONS = 8;
/** Düğme yoksa (izleyici) arabanın arka alt kenarı ekran yüksekliğinin bu oranında */
const ANCHOR_NO_BUTTONS = 0.86;
/** İsim etiketi bundan yakındaysa ekranı kaplamasın diye gizlenir */
const LABEL_NEAR = 14;
/** Fizik alt adımı (TV ile aynı his) */
const SUB = 1 / 60;
/** Ağ gecikmesini biraz telafi et (sn) */
const LEAD = 0.03;
/** Paket gecikirse en fazla bu kadar ileri tahmin et (sn) */
const MAX_AGE = 0.4;
/** Bundan büyük fark (ör. gizli kestirme) yumuşatılmaz, doğrudan atlanır */
const JUMP = 10;

interface Ride {
  sim: Motion;
  /** ekranda görünen = sim + ofset; ofset yeni paketle oluşur, kısa sürede söner */
  ox: number;
  oz: number;
  oh: number;
  model: CarModel;
  driver: Character;
  label: THREE.Sprite | null;
  data: CarSnapCar;
}

const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const vibrate = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* iPhone'da yok */
  }
};

export function mountCarArena(box: HTMLElement, me: string | undefined): Arena {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    const msg = document.createElement('div');
    msg.className = 'az-loading';
    msg.textContent = 'Bu telefonda 3B açılamadı · TV’ye bak 📺';
    box.append(msg);
    return { push() {}, button() {}, destroy: () => msg.remove() };
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const canvas = renderer.domElement;
  canvas.className = 'arena-canvas';
  box.append(canvas);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.3, 900);

  // ---------------------------------------------------------------- HUD (DOM)
  const hud = document.createElement('div');
  hud.className = 'az-hud';
  hud.innerHTML = '<div class="az-speed"></div><div class="az-dim"></div><div class="az-top"></div><div class="az-center"></div>';
  box.append(hud);
  const topEl = hud.querySelector<HTMLElement>('.az-top')!;
  const centerEl = hud.querySelector<HTMLElement>('.az-center')!;
  let topHtml = '';
  let centerHtml = '';
  const setHtml = (el: HTMLElement, html: string, prev: string) => {
    if (html !== prev) el.innerHTML = html;
    return html;
  };

  let scene: THREE.Scene | null = null;
  let course: Course | null = null;
  let seed = NaN;
  let themeId: ThemeId | null = null;
  let snow: Snowfall | null = null;
  const ballMat = makeBallMaterial();
  const iceMat = makeIceMaterial();
  const balls: THREE.Mesh[] = [];
  const ices: THREE.Mesh[] = [];
  const zabitas: THREE.Group[] = [];
  /** Faz D: kıvılcım/konfeti ve kayma izleri (dünyayla birlikte kurulur) */
  let bursts: Bursts | null = null;
  let skids: SkidMarks | null = null;
  /** Telefon yavaşsa efektler azalır (bir kez düşünce geri açılmaz: titreşmesin) */
  let lowFx = false;
  let fpsAvg = 60;
  let slowT = 0;
  let wasFinished = false;
  const rides = new Map<string, Ride>();
  let snap: CarSnap | null = null;
  /** Paketin "en iyi gecikmeyle" varması gereken an (telefon saati), Zoomies'teki gibi */
  let snapAt = 0;
  const lats: number[] = [];
  /** TV'nin oyun saati gerçek zamana göre ne hızda akıyor (TV kare kaçırınca < 1) */
  let rate = 1;
  let left = false;
  let right = false;
  const localSteer = () => (right ? 1 : 0) - (left ? 1 : 0);
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();
  let camYaw = 0;
  let camReady = false;
  let goT = 0;
  /** Tur geçişinde ortada kısa uyarı ("TUR 2", "SON TUR!") */
  let lapFlash = '';
  let lapFlashT = 0;
  /** Ters yönde geçen süre (kendi tahmininden) */
  let wrongT = 0;
  let aspect = 1;
  let viewW = 1;
  let viewH = 1;
  /** Görüntünün yukarı kaydırılma miktarı (px): araba düğmelerin arkasında kalmasın */
  let shift = 0;
  /** Düğmelerin (yuvarlakların) üst kenarı, kutuya göre (px) */
  let buttonsTop = Infinity;
  let measureT = 0;
  const pad = box.closest('.pad');
  const projected = new THREE.Vector3();
  let raf = 0;
  let last = performance.now();
  /** Tahmin isabeti (yalnızca ?azdebug ile): her pakette kendi arabanın düzeltme miktarı (birim) */
  const corr: number[] | null = location.search.includes('azdebug') ? [] : null;
  if (corr) (window as unknown as { __carCorr: number[] }).__carCorr = corr;

  const resize = () => {
    const r = box.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    renderer.setSize(w, h, false);
    aspect = w / h;
    camera.aspect = aspect;
    viewW = w;
    viewH = h;
    measureT = 0;
  };

  /** Düğmeler sonradan eklenir ve dönünce yer değiştirir: arada bir ölç */
  function measureButtons() {
    const top = box.getBoundingClientRect().top;
    let min = Infinity;
    pad?.querySelectorAll('.arena-row .orb').forEach((o) => (min = Math.min(min, o.getBoundingClientRect().top - top)));
    buttonsTop = min;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(box);
  resize();

  // ---------------------------------------------------------------- dünya
  function ensureWorld(s: CarSnap) {
    const th = s.th ?? 'kar';
    if (scene && seed === s.seed && themeId === th) return;
    teardownWorld();
    seed = s.seed;
    themeId = th;
    const theme = THEMES[th] ?? THEMES.kar;
    scene = themeScene(theme);
    course = createCourse(s.seed, theme.id);
    scene.add(course.group);
    bursts = new Bursts(0.45, 12);
    bursts.enabled = !lowFx;
    skids = new SkidMarks();
    skids.enabled = !lowFx;
    scene.add(bursts.points, skids.mesh);
    snow = themeParticles(theme, 500, 40, 30);
    if (snow) scene.add(snow.points);
  }

  function teardownWorld() {
    if (!scene) return;
    for (const r of rides.values()) disposeRide(r);
    rides.clear();
    balls.length = 0;
    ices.length = 0;
    zabitas.length = 0;
    const keep = sharedResources();
    for (const r of carSharedResources()) keep.add(r);
    for (const g of Object.values(PROP_GEO)) keep.add(g);
    keep.add(SKID_GEO);
    keep.add(ballMat);
    keep.add(iceMat);
    course?.dispose();
    disposeTree(scene, keep);
    snow?.dispose();
    scene = null;
    course = null;
    snow = null;
    bursts = null;
    skids = null;
    wasFinished = false;
    camReady = false;
  }

  const info = (d: CarSnapCar): PlayerInfo => ({ id: d.id, name: d.n, colorIndex: d.ci, hat: d.ht, ready: true, connected: true, fake: false });

  function fromSnap(d: CarSnapCar): Motion {
    const loc = course!.track.locate(d.x, d.z, d.i);
    return {
      x: d.x, z: d.z, heading: d.h, vx: d.vx, vz: d.vz, speed: Math.hypot(d.vx, d.vz),
      hint: loc.i, s: d.s, lap: d.l, lateral: loc.lateral, offroad: Math.abs(loc.lateral) > roadHalfAt(course!.track, loc.i),
      boostT: d.b, slowT: d.sl, spinT: d.sp, spinDir: d.sd, iceT: d.ic,
      drift: d.dr, driftT: d.dt, holdT: d.hd, holdDir: d.hdr, counterT: d.ct,
      starT: d.nz ?? 0, autoT: d.mb ?? 0, shrinkT: d.sk ?? 0, coins: d.cn ?? 0, airT: d.ar ?? 0,
    };
  }

  function makeRide(d: CarSnapCar): Ride {
    const model = makeCarModel(d.ci);
    // far ışığı yolda aydınlık leke (kendi arabanda da: önündeki yolu aydınlatır)
    model.beams.visible = !!themeId && isNightTheme(THEMES[themeId]);
    const driver = new Character(info(d), false);
    model.seat.add(driver.root);
    let label: THREE.Sprite | null = null;
    if (d.id !== me) {
      label = makeLabel(d.n, PLAYER_COLORS[d.ci]?.hex ?? '#fff');
      label.position.set(0, 4.1, 0);
      label.scale.set(3.4, 0.85, 1);
      model.group.add(label);
    }
    scene!.add(model.group);
    return { sim: fromSnap(d), ox: 0, oz: 0, oh: 0, model, driver, label, data: d };
  }

  function disposeRide(r: Ride) {
    r.model.group.removeFromParent();
    r.driver.dispose();
    if (r.label) {
      r.label.material.map?.dispose();
      r.label.material.dispose();
    }
  }

  const steerFor = (r: Ride) => (r.data.id === me ? localSteer() : r.data.st);

  function env(r: Ride, lead: number): MotionEnv {
    const track = course!.track;
    return {
      track,
      pads: course!.pads,
      ramps: course!.ramps,
      behind: clamp01((lead - progressOf(r.sim, track)) / T.rubberBandGap),
      stopped: !!r.data.f || !r.data.a,
    };
  }

  /** İlerlet; bu aradaki mini-turbo / zıplama olaylarını döndür (efekt için) */
  function advance(r: Ride, t: number, lead: number): StepEvents {
    const out: StepEvents = { pad: false, turbo: 0, jump: false, land: false };
    let rem = t;
    while (rem > 1e-4) {
      const d = Math.min(SUB, rem);
      const ev = stepMotion(r.sim, steerFor(r), d, env(r, lead));
      out.turbo = Math.max(out.turbo, ev.turbo);
      out.land ||= ev.land;
      out.jump ||= ev.jump;
      rem -= d;
    }
    return out;
  }

  const rear = (r: Ride) => new THREE.Vector3(r.model.group.position.x - Math.sin(r.sim.heading) * 2.4, r.model.group.position.y + 0.4, r.model.group.position.z - Math.cos(r.sim.heading) * 2.4);

  /** Arabanın parçacık ve iz efektleri (TV ile aynı renkler) */
  function rideFx(r: Ride, ev: StepEvents | null, fdt: number) {
    if (!bursts || !skids) return;
    const sim = r.sim;
    const level = sim.drift ? driftLevel(sim.driftT) : 0;
    if (level && Math.random() < fdt * 22) bursts.emit(rear(r), DRIFT_COLORS[level - 1]!, 3, 3);
    if (sim.drift && sim.airT <= 0) skids.mark(r.data.id, r.model.group.position.x, r.model.group.position.z, sim.heading);
    else skids.lift(r.data.id);
    if ((sim.boostT > 0 || sim.autoT > 0) && Math.random() < fdt * 16) bursts.emit(rear(r), sim.autoT > 0 ? '#ff5a4a' : '#ffb020', 2, 2.5);
    if (ev?.turbo) {
      bursts.emit(rear(r), DRIFT_COLORS[ev.turbo - 1]!, 16, 6);
      if (r.data.id === me) vibrate(40 + ev.turbo * 30);
    }
    if (ev?.land) bursts.emit(rear(r), '#ffd84a', 14, 6);
  }

  /** Bitişte konfeti (kendi arabanın çevresinde) */
  function confetti(r: Ride) {
    if (!bursts) return;
    const colors = ['#ff3fa4', '#ffe066', '#23d5ff', '#7dff6a', '#c04dff', '#ff8a3a'];
    const p = r.model.group.position;
    colors.forEach((c, k) => setTimeout(() => bursts?.emit(new THREE.Vector3(p.x + (Math.random() - 0.5) * 6, 5 + Math.random() * 4, p.z + (Math.random() - 0.5) * 6), c, 28, 9), k * 150));
  }

  const leadNow = () => {
    let lead = -Infinity;
    for (const r of rides.values()) lead = Math.max(lead, progressOf(r.sim, course!.track));
    return lead;
  };

  // ---------------------------------------------------------------- paket
  function push(data: unknown) {
    const s = data as CarSnap;
    if (!s || s.g !== 'expensive-car') return;
    ensureWorld(s);
    const now = performance.now();
    if (typeof s.ts === 'number') {
      lats.push(now - s.ts);
      if (lats.length > 48) lats.shift();
      snapAt = s.ts + Math.min(...lats);
    } else snapAt = now;
    if (snap?.ph === 'count' && s.ph === 'race') goT = 0.8;
    if (snap?.ph === 'race' && s.ph === 'race' && s.ts > snap.ts) {
      const sample = (s.gt - snap.gt) / ((s.ts - snap.ts) / 1000);
      rate += (Math.max(0.2, Math.min(1.05, sample)) - rate) * 0.2;
    }
    snap = s;
    const age = s.ph === 'race' ? Math.max(0, Math.min(MAX_AGE, (now - snapAt) / 1000 + LEAD)) * rate : 0;
    let lead = -Infinity;
    for (const d of s.p) lead = Math.max(lead, d.l * course!.track.length + d.s);
    const seen = new Set<string>();
    for (const d of s.p) {
      seen.add(d.id);
      let r = rides.get(d.id);
      const fresh = !r;
      if (!r) {
        r = makeRide(d);
        rides.set(d.id, r);
      }
      const shownX = r.sim.x + r.ox;
      const shownZ = r.sim.z + r.oz;
      const shownH = r.sim.heading + r.oh;
      // Kendi turun arttı: ortada kısa uyarı (başlangıç çizgisini ilk geçiş sayılmaz)
      if (d.id === me && !fresh && s.ph === 'race' && !d.f && d.l > r.data.l && d.l >= 1) {
        lapFlash = d.l + 1 >= s.laps ? 'SON TUR! 🏁' : `TUR ${d.l + 1}/${s.laps}`;
        lapFlashT = 1.6;
        try {
          navigator.vibrate?.(120);
        } catch {
          /* iPhone'da yok */
        }
      }
      r.data = d;
      r.sim = fromSnap(d);
      if (age > 0) advance(r, age, lead);
      const ox = shownX - r.sim.x;
      const oz = shownZ - r.sim.z;
      if (corr && d.id === me && !fresh && s.ph === 'race') corr.push(Math.round(Math.hypot(ox, oz) * 100) / 100);
      if (fresh || Math.hypot(ox, oz) > JUMP) {
        r.ox = r.oz = r.oh = 0;
      } else {
        r.ox = ox;
        r.oz = oz;
        r.oh = angDiff(shownH, r.sim.heading);
      }
    }
    for (const [id, r] of rides) {
      if (seen.has(id)) continue;
      disposeRide(r);
      rides.delete(id);
    }
  }

  // ---------------------------------------------------------------- çizim
  function pool(list: THREE.Mesh[], n: number, make: () => THREE.Mesh) {
    while (list.length < n) {
      const m = make();
      scene!.add(m);
      list.push(m);
    }
    list.forEach((m, k) => (m.visible = k < n));
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const fdt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!snap || !scene || !course) return;
    const s = snap;

    const evs = new Map<Ride, StepEvents>();
    // FPS: 2 sn boyunca 40'ın altındaysa efektleri azalt
    fpsAvg += (1 / Math.max(1e-3, fdt) - fpsAvg) * 0.05;
    slowT = fpsAvg < 40 ? slowT + fdt : 0;
    if (!lowFx && slowT > 2) {
      lowFx = true;
      if (bursts) bursts.enabled = false;
      if (skids) skids.enabled = false;
      renderer.setPixelRatio(1);
      resize();
    }
    if (s.ph === 'race') {
      const lead = leadNow();
      for (const r of rides.values()) evs.set(r, advance(r, fdt * rate, lead));
    }
    const k = 1 - Math.exp(-9 * fdt);
    const t = now / 1000;
    animateItemFx();
    for (const r of rides.values()) {
      r.ox -= r.ox * k;
      r.oz -= r.oz * k;
      r.oh -= r.oh * k;
      const g = r.model.group;
      g.position.set(r.sim.x + r.ox, airHeight(r.sim), r.sim.z + r.oz);
      // Driftte gövde viraja doğru açılı durur (TV ile aynı)
      g.rotation.y = r.sim.heading + r.oh - r.sim.drift * 0.3 + spinAngle(r.sim);
      animateCar(r.model, r.sim, steerFor(r), fdt);
      rideFx(r, evs.get(r) ?? null, fdt);
      g.visible = !r.data.g || Math.floor(t * 10) % 2 === 0;
      r.driver.animate(fdt, r.sim.spinT > 0 ? 1 : 0.2);
      applyItemFx(r.model, r.sim, T.shrinkScale, fdt);
    }

    bursts?.update(fdt);
    course.boxes.forEach((b, i) => (b.mesh.visible = s.bx[i] !== '0'));
    animateCourse(course, fdt);
    pool(balls, s.bl.length / 3, () => new THREE.Mesh(PROP_GEO.ball, ballMat));
    for (let i = 0; i < s.bl.length / 3; i++) {
      balls[i]!.position.set(s.bl[i * 3]!, s.bl[i * 3 + 1]!, s.bl[i * 3 + 2]!);
      balls[i]!.rotation.x += fdt * 10;
    }
    pool(ices, s.ice.length / 2, () => {
      const m = new THREE.Mesh(PROP_GEO.ice, iceMat);
      m.scale.set(T.iceRadius, 1, T.iceRadius);
      return m;
    });
    for (let i = 0; i < s.ice.length / 2; i++) ices[i]!.position.set(s.ice[i * 2]!, 0.08, s.ice[i * 2 + 1]!);
    course.coins.forEach((c0, i) => (c0.mesh.visible = s.cv?.[i] !== '0'));
    const zb = s.zb ?? [];
    while (zabitas.length < zb.length / 3) {
      const m = makeZabitaMesh();
      scene.add(m);
      zabitas.push(m);
    }
    const blink = Math.floor(now / 150) % 2 === 0;
    zabitas.forEach((m, i) => {
      m.visible = i < zb.length / 3;
      if (!m.visible) return;
      const x = zb[i * 3]!;
      const z = zb[i * 3 + 2]!;
      if (m.position.x !== 0 || m.position.z !== 0) m.rotation.y = Math.atan2(x - m.position.x, z - m.position.z) || m.rotation.y;
      m.position.set(x, zb[i * 3 + 1]!, z);
      m.children[1]!.visible = blink;
      m.children[2]!.visible = !blink;
    });

    // Kamera: kendi arabanın arkası; bitirdiysen (ya da yarışta değilsen) lideri biraz yukarıdan izle
    const mine = me ? rides.get(me) : undefined;
    const follow = mine && !mine.data.f ? mine : rides.get(s.p.find((d) => !d.f)?.id ?? s.p[0]?.id ?? '');
    if (follow) {
      const px = follow.sim.x + follow.ox;
      const pz = follow.sim.z + follow.oz;
      // Savrulurken kamera dönmesin: gidiş yönüne bak
      const target = follow.sim.spinT > 0 && follow.sim.speed > 3 ? Math.atan2(follow.sim.vx, follow.sim.vz) : follow.sim.heading + follow.oh;
      if (!camReady) camYaw = target;
      else camYaw += angDiff(target, camYaw) * (1 - Math.exp(-8 * fdt));
      const fx = Math.sin(camYaw);
      const fz = Math.cos(camYaw);
      const lift = follow === mine ? 1 : 1.8;
      // Yatay ekranda dikey yer az: kamera biraz daha geride/yüksekte, dolmuş küçülür, önündeki yol sığar
      const wide = clamp01((aspect - 1) / 1.2);
      const back = CAM.back + wide * 3;
      const height = CAM.height + wide * 1.2;
      wantPos.set(px - fx * back * lift, height * lift, pz - fz * back * lift);
      wantLook.set(px + fx * CAM.ahead, CAM.lookY, pz + fz * CAM.ahead);
      if (!camReady) {
        camPos.copy(wantPos);
        camLook.copy(wantLook);
        camReady = true;
      } else {
        const kp = 1 - Math.exp(-14 * fdt);
        camPos.lerp(wantPos, kp);
        camLook.lerp(wantLook, kp);
      }
      camera.position.copy(camPos);
      camera.lookAt(camLook);
    }
    // Dar ekranda yanlar görünsün diye yatay açıdan dikey açı; hızlanınca biraz genişler
    const boost = follow && follow.sim.boostT > 0 ? 8 : 0;
    const vFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(CAM.hFov / 2)) / aspect));
    camera.fov = Math.max(50 + clamp01((aspect - 1) / 1.2) * 12, Math.min(85, vFov)) + boost;
    camera.clearViewOffset();
    // Düğmeler yerinde kalır; araba GÜÇ düğmesinin arkasına düşmesin diye görüntü gerektiği kadar yukarı kayar
    // (özellikle telefon yan tutulunca). Arabanın arka alt köşesi düğmelerin üst kenarının üstünde kalır.
    measureT -= fdt;
    if (measureT <= 0) {
      measureT = 1;
      measureButtons();
    }
    let want = 0;
    if (follow) {
      camera.updateMatrixWorld();
      const g = follow.model.group;
      projected.set(g.position.x - Math.sin(g.rotation.y) * 2.6, 0.3, g.position.z - Math.cos(g.rotation.y) * 2.6).project(camera);
      const py = ((1 - projected.y) / 2) * viewH;
      const anchor = Number.isFinite(buttonsTop) ? Math.min(viewH * 0.95, buttonsTop - ABOVE_BUTTONS) : viewH * ANCHOR_NO_BUTTONS;
      want = Math.max(-viewH * 0.4, Math.min(viewH * 0.45, py - anchor));
    }
    shift += (want - shift) * Math.min(1, fdt * 6);
    if (Math.abs(shift) > 0.5) camera.setViewOffset(viewW, viewH, 0, shift, viewW, viewH);
    // Arkamızdaki araba kamerayla bizim aramıza girip görüşü kapatmasın: bizden kameraya yakın olanlar gizlenir
    if (follow) {
      const near = Math.max(5, camera.position.distanceTo(follow.model.group.position) - 2);
      for (const r of rides.values()) {
        if (r === follow) continue;
        const d = camera.position.distanceTo(r.model.group.position);
        if (d < near) r.model.group.visible = false;
        if (r.label) r.label.visible = d > LABEL_NEAR;
      }
    }
    snow?.update(fdt, camera.position);
    renderer.render(scene, camera);

    // HUD
    goT = Math.max(0, goT - fdt);
    lapFlashT = Math.max(0, lapFlashT - fdt);
    const d = mine?.data;
    // Ters yön: kendi tahmininden hemen (TV'yi beklemeden); başlarken bir kez titret
    const wasWrong = wrongT >= T.wrongWayAfter;
    wrongT = mine && s.ph === 'race' && !d?.f && isWrongWay(mine.sim, course.track) ? wrongT + fdt * rate : 0;
    if (!wasWrong && wrongT >= T.wrongWayAfter) vibrate(200);
    const lap = d ? Math.min(s.laps, Math.max(1, d.l + 1)) : 0;
    const level = mine?.sim.drift ? driftLevel(mine.sim.driftT) : 0;
    topHtml = setHtml(
      topEl,
      (d ? `<span class="az-pill">TUR <b>${lap}</b>/${s.laps}</span><span class="az-pill"><b>${d.pl}</b>/${s.p.length}</span>` : '') +
        (s.ph === 'race' ? `<span class="az-pill">⏱ ${s.tl}</span>` : '') +
        (d && d.ro > 0 ? `<span class="az-pill az-item roll"><img src="${rouletteIcon(now)}" alt=""></span>`
          : d?.it ? `<span class="az-pill az-item"><img src="${itemIconUrl(d.it)}" alt="">${d.iu > 1 ? `<b>×${d.iu}</b>` : ''} GÜÇ</span>` : '') +
        (d?.cn ? `<span class="az-pill az-item az-coin"><img src="${itemIconUrl('bozukluk')}" alt=""><b>${d.cn}</b></span>` : '') +
        (mine?.sim.drift ? `<span class="az-pill az-drift lv${level}">DRİFT${level ? ' ' + '●'.repeat(level) : ''}</span>` : '') +
        (d?.df ? '<span class="az-pill az-draft">💨 RÜZGÂR</span>' : ''),
      topHtml,
    );
    const hint = "Gaz otomatik · ◀ SOL / SAĞ ▶ · <b class='vurgu'>1 yazınca GÜÇ = roket</b>";
    let c = '';
    if (s.ph === 'preview') c = `<div class="t">🏎️ Yarış birazdan</div><div class="s">${hint}</div>`;
    else if (s.ph === 'count' && s.cd > 0) c = `<div class="n">${Math.ceil(s.cd)}</div><div class="s">${hint}</div>`;
    else if (d?.sf === 1) c = '<div class="t lapflash">🚀 ROKET START!</div>';
    else if (d?.sf === -1) c = '<div class="t">💨 Motor boğuldu</div><div class="s">"1"de bas, daha erken değil</div>';
    else if (goT > 0) c = '<div class="n go">BAŞLA!</div>';
    else if (d?.f) c = `<div class="t">🏁 ${d.pl}. oldun!</div>`;
    else if (wrongT >= T.wrongWayAfter) c = '<div class="t az-wrong">↩ TERS YÖN!</div>';
    else if (lapFlashT > 0) c = `<div class="t lapflash">${lapFlash}</div>`;
    else if (mine && mine.sim.autoT > 0) c = '<div class="t az-fx bus">🚌 METROBÜS</div><div class="s">Otomatik pilot · kimse durduramaz</div>';
    else if (mine && mine.sim.starT > 0) c = '<div class="t az-fx nazar">🧿 NAZAR BONCUĞU</div><div class="s">Dokunulmazsın · çarp, savur!</div>';
    else if (mine && mine.sim.shrinkT > 0) c = '<div class="t az-fx shock">⚡ Elektrikler kesildi!</div><div class="s">Küçüldün, biraz bekle</div>';
    else if (s.ek > 0) c = '<div class="t az-fx shock">⚡ Elektrikler kesildi!</div>';
    centerHtml = setHtml(centerEl, c, centerHtml);
    hud.classList.toggle('fast', !!mine && !mine.data.f && (mine.sim.boostT > 0 || mine.sim.starT > 0 || mine.sim.autoT > 0));
    hud.classList.toggle('low', lowFx);
    // Bitirdin: konfeti ve titreşim (bir kez)
    if (mine && mine.data.f && !wasFinished) {
      confetti(mine);
      vibrate(250);
    }
    wasFinished = !!mine?.data.f;
    hud.classList.toggle('dark', (s.ek ?? 0) > 0 || (!!mine && mine.sim.shrinkT > 0 && mine.sim.starT <= 0 && mine.sim.autoT <= 0));
  }

  /** Rulet: eşya simgeleri hızla döner */
  function rouletteIcon(now: number) {
    const all = allItemIcons();
    return all[Math.floor(now / 90) % all.length]!;
  }

  raf = requestAnimationFrame(frame);

  return {
    push,
    button(id, down) {
      if (id === 'left') left = down;
      else if (id === 'right') right = down;
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      teardownWorld();
      ballMat.dispose();
      iceMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      hud.remove();
    },
  };
}
