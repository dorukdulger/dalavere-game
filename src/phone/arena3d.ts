/**
 * Zoomies telefon görüntüsü: kendi motorunun ARKASINDAN 3B takip kamerası (TV ile aynı dünya).
 * TV'den saniyede ~12 anlık görüntü gelir; aradaki kareler hız/yönle tahmin edilir.
 * Dokununca motor ve kamera hemen döner (gecikme hissedilmesin), TV onaylayınca yumuşakça eşitlenir.
 * Elenince kamera yükselip arenayı yukarıdan gösterir.
 */
import * as THREE from 'three';
import { DIRS, turnDir, type ZoomRider, type ZoomSnap } from '../shared/zoomies';
import { ZoomWorld, type WorldRider } from '../shared/zoomies-world';
import type { ZoomArena } from './arena';

/** Kamera: motorun ne kadar arkası/üstü, ne kadar önüne bakar */
const CAM = { back: 8, height: 6.2, ahead: 3.5, lookY: 0.6, hFov: 62 };
/** Görüntünün ağdan gelen gecikmeyi biraz telafi etmesi (sn) */
const LEAD = 0.03;
/** Paket gecikirse en fazla bu kadar ileri tahmin et (sn) */
const MAX_AGE = 0.45;
const NO_TRAIL: readonly number[] = [];

interface Pending {
  delta: number;
  at: number;
  /** dönüşün yapıldığı (tahmini) nokta */
  px: number;
  pz: number;
}

interface Smooth {
  /** ekrandaki yer = tahmin + ofset */
  x: number;
  z: number;
  /** yeni paketle tahmin sıçrayınca oluşan fark; kısa sürede söner */
  ox: number;
  oz: number;
}

export function mountArena3D(box: HTMLElement, me: string | undefined): ZoomArena {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    const msg = document.createElement('div');
    msg.className = 'az-loading';
    msg.textContent = 'Bu telefonda 3B açılamadı · TV’ye bak 📺';
    box.append(msg);
    return { push() {}, turn() {}, boost() {}, destroy: () => msg.remove() };
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const canvas = renderer.domElement;
  canvas.className = 'arena-canvas';
  box.append(canvas);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.3, 3000);

  // ---------------------------------------------------------------- HUD (DOM)
  const hud = document.createElement('div');
  hud.className = 'az-hud';
  hud.innerHTML = '<div class="az-top"></div><div class="az-center"></div>';
  box.append(hud);
  const topEl = hud.querySelector<HTMLElement>('.az-top')!;
  const centerEl = hud.querySelector<HTMLElement>('.az-center')!;
  let topHtml = '';
  let centerHtml = '';
  const setHtml = (el: HTMLElement, html: string, prev: string) => {
    if (html !== prev) el.innerHTML = html;
    return html;
  };

  let world: ZoomWorld | null = null;
  let snap: ZoomSnap | null = null;
  /** Paketin "en iyi gecikmeyle" varması gereken an (telefon saati). Wi-Fi paketleri yığınca
   *  geç gelen paket de doğru yaşla tahmin edilir; motorlar yavaşlayıp hızlanmaz. */
  let snapAt = 0;
  const lats: number[] = [];
  let pending: Pending[] = [];
  let ackTurns = 0;
  const smooth = new Map<string, Smooth>();
  let camYaw: number | null = null;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camReady = false;
  let shakeAmt = 0;
  let zipT = 0;
  let goT = 0;
  let fovKick = 0;
  let raf = 0;
  let last = performance.now();
  let aspect = 1;
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();
  const tg = { x: 0, z: 0, d: 0 };
  const wr = new Map<string, WorldRider>();
  const list: WorldRider[] = [];
  const pad = box.closest('.pad');
  /** Akıcılık ölçümü (yalnızca ?azdebug ile): her karede kendi motorunun yeri */
  const trace: [number, number, number, number][] | null = location.search.includes('azdebug') ? [] : null;
  if (trace) (window as unknown as { __azTrace: typeof trace }).__azTrace = trace;

  const resize = () => {
    const r = box.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    renderer.setSize(w, h, false);
    aspect = w / h;
    camera.aspect = aspect;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(box);
  resize();

  const mine = () => snap?.p.find((p) => p.id === me);
  const vibrate = (ms: number) => {
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* iPhone'da yok */
    }
  };

  function push(data: unknown) {
    const s = data as ZoomSnap;
    if (!s || s.g !== 'zoomies') return;
    const prev = snap;
    if (!world) world = new ZoomWorld(s.H, { mode: 'phone', me });
    const newRound = !prev || prev.r !== s.r;
    if (newRound) {
      world.newRound(s.r);
      smooth.clear();
      camReady = false;
    } else {
      // Çarpanlar: patlama; kendinse titret ve sars
      for (const p of s.p) {
        const q = prev.p.find((o) => o.id === p.id);
        if (q?.a && !p.a) {
          world.burst(p.x, p.z, p.c, p.id === me ? 60 : 40);
          if (p.id === me) {
            shakeAmt = 1;
            vibrate(220);
          }
        }
      }
      if (prev.ph === 'count' && s.ph === 'play') goT = 0.8;
    }
    const now = performance.now();
    // Eski pakete göre ŞU AN ekranda olması gereken yer (yeni pakete geçince fark ofset olur)
    const shown = new Map<string, [number, number]>();
    if (prev && !newRound) {
      for (const p of prev.p) {
        const sm = smooth.get(p.id);
        if (!sm) continue;
        target(prev, snapAt, p, now);
        shown.set(p.id, [tg.x + sm.ox, tg.z + sm.oz]);
      }
    }
    const meNow = s.p.find((p) => p.id === me);
    if (newRound || s.ph !== 'play' || !meNow || !meNow.a) {
      pending = [];
      ackTurns = meNow?.t ?? 0;
    } else {
      // TV'nin işlediği dönüşleri bekleyenlerden düş
      const done = meNow.t - ackTurns;
      if (done > 0) pending.splice(0, done);
      ackTurns = meNow.t;
    }
    pending = pending.filter((p) => now - p.at < 600);
    if (typeof s.ts === 'number') {
      lats.push(now - s.ts);
      if (lats.length > 48) lats.shift();
      snapAt = s.ts + Math.min(...lats);
    } else snapAt = now;
    snap = s;
    for (const p of s.p) {
      const sm = smooth.get(p.id);
      if (!sm) continue;
      const was = shown.get(p.id);
      target(s, snapAt, p, now);
      const ox = was ? was[0] - tg.x : 0;
      const oz = was ? was[1] - tg.z : 0;
      const ok = !!p.a && Math.hypot(ox, oz) < 5;
      sm.ox = ok ? ox : 0;
      sm.oz = ok ? oz : 0;
    }
  }

  function turn(delta: number) {
    const m = mine();
    if (!snap || snap.ph !== 'play' || !m || !m.a) return;
    // Dönüş noktası: ofsetsiz tahmin (ekrandaki yer = bu + ofset; sıçrama olmasın)
    const now = performance.now();
    target(snap, snapAt, m, now);
    // Ters turda TV de ters döndürür: tahmin aynı yöne gitsin
    pending.push({ delta: snap.rv ? -delta : delta, at: now, px: tg.x, pz: tg.z });
  }

  function boost() {
    const m = mine();
    if (!snap || snap.ph !== 'play' || !m || !m.a || m.b <= 0 || m.o) return;
    zipT = 0.6;
  }

  /** s paketine göre (tahminli) baş ve yön → tg */
  function target(s: ZoomSnap, at: number, p: ZoomRider, now: number) {
    tg.d = p.d;
    if (!p.a || s.ph !== 'play') {
      tg.x = p.x;
      tg.z = p.z;
      return;
    }
    const age = Math.max(0, Math.min(MAX_AGE, (now - at) / 1000 + LEAD));
    const lim = s.h + 0.4;
    const clamp = (v: number) => Math.max(-lim, Math.min(lim, v));
    if (p.id === me && pending.length) {
      let d = p.d;
      for (const q of pending) d = turnDir(d, q.delta);
      const q = pending[pending.length - 1]!;
      const [dx, dz] = DIRS[d]!;
      const t = Math.min(0.6, (now - q.at) / 1000);
      tg.x = clamp(q.px + dx * p.s * t);
      tg.z = clamp(q.pz + dz * p.s * t);
      tg.d = d;
      return;
    }
    const [dx, dz] = DIRS[p.d]!;
    tg.x = clamp(p.x + dx * p.s * age);
    tg.z = clamp(p.z + dz * p.s * age);
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const fdt = Math.min(0.5, (now - last) / 1000);
    last = now;
    if (!snap || !world) return;
    const s = snap;
    const k = 1 - Math.exp(-12 * fdt);

    // Motorlar: hedef + (yeni pakette oluşan farkın) sönen ofseti
    list.length = 0;
    let myD = 0;
    let myPos: Smooth | null = null;
    let alive = 0;
    for (const p of s.p) {
      target(s, snapAt, p, now);
      const t = tg;
      if (p.a) alive++;
      let sm = smooth.get(p.id);
      if (!sm) {
        sm = { x: t.x, z: t.z, ox: 0, oz: 0 };
        smooth.set(p.id, sm);
      }
      sm.ox -= sm.ox * k;
      sm.oz -= sm.oz * k;
      sm.x = t.x + sm.ox;
      sm.z = t.z + sm.oz;
      if (p.id === me) {
        myD = t.d;
        myPos = sm;
      }
      const solid = p.tr.length >= 2;
      let r = wr.get(p.id);
      if (!r) {
        r = { id: p.id, color: p.c, name: p.n, x: 0, z: 0, d: 0, alive: false, ghost: false, boost: false, trail: NO_TRAIL, fade: 0 };
        wr.set(p.id, r);
      }
      r.x = sm.x;
      r.z = sm.z;
      r.d = t.d;
      r.alive = !!p.a;
      r.ghost = !!p.g;
      r.boost = !!p.o || p.gr === 2;
      // Kendi tahmini dönüşlerin TV onaylayana kadar köşe olarak eklenir
      r.trail = !solid ? NO_TRAIL : p.id === me && pending.length ? p.tr.concat(pending.flatMap((q) => [q.px, q.pz])) : p.tr;
      r.fade = solid ? (p.a ? 1 : 0.4) : 0;
      list.push(r);
    }
    if (trace && myPos) trace.push([now, (myPos as Smooth).x, (myPos as Smooth).z, s.ph === 'play' && !!mine()?.a ? 1 : 0]);
    world.setArena(s.h);
    world.update(list, fdt);

    // Kamera
    const m = mine();
    const follow = !!m && !!m.a && !!myPos;
    const targetYaw = -myD * (Math.PI / 2);
    if (camYaw === null || !camReady) camYaw = targetYaw;
    else if (follow) camYaw += Math.atan2(Math.sin(targetYaw - camYaw), Math.cos(targetYaw - camYaw)) * (1 - Math.exp(-11 * fdt));
    const fx = -Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    if (follow) {
      const h = myPos!;
      wantPos.set(h.x - fx * CAM.back, CAM.height, h.z - fz * CAM.back);
      wantLook.set(h.x + fx * CAM.ahead, CAM.lookY, h.z + fz * CAM.ahead);
    } else {
      // Elendin (ya da izleyici): yükselip arenanın tamamına bak
      wantPos.set(-fx * s.H * 1.5, s.H * 2.3, -fz * s.H * 1.5);
      wantLook.set(fx * s.H * 0.1, 0, fz * s.H * 0.1);
    }
    if (!camReady) {
      camPos.copy(wantPos);
      camLook.copy(wantLook);
      camReady = true;
    } else {
      const kp = follow ? 1 - Math.exp(-14 * fdt) : 1 - Math.exp(-2.2 * fdt);
      camPos.lerp(wantPos, kp);
      camLook.lerp(wantLook, kp);
    }
    camera.position.copy(camPos);
    if (shakeAmt > 0.001) {
      const a = shakeAmt * shakeAmt * 0.9;
      camera.position.x += (Math.random() - 0.5) * a;
      camera.position.y += (Math.random() - 0.5) * a;
      camera.position.z += (Math.random() - 0.5) * a;
      shakeAmt = Math.max(0, shakeAmt - fdt * 2.2);
    }
    camera.lookAt(camLook);
    // Dar ekranda yanlar görünsün diye yatay açıdan dikey açı; dash'te biraz genişler
    const boosting = follow && !!m!.o;
    fovKick += ((boosting ? 9 : 0) - fovKick) * (1 - Math.exp(-6 * fdt));
    const vFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(CAM.hFov / 2)) / aspect));
    camera.fov = Math.max(50, Math.min(follow ? 80 : 88, vFov)) + fovKick;
    camera.updateProjectionMatrix();
    renderer.render(world.scene, camera);

    // HUD
    zipT = Math.max(0, zipT - fdt);
    goT = Math.max(0, goT - fdt);
    topHtml = setHtml(
      topEl,
      `<span class="az-pill">TUR ${s.r}/${s.rs}</span><span class="az-pill"><b>${alive}</b> KALDI</span>` +
        (s.rv ? '<span class="az-pill az-rev">🔀 TERS</span>' : '') +
        (m ? `<span class="az-pill">💨 ${m.b}${m.k ? ` · 🛡️ ${m.k}` : ''}</span>` : '') +
        (m?.a && m.gr ? `<span class="az-pill az-grind${m.gr === 2 ? ' on' : ''}">⚡ İZ DİBİ${m.gr === 2 ? '!' : '…'}</span>` : ''),
      topHtml,
    );
    let c = '';
    if (s.ph === 'count' && s.cd > 0) c = `<div class="n">${Math.ceil(s.cd)}</div><div class="s">${s.rv ? '🔀 TERS TUR! SOL sağa, SAĞ sola döndürür' : 'Yön hep ileri · ◀ SOL / SAĞ ▶ ile dön'}</div>`;
    else if (goT > 0) c = '<div class="n go">GAZ!</div>';
    else if (s.ph === 'over') {
      const w = s.p.find((p) => p.id === s.w);
      c = `<div class="t">${w ? (w.id === me ? '🏆 Turu kazandın!' : `🏆 ${esc(w.n)}`) : 'Berabere! 💥'}</div>`;
    } else if (m && !m.a) c = '<div class="t">💥 Çarptın!</div><div class="s">Kalanları TV’den izle 📺</div>';
    else if (zipT > 0) c = '<div class="zip">ZIP!</div>';
    centerHtml = setHtml(centerEl, c, centerHtml);
    pad?.classList.toggle('az-dead', !!m && !m.a);
  }

  raf = requestAnimationFrame(frame);

  return {
    push,
    turn,
    boost,
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      world?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      hud.remove();
    },
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
