import * as THREE from 'three';
import type { Theme } from './palette';

export type AppState = 'idle' | 'listening' | 'victory';

const PIXEL = 4; // render at 1/4 res, CSS upscales → chunky pixels
const OIL_W = 23;
const OIL_H = 23;
const OIL_SEG_X = 52;
const OIL_SEG_Z = 36;
const POT_R = 16.5;

interface Ripple {
  x: number;
  z: number;
  r: number;
  v: number;
  amp: number;
  alpha: number;
}

interface Bubble {
  x: number;
  z: number;
  r: number;
  maxR: number;
  life: number;
  mesh: THREE.Mesh;
}

/**
 * Low-poly 3D renderer, rendered at 1/PIXEL resolution and CSS-upscaled
 * (image-rendering: pixelated) for the defyallchallenges chunky look.
 *
 * Top-down perspective: a distorting oil plane (vertex waves + pop ripples,
 * bubbles as low-poly blobs, drifting specular lights whose intensity follows
 * the delay between pops), a lathe-turned corn kernel that slowly rotates,
 * and on victory a striped popcorn box with puffs, rotating slowly, which
 * stays until the next tap.
 */
export class Scene {
  ok = false;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private camBase = new THREE.Vector3();
  private oil: THREE.Mesh;
  private oilBase: Float32Array;
  private oilGeo: THREE.PlaneGeometry;
  private kernelGroup: THREE.Group;
  private boxGroup: THREE.Group;
  private puffsGroup: THREE.Group;
  private arc: THREE.Mesh;
  private arcProgress = -1;
  private waveRing: THREE.Mesh;
  private hintRing: THREE.Mesh;
  private ripples: Ripple[] = [];
  private waves: Ripple[] = []; // click wave / hint pulse as oil impulses
  private bubbles: Bubble[] = [];
  private bubblePool: THREE.Mesh[] = [];
  private ambient: THREE.AmbientLight;
  private sun: THREE.DirectionalLight;
  private lamp: THREE.PointLight;
  private shimmerLights: THREE.PointLight[] = [];
  private paperMat: THREE.MeshStandardMaterial;
  private stripeMat: THREE.MeshStandardMaterial;
  private darkMat: THREE.MeshStandardMaterial;
  private kernelMat: THREE.MeshStandardMaterial;
  private germMat: THREE.MeshStandardMaterial;
  private bubbleMatBase: THREE.MeshStandardMaterial;
  private oilMat: THREE.MeshStandardMaterial;
  private tableMat: THREE.MeshStandardMaterial;
  private potMat: THREE.MeshStandardMaterial;
  private oilFlash = 0;
  private theme: Theme;
  private worldPerPx = 0.02;
  private shake = 0;
  private flash = 0;
  private excitement = 0;
  private shimmer = 0;
  private silenceProgress: number | null = null;
  private boxScale = 0;
  private lastHintAt = 0;
  private _lastT = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    theme: Theme,
  ) {
    this.theme = theme;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(1);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x0a0910, 26, 80);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    this.camBase.set(0, 15.5, 5.2); // mostly top-down, slight tilt so the box height reads
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(0, 0, 0);

    // lights
    this.ambient = new THREE.AmbientLight(0xffffff, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.position.set(-6, 10, -4); // top-left light direction
    this.lamp = new THREE.PointLight(0xffffff, 1, 90);
    this.lamp.position.set(4, 10, 3);
    this.scene.add(this.ambient, this.sun, this.lamp);
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffffff, 0.3, 40);
      this.scene.add(l);
      this.shimmerLights.push(l);
    }

    // table + pot the oil sits in
    this.tableMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
    const table = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), this.tableMat);
    table.rotation.x = -Math.PI / 2;
    table.position.y = -1.4;
    this.scene.add(table);
    this.potMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
    const potWall = new THREE.Mesh(new THREE.CylinderGeometry(POT_R, POT_R, 1.6, 48, 1, true), this.potMat);
    potWall.position.y = -0.2;
    const potRim = new THREE.Mesh(new THREE.TorusGeometry(POT_R, 0.35, 8, 48), this.potMat);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.y = 0.6;
    this.scene.add(potWall, potRim);

    // oil plane
    this.oilGeo = new THREE.PlaneGeometry(OIL_W, OIL_H, OIL_SEG_X, OIL_SEG_Z);
    this.oilGeo.rotateX(-Math.PI / 2);
    this.oilBase = this.oilGeo.attributes.position.array.slice() as Float32Array;
    this.oilMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.35, metalness: 0.1 });
    this.oil = new THREE.Mesh(this.oilGeo, this.oilMat);
    this.scene.add(this.oil);

    // kernel: lathe-turned corn kernel (cork shape: plump base, tapered crown) + germ spot
    this.kernelGroup = new THREE.Group();
    const profile: [number, number][] = [
      [0.001, 0.0],
      [0.75, 0.02],
      [0.98, 0.18],
      [1.0, 0.42],
      [0.86, 0.66],
      [0.57, 0.85],
      [0.18, 0.98],
      [0.001, 1.06],
    ];
    const kernelGeo = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 12);
    this.kernelMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.7 });
    const kernelMesh = new THREE.Mesh(kernelGeo, this.kernelMat);
    kernelMesh.rotation.x = 1.25; // tip the kernel over — flat side + germ face up toward the camera
    this.germMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.8 });
    const germ = new THREE.Mesh(new THREE.SphereGeometry(0.26, 7, 5), this.germMat);
    germ.scale.set(1.1, 0.35, 0.75);
    germ.position.set(0.28, 0.78, -0.1);
    this.kernelGroup.add(kernelMesh, germ);
    this.scene.add(this.kernelGroup);

    // popcorn box (hidden until victory)
    this.boxGroup = new THREE.Group();
    this.puffsGroup = new THREE.Group();
    this.paperMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 });
    this.stripeMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85 });
    this.darkMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.7, 2.1), this.paperMat);
    body.position.y = 0.85;
    this.boxGroup.add(body);
    // two thin vertical stripes per face, flush with the body
    const stripeGeoZ = new THREE.BoxGeometry(0.4, 1.74, 0.08);
    const stripeGeoX = new THREE.BoxGeometry(0.08, 1.74, 0.4);
    for (const s of [1, -1]) {
      for (const off of [-0.55, 0.55]) {
        const sz = new THREE.Mesh(stripeGeoZ, this.stripeMat);
        sz.position.set(off, 0.85, s * 1.06);
        const sx = new THREE.Mesh(stripeGeoX, this.stripeMat);
        sx.position.set(s * 1.06, 0.85, off);
        this.boxGroup.add(sz, sx);
      }
    }
    // rim
    const rimGeoA = new THREE.BoxGeometry(2.24, 0.12, 0.16);
    const rimGeoB = new THREE.BoxGeometry(0.16, 0.12, 2.24);
    for (const s of [1, -1]) {
      const rz = new THREE.Mesh(rimGeoA, this.paperMat);
      rz.position.set(0, 1.72, s * 1.04);
      const rx = new THREE.Mesh(rimGeoB, this.paperMat);
      rx.position.set(s * 1.04, 1.72, 0);
      this.boxGroup.add(rz, rx);
    }
    // dark opening
    const opening = new THREE.Mesh(new THREE.CircleGeometry(1.0, 4), this.darkMat);
    opening.rotation.x = -Math.PI / 2;
    opening.rotation.z = Math.PI / 4;
    opening.position.y = 1.705;
    this.boxGroup.add(opening);
    // puffs overflowing
    for (let i = 0; i < 14; i++) {
      const g = new THREE.IcosahedronGeometry(0.3 + Math.random() * 0.14, 0);
      const pos = g.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        pos.setXYZ(k, pos.getX(k) * (0.8 + Math.random() * 0.5), pos.getY(k) * (0.7 + Math.random() * 0.5), pos.getZ(k) * (0.8 + Math.random() * 0.5));
      }
      g.computeVertexNormals();
      const m = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 });
      const puff = new THREE.Mesh(g, m);
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * 0.65;
      puff.position.set(Math.cos(a) * d, 1.75 + Math.random() * 0.45, Math.sin(a) * d);
      puff.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.puffsGroup.add(puff);
      puff.userData.mat = m;
    }
    this.puffsGroup.position.y = 0;
    this.boxGroup.add(this.puffsGroup);
    this.boxGroup.visible = false;
    this.scene.add(this.boxGroup);

    // silence-countdown arc around the kernel (drawn over the oil, not buried in it)
    const ringMat = () =>
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthTest: false,
      });
    this.arc = new THREE.Mesh(new THREE.RingGeometry(1, 1.2, 40), ringMat());
    this.arc.rotation.x = -Math.PI / 2;
    this.arc.visible = false;
    this.arc.renderOrder = 999;
    this.scene.add(this.arc);

    // click wave ring + idle hint ring
    this.waveRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), ringMat());
    this.waveRing.rotation.x = -Math.PI / 2;
    this.waveRing.visible = false;
    this.waveRing.renderOrder = 999;
    this.scene.add(this.waveRing);
    this.hintRing = this.waveRing.clone();
    this.hintRing.renderOrder = 999;
    this.scene.add(this.hintRing);

    // bubble pool
    const bubbleGeo = new THREE.IcosahedronGeometry(1, 0);
    this.bubbleMatBase = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.3, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(bubbleGeo, this.bubbleMatBase.clone());
      m.visible = false;
      this.scene.add(m);
      this.bubblePool.push(m);
    }

    this.applyTheme(theme);
    this.resize();
  }

  applyTheme(t: Theme): void {
    this.theme = t;
    this.renderer.setClearColor(new THREE.Color(t.bg));
    (this.scene.fog as THREE.Fog).color.set(t.bg);
    this.oilMat.color.set(t.oil);
    this.tableMat.color.set(t.table);
    this.potMat.color.set(t.pot);
    this.kernelMat.color.set(t.kernel);
    this.germMat.color.set(t.kernelLight);
    this.paperMat.color.set(t.boxPaper);
    this.stripeMat.color.set(t.boxStripe);
    this.darkMat.color.set(t.bg);
    for (const p of this.puffsGroup.children) {
      (p.userData.mat as THREE.MeshStandardMaterial).color.set(t.popcorn[(Math.random() * t.popcorn.length) | 0]);
    }
    this.bubbleMatBase.color.set(t.sheen);
    this.ambient.color.set(t.ambient);
    this.ambient.intensity = t.ambientIntensity;
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunIntensity;
    this.lamp.color.set(t.lamp);
    this.lamp.intensity = t.lampIntensity;
    for (const l of this.shimmerLights) l.color.set(t.sheen);
    (this.arc.material as THREE.MeshBasicMaterial).color.set(t.accent);
    (this.waveRing.material as THREE.MeshBasicMaterial).color.set(t.accent);
    (this.hintRing.material as THREE.MeshBasicMaterial).color.set(t.wave);
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(Math.max(160, Math.floor(w / PIXEL)), Math.max(120, Math.floor(h / PIXEL)), false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // visible world height at the oil plane ≈ 2 * dist * tan(fov/2)
    const dist = this.camBase.length();
    const visibleH = 2 * dist * Math.tan((this.camera.fov * Math.PI) / 360);
    this.worldPerPx = visibleH / h;
  }

  private oilY(x: number, z: number, t: number): number {
    const s = 0.3 + 0.7 * this.shimmer;
    let y = 0.1 * s * Math.sin(x * 0.55 + t * 1.2) * Math.sin(z * 0.42 + t * 0.8);
    y += 0.05 * s * Math.sin(x * 1.3 - t * 0.7 + z * 0.9);
    for (const r of this.ripples) {
      const d = Math.hypot(x - r.x, z - r.z);
      const k = d - r.r;
      y += r.amp * r.alpha * Math.exp(-(k * k) / 0.5) * Math.cos(k * 4);
    }
    for (const w of this.waves) {
      const d = Math.hypot(x - w.x, z - w.z);
      const k = d - w.r;
      y += w.amp * w.alpha * Math.exp(-(k * k) / 0.7) * Math.cos(k * 3);
    }
    return y;
  }

  private spawnBubble(): void {
    const mesh = this.bubblePool.find((m) => !m.visible);
    if (!mesh) return;
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * 14;
    const r = 0.08 + Math.random() * 0.12;
    mesh.visible = true;
    this.bubbles.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r, maxR: r * (1.6 + Math.random()), life: 1, mesh });
  }

  /** kernelR in CSS pixels */
  startWave(kernelRCss: number): void {
    const kr = kernelRCss * this.worldPerPx;
    this.waves.push({ x: 0, z: 0, r: kr * 1.05, v: 6.5, amp: 0.55, alpha: 1 });
    this.waveRing.visible = true;
    this.waveRing.scale.setScalar(kr * 1.05);
    (this.waveRing.material as THREE.MeshBasicMaterial).opacity = 0.9;
  }

  popBurst(): void {
    this.shake = Math.min(this.shake + 0.06, 0.16);
    this.excitement = Math.min(this.excitement + 0.25, 1);
    this.shimmer = Math.min(1, this.shimmer + 0.45);
    this.oilFlash = Math.min(0.7, this.oilFlash + 0.5);
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * 13;
    this.ripples.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: 0.3, v: 4.5, amp: 0.5, alpha: 0.9 });
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) this.spawnBubble();
  }

  popBox(): void {
    this.boxGroup.visible = true;
    this.boxScale = 0;
    this.flash = 1;
    this.excitement = 1;
    this.shimmer = 1;
    for (let i = 0; i < 20; i++) this.spawnBubble();
    this.ripples.push({ x: 0, z: 0, r: 1, v: 7, amp: 0.8, alpha: 1 });
  }

  resetKernel(): void {
    this.boxGroup.visible = false;
    this.boxScale = 0;
    this.silenceProgress = null;
    this.arc.visible = false;
  }

  setSilenceProgress(p: number | null): void {
    this.silenceProgress = p;
  }

  /** kernelR in CSS pixels */
  draw(tMs: number, state: AppState, kernelRCss: number): void {
    const dt = Math.min(0.05, this._lastT ? (tMs - this._lastT) / 1000 : 0.016);
    this._lastT = tMs;
    const t = tMs / 1000;
    const th = this.theme;
    const kr = kernelRCss * this.worldPerPx;

    this.excitement = Math.max(0, this.excitement - dt * 0.25);
    this.shimmer = Math.max(0, this.shimmer - dt * 0.22);
    if (Math.random() < dt * (2 + this.excitement * 26)) this.spawnBubble();

    // oil vertex distortion
    const pos = this.oilGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = this.oilBase[i * 3];
      const z = this.oilBase[i * 3 + 2];
      pos.setY(i, this.oilY(x, z, t));
    }
    pos.needsUpdate = true;
    this.oilGeo.computeVertexNormals();

    // ripples / waves expand
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.r += r.v * dt;
      r.alpha -= dt * 1.1;
      if (r.alpha <= 0 || r.r > 30) this.ripples.splice(i, 1);
    }
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += w.v * dt;
      w.alpha -= dt * 0.45;
      if (w.alpha <= 0 || w.r > 30) this.waves.splice(i, 1);
    }

    // bubbles grow and pop
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.r = Math.min(b.maxR, b.r + dt * 0.4);
      b.life -= dt * 0.45;
      if (b.life <= 0) {
        b.mesh.visible = false;
        this.bubbles.splice(i, 1);
        continue;
      }
      b.mesh.position.set(b.x, this.oilY(b.x, b.z, t) + b.r * 0.15, b.z);
      b.mesh.scale.set(b.r, b.r * 0.6, b.r);
      (b.mesh.material as THREE.MeshStandardMaterial).opacity = 0.3 + 0.25 * Math.min(1, b.life);
    }

    // kernel: slow rotation + idle bob, trembles while listening
    this.kernelGroup.visible = state !== 'victory';
    this.kernelGroup.rotation.y += dt * 0.5;
    const bob = state === 'idle' ? Math.sin(t * 2.1) * 0.06 : 0;
    const tremble = state === 'listening' ? (Math.random() - 0.5) * 0.03 : 0;
    this.kernelGroup.position.set(tremble, this.oilY(0, 0, t) + kr * 0.52 + bob, tremble);
    this.kernelGroup.scale.set(kr, kr * 0.98, kr * 0.88); // one flat side, like a real kernel on the cob
    this.kernelGroup.rotation.z = tremble;

    // victory box pops in and slowly rotates; stays until next tap
    if (state === 'victory') {
      if (this.boxScale < 1) this.boxScale = Math.min(1, this.boxScale + dt * 2.2);
      const c1 = 1.70158;
      const e = 1 + (c1 + 1) * Math.pow(this.boxScale - 1, 3) + c1 * Math.pow(this.boxScale - 1, 2);
      const s = Math.max(0.01, e) * kr * 0.85;
      this.boxGroup.scale.set(s, s, s);
      this.boxGroup.position.y = this.oilY(0, 0, t) + 0.05;
      this.boxGroup.rotation.y += dt * 0.35;
      this.puffsGroup.rotation.y -= dt * 0.5;
    }

    // silence countdown arc around the kernel
    if (state === 'listening' && this.silenceProgress !== null) {
      const p = Math.min(1, this.silenceProgress);
      if (Math.abs(p - this.arcProgress) > 0.02) {
        this.arcProgress = p;
        this.arc.geometry.dispose();
        this.arc.geometry = new THREE.RingGeometry(1, 1.18, 48, 1, -Math.PI / 2, Math.max(0.001, p * Math.PI * 2));
      }
      this.arc.visible = true;
      this.arc.position.set(0, this.oilY(0, 0, t) + 0.15, 0);
      this.arc.scale.setScalar(kr * 1.18 + 0.25);
    } else {
      this.arc.visible = false;
      this.arcProgress = -1;
    }

    // click wave ring mesh
    if (this.waves.length > 0) {
      const w = this.waves[0];
      this.waveRing.visible = true;
      this.waveRing.scale.setScalar(Math.max(0.01, w.r));
      this.waveRing.position.y = this.oilY(0, 0, t) + 0.15;
      (this.waveRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, w.alpha) * 0.9;
    } else this.waveRing.visible = false;

    // idle hint pulse
    if (state === 'idle' && tMs - this.lastHintAt > 2600) {
      this.lastHintAt = tMs;
      this.waves.push({ x: 0, z: 0, r: kr * 1.05, v: 4, amp: 0.3, alpha: 0.7 });
      this.hintRing.visible = true;
    }
    if (this.waves.length > 0 && state === 'idle') {
      const w = this.waves[this.waves.length - 1];
      this.hintRing.scale.setScalar(Math.max(0.01, w.r));
      this.hintRing.position.y = this.oilY(0, 0, t) + 0.14;
      (this.hintRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, w.alpha) * 0.55;
    } else this.hintRing.visible = false;

    // shimmer lights drift over the oil; intensity swings with the delay between pops
    for (let i = 0; i < this.shimmerLights.length; i++) {
      const l = this.shimmerLights[i];
      const wob = 1 + this.shimmer * 2.5;
      l.position.set(Math.sin(t * (0.31 + i * 0.13) + i * 2.1) * 8 * wob, 5, Math.cos(t * (0.23 + i * 0.1) + i) * 6 * wob);
      l.intensity = 0.05 + this.shimmer * 1.6;
    }
    // oil emissive flash on pops, decaying with the delay between pops
    this.oilFlash = Math.max(0, this.oilFlash - dt * 1.6);
    this.oilMat.emissive.set(th.sheen);
    this.oilMat.emissiveIntensity = this.oilFlash * (0.4 + this.shimmer * 0.6);
    // lamp: base + victory flash spike
    this.flash = Math.max(0, this.flash - dt * 1.8);
    this.lamp.intensity = th.lampIntensity * (1 + this.shimmer * 0.6 + this.flash * 3);
    this.shake = Math.max(0, this.shake - dt * 0.5);

    // camera shake on pops
    this.camera.position.set(
      this.camBase.x + (Math.random() - 0.5) * this.shake,
      this.camBase.y + (Math.random() - 0.5) * this.shake,
      this.camBase.z + (Math.random() - 0.5) * this.shake,
    );
    this.camera.lookAt(0, 0, 0);

    this.renderer.render(this.scene, this.camera);
    this.ok = true;
  }
}
