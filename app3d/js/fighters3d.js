// The fighters on screen: a realistic skinned body for each one, posed from the state of
// the flat fight in fight.js. Poses are written once for a fighter on the left facing right
// (x towards the opponent, y up, z towards the camera) and mirrored for the other side, so
// both fighters always show their chest to the camera. Hands and feet are placed where they
// should be, and the elbows and knees are worked out from there.
import * as THREE from 'three';

const SG = window.SG;
const TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const PARENT = {
  hips: 'root', torso: 'hips', chest: 'torso', neck: 'chest', head: 'neck',
  clN: 'chest', shN: 'clN', elN: 'shN', haN: 'elN', clB: 'chest', shB: 'clB', elB: 'shB', haB: 'elB',
  hipN: 'hips', knN: 'hipN', ftN: 'knN', hipB: 'hips', knB: 'hipB', ftB: 'knB',
};
const LEG = 0.891; // Kofi's leg: foot and hip positions in poses are written for him, then scaled.

// ---------- Template: one per character ----------
function basis(q, down, hinge) {
  const y = down.clone().negate().normalize();
  const z = hinge.clone().addScaledVector(y, -hinge.dot(y)).normalize();
  return q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(y, z), y, z));
}

export function buildFighter(src, id) {
  src.updateMatrixWorld(true);
  const mesh = src.getObjectByName(`${id}_body`);
  const P = { root: V() };
  for (const j in PARENT) P[j] = src.getObjectByName(`${id}_${j}`).getWorldPosition(V());
  const dir = (a, b) => V().subVectors(P[b], P[a]);
  // Each joint gets straight axes: a limb hangs along -y and bends around z.
  const bind = {};
  for (const j of ['root', ...Object.keys(PARENT)]) bind[j] = Q();
  for (const s of ['N', 'B']) {
    const up = dir('sh' + s, 'el' + s), fore = dir('el' + s, 'ha' + s);
    const hinge = V().crossVectors(up, fore).normalize();
    basis(bind['sh' + s], up, hinge);
    basis(bind['el' + s], fore, hinge);
    bind['ha' + s].copy(bind['el' + s]);
    basis(bind['hip' + s], dir('hip' + s, 'kn' + s), Z);
    basis(bind['kn' + s], dir('kn' + s, 'ft' + s), Z);
  }
  const offset = {};
  for (const j in PARENT) offset[j] = dir(PARENT[j], j).applyQuaternion(bind[PARENT[j]].clone().invert());
  const names = mesh.skeleton.bones.map((b) => b.name.slice(id.length + 1));
  const one = V(1, 1, 1);
  const inverses = names.map((n) => new THREE.Matrix4().compose(P[n] || P.root, bind[n] || bind.root, one).invert());
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const mat = mesh.material;
  mat.envMapIntensity = 1.45;
  for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) t.anisotropy = 4;
  const len = (a, b) => dir(a, b).length();
  return {
    id, geometry, names, inverses, offset, material: mat, faces: mesh.morphTargetDictionary,
    arm: [len('shN', 'elN'), len('elN', 'haN')],
    leg: [len('hipN', 'knN'), len('knN', 'ftN')],
    ankle: P.ftN.y - geometry.boundingBox.min.y,
    hipDrop: P.hips.y - P.hipN.y,
  };
}

// ---------- Poses ----------
// h*: hips (hh is height as a share of standing), c*: chest, n*: head; yaw turns towards the
// camera when negative, lean is forwards. r*/l*: rear and lead hand, from the middle of the
// shoulders in arm lengths, with the way the elbow points (r/l + a,b,c). f*/g*: rear and lead foot.
const STANCE = {
  hx: 0, hh: 0.93, hz: 0, hyaw: -0.62, hlean: 0.06, cyaw: -0.78, clean: 0.16, croll: 0, nyaw: -0.3, nlean: 0.1, nroll: 0,
  rx: 0.5, ry: 0.06, rz: 0.24, ra: -0.25, rb: -1, rc: 0.35,
  lx: 0.86, ly: 0.05, lz: 0.02, la: -0.1, lb: -1, lc: -0.35,
  fx: -0.3, fy: 0, fz: 0.12, fyaw: -0.95, fpit: 0,
  gx: 0.3, gy: 0, gz: -0.06, gyaw: -0.25, gpit: 0,
};
const KEYS = Object.keys(STANCE);
const pose = (o, from = STANCE) => Object.assign({}, from, o);
const POSES = {
  stance: STANCE,
  block: pose({ hh: 0.88, hlean: 0, clean: 0.12, cyaw: -0.55, nlean: 0.28, rx: 0.52, ry: 0.32, rz: 0.12, ra: 0.1, rb: -1, rc: 0.5, lx: 0.66, ly: 0.28, lz: -0.08, la: 0.2, lb: -1, lc: -0.4 }),
  jump: pose({ hh: 0.96, hlean: 0.12, clean: 0.3, fx: -0.24, fy: 0.34, fpit: -0.6, gx: 0.2, gy: 0.44, gpit: -0.25, rx: 0.3, ry: -0.1, rz: 0.55, lx: 0.7, ly: 0.1, lz: -0.3 }),
  duck: pose({ hh: 0.46, hx: -0.08, hlean: 0.32, clean: 0.55, nlean: 0.12, fx: -0.28, fpit: -0.45, fy: 0.07, gx: 0.24, rx: 0.5, ry: 0.0, lx: 0.72, ly: 0.02 }),
  scoop: pose({ hh: 0.44, hx: -0.04, hlean: 0.5, clean: 0.95, cyaw: -0.4, nlean: 0.35, fx: -0.28, fpit: -0.45, fy: 0.07, gx: 0.24, rx: 0.55, ry: -0.95, rz: 0.2, ra: -0.6, rb: 0.1, rc: 1, lx: 0.6, ly: -0.3, lz: -0.2 }),
  stun: pose({ hh: 0.9, hx: -0.1, hlean: -0.14, clean: -0.34, cyaw: -1.0, nyaw: -0.75, nlean: -0.5, nroll: 0.15, rx: 0.3, ry: -0.15, rz: 0.7, lx: 0.75, ly: -0.05, lz: -0.3, fx: -0.36, gx: 0.2, gpit: 0.25, gy: 0.02 }),
  down: pose({ hh: 0.95, hlean: 0, clean: -0.05, cyaw: -0.4, hyaw: -0.3, nlean: 0.15, nyaw: -0.7, fx: 0.05, fz: 0.16, fy: 0.04, fyaw: -0.4, fpit: -0.4, gx: 0.2, gz: -0.12, gy: 0.16, gyaw: 0.1, gpit: -0.3, rx: -0.05, ry: 0.35, rz: 0.95, ra: 0, rb: -1, rc: 0.4, lx: 0.1, ly: -0.3, lz: -0.9, la: 0, lb: -0.5, lc: -1 }),
  rise: pose({ hh: 0.62, hlean: 0.3, clean: 0.6, nlean: 0.4, rx: 0.35, ry: -0.6, lx: 0.6, ly: -0.5, lz: -0.1 }),
  ko: pose({ hh: 0.86, hx: -0.06, hlean: -0.08, clean: -0.26, cyaw: -0.9, nyaw: -0.7, nlean: -0.35, nroll: 0.2, rx: 0.25, ry: 0.1, rz: 0.75, lx: 0.6, ly: 0.1, lz: -0.25, fx: -0.24, gx: 0.16 }),
  win: pose({ hh: 0.99, hyaw: -0.95, cyaw: -1.05, hlean: 0, clean: -0.08, nyaw: -0.95, nlean: -0.12, fx: -0.17, fz: 0.02, fyaw: -1.2, gx: 0.17, gz: 0.04, gyaw: -0.5, rx: -0.3, ry: 0.98, rz: 0.12, ra: -0.6, rb: -0.3, rc: 0.4, lx: 0.42, ly: -0.62, lz: 0.2, la: 0.8, lb: 0.1, lc: -0.6 }),
  // Jab with the lead hand, cross with the rear hand, then a wide hook.
  punch0: pose({ hx: -0.03, cyaw: -0.6, lx: 0.55, ly: 0.05, lz: 0 }),
  punch1: pose({ hx: 0.12, hyaw: -0.85, cyaw: -1.2, clean: 0.24, lx: 1.75, ly: 0.12, lz: 0.02, la: 0, lb: -0.7, lc: -0.7, rx: 0.46, ry: 0.1, gx: 0.42 }),
  punch20: pose({ hx: 0, cyaw: -1.05, rx: 0.3, ry: 0.0, rz: 0.35, lx: 0.7 }),
  punch21: pose({ hx: 0.16, hyaw: 0.1, cyaw: 0.5, clean: 0.28, nyaw: -0.15, rx: 1.75, ry: 0.12, rz: -0.02, ra: 0, rb: -0.6, rc: 0.8, lx: 0.42, ly: 0.05, lz: -0.25, fyaw: -0.2, fpit: -0.5, fy: 0.07, gx: 0.38 }),
  hook0: pose({ hx: -0.06, hh: 0.88, hyaw: -0.95, cyaw: -1.35, clean: 0.12, rx: -0.15, ry: -0.15, rz: 0.85, ra: -1, rb: -0.3, rc: 0.4 }),
  hook1: pose({ hx: 0.2, hh: 0.9, hyaw: 0.35, cyaw: 0.95, clean: 0.32, nyaw: 0, rx: 1.45, ry: 0.22, rz: -0.32, ra: 0.1, rb: 0.15, rc: 1, lx: 0.3, ly: 0.05, lz: -0.3, fyaw: 0, fpit: -0.6, fy: 0.08, gx: 0.4 }),
  kick0: pose({ hx: 0.04, hh: 0.97, hyaw: -0.2, cyaw: -0.5, hlean: -0.1, clean: -0.04, fx: 0.3, fy: 0.66, fz: 0.06, fyaw: -0.1, fpit: -0.4, gx: 0.08, gyaw: -0.7 }),
  kick1: pose({ hx: 0.2, hh: 0.985, hyaw: 0.45, hlean: -0.42, cyaw: -0.35, clean: -0.46, nyaw: -0.2, nlean: 0, fx: 1.16, fy: 0.98, fz: -0.04, fyaw: 0.05, fpit: 0.9, gx: 0.06, gyaw: -1.0, rx: 0.1, ry: -0.5, rz: 0.55, lx: 0.65, ly: 0.05 }),
  sweep0: pose({ hh: 0.46, hx: -0.05, hlean: 0.2, clean: 0.45, fx: -0.2, fy: 0.1, fpit: -0.5, gx: 0.12 }),
  sweep1: pose({ hh: 0.42, hx: -0.04, hyaw: 0.5, hlean: -0.1, clean: 0.2, cyaw: -0.4, fx: 1.02, fy: 0.05, fz: 0.02, fyaw: -0.5, fpit: 0.5, gx: -0.02, gz: -0.12, gyaw: -0.6, gpit: -0.35, gy: 0.06, rx: -0.1, ry: -0.8, rz: 0.55, lx: 0.7, ly: 0.05 }),
  air0: pose({ hh: 0.97, hlean: 0, clean: 0.2, fx: 0.2, fy: 0.62, gx: 0.05, gy: 0.4, gpit: -0.6 }),
  air1: pose({ hh: 0.97, hx: 0.12, hyaw: 0.35, hlean: -0.25, clean: -0.05, cyaw: -0.45, fx: 1.08, fy: 0.5, fz: 0, fyaw: 0, fpit: 0.5, gx: 0.0, gy: 0.48, gpit: -0.9, rx: -0.1, ry: -0.25, rz: 0.7, lx: 0.65, ly: 0.05 }),
  upper0: pose({ hh: 0.62, hx: 0.02, hlean: 0.25, clean: 0.45, cyaw: -1.1, rx: 0.15, ry: -0.8, rz: 0.4, ra: -1, rb: 0.2, rc: 0.3 }),
  upper1: pose({ hh: 1, hx: 0.12, hyaw: 0.2, cyaw: 0.45, hlean: -0.05, clean: -0.1, nlean: -0.35, rx: 0.5, ry: 1.6, rz: 0.12, ra: 0.6, rb: -0.6, rc: 0.5, lx: 0.2, ly: -0.6, lz: -0.35, fx: 0.24, fy: 0.55, fpit: -0.5, fyaw: 0, gx: -0.1, gy: 0.03, gpit: -0.8 }),
  // Feet-first slide along the snow.
  slide0: pose({ hh: 0.6, hx: 0, hlean: 0.35, clean: 0.6 }),
  slide1: pose({ hh: 0.2, hx: -0.12, hyaw: -0.5, hlean: -0.75, clean: -0.6, cyaw: -0.7, nlean: 0.1, fx: 0.42, fy: 0.02, fz: 0.2, fyaw: -1.2, gx: 0.82, gy: 0.08, gz: -0.02, gyaw: -0.2, gpit: 0.5, rx: -0.5, ry: -0.55, rz: 0.5, ra: -1, rb: 0, rc: 0.5, lx: 0.7, ly: 0.2, lz: -0.2 }),
  fin0: pose({ hh: 0.84, hx: -0.1, cyaw: -1.3, clean: 0, rx: -0.45, ry: 0.35, rz: 0.6, ra: -1, rb: -0.2, rc: 0.5 }),
  fin1: pose({ hh: 0.8, hx: 0.3, hyaw: 0.2, cyaw: 0.6, clean: 0.42, nyaw: -0.1, rx: 1.75, ry: 0.05, rz: -0.02, ra: 0, rb: -0.6, rc: 0.8, lx: 0.1, ly: -0.35, lz: -0.5, fx: -0.45, fyaw: -0.3, fpit: -0.6, fy: 0.08, gx: 0.6 }),
  throw0: pose({ hx: -0.08, hyaw: -1.0, cyaw: -1.45, clean: -0.12, nyaw: -0.35, rx: -0.62, ry: 0.5, rz: 0.4, ra: -0.6, rb: -0.6, rc: 0.7, lx: 0.9, ly: 0.25, lz: -0.05, gx: 0.36 }),
  throw1: pose({ hx: 0.14, hyaw: 0, cyaw: 0.45, clean: 0.42, rx: 1.2, ry: -0.1, rz: -0.2, ra: 0, rb: -0.4, rc: 1, lx: 0.2, ly: -0.2, lz: -0.35, fyaw: -0.3, fpit: -0.55, fy: 0.08, gx: 0.4 }),
  heave0: pose({ hh: 0.6, hx: -0.06, hyaw: -0.5, cyaw: -0.5, hlean: 0.35, clean: 0.75, nlean: 0.3, rx: 0.85, ry: -0.75, rz: 0.36, ra: -0.6, rb: 0, rc: 1, lx: 0.95, ly: -0.7, lz: -0.3, la: -0.5, lb: 0, lc: -1 }),
  heave1: pose({ hh: 0.78, hx: 0.22, hyaw: -0.3, cyaw: -0.25, clean: 0.6, hlean: 0.2, rx: 1.3, ry: -0.5, rz: 0.26, ra: -0.2, rb: -0.3, rc: 1, lx: 1.35, ly: -0.5, lz: -0.26, la: -0.2, lb: -0.3, lc: -1, gx: 0.5, fx: -0.4, fpit: -0.5, fy: 0.07 }),
  portrait: pose({ hyaw: -0.9, cyaw: -1.0, nyaw: -0.95, clean: 0.06, nlean: 0.06, rx: 0.5, ry: -0.3, rz: 0.1, lx: 0.6, ly: -0.25, lz: 0.1 }),
  card: pose({ hh: 0.94, hyaw: -0.85, cyaw: -1.0, nyaw: -0.95, nlean: 0.1, fx: -0.26, gx: 0.26, gz: 0.06, gyaw: -0.7, fyaw: -1.3 }),
};
const STRIKE = { punch: 'punch', punch2: 'punch2', hook: 'hook', kick: 'kick', sweep: 'sweep', airkick: 'air', upper: 'upper', slide: 'slide', fin: 'fin', toss: 'throw', lob: 'throw', boulder: 'heave' };

// The same pose seen from the other side: hands and feet swap, and z flips.
const SWAP = { r: 'l', l: 'r', f: 'g', g: 'f' };
const FLIP = new Set(['hz', 'hyaw', 'cyaw', 'croll', 'nyaw', 'nroll', 'rz', 'rc', 'lz', 'lc', 'fz', 'gz', 'fyaw', 'gyaw']);
function mirrored(p, out) {
  for (const k of KEYS) out[k] = (FLIP.has(k) ? -1 : 1) * p[SWAP[k[0]] ? SWAP[k[0]] + k.slice(1) : k];
  return out;
}

// ---------- One posable body ----------
const q0 = Q(), q1 = Q(), v0 = V(), v1 = V(), v2 = V(), v3 = V(), m0 = new THREE.Matrix4();
const turn = (q, yaw, lean, roll) => q.setFromAxisAngle(Z, -lean).multiply(q0.setFromAxisAngle(X, roll)).multiply(q0.setFromAxisAngle(Y, yaw));

export class Rig {
  constructor(tpl) {
    this.tpl = tpl;
    this.root = new THREE.Group();
    this.B = {};
    const bones = tpl.names.map((n) => (this.B[n] = new THREE.Bone()));
    for (const n of tpl.names) {
      const b = this.B[n];
      b.name = n;
      (this.B[PARENT[n]] || this.root).add(b);
      if (tpl.offset[n]) b.position.copy(tpl.offset[n]);
    }
    this.mat = tpl.material.clone();
    this.mesh = new THREE.SkinnedMesh(tpl.geometry, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.root.add(this.mesh);
    this.root.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(bones, tpl.inverses), new THREE.Matrix4());
    // Where each joint is and how it is turned, inside the root.
    this.W = {};
    this.P = {};
    for (const n of ['root', ...Object.keys(PARENT)]) {
      this.W[n] = Q();
      this.P[n] = V();
    }
    this.scale = (tpl.leg[0] + tpl.leg[1]) / LEG;
    this.armLen = tpl.arm[0] + tpl.arm[1];
    this.stop = 99; // how far forward a fist or foot may go
  }
  set(n) {
    // Store a joint's turn relative to its parent, and work out where it sits.
    const p = PARENT[n], b = this.B[n];
    b.quaternion.copy(this.W[p]).invert().multiply(this.W[n]);
    this.P[n].copy(b.position).applyQuaternion(this.W[p]).add(this.P[p]);
  }
  // Two-part limb from joint a to a target; `out` is where the elbow or knee should point.
  limb(a, b, c, L, target, out, knee) {
    const from = this.P[a];
    const u = v1.subVectors(target, from);
    const full = L[0] + L[1];
    const far = u.length();
    const d = THREE.MathUtils.clamp(far, Math.abs(L[0] - L[1]) + 0.05, full * 0.998);
    // A touch of stretch at full reach keeps a strike touching what it hits.
    const st = THREE.MathUtils.clamp(far / full, 1, 1.07);
    u.normalize();
    const w = v2.copy(out).addScaledVector(u, -out.dot(u)).normalize();
    const cs = THREE.MathUtils.clamp((L[0] * L[0] + d * d - L[1] * L[1]) / (2 * L[0] * d), -1, 1);
    const elbow = v3.copy(u).multiplyScalar(L[0] * cs).addScaledVector(w, L[0] * Math.sqrt(1 - cs * cs));
    const hinge = knee ? v0.crossVectors(u, w) : v0.crossVectors(w, u);
    const end = u.multiplyScalar(d).sub(elbow);
    this.aim(this.W[a], elbow, hinge);
    this.aim(this.W[b], end, hinge);
    this.B[b].position.set(0, -L[0] * st, 0);
    this.B[c].position.set(0, -L[1] * st, 0);
  }
  aim(q, down, hinge) {
    const y = down.normalize().negate();
    const x = this.ax || (this.ax = V());
    x.crossVectors(y, hinge).normalize();
    m0.makeBasis(x, y, hinge);
    q.setFromRotationMatrix(m0);
  }
  apply(p) {
    const { W, P, B, tpl } = this, s = this.scale;
    turn(W.hips, p.hyaw, p.hlean, 0);
    turn(W.chest, p.cyaw, p.clean, p.croll);
    turn(W.head, p.nyaw, p.nlean, p.nroll);
    W.torso.slerpQuaternions(W.hips, W.chest, 0.5);
    W.neck.slerpQuaternions(W.chest, W.head, 0.5);
    W.clN.copy(W.chest);
    W.clB.copy(W.chest);
    const h = (tpl.leg[0] + tpl.leg[1]) * p.hh + tpl.ankle + tpl.hipDrop;
    B.hips.position.set(p.hx * s, h, p.hz * s);
    P.root.set(0, 0, 0);
    for (const n of ['hips', 'torso', 'chest', 'neck', 'head']) this.set(n);
    const t = this.t || (this.t = V()), o = this.o || (this.o = V());
    for (const [S, x, y, z, yaw, pit] of [['N', p.fx, p.fy, p.fz, p.fyaw, p.fpit], ['B', p.gx, p.gy, p.gz, p.gyaw, p.gpit]]) {
      this.P['hip' + S].copy(tpl.offset['hip' + S]).applyQuaternion(W.hips).add(P.hips);
      t.set(Math.min(x * s, this.stop - 0.06), y * s + tpl.ankle, z * s);
      // Knees point where the toes and hips point.
      o.set(1, 0.25, 0).applyAxisAngle(Y, (yaw + p.hyaw) / 2);
      this.limb('hip' + S, 'kn' + S, 'ft' + S, tpl.leg, t, o, true);
      W['ft' + S].setFromAxisAngle(Y, yaw).multiply(q1.setFromAxisAngle(Z, pit));
      this.set('hip' + S);
      this.set('kn' + S);
      this.set('ft' + S);
    }
    for (const [S, x, y, z, a, b, c] of [['N', p.rx, p.ry, p.rz, p.ra, p.rb, p.rc], ['B', p.lx, p.ly, p.lz, p.la, p.lb, p.lc]]) {
      // A raised arm lifts the shoulder with it.
      const lift = THREE.MathUtils.clamp((y - 0.3) * 0.35, 0, 0.4) * (S === 'N' ? -1 : 1);
      W['cl' + S].copy(W.chest).multiply(q1.setFromAxisAngle(X, lift));
      this.set('cl' + S);
      this.P['sh' + S].copy(tpl.offset['sh' + S]).applyQuaternion(W['cl' + S]).add(P['cl' + S]);
    }
    const mid = this.mid || (this.mid = V());
    mid.addVectors(P.shN, P.shB).multiplyScalar(0.5);
    for (const [S, x, y, z, a, b, c] of [['N', p.rx, p.ry, p.rz, p.ra, p.rb, p.rc], ['B', p.lx, p.ly, p.lz, p.la, p.lb, p.lc]]) {
      t.set(x, y, z).multiplyScalar(this.armLen).add(mid);
      t.x = Math.min(t.x, this.stop);
      o.set(a, b, c);
      this.limb('sh' + S, 'el' + S, 'ha' + S, tpl.arm, t, o, false);
      W['ha' + S].copy(W['el' + S]);
      this.set('sh' + S);
      this.set('el' + S);
      this.set('ha' + S);
    }
  }
  // The middle of a fist, inside the root.
  fist(S, out) {
    return out.set(0, -0.09 * this.scale, 0).applyQuaternion(this.W['ha' + S]).add(this.P['ha' + S]);
  }
  face(name, v) {
    this.mesh.morphTargetInfluences[this.tpl.faces[name]] = v;
  }
  dispose() {
    this.mat.dispose();
    this.mesh.skeleton.dispose();
  }
}

// A still pose for the score bar and the fighter cards.
export function stillPose(rig, name) {
  rig.apply(POSES[name]);
  rig.face('angry', 0.45);
}

// ---------- A fighter in the match ----------
export class Body {
  constructor(tpl, world, side, gx) {
    this.world = world;
    this.side = side;
    this.gx = gx;
    this.rig = new Rig(tpl);
    this.root = this.rig.root;
    this.cur = null;
    this.goal = {};
    this.tilt = 0;
    this.f = { angry: 0.3, pain: 0, smile: 0, blink: 0 };
    this.yaw = side ? Math.PI : 0;
    // Snowball held in the hand while winding up a throw.
    this.ball = new THREE.Mesh(world.ballGeo, world.snowMat);
    this.ball.castShadow = true;
    this.root.add(this.ball);
    // Ice shield while blocking, and the ice block on a knockout.
    this.shield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 6), new THREE.MeshPhongMaterial({ color: '#bfeaff', emissive: '#3a7fb0', transparent: true, opacity: 0.5, shininess: 120, depthWrite: false }));
    this.shield.rotation.z = Math.PI / 2;
    this.ice = new THREE.Mesh(world.iceGeo, world.iceMat);
    this.blob = new THREE.Mesh(world.blobGeo, world.blobMat.clone());
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.renderOrder = 1;
    world.scene.add(this.shield, this.ice, this.blob, this.root);
  }
  dispose() {
    this.world.scene.remove(this.root, this.shield, this.ice, this.blob);
    this.rig.dispose();
    this.shield.geometry.dispose();
    this.shield.material.dispose();
    this.blob.material.dispose();
  }
  // Which pose the fighter is heading for, and how fast.
  target(p, m) {
    const st = p.state, k = p.atk, t = m.clock + this.side * 1.7;
    if (st === 'atk' && k) {
      const a = k.a, name = STRIKE[k.type], on = a.start + (a.active || 0);
      const thrown = a.proj ? a.start + 0.1 : on;
      if (k.t < a.start) return [POSES[name + '0'], 30];
      if (k.t < thrown) return [POSES[name + '1'], 75];
      // Hold the follow-through for a moment, then come back to guard.
      const u = (k.t - thrown) / Math.max(0.01, on + a.rec - thrown);
      if (u < 0.3) return [POSES[name + '1'], 40];
      return [p.grounded ? STANCE : POSES.jump, 15];
    }
    const g = this.g || (this.g = {});
    const breath = Math.sin(t * 2.6);
    switch (st) {
      case 'walk': {
        // Planted feet travel back with the snow while the other one steps.
        Object.assign(g, STANCE);
        const way = Math.sign(p.vx) * p.facing || 1, reach = 0.33;
        const step = (u) => {
          u -= Math.floor(u);
          return u < 0.5 ? [reach * (1 - 4 * u), 0] : [reach * (4 * u - 3), Math.sin((u - 0.5) * TAU) * 0.13];
        };
        const ph = p.walk / TAU, r = step(ph), l = step(ph + 0.5);
        g.fx = -0.1 + r[0] * way; g.fy = r[1]; g.fpit = r[1] * -2; g.fyaw = -0.6;
        g.gx = 0.1 + l[0] * way; g.gy = l[1]; g.gpit = l[1] * -2;
        g.hh = 0.93 + Math.cos(ph * TAU * 2) * 0.012;
        g.hyaw = -0.5 + Math.sin(ph * TAU) * 0.12;
        g.cyaw = -0.75 - Math.sin(ph * TAU) * 0.1;
        g.hlean = 0.06 + way * 0.05;
        g.clean = 0.16 + way * 0.06;
        g.rx += Math.sin(ph * TAU) * 0.06;
        g.lx -= Math.sin(ph * TAU) * 0.06;
        return [g, 32];
      }
      case 'block': return [POSES.block, 26];
      case 'jump': return [POSES.jump, 14];
      case 'duck': {
        if (p.ammo >= 3) return [POSES.duck, 20];
        Object.assign(g, POSES.scoop);
        g.rx += Math.sin(m.clock * 13) * 0.22;
        return [g, 20];
      }
      case 'stun': return [POSES.stun, 26];
      case 'down': return p.downT > 0.66 ? [POSES.rise, 12] : [POSES.down, 16];
      case 'ko': return [POSES.ko, 20];
      case 'win': {
        Object.assign(g, POSES.win);
        g.ry += Math.sin(m.clock * 5) * 0.05;
        g.hh += breath * 0.004;
        return [g, 7];
      }
      default: {
        // Guard, never quite still.
        Object.assign(g, STANCE);
        g.hh += Math.sin(t * 5.2) * 0.009;
        g.hx += Math.sin(t * 2.6) * 0.012;
        g.clean += breath * 0.018;
        g.ry += breath * 0.025;
        g.ly += Math.sin(t * 2.6 + 0.7) * 0.03;
        g.lx += Math.sin(t * 1.9) * 0.03;
        return [g, 14];
      }
    }
  }
  update(p, m, dt) {
    const rig = this.rig, k = p.atk, st = p.state;
    const hidden = p.buried || (m.finish && m.finish.tgt === p && m.finish.thud);
    this.root.visible = !hidden;
    const x = this.gx(p.x), y = p.y / 100;
    // Turn to face the other way through the camera side.
    const want = p.facing > 0 ? 0 : Math.PI;
    this.yaw += (want - this.yaw) * (1 - Math.exp(-dt * 16));
    const [pose, rate] = this.target(p, m);
    const goal = p.facing > 0 ? pose : mirrored(pose, this.goal);
    if (!this.cur) this.cur = Object.assign({}, goal);
    const e = 1 - Math.exp(-dt * rate);
    for (const key of KEYS) this.cur[key] += (goal[key] - this.cur[key]) * e;
    // Strikes land on the other fighter's body instead of passing through it.
    const op = m.players[1 - p.side], ahead = ((op.x - p.x) / 100) * p.facing;
    const near = st === 'atk' && !k.a.dash && ahead > 0 && Math.abs(op.y - p.y) < op.c.h;
    rig.stop = near ? Math.max(0.35, ahead - op.c.w * 0.005) : 99;
    rig.apply(this.cur);
    // Only a knockdown tips the whole body over; every other lean is part of the pose.
    const tl = st === 'down' ? p.tilt : 0;
    this.tilt += (tl - this.tilt) * (1 - Math.exp(-dt * 30));
    const sq = 1 + (p.sq - 1) * 0.35;
    this.root.scale.set(2 - sq, sq, 2 - sq);
    this.root.position.set(x, y + Math.abs(Math.sin(this.tilt)) * 0.12, 0);
    this.root.quaternion.setFromAxisAngle(Y, this.yaw).multiply(q1.setFromAxisAngle(Z, -this.tilt));
    // Snowball in the throwing hand (both hands for the boulder).
    const winding = k && k.a.proj && !k.spawned && !hidden;
    this.ball.visible = !!winding;
    if (winding) {
      const S = p.facing > 0 ? 'N' : 'B';
      rig.fist(S, this.ball.position);
      const grow = Math.min(1, k.t / k.a.start + 0.3);
      if (k.type === 'boulder') {
        this.ball.position.add(rig.fist(S === 'N' ? 'B' : 'N', v0)).multiplyScalar(0.5);
        this.ball.position.x += 0.12;
        this.ball.scale.setScalar(0.3 * grow);
      } else {
        this.ball.position.x += 0.04;
        this.ball.scale.setScalar((k.type === 'lob' ? 0.13 : 0.1) * grow);
      }
    }
    // Face: set and focused in guard, gritted on a strike, hurt when hit.
    const hurt = st === 'stun' || st === 'down' || st === 'ko' ? 1 : p.hurt * 0.8;
    const want2 = { pain: hurt, angry: hurt > 0.4 || st === 'win' ? 0 : st === 'atk' ? 1 : 0.4, smile: st === 'win' ? 0.9 : 0, blink: p.blink ? 1 : 0 };
    for (const n in want2) {
      this.f[n] += (want2[n] - this.f[n]) * (1 - Math.exp(-dt * (n === 'blink' ? 40 : 18)));
      rig.face(n, this.f[n]);
    }
    // A quick flash on a hit, and icy blue when frozen.
    const fl = p.flash * 0.07, fr = p.frozen ? Math.min(1, p.freezeT * 2.5) : 0;
    rig.mat.emissive.setRGB(fl + fr * 0.03, fl + fr * 0.12, fl + fr * 0.22);
    rig.mat.color.setRGB(1 - fr * 0.45, 1 - fr * 0.15, 1);
    this.extras(p, m, x, y, hidden);
  }
  // Shield, ice and the soft shadow under the feet.
  extras(p, m, x, y, hidden) {
    const sh = p.state === 'block' ? 0.45 + p.shield * 0.4 : p.shield * 0.6;
    this.shield.visible = sh > 0.03 && !hidden;
    if (this.shield.visible) {
      this.shield.position.set(x + p.facing * (p.c.w * 0.012 + 0.25), y + p.c.h * 0.0066, 0.15);
      this.shield.material.opacity = sh * 0.7;
      this.shield.rotation.y = Math.sin(m.clock * 3) * 0.1;
    }
    this.ice.visible = p.frozen && !p.buried;
    if (this.ice.visible) {
      const g = SG.ease.outBack(Math.min(1, p.freezeT * 2.5));
      this.ice.position.set(x, y + (p.c.h / 100) * 0.58 * g, 0);
      this.ice.scale.set(1.15 * g, (p.c.h / 100) * 1.16 * g, 1.0 * g);
      this.ice.rotation.y = 0.15;
    }
    const lift = Math.min(1, p.y / 250);
    this.blob.position.set(x, 0.012, 0);
    this.blob.scale.setScalar(1.35 * (p.c.w / 41) * (1 - lift * 0.4));
    this.blob.material.opacity = 0.55 * (1 - lift * 0.6);
    this.blob.visible = !hidden;
  }
}
