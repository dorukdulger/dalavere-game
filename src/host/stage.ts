import * as THREE from 'three';

export interface SceneView {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

/** Tek WebGL renderer; o an hangi sahne gösterilecekse onu çizer. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  private view: SceneView | null = null;
  private tickers = new Set<(dt: number) => void>();
  private last = performance.now();
  fps = 60;
  private frames = 0;
  private fpsTime = 0;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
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
    }
  }

  addTicker(fn: (dt: number) => void): () => void {
    this.tickers.add(fn);
    return () => this.tickers.delete(fn);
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
    }
    for (const t of [...this.tickers]) {
      try {
        t(dt);
      } catch (err) {
        console.error(err);
      }
    }
    if (this.view) this.renderer.render(this.view.scene, this.view.camera);
    else this.renderer.clear();
  }
}
