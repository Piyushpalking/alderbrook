import * as THREE from 'three';

export interface PbrTexSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

export class MaterialLibrary {
  readonly asphalt: THREE.MeshStandardMaterial;
  readonly sidewalk: THREE.MeshStandardMaterial;
  readonly grass: THREE.MeshStandardMaterial;
  readonly dirt: THREE.MeshStandardMaterial;
  readonly brick: THREE.MeshStandardMaterial;
  readonly woodPlank: THREE.MeshStandardMaterial;
  readonly roofShingle: THREE.MeshStandardMaterial;
  readonly windowGlass: THREE.MeshStandardMaterial;
  readonly windowNight: THREE.MeshStandardMaterial;
  readonly metalDark: THREE.MeshStandardMaterial;
  readonly lampGlow: THREE.MeshStandardMaterial;
  readonly foliage: THREE.MeshStandardMaterial;
  readonly pine: THREE.MeshStandardMaterial;
  readonly bark: THREE.MeshStandardMaterial;
  readonly curb: THREE.MeshStandardMaterial;
  readonly whitePaint: THREE.MeshStandardMaterial;
  readonly yellowPaint: THREE.MeshStandardMaterial;
  private signCache = new Map<string, THREE.CanvasTexture>();
  private wallCache = new Map<string, THREE.MeshStandardMaterial>();
  private bumpGrass: THREE.CanvasTexture;
  private bumpWall: THREE.CanvasTexture;
  private bumpBrick: THREE.CanvasTexture;

  constructor() {
    const asphaltSet = this.createAsphalt(512);
    this.asphalt = new THREE.MeshStandardMaterial({
      map: asphaltSet.map,
      bumpMap: asphaltSet.bumpMap,
      bumpScale: 0.04,
      roughnessMap: asphaltSet.roughnessMap,
      roughness: 0.88,
      metalness: 0.05,
    });

    const swSet = this.createSidewalk(256);
    this.sidewalk = new THREE.MeshStandardMaterial({
      map: swSet.map,
      bumpMap: swSet.bumpMap,
      bumpScale: 0.03,
      roughness: 0.9,
      metalness: 0.02,
    });

    const grassSet = this.createGrass(512);
    this.bumpGrass = grassSet.bumpMap;
    this.grass = new THREE.MeshStandardMaterial({
      map: grassSet.map,
      bumpMap: grassSet.bumpMap,
      bumpScale: 0.08,
      roughness: 0.96,
      metalness: 0.0,
    });

    this.dirt = new THREE.MeshStandardMaterial({
      color: '#7f6950',
      bumpMap: this.bumpGrass,
      bumpScale: 0.07,
      roughness: 0.98,
    });

    const brickSet = this.createBrick(256);
    this.bumpBrick = brickSet.bumpMap;
    this.brick = new THREE.MeshStandardMaterial({
      map: brickSet.map,
      bumpMap: brickSet.bumpMap,
      bumpScale: 0.06,
      roughness: 0.86,
      metalness: 0.02,
    });

    const wallSet = this.createStucco(256);
    this.bumpWall = wallSet.bumpMap;

    const woodSet = this.createWood(256);
    this.woodPlank = new THREE.MeshStandardMaterial({
      map: woodSet.map,
      bumpMap: woodSet.bumpMap,
      bumpScale: 0.04,
      roughness: 0.72,
      metalness: 0.04,
    });

    const roofSet = this.createShingles(256);
    this.roofShingle = new THREE.MeshStandardMaterial({
      map: roofSet.map,
      bumpMap: roofSet.bumpMap,
      bumpScale: 0.07,
      roughness: 0.84,
      metalness: 0.06,
    });

    this.windowGlass = new THREE.MeshStandardMaterial({
      color: '#2c4154',
      roughness: 0.12,
      metalness: 0.85,
      emissive: '#f4c57a',
      emissiveIntensity: 0.0,
    });

    this.windowNight = new THREE.MeshStandardMaterial({
      color: '#ffd38a',
      emissive: '#ffbe66',
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.2,
    });

    this.metalDark = new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.42, metalness: 0.78 });
    this.lampGlow = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffcf7d', emissiveIntensity: 0.15, roughness: 0.2 });
    this.foliage = new THREE.MeshStandardMaterial({ color: '#456b38', roughness: 0.92, metalness: 0.0 });
    this.pine = new THREE.MeshStandardMaterial({ color: '#2c4d36', roughness: 0.93, metalness: 0.0 });
    this.bark = new THREE.MeshStandardMaterial({ color: '#4e3b2b', roughness: 0.96, metalness: 0.0 });
    this.curb = new THREE.MeshStandardMaterial({ color: '#9ea3a8', roughness: 0.88 });
    this.whitePaint = new THREE.MeshStandardMaterial({ color: '#ece9e1', roughness: 0.72 });
    this.yellowPaint = new THREE.MeshStandardMaterial({ color: '#e2b545', roughness: 0.65 });
  }

  getWallMaterial(hex: string, texturedBrick = false): THREE.MeshStandardMaterial {
    const key = `${hex}_${texturedBrick ? 'b' : 's'}`;
    let mat = this.wallCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        bumpMap: texturedBrick ? this.bumpBrick : this.bumpWall,
        bumpScale: texturedBrick ? 0.055 : 0.025,
        roughness: texturedBrick ? 0.85 : 0.82,
        metalness: 0.02,
      });
      this.wallCache.set(key, mat);
    }
    return mat;
  }

  getSignTexture(text: string, bg = '#1e2730', fg = '#f6efe2'): THREE.CanvasTexture {
    const key = `${text}|${bg}|${fg}`;
    let tex = this.signCache.get(key);
    if (!tex) {
      const [c, ctx] = makeCanvas(512, 128);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, 496, 112);
      ctx.fillStyle = fg;
      ctx.font = 'bold 46px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 66);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.signCache.set(key, tex);
    }
    return tex;
  }

  setWetness(wet: number, nightFactor: number): void {
    // Rain gives roads and sidewalks realistic wet specular sheen
    this.asphalt.roughness = THREE.MathUtils.lerp(0.88, 0.24, wet);
    this.asphalt.metalness = THREE.MathUtils.lerp(0.05, 0.22, wet);
    this.sidewalk.roughness = THREE.MathUtils.lerp(0.9, 0.34, wet);
    // Dusk/night turns on warm interior windows & street lamps
    this.windowGlass.emissiveIntensity = nightFactor * 0.85;
    this.lampGlow.emissiveIntensity = THREE.MathUtils.lerp(0.1, 2.2, nightFactor);
  }

  private createAsphalt(size: number): PbrTexSet {
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const [r, rctx] = makeCanvas(size, size);
    ctx.fillStyle = '#31353a';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 6500; i += 1) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const v = 38 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      ctx.fillRect(x, y, 2, 2);
      const bv = 90 + Math.floor(Math.random() * 80);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }
    // Subtle dark tire wear strips
    const g = ctx.createLinearGradient(0, 0, size, 0);
    g.addColorStop(0.22, 'rgba(15,17,20,0.0)');
    g.addColorStop(0.32, 'rgba(15,17,20,0.22)');
    g.addColorStop(0.68, 'rgba(15,17,20,0.22)');
    g.addColorStop(0.78, 'rgba(15,17,20,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return {
      map: configureTex(c, 1, 1, true),
      bumpMap: configureTex(b, 1, 1, false),
      roughnessMap: configureTex(r, 1, 1, false),
    };
  }

  private createSidewalk(size: number): PbrTexSet {
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    ctx.fillStyle = '#adb0b3';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#b0b0b0';
    bctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i += 1) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const v = 152 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${v},${v},${v - 2})`;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.strokeStyle = 'rgba(72,74,78,0.55)';
    bctx.strokeStyle = '#303030';
    ctx.lineWidth = 3;
    bctx.lineWidth = 4;
    for (let g = 0; g <= size; g += size / 4) {
      ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(size, g); ctx.stroke();
      bctx.beginPath(); bctx.moveTo(g, 0); bctx.lineTo(g, size); bctx.stroke();
      bctx.beginPath(); bctx.moveTo(0, g); bctx.lineTo(size, g); bctx.stroke();
    }
    return { map: configureTex(c, 1, 1, true), bumpMap: configureTex(b, 1, 1, false) };
  }

  private createGrass(size: number): PbrTexSet {
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    ctx.fillStyle = '#4e6f3b';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#7f7f7f';
    bctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 9000; i += 1) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const h = 4 + Math.random() * 8;
      const g = 88 + Math.floor(Math.random() * 52);
      const r = 52 + Math.floor(Math.random() * 44);
      const bl = 36 + Math.floor(Math.random() * 26);
      ctx.fillStyle = `rgb(${r},${g},${bl})`;
      ctx.fillRect(x, y, 2, h);
      const bv = 80 + Math.floor(Math.random() * 90);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 4);
    }
    return { map: configureTex(c, 36, 36, true), bumpMap: configureTex(b, 36, 36, false) };
  }

  private createBrick(size: number): PbrTexSet {
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    ctx.fillStyle = '#cfc6b8';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#383838';
    bctx.fillRect(0, 0, size, size);
    const rows = 8;
    const cols = 4;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r += 1) {
      const offset = r % 2 === 0 ? 0 : cw / 2;
      for (let col = -1; col <= cols; col += 1) {
        const shade = 0.86 + Math.random() * 0.24;
        const rr = Math.floor(156 * shade);
        const gg = Math.floor(86 * shade);
        const bb = Math.floor(66 * shade);
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(col * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
        bctx.fillStyle = '#cfcfcf';
        bctx.fillRect(col * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
      }
    }
    return { map: configureTex(c, 2, 2, true), bumpMap: configureTex(b, 2, 2, false) };
  }

  private createStucco(size: number): PbrTexSet {
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4200; i += 1) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const v = 100 + Math.floor(Math.random() * 64);
      bctx.fillStyle = `rgb(${v},${v},${v})`;
      bctx.fillRect(x, y, 3, 2);
    }
    return { map: configureTex(c, 2, 2, true), bumpMap: configureTex(b, 2, 2, false) };
  }

  private createWood(size: number): PbrTexSet {
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    const planks = 8;
    const ph = size / planks;
    for (let i = 0; i < planks; i += 1) {
      const s = 0.88 + Math.random() * 0.22;
      ctx.fillStyle = `rgb(${Math.floor(138 * s)},${Math.floor(96 * s)},${Math.floor(62 * s)})`;
      ctx.fillRect(0, i * ph, size, ph - 2);
      ctx.fillStyle = 'rgba(40,22,10,0.45)';
      ctx.fillRect(0, (i + 1) * ph - 2, size, 2);
      bctx.fillStyle = '#c4c4c4';
      bctx.fillRect(0, i * ph, size, ph - 2);
      bctx.fillStyle = '#252525';
      bctx.fillRect(0, (i + 1) * ph - 2, size, 2);
    }
    return { map: configureTex(c, 2, 2, true), bumpMap: configureTex(b, 2, 2, false) };
  }

  private createShingles(size: number): PbrTexSet {
    const [c, ctx] = makeCanvas(size, size);
    const [b, bctx] = makeCanvas(size, size);
    ctx.fillStyle = '#484542';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#606060';
    bctx.fillRect(0, 0, size, size);
    const rows = 10;
    const rh = size / rows;
    for (let r = 0; r < rows; r += 1) {
      const off = r % 2 === 0 ? 0 : 16;
      for (let x = -16; x < size; x += 32) {
        const s = 0.85 + Math.random() * 0.28;
        const v = Math.floor(78 * s);
        ctx.fillStyle = `rgb(${v},${v - 2},${v - 4})`;
        ctx.fillRect(x + off + 1, r * rh + 1, 30, rh - 2);
        bctx.fillStyle = '#bcbcbc';
        bctx.fillRect(x + off + 1, r * rh + 1, 30, rh - 3);
      }
    }
    return { map: configureTex(c, 3, 2, true), bumpMap: configureTex(b, 3, 2, false) };
  }
}
