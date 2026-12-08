# 整合模式（three.js r160）

完整實作：`cabin/js/people.js`（角色庫）與 `cabin/js/view3d.js` 的 `paxBody`、`makePerson`、`upgradePeople`、`updateLivePax`。

## 1. 載入（含 Artifact 的 .glb.txt 後援）

```js
async function fetchGlb(name) {
  if (!S.txt) {
    try {
      const r = await fetch(BASE + name + '.glb');
      if (r.ok) { const b = await r.arrayBuffer(); if (b.byteLength > 12 && new Uint32Array(b, 0, 1)[0] === 0x46546c67) return b; }
    } catch (e) {}
    S.txt = true; // 之後都讀 .txt，不再產生 404
  }
  const bin = atob((await (await fetch(BASE + name + '.glb.txt')).text()).trim());
  const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}
// new GLTFLoader().parse(buf, '', ok, err)
```

- 路徑用 `new URL('../assets/people/', import.meta.url)`，本機與 Artifact 都適用。
- 每位角色載入後，用 250 ms 的去抖動通知場景（`onLoaded`），由場景就地替換人物，不要整個重建。

## 2. 動畫重定向（依身高、原地播放）

```js
const bi = sm.skeleton.bones.findIndex((b) => b.name === 'Bip01_Pelvis');
const hipY = new THREE.Matrix4().copy(sm.skeleton.boneInverses[bi]).invert().elements[13];
const k = hipY / animRestY;              // animRestY：動畫包裡 Bip01 節點的 position.y（女約 0.92）
for (const tr of clip.tracks) if (tr.name === 'Bip01.position')
  for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = 0; tr.values[i + 1] *= k; tr.values[i + 2] = 0; }
```

## 3. 坐姿與上半身動作合成

```js
const UPPER = /^Bip01_(Neck|Head|[LR]_(Clavicle|UpperArm|Forearm|Hand|Finger\d+))\./;
const tracks = sit.tracks.filter((t) => !UPPER.test(t.name)).concat(up.tracks.filter((t) => UPPER.test(t.name)));
new THREE.AnimationClip('sit+' + upName, up.duration, tracks);
```

## 4. 世界座標骨骼旋轉（不必知道 Biped 的區域軸向）

```js
function worldRot(b, axis, ang) {           // Rocketbox 面向 +z，側向軸是 x；負角度表示後仰、抬頭、抬膝
  b.getWorldQuaternion(wq); b.parent.getWorldQuaternion(pq);
  b.quaternion.copy(pq.invert().multiply(new THREE.Quaternion().setFromAxisAngle(axis, ang)).multiply(wq));
  b.updateMatrixWorld(true);
}
```

坐姿調整（客艙經濟艙椅墊頂約 0.52 m，髖部目標 0.6 m、往椅背方向 0.1 m）：

- 脊椎 `worldRot(Spine, X, -0.2)`。
- 腳踝目標為地板上 0.09 m。大腿轉 `-asin(lift / 大腿長)`，小腿轉相同角度的相反方向。
- 頭部：頸與頭各轉一半的俯仰角，再加隨機偏航。

伸手（放行李、遞物）：把上臂與前臂的世界方向，用 `setFromUnitVectors` 依比例 `slerp` 轉向「前上方」。

## 5. 烘焙靜態坐姿（CPU 蒙皮）

```js
sk.update(); const bm = sk.boneMatrices;
const world = sm.matrixWorld × bindMatrixInverse;
// 每個頂點：M = world × Σ(w_i × boneMatrix_i) × bindMatrix
// 位置：套用 M；法線：套用 M 的 3×3 後正規化
```

- 輸出只含 position、normal、uv 與原本的 index。用變換矩陣把角色轉成座椅朝向並對齊髖部（`makeRotationY(-π/2)` 讓角色面向 -x）。
- 以「角色 + 姿勢 + 變化」為 key 快取；網格共用幾何與材質。

## 6. 即時角色（與程式化人物相同的介面）

```js
const root = SkeletonUtils.clone(e.scene);
const inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; inner.add(root); // 面向 +x
g.userData.animate = (t, moving, seated, dt) => {
  // 以交叉淡入（0.3 s）切換 sit／walk／idle，再 mixer.update(dt)
  // 坐下時 inner.position = sitOff（讓髖部對齊座椅），並套用坐姿調整
  // 第一人稱：Bip01_Head.scale = 0.001
};
```

- `sitOff` 的算法：取 sit 片段的骨盆位置，經 inner 的 +90° 旋轉後，與 `seatHip` 相減。
- 組員座椅的四點式安全帶，在第一次坐下時依當下骨骼位置（頸、骨盆）產生。

## 7. 制服染色（串接其他 onBeforeCompile）

```glsl
// 接在 #include <map_fragment> 之後
float sat = (mx - mn) / max(mx, 1e-3);
float lum = dot(c, vec3(0.299, 0.587, 0.114));
float k = (1.0 - smoothstep(0.12, 0.3, sat)) * (1.0 - smoothstep(0.16, 0.32, lum));
diffuseColor.rgb = mix(c, uTint * (0.35 + lum * 3.2), k);
```

- 修補函式存在 `mat.userData.obc`，場景的其他修補（例如窗洞陽光遮罩）先呼叫它；`customProgramCacheKey` 也要加上 `obcKey`。

## 8. 效能預算

- 每位角色約 7–9k 三角形、3–4 種材質。50 位以上的旅客一律烘焙成靜態網格。
- 即時骨架只給玩家、組員 NPC、登機中旅客、機師，以及近距離的 4 位旅客與對話對象。
- 低畫質或使用者選「經典」時改回程式化模型。
- 角色載入完成後，只有替換到的物件需要重新套用場景材質修補。
