import * as THREE from 'three';

export interface SceneView {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Görüntünün solunda oyun alanı olmayan pay (0..1): room önce burayı kullanır */
  spare?: number;
  /** Oyuncu listesinin sağ kenarı (0..1): liste uzayınca da oyun alanının üstüne binmesin diye görüntü hep bunun sağında kalır */
  room?: number;
  /** Oyundaki herkesin yeri (dünya): köşe klibi üstlerine binmez, başka köşeye geçer */
  actors?: () => Iterable<{ x: number; y?: number; z: number }>;
}

/** Karakterin dünyadaki yarıçapı (adı ve elindekiyle) ve gövde ortasının yüksekliği */
const ACTOR = { r: 2, y: 1.6 };

/**
 * Ton eğrisi: koyular ve orta tonlar olduğu gibi kalır, yalnız 0,8 üstü yumuşakça bükülür (parlak kar ve ışıklar patlamaz).
 * Hazır eğriler koyuları kırpıp asfaltı ve geceyi aşırı doygun yapıyordu.
 */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float peak = max( color.r, max( color.g, color.b ) );
    if ( peak < 0.8 ) return color;
    float d = 0.2;
    float newPeak = 1.0 - d * d / ( peak + d - 0.8 );
    color *= newPeak / peak;
    float g = 1.0 - 1.0 / ( 0.15 * ( peak - newPeak ) + 1.0 );
    return mix( color, vec3( newPeak ), g );
  }`,
);

const KEEP = new THREE.Matrix4();
const SQUEEZE = new THREE.Matrix4();
const POINT = new THREE.Vector3();

/** Tek WebGL renderer; o an hangi sahne gösterilecekse onu çizer. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  private view: SceneView | null = null;
  private tickers = new Set<(dt: number) => void>();
  private last = performance.now();
  fps = 60;
  private frames = 0;
  private fpsTime = 0;
  private ratio = Math.min(window.devicePixelRatio, 1.5);
  /** 0 tam · 1 düşük çözünürlük · 2 ayrıca gölgesiz */
  quality = 0;
  private slow = 0;
  /** Ekranın solunda oyuncu listesine ayrılan pay (0..1), yumuşak geçer */
  private aside = 0;
  /** render'da görüntüye uygulanan sıkıştırma (1: yok) */
  private squeeze = 1;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Oyuncu renkleri TV'de avatardakiyle aynı kalır
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.append(this.renderer.domElement);
    const resize = () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (this.view) {
        this.view.camera.aspect = window.innerWidth / window.innerHeight;
        this.view.camera.updateProjectionMatrix();
      }
    };
    window.addEventListener('resize', resize);
    resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  show(view: SceneView | null) {
    this.view = view;
    if (view) {
      view.camera.aspect = window.innerWidth / window.innerHeight;
      view.camera.updateProjectionMatrix();
      this.aside = view.room ?? 0;
      this.slow = -4; // sahne kurulurken takılması sayılmasın
      this.applyQuality();
    }
  }

  /** Oyundakilerin ekrandaki yeri ve yarıçapı (px). Ekran dışındakiler gelmez. */
  actors(): { x: number; y: number; r: number }[] {
    const view = this.view;
    if (!view?.actors) return [];
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cam = view.camera;
    const k = this.squeeze;
    const out: { x: number; y: number; r: number }[] = [];
    for (const p of view.actors()) {
      POINT.set(p.x, (p.y ?? 0) + ACTOR.y, p.z).applyMatrix4(cam.matrixWorldInverse);
      const depth = -POINT.z;
      if (depth < cam.near) continue;
      const r = (ACTOR.r * cam.projectionMatrix.elements[5]! * k * H) / (2 * depth);
      POINT.applyMatrix4(cam.projectionMatrix);
      const x = ((POINT.x * k + 1 - k + 1) / 2) * W;
      const y = ((1 - POINT.y * k) / 2) * H;
      if (x > -r && x < W + r && y > -r && y < H + r) out.push({ x, y, r });
    }
    return out;
  }

  /** Oyunun kamerasına dokunmadan yalnız çizimde: görüntünün [spare, 1] bölümü ekranın [aside, 1] bölümüne iner */
  private render(view: SceneView, dt: number) {
    this.aside += ((view.room ?? 0) - this.aside) * Math.min(1, dt * 9);
    const spare = view.spare ?? 0;
    const k = (this.squeeze = Math.min(1, (1 - this.aside) / (1 - spare)));
    if (k > 0.999) return this.renderer.render(view.scene, view.camera);
    const { projectionMatrix: m, projectionMatrixInverse: inv } = view.camera;
    KEEP.copy(m);
    // Sağ kenar yerinde kalır, dikeyde ortalanır
    m.premultiply(SQUEEZE.set(k, 0, 0, 1 - k, 0, k, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
    inv.copy(m).invert();
    this.renderer.render(view.scene, view.camera);
    m.copy(KEEP);
    inv.copy(KEEP).invert();
  }

  addTicker(fn: (dt: number) => void): () => void {
    this.tickers.add(fn);
    return () => this.tickers.delete(fn);
  }

  /** Yavaş bilgisayar: 3 sn boyunca 45 fps altında kalırsa kaliteyi bir kademe düşür (gece boyunca öyle kalır) */
  private adapt() {
    if (!this.view || document.hidden || this.quality >= 2) return;
    this.slow = this.fps < 45 ? this.slow + 1 : 0;
    if (this.slow < 6) return;
    this.slow = 0;
    this.quality++;
    console.info(`[sahne] ${this.fps} fps: kalite ${this.quality}. kademeye indi`);
    this.ratio = Math.min(this.ratio, 1) * (this.quality === 1 ? 0.85 : 0.7);
    this.renderer.setPixelRatio(this.ratio);
    this.applyQuality();
  }

  /** Gölge kapanınca ışıkların gölge bayrağı da iner: malzemeler gölgesiz derlenir */
  private applyQuality() {
    if (this.quality < 2) return;
    this.view?.scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight) o.castShadow = false;
    });
  }

  private frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.frames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsTime);
      this.frames = 0;
      this.fpsTime = 0;
      this.adapt();
    }
    for (const t of [...this.tickers]) {
      try {
        t(dt);
      } catch (err) {
        console.error(err);
      }
    }
    if (this.view) this.render(this.view, dt);
    else this.renderer.clear();
  }
}
