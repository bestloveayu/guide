// 寫實人物：Microsoft Rocketbox 角色（MIT 授權）
// - 角色 GLB 放在 assets/people/，延遲載入；尚未載入完成時由程式化人物代替
// - 旅客：把「坐姿＋上半身動作」烘焙成靜態網格（效能好），近距離時才換成即時骨架動畫
// - 組員／機師／登機旅客：即時骨架動畫，介面與 art.js 的 makeCrew 相同（animate / setReach / setHead / setHarness）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';

const BASE = new URL('../assets/people/', import.meta.url).href;

export const ROSTER = {
  f: ['Female_Adult_01', 'Female_Adult_02', 'Female_Adult_04', 'Female_Adult_06', 'Female_Adult_07', 'Female_Adult_11', 'Female_Adult_13', 'Female_Adult_17'],
  m: ['Male_Adult_01', 'Male_Adult_02', 'Male_Adult_04', 'Male_Adult_06', 'Male_Adult_07', 'Male_Adult_08', 'Male_Adult_11', 'Male_Adult_15', 'Male_Adult_16'],
  fe: ['Female_Adult_09', 'Female_Adult_14'], me: ['Male_Adult_03', 'Male_Adult_13'],
  fc: ['Female_Child_01'], mc: ['Male_Child_01'],
  fv: ['Business_Female_01'], mv: ['Business_Male_01'],
  crewF: ['Business_Female_02', 'Business_Female_03', 'Business_Female_01'], crewM: ['Business_Male_01'],
  captain: 'Pilot_Male_02', fo: 'Pilot_Female_01',
};
export const CREW_MODELS = [
  ['Business_Female_02', '寫實・女（短髮）'], ['Business_Female_03', '寫實・女（盤髮）'], ['Business_Female_01', '寫實・女（長髮）'],
  ['Business_Male_01', '寫實・男'], ['classic', '經典（程式化）'],
];
// 坐姿時的上半身動作（取自站姿動畫的手臂／頭部）
const UPPER = /^Bip01_(Neck|Head|[LR]_(Clavicle|UpperArm|Forearm|Hand|Finger\d+))\./;
const POSES = ['sit', 'sit', 'phone', 'docs', 'drink', 'listen', 'idle2'];

const S = { lib: new Map(), anims: {}, animP: {}, listeners: new Set(), enabled: true, failed: false, cache: new Map() };

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const isF = (name) => /Female/.test(name);

async function fetchGlb(name) {
  // 一般伺服器直接給 .glb；部分靜態託管只允許文字檔，則改讀 base64 的 .glb.txt
  const tryGlb = async () => {
    try {
      const r = await fetch(BASE + name + '.glb');
      if (r.ok) { const b = await r.arrayBuffer(); if (b.byteLength > 12 && new Uint32Array(b, 0, 1)[0] === 0x46546c67) return b; }
    } catch (e) { /* 改用 .txt */ }
    return null;
  };
  // 第一個檔案先探測主機支不支援 .glb，其餘等結果，避免一次產生大量 404
  if (!S.probe) S.probe = tryGlb().then((b) => { S.txt = !b; return b; });
  else await S.probe;
  if (S.first === undefined) { S.first = name; const b = await S.probe; if (b) return b; }
  else if (!S.txt) { const b = await tryGlb(); if (b) return b; }
  const r2 = await fetch(BASE + name + '.glb.txt');
  if (!r2.ok) throw new Error('people: ' + name);
  const bin = atob((await r2.text()).trim());
  const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}
function parse(buf) { return new Promise((ok, err) => new GLTFLoader().parse(buf, '', ok, err)); }

function loadAnims(g) {
  const key = g ? 'f' : 'm';
  if (!S.animP[key]) S.animP[key] = fetchGlb('anims_' + key).then(parse).then((gl) => {
    let restY = 0.92; gl.scene.traverse((o) => { if (o.name === 'Bip01') restY = o.position.y; });
    S.anims[key] = { clips: gl.animations, restY };
  });
  return S.animP[key];
}

// 開始載入（不等待）；完成後通知監聽者重建場景
export function request(names) {
  if (!S.enabled || S.failed) return;
  for (const n of names) {
    if (!n || n === 'classic' || S.lib.has(n)) continue;
    const e = { name: n, ready: false };
    S.lib.set(n, e);
    Promise.all([fetchGlb(n).then(parse), loadAnims(isF(n))]).then(([gl]) => {
      prepare(e, gl);
      e.ready = true;
      clearTimeout(S.notifyT);
      S.notifyT = setTimeout(() => S.listeners.forEach((f) => f()), 250);
    }).catch((err) => { console.warn(err); e.failed = true; });
  }
}
export function onLoaded(f) { S.listeners.add(f); return () => S.listeners.delete(f); }
export function ready(name) { const e = S.lib.get(name); return !!(e && e.ready); }
export function setEnabled(on) { S.enabled = on; }
export function enabled() { return S.enabled; }

function prepare(e, gl) {
  e.scene = gl.scene;
  e.female = isF(e.name);
  e.mats = {};
  gl.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    e.mats[m.name] = m;
    m.side = m.name === 'hair' ? THREE.DoubleSide : THREE.FrontSide;
    if (m.name === 'head' && m.normalMap) m.normalScale.set(0.7, 0.7);
    if (m.name === 'body') m.roughness = 0.82;
    if (m.name === 'head') m.roughness = 0.58;
    m.envMapIntensity = 0.3;
    o.castShadow = m.name !== 'glasses'; o.receiveShadow = true;
    o.frustumCulled = false;
  });
  // 骨架綁定姿勢的髖部高度 → 讓動畫的根位移依身高縮放（兒童不會浮起來）
  let sm = null; gl.scene.traverse((o) => { if (o.isSkinnedMesh && !sm) sm = o; });
  const bi = sm.skeleton.bones.findIndex((b) => b.name === 'Bip01_Pelvis');
  e.hipY = bi < 0 ? 0 : new THREE.Matrix4().copy(sm.skeleton.boneInverses[bi]).invert().elements[13];
  const A = S.anims[e.female ? 'f' : 'm'];
  const k = e.hipY > 0.2 ? e.hipY / A.restY : 1;
  e.clips = new Map();
  for (const c of A.clips) {
    const cc = c.clone();
    for (const tr of cc.tracks) {
      if (tr.name !== 'Bip01.position') continue;
      const v = tr.values;
      for (let i = 0; i < v.length; i += 3) { v[i] = 0; v[i + 1] *= k; v[i + 2] = 0; } // 原地播放，不要根位移
    }
    e.clips.set(c.name, cc);
  }
  e.mixClips = new Map();
}

// 坐姿＋上半身動作的組合動畫
function sitClip(e, upper) {
  if (!upper || upper === 'sit') return e.clips.get('sit');
  const key = 'sit+' + upper;
  if (e.mixClips.has(key)) return e.mixClips.get(key);
  const sit = e.clips.get('sit'), up = e.clips.get(upper);
  if (!up) return sit;
  const tracks = sit.tracks.filter((t) => !UPPER.test(t.name)).concat(up.tracks.filter((t) => UPPER.test(t.name)));
  const c = new THREE.AnimationClip(key, up.duration, tracks);
  e.mixClips.set(key, c);
  return c;
}

// ---------- 依旅客資料挑角色 ----------
export function pickPassenger(p) {
  const h = hash(p.seat + (p.name || '') + p.type);
  const fem = (h >>> 3) % 100 < 52;
  let list;
  if (p.type === 'child') list = fem ? ROSTER.fc : ROSTER.mc;
  else if (p.type === 'elder') list = fem ? ROSTER.fe : ROSTER.me;
  else if (p.type === 'vip') list = fem ? ROSTER.fv : ROSTER.mv;
  else list = fem ? ROSTER.f : ROSTER.m;
  return list[(h >>> 9) % list.length];
}
export function poseFor(p) {
  const h = hash(p.seat + 'pose');
  if (p.type === 'child' || p.type === 'medical') return 'sit';
  if (p.type === 'drunk') return 'drink';
  return POSES[h % POSES.length];
}

// 軀幹骨骼世界位置
function boneWorld(root, name, v = new THREE.Vector3()) {
  let b = null; root.traverse((o) => { if (o.name === name) b = o; });
  return b ? b.getWorldPosition(v) : v.set(0, 0, 0);
}

// ---------- 旅客：烘焙成靜態網格 ----------
const _m = new THREE.Matrix4(), _acc = new Float32Array(16);
function bakeSkinned(sm) {
  const g = sm.geometry, pos = g.attributes.position, nor = g.attributes.normal;
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const sk = sm.skeleton; sk.update();
  const n = pos.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
  const bm = sk.boneMatrices, bind = sm.bindMatrix, bindI = sm.bindMatrixInverse;
  const world = new THREE.Matrix4().multiplyMatrices(sm.matrixWorld, bindI);
  const v = new THREE.Vector3(), nn = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (let i = 0; i < n; i++) {
    _acc.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k); if (!w) continue;
      const o = si.getComponent(i, k) * 16;
      for (let q = 0; q < 16; q++) _acc[q] += bm[o + q] * w;
    }
    _m.fromArray(_acc).premultiply(world).multiply(bind);
    v.fromBufferAttribute(pos, i).applyMatrix4(_m); P.set([v.x, v.y, v.z], i * 3);
    nm.setFromMatrix4(_m); nn.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); N.set([nn.x, nn.y, nn.z], i * 3);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('uv', g.attributes.uv);
  out.setIndex(g.index);
  out.computeBoundingSphere();
  return out;
}

// 世界座標下旋轉骨骼（Rocketbox 面向 +z、側向軸為 x：負角度 = 往後仰／抬頭／抬膝）
const _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion();
function worldRot(b, axis, ang) {
  if (!b) return;
  b.getWorldQuaternion(_wq); b.parent.getWorldQuaternion(_pq);
  _rq.setFromAxisAngle(axis, ang);
  b.quaternion.copy(_pq.invert().multiply(_rq).multiply(_wq));
  b.updateMatrixWorld(true);
}
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
// 姿勢的骨架根節點（面向 +z），供烘焙與即時動畫共用
// adj：{ lean 椅背後仰, pitch/yaw 頭部, feet 讓腳踩到地板（座椅髖部高度） }
function posed(e, clip, time, adj) {
  const root = skClone(e.scene);
  const mixer = new THREE.AnimationMixer(root);
  const a = mixer.clipAction(clip); a.play(); a.time = time; mixer.update(0);
  root.updateMatrixWorld(true);
  if (adj) {
    const B = {}; root.traverse((o) => { if (o.isBone) B[o.name] = o; });
    adjustSeated(B, adj);
  }
  return root;
}
function adjustSeated(B, adj) {
  if (adj.lean) worldRot(B.Bip01_Spine, AX, -adj.lean);
  if (adj.feet != null) {
    // 抬膝：大腿上抬、小腿反向補償，讓腳踝落在地板上方約 9 cm
    const hip = B.Bip01_Pelvis.getWorldPosition(new THREE.Vector3());
    for (const s of ['L', 'R']) {
      const th = B[`Bip01_${s}_Thigh`], ca = B[`Bip01_${s}_Calf`], ft = B[`Bip01_${s}_Foot`]; if (!th || !ca || !ft) continue;
      const tp = th.getWorldPosition(new THREE.Vector3()), kp = ca.getWorldPosition(new THREE.Vector3()), fp = ft.getWorldPosition(new THREE.Vector3());
      const lift = (0.09 - adj.feet) - (fp.y - hip.y);
      if (lift <= 0) continue;
      const len = tp.distanceTo(kp);
      const ang = Math.asin(Math.min(0.9, lift / Math.max(0.2, len)));
      worldRot(th, AX, -ang); worldRot(ca, AX, ang);
    }
  }
  if (adj.pitch || adj.yaw) { worldRot(B.Bip01_Neck, AX, -(adj.pitch || 0) * 0.5); worldRot(B.Bip01_Head, AX, -(adj.pitch || 0) * 0.5); worldRot(B.Bip01_Head, AY, adj.yaw || 0); }
}

// 旅客坐姿模型：原點 = 座椅中心地板，面向 -x（與 art.js passengerGeometry 相同）
export const SEAT_HIP = new THREE.Vector3(0.1, 0.6, 0);
export function seated(name, p) {
  const e = S.lib.get(name); if (!e || !e.ready) return null;
  const pose = poseFor(p);
  const h = hash(p.seat + p.name);
  const variant = h % 3;
  const key = name + '|' + pose + '|' + variant;
  let parts = S.cache.get(key);
  if (!parts) {
    const clip = sitClip(e, pose);
    const time = clip.duration * (0.2 + 0.25 * variant);
    const down = pose === 'docs' || pose === 'phone';
    const adj = { lean: 0.2, feet: SEAT_HIP.y, pitch: down ? 0 : 0.18 + ((h >>> 5) % 5) * 0.03, yaw: ((h >>> 9) % 9 - 4) * 0.07 };
    const root = posed(e, clip, time, adj);
    const hip = boneWorld(root, 'Bip01_Pelvis');
    // 面向 -x：Rocketbox 面向 +z，繞 y 轉 -90°
    const xf = new THREE.Matrix4().makeRotationY(-Math.PI / 2);
    const hipR = hip.clone().applyMatrix4(xf);
    xf.premultiply(new THREE.Matrix4().makeTranslation(SEAT_HIP.x - hipR.x, SEAT_HIP.y - hipR.y, -hipR.z));
    parts = [];
    root.traverse((o) => { if (o.isSkinnedMesh) { const gg = bakeSkinned(o); gg.applyMatrix4(xf); parts.push({ geo: gg, mat: o.material }); } });
    const headW = boneWorld(root, 'Bip01_Head').applyMatrix4(xf);
    parts.headY = headW.y;
    S.cache.set(key, parts);
  }
  const g = new THREE.Group();
  for (const pt of parts) { const m = new THREE.Mesh(pt.geo, pt.mat); m.castShadow = pt.mat.name !== 'glasses'; m.receiveShadow = true; g.add(m); }
  g.userData.headY = parts.headY;
  g.userData.avatar = name; g.userData.pose = pose;
  return g;
}

// ---------- 制服染色：只改深色、低彩度的西裝布料，保留膚色與白襯衫 ----------
function tintMat(src, color) {
  const m = src.clone();
  const col = new THREE.Color(color);
  m.userData.tint = { value: new THREE.Vector3(col.r, col.g, col.b) };
  m.userData.obc = (sh) => {
    sh.uniforms.uTint = m.userData.tint;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTint;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 c = diffuseColor.rgb;
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
    float sat = (mx - mn) / max(mx, 1e-3);
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    float k = (1.0 - smoothstep(0.12, 0.3, sat)) * (1.0 - smoothstep(0.16, 0.32, lum));
    vec3 tl = uTint * (0.35 + lum * 3.2);
    diffuseColor.rgb = mix(c, tl, k);
  }`);
  };
  m.userData.obcKey = 'tint';
  m.onBeforeCompile = m.userData.obc;
  m.customProgramCacheKey = () => 'tint';
  return m;
}

// ---------- 即時骨架角色（面向 +x，介面與 makeCrew 相同） ----------
// opts: { tint, harness, pose:'sit'|'phone'..., seatHip:Vector3（坐下時髖部在群組內的位置）, hideAcc }
export function rig(name, opts = {}) {
  const e = S.lib.get(name); if (!e || !e.ready) return null;
  const root = skClone(e.scene);
  if (opts.tint) {
    const cache = new Map();
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material.name === 'body') { if (!cache.has(o.material)) cache.set(o.material, tintMat(o.material, opts.tint)); o.material = cache.get(o.material); }
    });
  }
  root.traverse((o) => { if (o.isMesh) { o.castShadow = o.material.name !== 'glasses'; o.receiveShadow = true; o.frustumCulled = false; } });
  const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; inner.add(root);
  const g = new THREE.Group(); g.add(inner);
  const mixer = new THREE.AnimationMixer(root);
  const bones = {}; root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  // 坐下時把髖部對齊座椅
  const sitC = sitClip(e, opts.pose);
  const tmp = posed(e, sitC, sitC.duration * 0.3);
  const hipSit = boneWorld(tmp, 'Bip01_Pelvis');
  const seatHip = opts.seatHip || new THREE.Vector3(0.02, 1.0, 0);
  // inner 轉 +90°：Rocketbox 的 (x,z) → 群組 (z,-x)
  const sitOff = new THREE.Vector3(seatHip.x - hipSit.z, seatHip.y - hipSit.y, seatHip.z + hipSit.x);
  const acts = new Map();
  const act = (c) => { let a = acts.get(c.name); if (!a) { a = mixer.clipAction(c); acts.set(c.name, a); } return a; };
  let cur = null, curName = '';
  const play = (nm, fade = 0.3) => {
    if (nm === curName) return;
    const c = nm.startsWith('sit') ? sitClip(e, nm.slice(4) || null) : (e.clips.get(nm) || e.clips.get('idle'));
    const a = act(c);
    a.reset(); a.setEffectiveWeight(1); a.play();
    if (cur) cur.crossFadeTo(a, fade, false);
    a.time = Math.random() * c.duration * 0.5;
    cur = a; curName = nm;
  };
  // 四點式安全帶（組員／機師座椅）
  let harness = null;
  if (opts.harness !== false) {
    harness = new THREE.Group();
    const beltM = new THREE.MeshStandardMaterial({ color: '#8f959f', roughness: 0.8 });
    const buckM = new THREE.MeshStandardMaterial({ color: '#d5d9de', metalness: 0.9, roughness: 0.25 });
    harness.userData.parts = { beltM, buckM };
    harness.visible = false; g.add(harness);
  }
  const buildHarness = () => {
    if (!harness || harness.children.length) return;
    // 依目前姿勢的骨骼位置擺放
    g.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
    const at = (n) => bones[n].getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const neck = at('Bip01_Neck'), pel = at('Bip01_Pelvis'), sp = at('Bip01_Spine2');
    const { beltM, buckM } = harness.userData.parts;
    const fx = Math.max(neck.x, sp.x) + 0.1;
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(neck.x - 0.02, neck.y - 0.02, s * 0.09), b = new THREE.Vector3(fx, pel.y + 0.1, s * 0.05);
      const len = a.distanceTo(b);
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.012, len, 0.05), beltM);
      st.position.copy(a).add(b).multiplyScalar(0.5); st.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      harness.add(st);
    }
    const lap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.42), beltM); lap.position.set(pel.x + 0.13, pel.y + 0.02, 0); harness.add(lap);
    const rot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 20), buckM); rot.rotation.z = Math.PI / 2; rot.position.set(fx + 0.01, pel.y + 0.1, 0); harness.add(rot);
  };
  let reach = 0, headOn = true, seatedNow = false, action = null;
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), wq = new THREE.Quaternion(), pq = new THREE.Quaternion();
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), up = new THREE.Vector3();
  // 世界座標下把骨骼方向轉向目標（與動畫混合）
  const aim = (bn, child, target, k) => {
    const b = bones[bn], c = bones[child]; if (!b || !c || k <= 0) return;
    b.getWorldPosition(vA); c.getWorldPosition(vB);
    const cur = vB.sub(vA).normalize();
    q0.setFromUnitVectors(cur, target);
    q1.identity().slerp(q0, k);
    b.getWorldQuaternion(wq); b.parent.getWorldQuaternion(pq);
    b.quaternion.copy(pq.invert().multiply(q1).multiply(wq));
    b.updateMatrixWorld(true);
  };
  g.userData.setReach = (k) => { reach = k; };
  g.userData.setHead = (v) => { headOn = v; };
  g.userData.setHarness = (on) => { if (harness) { if (on) buildHarness(); harness.visible = on; } };
  g.userData.setAction = (nm) => { action = nm; };
  g.userData.setSitPose = (nm) => { opts.pose = nm; };
  g.userData.isRig = true; g.userData.avatar = name;
  let last = -1;
  g.userData.animate = (t, moving, seated, dt = 0.016) => {
    const want = seated ? 'sit' + (opts.pose && opts.pose !== 'sit' ? '+' + opts.pose : '') : moving ? 'walk' : (action || 'idle');
    play(want, last < 0 ? 0 : 0.3);
    if (seated !== seatedNow || last < 0) { seatedNow = seated; inner.position.copy(seated ? sitOff : new THREE.Vector3()); }
    mixer.update(last < 0 ? 0 : Math.min(0.1, Math.max(0, dt)));
    last = t;
    if (seated) { g.updateMatrixWorld(true); adjustSeated(bones, { lean: opts.lean ?? 0.1, feet: opts.seatFloorHip ?? 0.6 }); }
    if (bones.Bip01_Head) bones.Bip01_Head.scale.setScalar(headOn ? 1 : 0.001);
    if (reach > 0.01) {
      g.updateMatrixWorld(true);
      // 往上方前側伸手（置物櫃、遞物）
      g.getWorldQuaternion(wq);
      for (const s of ['L', 'R']) {
        up.set(0.45, 0.88, s === 'L' ? 0.1 : -0.1).normalize().applyQuaternion(wq);
        aim(`Bip01_${s}_UpperArm`, `Bip01_${s}_Forearm`, up, reach * 0.9);
        aim(`Bip01_${s}_Forearm`, `Bip01_${s}_Hand`, up, reach * 0.9);
      }
    }
  };
  g.userData.animate(0, false, false, 0);
  return g;
}

// 預估一個劇本需要的角色（優先載入）
export function needed(passengers, crewModel) {
  const set = new Set();
  if (crewModel && crewModel !== 'classic') set.add(crewModel);
  ROSTER.crewF.forEach((n) => set.add(n)); ROSTER.crewM.forEach((n) => set.add(n));
  set.add(ROSTER.captain); set.add(ROSTER.fo);
  (passengers || []).forEach((p) => set.add(pickPassenger(p)));
  return [...set];
}
