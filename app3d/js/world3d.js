// The 3D world: the snowy street, the fighters made in Blender, snowballs, weather,
// finishers and the camera. The fight itself still runs in fight.js on a flat 2D plane;
// this file only shows it. 2D game units are centimetres: x 0..1280, height above GROUND.
import * as THREE from 'three';
import { GLTFLoader } from './three/GLTFLoader.js';
import { mergeGeometries } from './three/BufferGeometryUtils.js';

const SG = window.SG;
const { W, GROUND } = SG;
const gx = (x) => (x - W / 2) / 100;
const TAU = Math.PI * 2;
const FOV = 38;
const ZAXIS = new THREE.Vector3(0, 0, 1);
const LEAN = new THREE.Quaternion();
const SIGNS = ['Gye Nyame Provisions', 'Blessed Hands Barbering', 'Auntie Esi Waakye', 'Fast Fingers Phone Repairs', 'Sweet Mother Bakery', 'Chale Cool Spot'];
const SIGN_COLORS = ['#fff4d6', '#ffffff', '#fff0f0', '#eafff4', '#fff8e1', '#e9f3ff'];
const INK = ['#8a1f22', '#c0312b', '#1f6b45', '#2f2a7a', '#9b4a12', '#1d4f8f'];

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

// A three-step light ramp gives the cel-shaded, painted look.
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

// Merge every mesh hanging directly on a node into one mesh with vertex colours.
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
function mergeChildren(node, filter) {
  const geos = [];
  const kill = [];
  node.updateMatrixWorld(true);
  for (const ch of node.children) {
    if (!ch.isMesh || (filter && !filter(ch))) continue;
    const m = ch.material;
    const g = bakeColors(ch.geometry, m.color, m.emissive);
    g.applyMatrix4(ch.matrix);
    geos.push(g);
    kill.push(ch);
  }
  for (const k of kill) node.remove(k);
  return geos.length ? mergeGeometries(geos, false) : null;
}

// ---------- Fighters ----------
const JOINTS = ['root', 'hips', 'torso', 'head', 'shN', 'elN', 'shB', 'elB', 'hipN', 'knN', 'hipB', 'knB'];

function buildTemplate(src, id, ramp) {
  const root = src.getObjectByName(`${id}_root`);
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const J = {};
  for (const j of JOINTS) J[j] = root.getObjectByName(`${id}_${j}`) || null;
  const info = { id, legs: !!J.knN && J.knN.children.some((c) => c.isMesh), hand: new THREE.Vector3(0, -0.25, 0) };
  // Eyes are kept apart so they can blink and squint.
  const eyeGeos = [];
  const head = J.head;
  for (const ch of [...head.children]) {
    if (ch.isMesh && /_eye|_pupil/.test(ch.name)) {
      const g = bakeColors(ch.geometry, ch.material.color);
      g.applyMatrix4(ch.matrix);
      eyeGeos.push(g);
      head.remove(ch);
    }
  }
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  const parts = [];
  for (const j of JOINTS) {
    const node = J[j];
    if (!node) continue;
    const g = mergeChildren(node);
    if (!g) continue;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = `${id}_${j}_mesh`;
    mesh.castShadow = true;
    node.add(mesh);
    parts.push(mesh);
    if (j === 'elN') {
      g.computeBoundingBox();
      info.hand.set((g.boundingBox.min.x + g.boundingBox.max.x) / 2, g.boundingBox.min.y + 0.06, (g.boundingBox.min.z + g.boundingBox.max.z) / 2);
    }
  }
  if (eyeGeos.length) {
    const g = mergeGeometries(eyeGeos, false);
    g.computeBoundingBox();
    const c = new THREE.Vector3();
    g.boundingBox.getCenter(c);
    g.translate(-c.x, -c.y, -c.z);
    const eyes = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
    eyes.name = `${id}_eyes`;
    eyes.position.copy(c);
    head.add(eyes);
  }
  // Rest positions for the pose code.
  info.rest = {};
  for (const j of JOINTS) if (J[j]) info.rest[j] = J[j].position.clone();
  if (J.hipN && J.knN) {
    info.thigh = J.knN.position.length();
    const knee = J.knN;
    let foot = 0.1;
    const shin = knee.children.find((c) => c.isMesh);
    if (shin) {
      shin.geometry.computeBoundingBox();
      foot = -shin.geometry.boundingBox.min.y;
    }
    info.shin = foot;
  }
  root.parent && root.parent.remove(root);
  return { root, info };
}

// One fighter in the scene: its own copy of the model, materials and props.
class Body {
  constructor(tpl, world, side) {
    this.world = world;
    this.info = tpl.info;
    this.root = tpl.root.clone(true);
    this.side = side;
    this.J = {};
    for (const j of JOINTS) this.J[j] = this.root.getObjectByName(`${tpl.info.id}_${j}`);
    this.eyes = this.root.getObjectByName(`${tpl.info.id}_eyes`);
    // Own materials so a fighter can flash white or turn icy on its own.
    this.mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: world.ramp });
    this.outline = outlineMat(0.011);
    const meshes = [];
    this.root.traverse((o) => {
      if (o.isMesh && o !== this.eyes) meshes.push(o);
    });
    for (const o of meshes) {
      o.material = this.mat;
      o.castShadow = true;
      if (world.quality >= 1) {
        const ol = new THREE.Mesh(o.geometry, this.outline);
        ol.name = 'outline';
        o.add(ol);
      }
    }
    if (this.eyes) {
      this.eyes.material = this.eyes.material.clone();
      if (world.quality >= 1) {
        const ol = new THREE.Mesh(this.eyes.geometry, this.outline);
        this.eyes.add(ol);
      }
    }
    // Snowball held in the hand while winding up a throw.
    this.ball = new THREE.Mesh(world.ballGeo, world.snowMat);
    this.ball.scale.setScalar(0.1);
    this.ball.position.copy(this.info.hand);
    this.J.elN.add(this.ball);
    // Ice shield while blocking, and the ice block on a knockout.
    this.shield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 6), new THREE.MeshPhongMaterial({ color: '#bfeaff', emissive: '#3a7fb0', transparent: true, opacity: 0.5, shininess: 120, depthWrite: false }));
    this.shield.rotation.z = Math.PI / 2;
    world.scene.add(this.shield);
    this.ice = new THREE.Mesh(world.iceGeo, world.iceMat);
    world.scene.add(this.ice);
    this.blob = new THREE.Mesh(world.blobGeo, world.blobMat);
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.renderOrder = 1;
    world.scene.add(this.blob);
    world.scene.add(this.root);
    this.yaw = side ? Math.PI + 0.38 : -0.38;
  }
  dispose() {
    const s = this.world.scene;
    s.remove(this.root, this.shield, this.ice, this.blob);
    this.mat.dispose();
    this.outline.dispose();
  }
  update(p, m, dt) {
    const J = this.J, info = this.info, k = p.atk;
    const hidden = p.buried || (m.finish && m.finish.tgt === p && m.finish.thud);
    this.root.visible = !hidden;
    const x = gx(p.x), y = p.y / 100;
    this.root.position.set(x, y, 0);
    const want = p.facing > 0 ? -0.38 : Math.PI + 0.38;
    let dy = want - this.yaw;
    while (dy > Math.PI) dy -= TAU;
    while (dy < -Math.PI) dy += TAU;
    this.yaw += dy * Math.min(1, dt * 14);
    // Lean the whole fighter around the feet, as in the flat game.
    this.root.rotation.set(0, this.yaw, 0);
    this.root.quaternion.multiply(LEAN.setFromAxisAngle(ZAXIS, -p.tilt));
    const sq = p.sq;
    const dv = 1 - p.duck * (1 - p.c.duckVis);
    this.root.scale.set((2 - sq) * (1 + (1 - dv) * 0.25), sq * (info.legs ? 1 : dv), (2 - sq));
    // Joints
    const t = m.clock + this.side * 1.7;
    for (const j of JOINTS) if (J[j] && j !== 'root') {
      J[j].rotation.set(0, 0, 0);
      J[j].position.copy(info.rest[j]);
      J[j].scale.set(1, 1, 1);
    }
    const st = p.state;
    const ph = k ? (k.t < k.a.start ? 'start' : k.t < k.a.start + (k.a.active || 0) ? 'active' : 'rec') : null;
    const melee = k && (k.type === 'punch' || k.type === 'punch2' || k.type === 'hook' || k.type === 'fin' || k.type === 'upper' || (info.id === 'nana' && (k.type === 'kick' || k.type === 'sweep' || k.type === 'airkick')));
    const throwing = k && (k.type === 'toss' || k.type === 'lob' || k.type === 'boulder');
    // Front (near) arm: guard by default, strikes and throws follow the flat game's arm angle.
    let shN = 0.55, elN = 1.9, shB = 0.75, elB = 1.75, stretch = 0;
    const breath = Math.sin(t * 2.4) * 0.05;
    if (st === 'idle' || st === 'walk') {
      shN += breath;
      shB -= breath;
      if (st === 'walk') {
        shN += Math.sin(p.walk) * 0.18;
        shB -= Math.sin(p.walk) * 0.18;
      }
    }
    if (st === 'block') {
      shN = 1.35; elN = 1.7; shB = 1.45; elB = 1.6;
    } else if (st === 'jump') {
      shN = 2.2; elN = 0.6; shB = 1.4; elB = 0.9;
    } else if (st === 'duck') {
      shN = 0.9 + (p.ammo < 3 ? Math.sin(m.clock * 13) * 0.4 : 0); elN = 1.2; shB = 0.6; elB = 1.4;
    } else if (st === 'stun' || st === 'down' || st === 'ko') {
      shN = 2.5; elN = 0.5; shB = 2.2; elB = 0.6;
    } else if (st === 'win') {
      shN = 2.9 + Math.sin(m.clock * 11) * 0.3; elN = 0.3; shB = 2.7 - Math.sin(m.clock * 11) * 0.3; elB = 0.3;
    } else if (melee || throwing) {
      shN = p.arm;
      elN = melee ? (1 - p.punch) * 1.7 + 0.05 : 0.35;
      stretch = melee ? p.punch * 0.32 : 0;
      shB = melee ? 0.35 : 0.9;
      elB = 1.9;
    } else if (k && (k.type === 'kick' || k.type === 'sweep' || k.type === 'airkick' || k.type === 'slide')) {
      shN = 0.2; elN = 0.8; shB = 1.3; elB = 1.2;
    }
    J.shN.rotation.z = shN;
    J.elN.rotation.z = elN;
    J.shN.scale.y = 1 + stretch;
    J.shB.rotation.z = shB;
    J.elB.rotation.z = elB;
    this.ball.visible = !!(throwing && !k.spawned && !hidden) || (st === 'idle' && p.ammo > 0 && false);
    this.ball.scale.setScalar(k && k.type === 'boulder' ? 0.28 : k && k.type === 'lob' ? 0.13 : 0.1);
    // Legs: walk cycle, crouch and kicks.
    if (info.legs && J.hipN) {
      let aN = 0, bN = 0, aB = 0, bB = 0;
      if (st === 'walk') {
        const w = p.walk;
        aN = Math.sin(w) * 0.55;
        aB = -Math.sin(w) * 0.55;
        bN = -Math.max(0, Math.sin(w + 1.2)) * 0.9;
        bB = -Math.max(0, -Math.sin(w + 1.2)) * 0.9;
      } else if (st === 'jump') {
        aN = 0.9; bN = -1.4; aB = 0.3; bB = -1.2;
      }
      // Crouch: thighs forward, shins back, hips drop so the feet stay on the snow.
      const d = p.duck;
      if (d > 0.01) {
        const a = 1.05 * d;
        aN = aB = a;
        bN = bB = -(a + 0.25 * d) - 0.2 * d;
      }
      if (k && (k.type === 'kick' || k.type === 'sweep' || k.type === 'airkick' || k.type === 'slide')) {
        aN = p.kick * 1.55;
        bN = -(1 - p.kext) * 1.9;
        if (k.type === 'sweep') aB = 1.1;
        J.hipN.scale.y = 1 + p.kext * 0.22;
      }
      J.hipN.rotation.z = aN;
      J.knN.rotation.z = bN;
      J.hipB.rotation.z = aB;
      J.knB.rotation.z = bB;
      // Keep the standing foot on the ground.
      const L1 = info.thigh, L2 = info.shin;
      const h = (a, b) => L1 * Math.cos(a) + L2 * Math.cos(a + b);
      const rest = L1 + L2;
      const kicking = k && (k.type === 'kick' || k.type === 'sweep');
      const stand = kicking ? h(aB, bB) : Math.max(h(aN, bN), h(aB, bB));
      if (st !== 'jump' && !(k && k.type === 'airkick')) J.hips.position.y = info.rest.hips.y - (rest - stand);
    } else if (J.hips) {
      // Snowman and penguin: bob and waddle instead of legs.
      if (st === 'walk') {
        J.hips.position.y = info.rest.hips.y + Math.abs(Math.sin(p.walk)) * 0.05;
        this.root.rotateX(Math.sin(p.walk) * 0.12);
      }
      if (info.id === 'pip' && J.hipN) {
        J.hipN.rotation.z = st === 'walk' ? Math.sin(p.walk) * 0.5 : 0;
        J.hipB.rotation.z = st === 'walk' ? -Math.sin(p.walk) * 0.5 : 0;
        if (k && (k.type === 'kick' || k.type === 'sweep' || k.type === 'airkick' || k.type === 'slide')) {
          J.hipN.rotation.z = p.kick * 1.5;
          J.hipN.scale.y = 1 + p.kext * 1.6;
        }
      }
    }
    // Breathing, head and face
    J.torso.scale.y = 1 + Math.sin(t * 2.4) * 0.012;
    J.head.rotation.z = st === 'stun' ? 0.35 : st === 'down' ? 0.2 : Math.sin(t * 1.3) * 0.04;
    if (this.eyes) {
      const blink = p.blink || p.frozen ? 0.12 : p.hurt > 0.3 ? 0.35 : 1;
      this.eyes.scale.y = blink;
    }
    // Colour: white flash on a hit, icy blue when frozen.
    const fl = p.flash, fr = p.frozen ? Math.min(1, p.freezeT * 2.5) : 0;
    this.mat.emissive.setRGB(fl * 0.7 + fr * 0.15, fl * 0.7 + fr * 0.35, fl * 0.7 + fr * 0.55);
    this.mat.color.setRGB(1 - fr * 0.25, 1 - fr * 0.05, 1);
    this.outline.uniforms.uColor.value.copy(this.world.inkColor);
    // Shield, ice and the soft shadow under the feet
    const sh = st === 'block' ? 0.45 + p.shield * 0.4 : p.shield * 0.6;
    this.shield.visible = sh > 0.03 && !hidden;
    if (this.shield.visible) {
      this.shield.position.set(x + p.facing * (p.c.w * 0.012 + 0.25), y + p.c.h * 0.0058, 0.15);
      this.shield.material.opacity = sh;
      this.shield.rotation.y = Math.sin(m.clock * 3) * 0.1;
    }
    this.ice.visible = p.frozen && !p.buried;
    if (this.ice.visible) {
      const g = SG.ease.outBack(Math.min(1, p.freezeT * 2.5));
      this.ice.position.set(x, y + (p.c.h / 100) * 0.55 * g, 0);
      this.ice.scale.set(1.1 * g, (p.c.h / 100) * 1.12 * g, 1.0 * g);
      this.ice.rotation.y = 0.15;
    }
    this.blob.position.set(x, 0.012, 0);
    const lift = Math.min(1, p.y / 250);
    this.blob.scale.setScalar(0.9 * (p.c.w / 41) * (1 - lift * 0.4));
    this.blob.material.opacity = 0.35 * (1 - lift * 0.6);
    this.blob.visible = !hidden;
  }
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
    this.blobMat = new THREE.MeshBasicMaterial({ color: '#2b2f6b', transparent: true, opacity: 0.35, depthWrite: false });
    this.lights();
    this.sky();
    this.street(models.street);
    this.drift = models.props.getObjectByName('prop_drift');
    this.drift.position.set(0, 0, 0);
    this.templates = {};
    for (const id of SG.CHAR_ORDER) this.templates[id] = buildTemplate(models.fighters, id, this.ramp);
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
    this.bodies = m ? m.players.map((p) => new Body(this.templates[p.id], this, p.side)) : [];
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
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 0 });
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#d9d0ff', '#ffffff', 1.6));
    const l = new THREE.DirectionalLight('#ffe8d0', 2.2);
    l.position.set(2, 4, 6);
    scene.add(l);
    const tpl = this.templates[id];
    const body = tpl.root.clone(true);
    const list = [];
    body.traverse((o) => o.isMesh && list.push(o));
    const tm = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: this.ramp });
    const om = outlineMat(head ? 0.006 : 0.012);
    for (const o of list) {
      if (!/eyes/.test(o.name)) o.material = tm;
      o.add(new THREE.Mesh(o.geometry, om));
    }
    // a friendly pose
    const J = (n) => body.getObjectByName(`${id}_${n}`);
    J('shN').rotation.z = head ? 0.4 : 2.7;
    J('elN').rotation.z = head ? 1.6 : 0.4;
    J('shB').rotation.z = 0.7;
    J('elB').rotation.z = 1.7;
    body.rotation.y = head ? -0.75 : -1.0;
    scene.add(body);
    const hgt = SG.CHARS[id].h * SG.CS / 100;
    const cam = new THREE.PerspectiveCamera(head ? 22 : 30, w / h, 0.1, 50);
    if (head) {
      const hp = new THREE.Vector3();
      J('head').getWorldPosition(hp);
      body.updateMatrixWorld(true);
      J('head').getWorldPosition(hp);
      const top = hgt;
      const cy = hp.y + (top - hp.y) * 0.4;
      const span = (top - hp.y) * 1.4;
      const dist = span / (2 * Math.tan((22 * Math.PI) / 360));
      cam.position.set(dist * 0.38, cy + 0.03, dist * 0.92);
      cam.lookAt(0.06, cy, 0);
    } else {
      cam.position.set(0.5, hgt * 0.56, hgt * 1.75 + 0.35);
      cam.lookAt(0, hgt * 0.5, 0);
    }
    const prevFog = scene.fog;
    r.setRenderTarget(rt);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, cam);
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, px);
    r.setRenderTarget(null);
    rt.dispose();
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const x = cv.getContext('2d');
    const img = x.createImageData(w, h);
    for (let row = 0; row < h; row++) img.data.set(px.subarray((h - 1 - row) * w * 4, (h - row) * w * 4), row * w * 4);
    x.putImageData(img, 0, 0);
    return cv;
  }
}
