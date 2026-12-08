---
name: rocketbox-people
description: 把 Microsoft Rocketbox 寫實人物（FBX + TGA）轉成網頁用的輕量 GLB（WebP 貼圖、公尺單位、每材質一次繪製），並在 three.js 場景中當旅客／組員／NPC 使用：挑角色、套用共用 Bip01 動畫、坐姿烘焙成靜態網格、即時骨架角色、制服染色、Artifact 用 .glb.txt。當使用者要「換成寫實人物」「加 Rocketbox 角色」「新增/轉檔人物模型」「人物動作（走路、坐下、說話）」「把雨夜遊戲的人物用到別的專案」時使用。
---

# Rocketbox 寫實人物管線

本專案（`cabin/`）與雨夜遊戲《長眠簿》都用這套流程。成品範例：`cabin/js/people.js`、`cabin/assets/people/`。

## 先決條件

- Node 與 Playwright（雲端環境已內建 Chromium；不要重裝 Playwright）。
- Python 3 + Pillow（`pip install pillow`）。
- 網路可連 github.com（Rocketbox 庫很大，**只做稀疏、blobless 複製**）。若 GitHub API 被擋，`add_repo` 可能回報「可匿名讀取」，直接 `git clone` 即可。

## 流程（每一步都已驗證）

```bash
SK=.claude/skills/rocketbox-people/scripts
WORK=<暫存工作區>        # 放在 scratchpad，不要放進 repo
LIST="Adults/Female_Adult_01 Adults/Male_Adult_08 Professions/Pilot_Male_02 Children/Female_Child_01"
```

1. **工作區與稀疏下載**：`RB=~/microsoft-rocketbox PORT=3020 bash $SK/setup.sh $WORK "$LIST"`
   - 只抓 `Export/<名>.fbx` 與 `Textures/*_color.tga`、`*_normal.tga`（每位約 10–20 MB）。
   - 安裝 three@0.160.0，建立 `three`、`fbx` symlink，在背景啟動 `http.server`。
2. **貼圖 → WebP 512px**：`cd $WORK && python3 $SK/rb_tex.py $RB tex <名稱...>`
   - 產出 `tex/<名>/{body,head}_{color,normal}.webp`、`opacity_color.webp`（頭髮）、`glasses_opacity_color.webp`、`hat_color.webp`。
3. **FBX → GLB**：`PORT=3020 node $SK/rb_convert.js out $LIST`，在瀏覽器內用 FBXLoader 與 GLTFExporter 完成以下處理：
   - 公分 → 公尺：幾何、骨骼位移、`boneInverses` 的平移一起乘 0.01。
   - 兒童骨架 `Bip02*` 改名為 `Bip01*`，才能共用動畫。
   - 材質前綴（`f015_`、`cf001_`）去掉後，依固定名稱重建：
     - `head`／`body`：PBR + 法線；
     - `hair`：由 opacity 而來，alphaTest 0.42、DoubleSide；
     - `glasses`：透明；
     - 其他（如 `hat`）用 `<key>_color`。
   - 只留 position、normal、uv、skinIndex、skinWeight，再執行 `mergeVertices`，並把同材質的群組合併成一次繪製。
4. **重新打包**：`python3 $SK/rb_repack.py out/<名>.raw.glb tex/<名> out/<名>.glb`
   - GLTFExporter 會把貼圖存成 PNG（約 2 MB）；這步換回 WebP，**並上下翻轉**（glTF 的 UV 原點在左上）。成品每位約 450–720 KB。
5. **目視檢查**（一定要看）：`PORT=3020 node $SK/rb_view.js check.png anims/anims_f.glb idle,sit,walk out/A.glb out/B.glb out/C.glb`
   - `W=1800 H=300` 環境變數可排一整列做角色總覽。
   - `python3 $SK/glbinfo.py out/*.glb` 會列出材質、貼圖格式、三角形數與節點名稱。

## 動畫

- 共用動畫包：`cabin/assets/people/anims_f.glb`、`anims_m.glb`（女／男各一份，Bip01 骨架）。可用片段：
  - 待機：`idle idle2`
  - 說話：`talk talk2 talk_sad talk_angry talk_happy talk_worried`
  - 聆聽：`listen listen_sad listen_worried`
  - 動作：`phone docs drink type`
  - 坐與走：`sit walk walkfast`
- GLTFLoader 會把節點名稱的空白改成底線，所以軌道名稱是 `Bip01_Pelvis.quaternion`；`Bip01.position` 是根位移。
- **依身高重定向**：把 `Bip01.position` 的 y 乘上「角色 `Bip01_Pelvis` 綁定高度 ÷ 動畫包 `Bip01` 靜止高度」，x、z 歸零（原地播放）。兒童與高矮不同的人都不會浮空或陷地。
- 坐姿加上半身動作：先拿 `sit` 的軌道，去掉頸、頭、鎖骨、手臂、手指的部分，再換成另一段動畫（如 `phone`）的同名軌道，合成一段新片段。

## 整合到 three.js 場景

細節與程式片段見 [reference/integration.md](reference/integration.md)。重點如下：

- **延遲載入與後援**：先顯示程式化人物；角色載入後通知場景就地替換，不重建整個場景。
- **大量旅客**：把坐姿烘焙成靜態網格（在 CPU 端做蒙皮，位置與法線都要轉換），同一個「角色 + 姿勢 + 變化」共用幾何。每位旅客約 3–4 次繪製。
- **坐姿對齊座椅**：用 `Bip01_Pelvis` 對到椅墊上方，脊椎往後仰約 0.2 rad，大腿上抬（小腿反向補償）讓腳踩到地板，頭微抬並隨機轉頭。
- **即時角色**：`SkeletonUtils.clone` 一份骨架，AnimationMixer 交叉淡入。介面和程式化人物一樣：`animate(t, moving, seated, dt)`、`setReach`、`setHead`、`setHarness`。
- **近距離才換即時動畫**：例如第一人稱 2.6 m 內最多 4 位，以及正在對話的旅客，說話片段依情緒選擇。
- **制服染色**：在 `map_fragment` 之後，只把深色、低彩度的西裝布料染成制服色，膚色和白襯衫保留。若場景已有其他 `onBeforeCompile` 修補，要串接，不能覆蓋。
- **第一人稱藏頭**：把 `Bip01_Head` 骨骼縮到 0.001，頭髮、帽子、眼鏡會一起消失。
- **Artifact 發佈**：靜態託管可能不接受 `.glb`，所以另存 base64 的 `<名>.glb.txt`（`base64 -w0`）。載入器先試 `.glb`（檢查 `glTF` 開頭），失敗就改讀 `.glb.txt`，並記住之後都讀 `.txt`。

## 角色挑選

已分類的名單（含長者、兒童、商務、機師）見 [reference/roster.md](reference/roster.md)。新增角色時，先排一列總覽圖確認年齡與服裝，再分類。

## 授權

Rocketbox 為 MIT 授權：把 `LICENSE.md` 複製成 `assets/people/ROCKETBOX_LICENSE.md`，並在 README 寫明出處。不可冒用真實航空公司品牌。

## 常見問題

| 症狀 | 原因與修正 |
|---|---|
| 貼圖錯位、臉在胸口 | repack 沒有上下翻轉 WebP |
| GLB 2 MB 以上 | 沒跑 `rb_repack.py`（仍是 PNG） |
| 每人 12 次以上繪製 | 沒有合併同材質群組 |
| 動畫 `No target node found` | 兒童骨架是 `Bip02`：用新版 `conv.html` 重轉 |
| 兒童浮在半空 | 根位移沒依髖部高度縮放 |
| 找不到 `Bip01` 骨骼 | `Bip01` 不在 `skeleton.bones` 裡，改用 `Bip01_Pelvis` 的 boneInverse |
| 坐在椅墊前緣、腳穿地板 | 對齊時把髖部往後移、仰脊椎、抬大腿 |
| 第一人稱看到自己頭部內側 | `setHead(false)`（縮頭骨） |
| 窗形光斑照穿牆打在人身上 | 新建的角色材質也要套用場景的遮罩修補（`winPatchTree`） |
| `setup.sh` 卡住 | 伺服器必須用 `setsid … </dev/null &` 脫離（已修正） |
