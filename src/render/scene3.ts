import * as THREE from 'three';
import type { Theme } from './palette';
import { makeRng } from '../synth/popSignal';

export type AppState = 'idle' | 'listening' | 'victory';
export type ModelName = 'kernel' | 'box' | 'oil';

const PIXEL = 4; // render at 1/4 res, CSS upscales → chunky pixels
const OIL_W = 23;
const OIL_H = 23;
const OIL_SEG_X = 64;
const OIL_SEG_Z = 44;
const POT_R = 16.5;

interface Ripple {
  x: number;
  z: number;
  r: number;
  v: number;
  amp: number;
  alpha: number;
}

/** a surface froth bubble: a bump in the oil that grows and bursts */
interface Froth {
  x: number;
  z: number;
  r: number;
  maxR: number;
  life: number;
  amp: number;
}

/**
 * Low-poly 3D renderer, rendered at 1/PIXEL resolution and CSS-upscaled
 * (image-rendering: pixelated) for the defyallchallenges chunky look.
 *
 * Top-down perspective: a distorting oil plane in a pot. Everything on the
 * surface is vertex displacement — pop ripples, the countdown ring, and
 * froth bubbles that grow and burst (oil + steam lather on pops). Lights
 * drift over the oil; their intensity follows the delay between pops.
 * A lathe-turned kernel slowly rotates; on victory a striped popcorn box
 * with puffs pops in and stays until the next tap.
 *
 * Isolation viewer for design passes: isolate('kernel'|'box'|'oil', az, el).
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
  private oilMat: THREE.MeshStandardMaterial;
  private potWall: THREE.Mesh;
  private potRim: THREE.Mesh;
  private potBottom: THREE.Mesh;
  private kernelGroup: THREE.Group;
  private boxGroup: THREE.Group;
  private puffsGroup: THREE.Group;
  private waveRing: THREE.Mesh;
  private hintRing: THREE.Mesh;
  private ripples: Ripple[] = [];
  private waves: Ripple[] = [];
  private froth: Froth[] = [];
  private ambient: THREE.AmbientLight;
  private sun: THREE.DirectionalLight;
  private lamp: THREE.PointLight;
  private shimmerLights: THREE.PointLight[] = [];
  private paperMat: THREE.MeshStandardMaterial;
  private stripeMat: THREE.MeshStandardMaterial;
  private darkMat: THREE.MeshStandardMaterial;
  private kernelMat: THREE.MeshStandardMaterial;
  private germMat: THREE.MeshStandardMaterial;
  private tableMat: THREE.MeshStandardMaterial;
  private potMat: THREE.MeshStandardMaterial;
  private theme: Theme;
  private worldPerPx = 0.02;
  private shake = 0;
  private flash = 0;
  private excitement = 0;
  private shimmer = 0;
  private countdownProgress: number | null = null;
  private krWorld = 1.5;
  private visHalfW = 8;
  private visHalfH = 6;
  private audioLevel = 0;
  private targetLevel = 0;
  private boxScale = 0;
  // kernel toss physics: spring-damper offsets, impulses on pops
  private kOff = new THREE.Vector3();
  private kVel = new THREE.Vector3();
  private kTilt = new THREE.Vector2();
  private kTiltVel = new THREE.Vector2();
  // victory box: cartwheel progress + birth time
  private boxFlip = 0;
  private boxBornAt = 0;
  private lastHintAt = 0;
  private _lastT = 0;
  // isolation viewer
  private isolated: ModelName | null = null;
  az = 0.6;
  el = 0.9;
  orbitStatic = true;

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
    this.camBase.set(0, 14.5, 6.2); // mostly top-down, slight tilt so the box height reads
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
    this.potWall = new THREE.Mesh(new THREE.CylinderGeometry(POT_R, POT_R, 1.6, 48, 1, true), this.potMat);
    this.potWall.position.y = -0.2;
    this.potRim = new THREE.Mesh(new THREE.TorusGeometry(POT_R, 0.35, 8, 48), this.potMat);
    this.potRim.rotation.x = Math.PI / 2;
    this.potRim.position.y = 0.6;
    this.potBottom = new THREE.Mesh(new THREE.CircleGeometry(POT_R, 48), this.potMat);
    this.potBottom.rotation.x = -Math.PI / 2;
    this.potBottom.position.y = -1.0;
    this.scene.add(this.potWall, this.potRim, this.potBottom);

    // oil plane
    this.oilGeo = new THREE.PlaneGeometry(OIL_W, OIL_H, OIL_SEG_X, OIL_SEG_Z);
    this.oilGeo.rotateX(-Math.PI / 2);
    this.oilBase = this.oilGeo.attributes.position.array.slice() as Float32Array;
    // semi-transparent, glossy — reads as oil, pot bottom shows through
    this.oilMat = new THREE.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.16,
      metalness: 0.25,
      transparent: true,
      opacity: 0.88,
    });
    this.oil = new THREE.Mesh(this.oilGeo, this.oilMat);
    this.scene.add(this.oil);

    // kernel: upright oblong kernel — flat white base (cob side), rounded tip (crown)
    this.kernelGroup = new THREE.Group();
    const profile: [number, number][] = [
      [0.001, 0.0],
      [0.78, 0.02],
      [0.98, 0.2],
      [1.0, 0.45],
      [0.88, 0.7],
      [0.6, 0.9],
      [0.3, 1.0],
      [0.001, 1.05],
    ];
    const kernelGeo = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 14);
    // organic low-poly jitter (keep the base flat)
    const kRand = makeRng(0xcec ^ 0x5eed);
    const kpos = kernelGeo.attributes.position;
    for (let i = 0; i < kpos.count; i++) {
      const y = kpos.getY(i);
      if (y > 0.06) {
        kpos.setX(i, kpos.getX(i) + (kRand() - 0.5) * 0.07);
        kpos.setZ(i, kpos.getZ(i) + (kRand() - 0.5) * 0.07);
      }
    }
    kernelGeo.computeVertexNormals();
    this.kernelMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.7 });
    const kernelMesh = new THREE.Mesh(kernelGeo, this.kernelMat);
    this.germMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85 });
    const base = new THREE.Mesh(new THREE.SphereGeometry(1.0, 9, 5), this.germMat);
    base.scale.set(1, 0.14, 1);
    base.position.y = 0.04;
    this.kernelGroup.add(kernelMesh, base);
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
    // warm interior shadow ring (mostly covered by the foam mound)
    const opening = new THREE.Mesh(new THREE.CircleGeometry(0.75, 4), this.darkMat);
    opening.rotation.x = -Math.PI / 2;
    opening.rotation.z = Math.PI / 4;
    opening.position.y = 1.705;
    this.boxGroup.add(opening);
    // foam mound: big overlapping puffs heaped well above the rim
    const pRand = makeRng((Math.random() * 1e9) >>> 0);
    for (let i = 0; i < 40; i++) {
      const g = new THREE.IcosahedronGeometry(0.45 + pRand() * 0.35, 0);
      const pos = g.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        pos.setXYZ(k, pos.getX(k) * (0.75 + pRand() * 0.6), pos.getY(k) * (0.65 + pRand() * 0.5), pos.getZ(k) * (0.75 + pRand() * 0.6));
      }
      g.computeVertexNormals();
      const m = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.65, emissiveIntensity: 0.35 });
      const puff = new THREE.Mesh(g, m);
      const a = pRand() * Math.PI * 2;
      const d = Math.pow(pRand(), 0.6) * 0.85; // dense toward the center, covering the rim
      puff.position.set(Math.cos(a) * d, 1.66 + (1 - d) * 0.9 + pRand() * 0.3, Math.sin(a) * d);
      puff.rotation.set(pRand() * 3, pRand() * 3, pRand() * 3);
      this.puffsGroup.add(puff);
      puff.userData.mat = m;
    }
    this.boxGroup.add(this.puffsGroup);
    this.boxGroup.visible = false;
    this.scene.add(this.boxGroup);

    // click wave ring + idle hint ring (flat overlays for the wave only)
    const ringMat = () =>
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthTest: false,
      });
    this.waveRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), ringMat());
    this.waveRing.rotation.x = -Math.PI / 2;
    this.waveRing.visible = false;
    this.waveRing.renderOrder = 999;
    this.scene.add(this.waveRing);
    this.hintRing = this.waveRing.clone();
    this.hintRing.renderOrder = 999;
    this.scene.add(this.hintRing);

    this.applyTheme(theme);
    this.resize();
  }

  /** isolation viewer: show one model at a given camera azimuth/elevation (deg) */
  isolate(model: ModelName, azDeg: number, elDeg: number, staticOrbit: boolean): void {
    this.isolated = model;
    this.az = (azDeg * Math.PI) / 180;
    this.el = (elDeg * Math.PI) / 180;
    this.orbitStatic = staticOrbit;
    this.kernelGroup.visible = model === 'kernel';
    this.boxGroup.visible = model === 'box';
    if (model === 'box') this.boxScale = 1;
  }

  applyTheme(t: Theme): void {
    this.theme = t;
    this.renderer.setClearColor(new THREE.Color(t.bg));
    (this.scene.fog as THREE.Fog).color.set(t.bg);
    this.oilMat.color.set(t.oil);
    this.tableMat.color.set(t.table);
    this.potMat.color.set(t.pot);
    this.kernelMat.color.set(t.kernel);
    this.germMat.color.set(t.kernelPale);
    this.paperMat.color.set(t.boxPaper);
    this.stripeMat.color.set(t.boxStripe);
    this.darkMat.color.set(t.boxInside);
    for (const p of this.puffsGroup.children) {
      const m = p.userData.mat as THREE.MeshStandardMaterial;
      m.color.set(t.popcorn[(Math.random() * t.popcorn.length) | 0]); // cream/white — not burnt
      m.emissive.copy(m.color); // keep the foam luminous in the dark theme too
    }
    this.ambient.color.set(t.ambient);
    this.ambient.intensity = t.ambientIntensity;
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunIntensity;
    this.lamp.color.set(t.lamp);
    this.lamp.intensity = t.lampIntensity;
    for (const l of this.shimmerLights) l.color.set(t.sheen);
    (this.waveRing.material as THREE.MeshBasicMaterial).color.set(t.accent);
    (this.hintRing.material as THREE.MeshBasicMaterial).color.set(t.wave);
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(Math.max(160, Math.floor(w / PIXEL)), Math.max(120, Math.floor(h / PIXEL)), false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const dist = this.camBase.length();
    const visibleH = 2 * dist * Math.tan((this.camera.fov * Math.PI) / 360);
    this.worldPerPx = visibleH / h;
    // visible half-extents in world units at the oil plane (margin included) —
    // pop effects must spawn inside these so they are always on screen
    this.visHalfH = (visibleH / 2) * 0.8;
    this.visHalfW = (visibleH / 2) * (w / h) * 0.8;
    // stretch oil + pot so they cover the whole viewport at any aspect ratio
    const sx = Math.max(1, (this.visHalfW * 2 * 1.3) / OIL_W);
    const sz = Math.max(1, (this.visHalfH * 2 * 1.3) / OIL_H);
    this.oil.scale.set(sx, 1, sz);
    const potScale = Math.max(1, (Math.max(this.visHalfW, this.visHalfH) * 2 * 1.25) / (POT_R * 2));
    this.potWall.scale.set(potScale, 1, potScale);
    this.potRim.scale.set(potScale, potScale, 1);
    this.potBottom.scale.set(potScale, potScale, 1);
  }

  /** live audio peak (0..1) — drives the oil agitation directly */
  setAudioLevel(v: number): void {
    this.targetLevel = Math.min(1, v);
  }

  /**
   * Oil surface height — everything on the surface lives here:
   * ambient waves, pop ripples, the click wave, the countdown ring,
   * froth bumps, and the meniscus at the pot wall.
   */
  private oilY(x: number, z: number, t: number): number {
    // pops set the shimmer; the live audio level (noise swells) keeps the oil moving too
    const s = 0.2 + 1.1 * Math.max(this.shimmer, this.audioLevel * 2.2);
    let y = 0.12 * s * Math.sin(x * 0.55 + t * 1.2) * Math.sin(z * 0.42 + t * 0.8);
    y += 0.06 * s * Math.sin(x * 1.3 - t * 0.7 + z * 0.9);
    for (const r of this.ripples) {
      const dx = x - r.x;
      const dz = z - r.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      const k = d - r.r;
      y += r.amp * r.alpha * Math.exp(-(k * k) / 0.5) * Math.cos(k * 4);
    }
    for (const w of this.waves) {
      const dx = x - w.x;
      const dz = z - w.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      const k = d - w.r;
      y += w.amp * w.alpha * Math.exp(-(k * k) / 0.7) * Math.cos(k * 3);
    }
    // countdown ring: a ridge in the oil closing in on the kernel as the silence grows
    if (this.countdownProgress !== null && this.krWorld > 0) {
      const p = this.countdownProgress;
      const ringR = (2.4 - 1.25 * p) * this.krWorld;
      const dx = x;
      const dz = z;
      const d = Math.sqrt(dx * dx + dz * dz);
      const k = d - ringR;
      y += 0.5 * (0.6 + 0.4 * Math.sin(t * 5)) * Math.exp(-(k * k) / 0.08);
    }
    // froth: surface bumps that grow and burst
    for (const b of this.froth) {
      const dx = x - b.x;
      const dz = z - b.z;
      const d2 = dx * dx + dz * dz;
      const lim = b.r * 3;
      if (d2 < lim * lim) {
        y += b.amp * b.r * Math.min(1, b.life * 2) * Math.exp(-d2 / (2 * b.r * b.r));
      }
    }
    // meniscus at the oil edge (local plane coords)
    const dc = Math.sqrt(x * x + z * z);
    if (dc > 10.6) {
      const u = Math.min(1, (dc - 10.6) / 0.9);
      y += 0.18 * u * u;
    }
    return y;
  }

  private spawnFroth(x: number, z: number, n: number, big: boolean): void {
    for (let i = 0; i < n; i++) {
      if (this.froth.length > 170) return;
      const a = Math.random() * Math.PI * 2;
      // ambient froth anywhere on the VISIBLE oil; pop lather around the pop point
      const d = big ? Math.sqrt(Math.random()) * 1.2 : Math.sqrt(Math.random());
      const bx = big ? x : Math.cos(a) * d * this.visHalfW;
      const bz = big ? z : Math.sin(a) * d * this.visHalfH;
      const r = big ? 0.1 + Math.random() * 0.22 : 0.08 + Math.random() * 0.12;
      this.froth.push({
        x: bx + Math.cos(a) * (big ? Math.sqrt(Math.random()) * 1.2 : 0),
        z: bz + Math.sin(a) * (big ? Math.sqrt(Math.random()) * 1.2 : 0),
        r,
        maxR: r * (big ? 2.6 + Math.random() * 1.6 : 2.2 + Math.random() * 1.5),
        life: 1,
        amp: big ? 1.5 : 1.0,
      });
    }
  }

  /** kernelR in CSS pixels */
  startWave(kernelRCss: number): void {
    const kr = kernelRCss * this.worldPerPx;
    this.waves.push({ x: 0, z: 0, r: kr * 1.05, v: 6.5, amp: 0.85, alpha: 1 });
    this.waveRing.visible = true;
    this.waveRing.scale.setScalar(kr * 1.05);
    (this.waveRing.material as THREE.MeshBasicMaterial).opacity = 0.9;
  }

  popBurst(): void {
    this.shake = Math.min(this.shake + 0.06, 0.16);
    this.excitement = Math.min(this.excitement + 0.25, 1);
    this.shimmer = Math.min(1, this.shimmer + 0.45);
    // spawn inside the visible viewport so the feedback is always on screen
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random());
    const px = Math.cos(a) * d * this.visHalfW;
    const pz = Math.sin(a) * d * this.visHalfH;
    this.ripples.push({ x: px, z: pz, r: 0.3, v: 6, amp: 0.95, alpha: 1 });
    this.spawnFroth(px, pz, 6 + Math.floor(Math.random() * 4), true); // lather where the pop happened
    // toss the kernel: random-direction impulse scaled by the pop strength
    const imp = 2.1 + this.audioLevel * 2.2 + Math.random() * 0.8;
    const ta = Math.random() * Math.PI * 2;
    this.kVel.x += Math.cos(ta) * imp;
    this.kVel.z += Math.sin(ta) * imp;
    this.kVel.y += imp * 0.55;
    this.kTiltVel.x += (Math.random() - 0.5) * 3;
    this.kTiltVel.y += (Math.random() - 0.5) * 3;
  }

  popBox(): void {
    this.boxGroup.visible = true;
    this.boxScale = 0;
    this.boxFlip = 0;
    this.boxBornAt = this._lastT;
    this.flash = 1;
    this.excitement = 1;
    this.shimmer = 1;
    this.spawnFroth(0, 0, 20, true);
    this.ripples.push({ x: 0, z: 0, r: 1, v: 7, amp: 0.8, alpha: 1 });
  }

  resetKernel(): void {
    this.boxGroup.visible = false;
    this.boxScale = 0;
    this.boxFlip = 0;
    this.kOff.set(0, 0, 0);
    this.kVel.set(0, 0, 0);
    this.kTilt.set(0, 0);
    this.kTiltVel.set(0, 0);
    this.countdownProgress = null;
  }

  setSilenceProgress(p: number | null): void {
    this.countdownProgress = p;
  }

  /** kernelR in CSS pixels */
  draw(tMs: number, state: AppState, kernelRCss: number): void {
    const dt = Math.min(0.05, this._lastT ? (tMs - this._lastT) / 1000 : 0.016);
    this._lastT = tMs;
    const t = tMs / 1000;
    const th = this.theme;
    const kr = kernelRCss * this.worldPerPx;
    this.krWorld = kr;

    this.excitement = Math.max(0, this.excitement - dt * 0.25);
    this.shimmer = Math.max(0, this.shimmer - dt * 0.22);
    this.audioLevel += (this.targetLevel - this.audioLevel) * Math.min(1, dt * 8);
    if (Math.random() < dt * (2 + this.excitement * 22)) this.spawnFroth(0, 0, 1, false);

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

    // froth grows and bursts
    for (let i = this.froth.length - 1; i >= 0; i--) {
      const b = this.froth[i];
      b.r = Math.min(b.maxR, b.r + dt * 0.55);
      b.life -= dt * (b.amp > 1.2 ? 0.8 : 0.4);
      if (b.life <= 0) this.froth.splice(i, 1);
    }

    if (this.isolated) {
      // isolation viewer: static oil, just the model + orbiting camera
      this.kernelGroup.rotation.y += dt * 0.5;
      this.kernelGroup.position.set(0, this.oilY(0, 0, t) + kr * 0.68, 0);
      this.kernelGroup.scale.set(kr * 0.62, kr * 1.4, kr * 0.62);
      if (this.isolated === 'box') {
        const s = kr * 0.85;
        this.boxGroup.scale.set(s, s, s);
        this.boxGroup.position.y = this.oilY(0, 0, t) + 0.05;
        this.boxGroup.rotation.y += dt * 0.35;
        this.puffsGroup.rotation.y += dt * 0.5;
      }
      if (!this.orbitStatic) this.az += dt * 0.25;
      const d = 8.5;
      const ce = Math.cos(this.el);
      this.camera.position.set(Math.sin(this.az) * ce * d, Math.sin(this.el) * d + 0.8, Math.cos(this.az) * ce * d);
      this.camera.lookAt(0, 0.8, 0);
      this.renderer.render(this.scene, this.camera);
      this.ok = true;
      return;
    }

    // kernel: upright oblong (taller than wide), slow rotation + idle bob,
    // spring-physics toss on pops (random direction, falls off, stays on the visible oil)
    this.kernelGroup.visible = state !== 'victory';
    this.kernelGroup.rotation.y += dt * 0.5;
    const bob = state === 'idle' ? Math.sin(t * 2.1) * 0.06 : 0;
    const tremble = state === 'listening' ? (Math.random() - 0.5) * 0.03 : 0;
    // tiny audio-level jitter while listening (the big tosses come from pops)
    if (state === 'listening' && this.audioLevel > 0.02) {
      this.kVel.x += (Math.random() - 0.5) * this.audioLevel * 2.5 * dt;
      this.kVel.z += (Math.random() - 0.5) * this.audioLevel * 2.5 * dt;
    }
    // spring-damper toward center — soft, so the kernel visibly jumps around
    const ks = 18;
    const kc = 3.2;
    this.kVel.x += (-this.kOff.x * ks - this.kVel.x * kc) * dt;
    this.kVel.y += (-this.kOff.y * ks - this.kVel.y * kc) * dt;
    this.kVel.z += (-this.kOff.z * ks - this.kVel.z * kc) * dt;
    this.kOff.x += this.kVel.x * dt;
    this.kOff.y += this.kVel.y * dt;
    this.kOff.z += this.kVel.z * dt;
    this.kTiltVel.x += (-this.kTilt.x * ks - this.kTiltVel.x * kc) * dt;
    this.kTiltVel.y += (-this.kTilt.y * ks - this.kTiltVel.y * kc) * dt;
    this.kTilt.x += this.kTiltVel.x * dt;
    this.kTilt.y += this.kTiltVel.y * dt;
    // clamp the toss to the visible oil
    const maxOff = Math.min(this.visHalfW, this.visHalfH) * 0.55;
    const offLen = Math.hypot(this.kOff.x, this.kOff.z);
    if (offLen > maxOff) {
      this.kOff.x *= maxOff / offLen;
      this.kOff.z *= maxOff / offLen;
    }
    this.kernelGroup.position.set(
      this.kOff.x + tremble,
      this.oilY(this.kOff.x, this.kOff.z, t) + kr * 0.68 + bob + this.kOff.y * 0.4,
      this.kOff.z + tremble,
    );
    this.kernelGroup.scale.set(kr * 0.62, kr * 1.4, kr * 0.62);
    this.kernelGroup.rotation.x = this.kTilt.x;
    this.kernelGroup.rotation.z = tremble + this.kTilt.y;

    // victory box: cartwheel on pop-in, then floats like a game pick-up
    // (rises/falls, spins, tilts) — stays until next tap
    if (state === 'victory') {
      if (this.boxScale < 1) this.boxScale = Math.min(1, this.boxScale + dt * 2.2);
      const c1 = 1.70158;
      const e = 1 + (c1 + 1) * Math.pow(this.boxScale - 1, 3) + c1 * Math.pow(this.boxScale - 1, 2);
      const s = Math.max(0.01, e) * kr * 0.85;
      this.boxGroup.scale.set(s, s, s);
      const since = (tMs - this.boxBornAt) / 1000;
      if (this.boxFlip < 1) this.boxFlip = Math.min(1, since / 1.1);
      const flipE = 1 - Math.pow(1 - this.boxFlip, 3); // easeOutCubic
      const cartwheel = (1 - flipE) * Math.PI * 2; // one full flip while rising
      this.boxGroup.position.y = this.oilY(0, 0, t) + 0.05 + (1 - flipE) * 0.9 + 0.28 * Math.sin(t * 1.15);
      this.boxGroup.rotation.x = cartwheel + 0.1 * Math.sin(t * 1.25);
      this.boxGroup.rotation.z = 0.09 * Math.sin(t * 1.6 + 0.8);
      this.boxGroup.rotation.y += dt * 0.6;
      this.puffsGroup.rotation.y += dt * 0.5; // same direction as the box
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
      l.intensity = 0.05 + Math.max(this.shimmer, this.audioLevel * 2) * 1.6;
    }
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
