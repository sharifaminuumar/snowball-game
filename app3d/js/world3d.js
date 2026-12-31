// The 3D world: the snowy street, the fighters made in Blender, snowballs, weather,
// finishers and the camera. The fight itself still runs in fight.js on a flat 2D plane;
// this file only shows it. 2D game units are centimetres: x 0..1280, height above GROUND.
import * as THREE from 'three';
import { GLTFLoader } from './three/GLTFLoader.js';
import { mergeGeometries } from './three/BufferGeometryUtils.js';
import { Body, Rig, buildFighter, stillPose } from './fighters3d.js';

const SG = window.SG;
const { W, GROUND } = SG;
const gx = (x) => (x - W / 2) / 100;
const FOV = 38;
const SIGNS = ['Gye Nyame Provisions', 'Blessed Hands Barbering', 'Auntie Esi Waakye', 'Fast Fingers Phone Repairs', 'Sweet Mother Bakery', 'Chale Cool Spot'];
const SIGN_COLORS = ['#fff4d6', '#ffffff', '#fff0f0', '#eafff4', '#fff8e1', '#e9f3ff'];
const INK = ['#8a1f22', '#c0312b', '#1f6b45', '#2f2a7a', '#9b4a12', '#1d4f8f'];

const SRGB = Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * new THREE.Color(i / 255, 0, 0).convertLinearToSRGB().r));

// ---------- Loading ----------
export async function loadModels(onProgress) {
  const loader = new GLTFLoader();
  const files = ['fighters', 'street', 'props'];
  const done = {};
  const prog = {};
  const out = {};
  await Promise.all(files.map((f) => new Promise((res, rej) => {
    loader.load(`models/${f}.glb`, (g) => {
      out[f] = g.scene;
      done[f] = 1;
      res();
    }, (e) => {
      prog[f] = e.total ? e.loaded / e.total : 0;
      onProgress && onProgress(files.reduce((a, k) => a + (done[k] || prog[k] || 0), 0) / files.length);
    }, rej);
  })));
  return out;
}

// A three-step light ramp gives the street its cel-shaded, painted look.
function toonRamp() {
  const d = new Uint8Array([105, 105, 105, 255, 178, 178, 178, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// Ink outline drawn as a slightly larger, inside-out copy of each part.
function outlineMat(width) {
  return new THREE.ShaderMaterial({
    uniforms: { uW: { value: width }, uColor: { value: new THREE.Color('#1b1730') }, uAlpha: { value: 1 } },
    vertexShader: `uniform float uW; void main(){ vec4 p = modelViewMatrix * vec4(position,1.0); vec3 n = normalize(normalMatrix * normal); p.xyz += n * uW * clamp(-p.z * 0.12, 0.6, 2.2); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; void main(){ gl_FragColor = vec4(uColor, uAlpha); }`,
    side: THREE.BackSide,
  });
}

// Give a street part its flat colour as vertex colours, so the parts can be merged.
function bakeColors(geo, color, emissive) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  const col = emissive && emissive.getHex() ? color.clone().lerp(new THREE.Color(1, 1, 1), 0).add(emissive.clone().multiplyScalar(0.6)) : color;
  for (let i = 0; i < n; i++) {
    c[i * 3] = col.r;
    c[i * 3 + 1] = col.g;
    c[i * 3 + 2] = col.b;
  }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
// ---------- Finishers in 3D ----------
class Finisher {
  constructor(world, f) {
    this.world = world;
    this.f = f;
    this.g = new THREE.Group();
    world.scene.add(this.g);
    const snow = world.snowMat, ol = world.propOutline;
    const ball = (r) => {
      const m = new THREE.Mesh(world.ballGeo, snow);
      m.scale.setScalar(r);
      m.castShadow = true;
      if (world.quality >= 1) m.add(new THREE.Mesh(world.ballGeo, ol));
      this.g.add(m);
      return m;
    };
    this.ball = ball;
    const accent = new THREE.Color(f.tgt.c.accent);
    const type = f.type;
    if (type === 'snowman') {
      this.b0 = ball(0.3);
      this.b1 = ball(0.62);
      this.b2 = ball(0.44);
      const coal = new THREE.MeshToonMaterial({ color: '#26262f', gradientMap: world.ramp });
      const twig = new THREE.MeshToonMaterial({ color: '#5a3a22', gradientMap: world.ramp });
      const add = (geo, mat, parent, pos, rot) => {
        const o = new THREE.Mesh(geo, mat);
        o.position.copy(pos);
        if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
        parent.add(o);
        return o;
      };
      // Twig arms on the middle ball, coal buttons, a face and the loser's scarf.
      const stick = new THREE.CylinderGeometry(0.035, 0.025, 1.2, 6);
      this.armL = add(stick, twig, this.b1, new THREE.Vector3(-1.25, 0.45, 0), [0, 0, 0.95]);
      this.armR = add(stick, twig, this.b1, new THREE.Vector3(1.25, 0.45, 0), [0, 0, -0.95]);
      this.armL.scale.setScalar(1 / 0.62);
      this.armR.scale.setScalar(1 / 0.62);
      for (const yy of [0.35, 0, -0.35]) add(new THREE.SphereGeometry(0.09, 10, 8), coal, this.b1, new THREE.Vector3(0.1, yy, 0.98));
      const face = this.b2;
      for (const s of [-1, 1]) {
        add(new THREE.SphereGeometry(0.11, 10, 8), coal, face, new THREE.Vector3(s * 0.32, 0.2, 0.9));
        add(new THREE.BoxGeometry(0.34, 0.07, 0.05), coal, face, new THREE.Vector3(s * 0.34, 0.45, 0.88), [0, 0, s * -0.35]);
      }
      const nose = add(new THREE.ConeGeometry(0.11, 0.7, 10), new THREE.MeshToonMaterial({ color: '#ff8a3d', gradientMap: world.ramp }), face, new THREE.Vector3(0, -0.02, 1.2), [Math.PI / 2, 0, 0]);
      nose.scale.setScalar(1);
      this.scarf = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 8, 24), new THREE.MeshToonMaterial({ color: accent, gradientMap: world.ramp }));
      this.scarf.rotation.x = Math.PI / 2;
      this.g.add(this.scarf);
    } else {
      this.cluster = [];
      const n = type === 'drop' ? 5 : 7;
      for (let i = 0; i < n; i++) this.cluster.push(ball(0.5));
      this.drift = world.drift.clone();
      this.drift.traverse((o) => {
        if (o.isMesh) {
          o.material = snow;
          o.castShadow = o.receiveShadow = true;
        }
      });
      this.g.add(this.drift);
      // The loser's mitten waving out of the top.
      const mit = new THREE.MeshToonMaterial({ color: accent, gradientMap: world.ramp });
      this.mitten = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.5, 10), mit);
      arm.position.y = 0.25;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), mit);
      hand.position.y = 0.55;
      hand.scale.set(1, 1.15, 0.8);
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mit);
      thumb.position.set(-0.11, 0.55, 0);
      this.mitten.add(arm, hand, thumb);
      if (world.quality >= 1) for (const o of [arm, hand, thumb]) o.add(new THREE.Mesh(o.geometry, ol));
      this.g.add(this.mitten);
    }
  }
  update(m) {
    const f = this.f, t = f.t, att = f.att, tgt = f.tgt;
    const lx = gx(tgt.x), ax = gx(att.x), dir = Math.sign(tgt.x - att.x) || att.facing;
    if (f.type === 'snowman') {
      const R0 = 0.92, R1 = 0.62, R2 = 0.44;
      if (t < 0.9) {
        const u = SG.ease.outCubic(t / 0.9);
        const r = SG.lerp(0.26, R0, u), x = SG.lerp(ax + dir * 0.5, lx, u);
        this.b0.scale.setScalar(r);
        this.b0.position.set(x, r, 0);
        this.b0.rotation.z = -x / r * dir;
      } else {
        const sq = t < 1.05 ? 1 + Math.sin(((t - 0.9) / 0.15) * Math.PI) * 0.08 : 1;
        this.b0.scale.set(R0 * sq, R0 / sq, R0 * sq);
        this.b0.position.set(lx, R0 / sq, 0);
      }
      const drop = (start, rest) => {
        const u = SG.clamp((t - start) / 0.28, 0, 1);
        const bounce = u >= 1 ? Math.max(0, Math.sin((t - start - 0.28) * 18) * 0.1 * Math.exp(-(t - start - 0.28) * 8)) : 0;
        return SG.lerp(rest + 5.2, rest, u * u) + bounce;
      };
      const midRest = 2 * R0 + R1 - 0.2, headRest = midRest + R1 + R2 - 0.16;
      this.b1.visible = t > 1.0;
      this.b2.visible = t > 1.3;
      this.scarf.visible = t > 1.3;
      this.armL.visible = this.armR.visible = t > 1.3;
      const my = drop(1.0, midRest), hy = drop(1.3, headRest);
      this.b1.position.set(lx, my, 0);
      // Face the camera, wherever it has swung to.
      this.b1.rotation.y = this.world.cam.yaw;
      this.b2.position.set(lx, hy, 0);
      this.b2.rotation.y = this.world.cam.yaw;
      this.armL.rotation.z = 0.95 + Math.sin(m.clock * 7) * 0.15;
      this.scarf.position.set(lx, hy - R2 + 0.08, 0);
      const fade = t > 1.6 ? 1 : 0;
      this.b2.children.forEach((c, i) => (c.visible = i === 0 || fade > 0));
      return;
    }
    const thudAt = f.type === 'drop' ? 0.75 : 0.85;
    if (!f.thud) {
      this.drift.visible = this.mitten.visible = false;
      if (f.type === 'drop') {
        const u = SG.clamp((t - 0.3) / 0.45, 0, 1);
        const yy = SG.lerp(7.5, 1.2, u * u);
        const offs = [[-0.7, 0.1, 0.7], [0, -0.18, 0.92], [0.72, 0.08, 0.74], [-0.2, 0.3, 0.7], [0.4, 0.3, 0.64]];
        this.cluster.forEach((b, i) => {
          b.visible = t > 0.3;
          b.scale.setScalar(offs[i][2]);
          b.position.set(lx + offs[i][0], yy + offs[i][1], (i - 2) * 0.15);
        });
      } else {
        const u = SG.clamp(t / 0.85, 0, 1);
        const x0 = ax + dir * 0.5, xf = SG.lerp(x0, lx + dir * 0.2, u);
        const n = this.cluster.length;
        this.cluster.forEach((b, j) => {
          const q = j / (n - 1);
          const r = (0.18 + 0.92 * q * q) * (0.4 + 0.6 * u);
          const x = SG.lerp(x0, xf, q);
          b.visible = true;
          b.scale.setScalar(r);
          b.position.set(x, r * 0.85 + (q > 0.8 ? Math.sin(m.clock * 20 + j) * 0.04 : 0), 0);
          b.rotation.z = -x / Math.max(0.1, r) * dir;
        });
      }
      return;
    }
    this.cluster.forEach((b) => (b.visible = false));
    const tt = t - thudAt;
    const g = SG.ease.outBack(SG.clamp(tt / 0.3, 0, 1));
    this.drift.visible = true;
    const dx = lx + dir * 0.45;
    this.drift.position.set(dx, 0, 0);
    this.drift.scale.set(1.05 * (0.8 + 0.2 * g), 1.75 * g, 0.95 * (0.8 + 0.2 * g));
    this.mitten.visible = tt > 0.4;
    const mg = SG.clamp((tt - 0.4) / 0.2, 0, 1);
    this.mitten.position.set(dx - dir * 0.1, 1.75 * 1.15 - 0.3, 0.1);
    this.mitten.scale.setScalar(mg);
    this.mitten.rotation.z = Math.sin(m.clock * 9) * 0.45 - 0.2;
  }
  dispose() {
    this.world.scene.remove(this.g);
  }
}

// ---------- The world ----------
export class World {
  constructor(renderer, models, quality) {
    this.renderer = renderer;
    this.quality = quality;
    this.scene = new THREE.Scene();
    this.ramp = toonRamp();
    this.inkColor = new THREE.Color('#1b1730');
    const sc = this.scene;
    this.fogClear = new THREE.Color('#b68cb4');
    this.fogStorm = new THREE.Color('#e4ecfa');
    sc.fog = new THREE.FogExp2(this.fogClear.clone(), 0.012);
    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 200);
    this.cam = { x: 0, y: 1.4, d: 13, yaw: 0, pitch: 0.08 };
    // Shared things
    this.ballGeo = new THREE.IcosahedronGeometry(1, 3);
    this.snowMat = new THREE.MeshToonMaterial({ color: '#f6f9ff', gradientMap: this.ramp });
    this.propOutline = outlineMat(0.012);
    this.iceGeo = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1);
    this.iceGeo.translate(0, 0, 0);
    this.iceMat = new THREE.MeshPhongMaterial({ color: '#bfe8ff', emissive: '#2e6a9a', specular: '#ffffff', shininess: 140, transparent: true, opacity: 0.55, depthWrite: false });
    this.blobGeo = new THREE.CircleGeometry(0.5, 24);
    this.blobMat = new THREE.MeshBasicMaterial({ map: this.glowTex('#2b2450'), transparent: true, depthWrite: false });
    this.lights();
    this.sky();
    this.street(models.street);
    this.drift = models.props.getObjectByName('prop_drift');
    this.drift.position.set(0, 0, 0);
    this.templates = {};
    for (const id of SG.CHAR_ORDER) this.templates[id] = buildFighter(models.fighters, id);
    this.scene.environment = this.surroundings();
    this.snow();
    this.projPool = [];
    this.pupMeshes = [];
    this.bodies = [];
    this.match = null;
    this.finisher = null;
    this.trail = this.makeTrail();
  }
  lights() {
    const sc = this.scene;
    sc.add(new THREE.HemisphereLight('#c7b9ff', '#f3e6ef', 1.25));
    const key = new THREE.DirectionalLight('#ffe0c0', 2.1);
    key.position.set(-5, 9, 11);
    key.castShadow = this.quality >= 1;
    key.shadow.mapSize.set(this.quality >= 2 ? 2048 : 1024, this.quality >= 2 ? 1024 : 512);
    const c = key.shadow.camera;
    c.left = -9; c.right = 9; c.top = 6; c.bottom = -2; c.near = 1; c.far = 40;
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.02;
    sc.add(key, key.target);
    this.key = key;
    // Warm dusk light from behind, outlining the fighters.
    const rim = new THREE.DirectionalLight('#ff9a6a', 1.5);
    rim.position.set(3, 5, -12);
    sc.add(rim);
    this.lamps = [];
    for (const x of [-4.4, 4.2]) {
      const l = new THREE.PointLight('#ffc27a', 9, 9, 1.6);
      l.position.set(x + 0.85, 3.8, -3.4);
      sc.add(l);
      this.lamps.push(l);
    }
  }
  // What the fighters' skin, cloth and metal reflect: a dim violet dusk with the low sun
  // behind the street, a soft warm light by the camera and pale snow underfoot.
  surroundings() {
    const sc = new THREE.Scene();
    const panel = (color, power, w, h, x, y, z) => {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
      o.position.set(x, y, z);
      o.lookAt(0, 0, 0);
      sc.add(o);
    };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 12), new THREE.MeshBasicMaterial({ color: '#4a4370', side: THREE.BackSide }));
    sc.add(dome);
    panel('#cfd6f2', 0.55, 40, 40, 0, -8, 0.01);
    panel('#ff8a4a', 5, 16, 5, 3, 2, -15);
    panel('#ffe2c4', 3.2, 8, 8, -9, 8, 10);
    panel('#8fb0ff', 2, 5, 10, 14, 4, 5);
    const pm = new THREE.PMREMGenerator(this.renderer);
    const tex = pm.fromScene(sc, 0.03).texture;
    pm.dispose();
    sc.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    return tex;
  }
  sky() {
    const g = new THREE.SphereGeometry(120, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uStorm: { value: 0 }, uTime: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uStorm; uniform float uTime; varying vec3 vP;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
        void main(){
          vec3 d = normalize(vP);
          float h = d.y;
          vec3 top = vec3(0.13,0.09,0.32), mid = vec3(0.55,0.32,0.58), low = vec3(1.0,0.68,0.47);
          vec3 c = mix(low, mid, smoothstep(-0.02, 0.18, h));
          c = mix(c, top, smoothstep(0.16, 0.6, h));
          // the low harmattan sun behind the street
          vec3 sd = normalize(vec3(0.08, 0.06, -1.0));
          float s = max(dot(d, sd), 0.0);
          c += vec3(1.0,0.62,0.35) * pow(s, 60.0) * 0.8 + vec3(1.0,0.85,0.6) * smoothstep(0.9993, 0.9996, s);
          // stars
          vec3 q = floor(d * 260.0);
          float st = step(0.9965, hash(q)) * smoothstep(0.15, 0.5, h) * (0.6 + 0.4 * sin(uTime * 2.0 + hash(q) * 30.0));
          c += vec3(st);
          c = mix(c, vec3(0.86,0.9,0.98), uStorm * 0.75);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.skyMat = m;
    this.scene.add(new THREE.Mesh(g, m));
  }
  street(src) {
    src.updateMatrixWorld(true);
    const solid = [], glow = [];
    const signs = [];
    src.traverse((o) => {
      if (!o.isMesh) return;
      if (/^sign_\d+$/.test(o.name)) {
        signs.push(o);
        return;
      }
      const m = o.material;
      const g = bakeColors(o.geometry, m.color, null);
      g.applyMatrix4(o.matrixWorld);
      if (m.emissive && m.emissive.getHex() > 0) {
        const e = bakeColors(o.geometry, m.emissive.clone().multiplyScalar(1.1), null);
        e.applyMatrix4(o.matrixWorld);
        glow.push(e);
      } else solid.push(g);
    });
    const groundish = [];
    const rest = [];
    for (const g of solid) {
      g.computeBoundingBox();
      (g.boundingBox.max.y < 0.2 ? groundish : rest).push(g);
    }
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: this.ramp });
    const ground = new THREE.Mesh(mergeGeometries(groundish, false), mat);
    ground.receiveShadow = true;
    const props = new THREE.Mesh(mergeGeometries(rest, false), mat);
    props.receiveShadow = true;
    const lit = new THREE.Mesh(mergeGeometries(glow, false), new THREE.MeshBasicMaterial({ vertexColors: true }));
    // Snow stretching out towards the camera, past the end of the modelled street.
    const near = new THREE.Mesh(new THREE.PlaneGeometry(120, 60), new THREE.MeshToonMaterial({ color: '#eef3ff', gradientMap: this.ramp }));
    near.rotation.x = -Math.PI / 2;
    near.position.set(0, -0.09, 20);
    near.receiveShadow = true;
    this.scene.add(ground, props, lit, near);
    // Painted sign boards with each kiosk's name.
    for (const s of signs) {
      const i = +s.name.split('_')[1];
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 128;
      const x = cv.getContext('2d');
      x.scale(1, 128 / 96);
      x.fillStyle = SIGN_COLORS[i % SIGN_COLORS.length];
      x.fillRect(0, 0, 512, 96);
      x.strokeStyle = INK[i % INK.length];
      x.lineWidth = 8;
      x.strokeRect(6, 6, 500, 84);
      x.fillStyle = INK[i % INK.length];
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      let size = 52;
      x.font = `${size}px "Lilita One", system-ui, sans-serif`;
      while (x.measureText(SIGNS[i]).width > 470 && size > 20) x.font = `${--size}px "Lilita One", system-ui, sans-serif`;
      x.fillText(SIGNS[i], 256, 50);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const mesh = new THREE.Mesh(s.geometry.clone(), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      this.scene.add(mesh);
      this.fixSignUV(mesh, s);
    }
    // Halos round the street lamps.
    const halo = new THREE.SpriteMaterial({ map: this.glowTex('#ffd08a'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false });
    for (const x of [-12.5, -4.4, 4.2, 12.4]) {
      const sp = new THREE.Sprite(halo);
      sp.position.set(x + 0.85, 3.9, -3.4);
      sp.scale.set(2.6, 2.6, 1);
      this.scene.add(sp);
    }
    const red = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex('#ff5050'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    red.position.set(13, 16.3, -22);
    red.scale.set(2.2, 2.2, 1);
    this.scene.add(red);
    this.mastLight = red;
  }
  fixSignUV(mesh, src) {
    // Rebuild the sign's UVs from its corners so the name is never mirrored.
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const box = new THREE.Box3().setFromBufferAttribute(pos);
    const uv = g.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      const u = (pos.getX(k) - box.min.x) / Math.max(1e-6, box.max.x - box.min.x);
      // The plane stands up in Blender's Y-up export as local z or y; pick the axis that varies.
      const spanY = box.max.y - box.min.y, spanZ = box.max.z - box.min.z;
      const v = spanY > spanZ ? (pos.getY(k) - box.min.y) / spanY : 1 - (pos.getZ(k) - box.min.z) / Math.max(1e-6, spanZ);
      uv.setXY(k, u, v);
    }
    uv.needsUpdate = true;
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    mesh.geometry.applyMatrix4(src.matrixWorld);
    mesh.updateMatrix();
  }
  glowTex(color) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, color);
    g.addColorStop(0.25, color + 'aa');
    g.addColorStop(1, color + '00');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  // Falling snow: a box of flakes around the camera, moved on the GPU.
  snow() {
    const n = this.quality >= 2 ? 2600 : this.quality === 1 ? 1600 : 800;
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = Math.random() * 30 - 15;
      pos[i * 3 + 1] = Math.random() * 10;
      pos[i * 3 + 2] = Math.random() * 16 - 10;
      rnd[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
    this.snowU = { uFall: { value: 0 }, uDrift: { value: 0 }, uTime: { value: 0 }, uScale: { value: 300 }, uStorm: { value: 0 }, uCenter: { value: new THREE.Vector3() } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.snowU,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float rnd; uniform float uFall, uDrift, uTime, uScale, uStorm; uniform vec3 uCenter; varying float vA; varying float vS;
        void main(){
          vec3 p = position;
          float sp = 0.6 + rnd * 0.8;
          p.y = mod(p.y - uFall * sp, 10.0);
          p.x = mod(p.x + uDrift * sp + sin(uTime * 1.3 + rnd * 40.0) * 0.35 - uCenter.x + 15.0, 30.0) - 15.0 + uCenter.x;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float sz = (0.035 + rnd * 0.05) * (1.0 + uStorm * 0.6);
          gl_PointSize = sz * uScale / -mv.z;
          vA = smoothstep(0.0, 0.8, p.y) * (0.55 + rnd * 0.45);
          vS = uStorm;
        }`,
      fragmentShader: `varying float vA; varying float vS; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, vA * smoothstep(0.25, 0.05, r)); }`,
    });
    this.flakes = new THREE.Points(g, m);
    this.flakes.frustumCulled = false;
    this.scene.add(this.flakes);
  }
  makeTrail() {
    const n = 160;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('a', new THREE.BufferAttribute(new Float32Array(n), 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: this.snowU.uScale },
      transparent: true,
      depthWrite: false,
      vertexShader: 'attribute float a; uniform float uScale; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = (0.06 + a * 0.12) * uScale / -mv.z; vA = a; }',
      fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard; gl_FragColor = vec4(0.92,0.97,1.0, vA * 0.7); }',
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    this.scene.add(p);
    return { p, n };
  }
  // ---------- Per match ----------
  bind(m) {
    if (this.match === m) return;
    for (const b of this.bodies) b.dispose();
    this.bodies = m ? m.players.map((p) => new Body(this.templates[p.id], this, p.side, gx)) : [];
    if (this.finisher) this.finisher.dispose();
    this.finisher = null;
    this.match = m;
  }
  projMesh(i) {
    if (!this.projPool[i]) {
      const o = new THREE.Mesh(this.ballGeo, this.snowMat);
      o.castShadow = true;
      if (this.quality >= 1) o.add(new THREE.Mesh(this.ballGeo, this.propOutline));
      this.scene.add(o);
      this.projPool[i] = o;
    }
    return this.projPool[i];
  }
  pupMesh(i) {
    if (!this.pupMeshes[i]) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 8, 32), new THREE.MeshBasicMaterial({ color: '#ffd15c' }));
      g.add(ring);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex('#ffd15c'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.scale.set(1.3, 1.3, 1);
      g.add(glow);
      const mug = new THREE.Group();
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 18), new THREE.MeshToonMaterial({ color: '#e5413b', gradientMap: this.ramp }));
      const choc = new THREE.Mesh(new THREE.CircleGeometry(0.115, 18), new THREE.MeshToonMaterial({ color: '#5a3426', gradientMap: this.ramp }));
      choc.rotation.x = -Math.PI / 2;
      choc.position.y = 0.12;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 14), cup.material);
      handle.position.x = 0.14;
      mug.add(cup, choc, handle);
      const tri = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Mesh(this.ballGeo, this.snowMat);
        b.scale.setScalar(0.1);
        b.position.set(Math.cos(k * 2.1) * 0.12, Math.sin(k * 2.1) * 0.12, 0);
        tri.add(b);
      }
      g.add(mug, tri);
      g.userData = { mug, tri, ring };
      this.scene.add(g);
      this.pupMeshes[i] = g;
    }
    return this.pupMeshes[i];
  }
  update(m, dt, screen) {
    this.bind(m);
    const t = performance.now() / 1000;
    this.skyMat.uniforms.uTime.value = t;
    const storm = m ? m.storm || 0 : 0;
    this.skyMat.uniforms.uStorm.value = storm;
    this.scene.fog.color.copy(this.fogClear).lerp(this.fogStorm, storm);
    this.scene.fog.density = 0.012 + storm * 0.08;
    this.inkColor.set('#1b1730').lerp(this.fogStorm, storm * 0.45);
    this.propOutline.uniforms.uColor.value.copy(this.inkColor);
    this.mastLight.material.opacity = 0.5 + 0.5 * Math.sin(t * 3);
    for (const l of this.lamps) l.intensity = 9 * (0.92 + Math.sin(t * 7 + l.position.x) * 0.04);
    // Snow
    const wind = m ? m.wind / 100 : 0;
    this.snowU.uFall.value += dt * (0.9 + storm * 2.4);
    this.snowU.uDrift.value += dt * (wind * 0.9 + storm * 3.5 * (m ? m.stormDir || 1 : 1));
    this.snowU.uTime.value = t;
    this.snowU.uStorm.value = storm;
    this.snowU.uCenter.value.set(this.cam.x, 0, 0);
    if (!m) return;
    m.players.forEach((p, i) => this.bodies[i] && this.bodies[i].update(p, m, dt));
    // Snowballs and the trail behind them
    const tp = this.trail.p.geometry.attributes.position, ta = this.trail.p.geometry.attributes.a;
    let ti = 0;
    let i = 0;
    for (const b of m.projs) {
      const o = this.projMesh(i++);
      o.visible = true;
      const r = b.r / 100 * (b.kind === 'boulder' ? 1 : 1.35);
      o.scale.setScalar(r);
      o.position.set(gx(b.x), (GROUND - b.y) / 100, 0);
      o.rotation.z = -b.rot;
      for (let k = 0; k + 1 < b.trail.length && ti < this.trail.n; k += 2) {
        tp.setXYZ(ti, gx(b.trail[k]), (GROUND - b.trail[k + 1]) / 100, 0);
        ta.setX(ti, k / b.trail.length);
        ti++;
      }
    }
    for (; i < this.projPool.length; i++) this.projPool[i].visible = false;
    for (let k = ti; k < this.trail.n; k++) ta.setX(k, 0);
    tp.needsUpdate = ta.needsUpdate = true;
    // Power-ups
    let u = 0;
    for (const pu of m.pups) {
      const g = this.pupMesh(u++);
      g.visible = true;
      g.position.set(gx(pu.x), (GROUND - pu.y) / 100, 0.2);
      g.userData.mug.visible = pu.type === 'cocoa';
      g.userData.tri.visible = pu.type === 'triple';
      g.userData.mug.rotation.y = pu.t * 2;
      g.userData.tri.rotation.z = pu.t * 3;
      g.userData.ring.rotation.y = pu.t * 1.5;
    }
    for (; u < this.pupMeshes.length; u++) this.pupMeshes[u].visible = false;
    // Finisher
    if (m.finish && (!this.finisher || this.finisher.f !== m.finish)) {
      if (this.finisher) this.finisher.dispose();
      this.finisher = new Finisher(this, m.finish);
    }
    if (!m.finish && this.finisher) {
      this.finisher.dispose();
      this.finisher = null;
    }
    if (this.finisher) this.finisher.update(m);
  }
  // Camera: frames both fighters, moves in when they're close, swings round for finishers.
  frame(m, dt, aspect, screen) {
    const c = this.cam;
    const hfov = 2 * Math.atan(Math.tan((FOV * Math.PI) / 360) * aspect);
    let tx = 0, ty = 1.5, td = 15, tyaw = 0, tpitch = 0.09;
    if (m && (screen === 'game' || screen === 'title')) {
      const [a, b] = m.players;
      const dist = Math.abs(a.x - b.x) / 100;
      const need = dist + 3.6;
      td = SG.clamp(need / (2 * Math.tan(hfov / 2)), 5.6, 12);
      tx = (gx(a.x) + gx(b.x)) / 2;
      ty = 1.55 + Math.max(a.y, b.y) / 100 * 0.45 + (td - 6) * 0.05;
      tyaw = SG.clamp(tx * 0.025, -0.12, 0.12);
      const f = m.focus && (m.state === 'ko' || m.state === 'finish') && (m.state === 'finish' || m.stateT < 2.2) ? m.focus : null;
      if (f) {
        tx = SG.lerp(tx, gx(f.x), 0.55);
        td = Math.min(td, 6.4);
        ty = 1.7;
        if (m.state === 'finish' || m.finish) {
          tyaw = (f.facing > 0 ? -1 : 1) * 0.5;
          td = 7.4;
          ty = 2.1;
          tpitch = 0.16;
        }
      }
      td -= (m.punchCam || 0) * 0.25;
      // Each round opens with the camera sweeping down onto the fighters.
      if (m.state === 'intro' && screen === 'game') {
        const u = 1 - SG.ease.outCubic(Math.min(1, m.stateT / 1.5));
        td += u * 5;
        ty += u * 2.2;
        tyaw += u * 0.45 * (m.round % 2 ? 1 : -1);
      }
      if (screen === 'title') {
        // Leave the left side clear for the menu.
        td = Math.max(td, 8.5);
        tx -= td * 0.32;
        tyaw = -0.18;
      }
    } else {
      // Title screen: drift slowly along the street.
      const t = performance.now() / 1000;
      tyaw = Math.sin(t * 0.12) * 0.22;
      tx = Math.sin(t * 0.08) * 1.5;
      td = 12.5;
      ty = 1.7;
    }
    const k = Math.min(1, dt * 3), kz = Math.min(1, dt * 2.2);
    c.x += (tx - c.x) * k;
    c.y += (ty - c.y) * k;
    c.d += (td - c.d) * kz;
    c.yaw += (tyaw - c.yaw) * Math.min(1, dt * 1.8);
    c.pitch += (tpitch - c.pitch) * k;
    const sh = SG.fx.shake * SG.fx.shake * 0.12;
    const t = performance.now() / 1000;
    const shx = sh ? (Math.sin(t * 91) + Math.sin(t * 57)) * 0.5 * sh : 0;
    const shy = sh ? (Math.sin(t * 77) + Math.sin(t * 43)) * 0.5 * sh : 0;
    const cam = this.camera;
    cam.aspect = aspect;
    cam.position.set(c.x + Math.sin(c.yaw) * c.d + shx, c.y + Math.sin(c.pitch) * c.d + shy, Math.cos(c.yaw) * c.d);
    cam.lookAt(c.x + shx * 0.5, c.y - 0.15, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // Keep the shadow box on the fighters.
    this.key.position.set(c.x - 5, 9, 11);
    this.key.target.position.set(c.x, 0, 0);
  }
  render() {
    this.renderer.render(this.scene, this.camera);
  }
  // Where a point of the flat game lands on screen, in CSS pixels times dpr.
  project(x, y, w, h) {
    const v = new THREE.Vector3(gx(x), (GROUND - y) / 100, 0).project(this.camera);
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h };
  }
  // An affine map from the flat game's coordinates to the screen around the action,
  // so effects, numbers and prompts can be drawn on the 2D layer in the right place.
  overlayTransform(w, h) {
    const cx = this.cam.x * 100 + W / 2;
    const a = this.project(cx, GROUND - 120, w, h), b = this.project(cx + 100, GROUND - 120, w, h), c = this.project(cx, GROUND - 220, w, h);
    const ux = (b.x - a.x) / 100, uy = (b.y - a.y) / 100;
    const vx = (a.x - c.x) / 100, vy = (a.y - c.y) / 100;
    return [ux, uy, vx, vy, a.x - ux * cx - vx * (GROUND - 120), a.y - uy * cx - vy * (GROUND - 120)];
  }
  // A still picture of a fighter, for the score bar and the fighter cards.
  snapshot(id, w, h, head) {
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
    const scene = new THREE.Scene();
    scene.environment = this.scene.environment;
    scene.add(new THREE.HemisphereLight('#c9c2f0', '#e8dfe6', 0.7));
    const light = (color, power, x, y, z) => {
      const l = new THREE.DirectionalLight(color, power);
      l.position.set(x, y, z);
      scene.add(l);
    };
    light('#ffe6cc', 2.6, -3, 4, 5);
    light('#ff9a6a', 3, 4, 3, -5);
    const rig = new Rig(this.templates[id]);
    stillPose(rig, head ? 'portrait' : 'card');
    scene.add(rig.root);
    scene.updateMatrixWorld(true);
    const cam = new THREE.PerspectiveCamera(head ? 20 : 26, w / h, 0.1, 50);
    const at = rig.B.head.getWorldPosition(new THREE.Vector3());
    const big = rig.scale;
    if (head) {
      at.y += 0.05 * big;
      cam.position.set(at.x + 0.35, at.y + 0.03, at.z + 1.18 * big);
      cam.lookAt(at);
    } else {
      // Every fighter at the same scale, so their sizes compare.
      cam.position.set(0.4, 1.4, 3.5);
      cam.lookAt(0.1, 1.4, 0);
    }
    r.setRenderTarget(rt);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, cam);
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, px);
    r.setRenderTarget(null);
    rt.dispose();
    rig.dispose();
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const x = cv.getContext('2d');
    const img = x.createImageData(w, h);
    for (let row = 0; row < h; row++) img.data.set(px.subarray((h - 1 - row) * w * 4, (h - row) * w * 4), row * w * 4);
    // The renderer hands back linear light here; turn it into screen colours.
    for (let i = 0; i < img.data.length; i++) if (i % 4 < 3) img.data[i] = SRGB[img.data[i]];
    x.putImageData(img, 0, 0);
    return cv;
  }
}
