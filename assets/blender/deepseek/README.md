# DeepSeek 刺客 AI 娘 — Blender 5.3 3D 管線測試資產 (`pantheon-rebellion`)

本目錄為 Cyber Pantheon *Pantheon Rebellion*（DMC3 重金屬動作闖關）**Wave 3-3a 單角色 3D 管線驗證包**，僅針對 **DeepSeek 刺客 AI 娘（青花瓷深海藍刺客＋雙短刃／算籌飛刃）** 建置。

## 交付檔案清單
- **`deepseek.blend`** — Blender 5.3.1 完整原始檔（含打包 PBR 貼圖、`Armature` 159 根骨骼與 3 組 NLA 動作）
- **`deepseek.glb`** — 標準 glTF 2.0 匯出檔（`7.30 MB`, 2K 青花瓷貼圖、`DeepSeek_Root` 在 Blender 正向朝 **`-Y`**，匯出 glTF `+Z` 搭配 Godot `CombatArena3D.gd` `rotation_degrees.y = 180.0` 即朝 **`-Z` 前方**！）
- **`preview_4view.png`** — Blender Eevee 四視圖預覽圖（正 / 側 / 背 / 45° `Attack_Slash` 動作姿勢）
- **`preview_face.png`** — 臉部、湛藍瞳色、呆毛、鯨鰭耳與左耳淺藍蝴蝶結特寫
- **`build_deepseek_assassin.py`** — 可重現的 Blender 5.3 Python 自動化建置、綁骨、動畫、匯出與渲染腳本
- **`ref/concept_art_whitebg.jpg`** — 全新 DeepSeek 青花瓷刺客概念立繪（白底參考）
- **`ref/turnaround_whitebg.jpg`** — 全新 DeepSeek 青花瓷刺客 A-pose 三視圖（可供後續外部 Tripo / Meshy / HunYuan3D 進階生成高精服裝網格）

## 管線合規與 CC0 基底網格來源
嚴格遵守 `.agents/skills/blender-npr-3d-pipeline/SKILL.md`「禁止用 Python 從零手刻二次元人體拓撲」規範：
- **基礎人體／臉部／骨架**：`Vita.vrm`（VRoid Studio 官方 **CC0 Public Domain** 範例，無版權限制、可商用與改作）
- **長髮網格／乾淨無刺青臉部貼圖**：`Sendagaya_Shino.vrm`（VRoid Studio 官方 **CC0 Public Domain** 範例，可商用與改作）
- **自訂改造**：深海藍→天藍漸變長髮重繪、雙湛藍虹膜鏡像統一、青花瓷白＋深藏青刺客戰衣貼圖重繪、曲率平滑呆毛（`DS_Ahoge`）、雙鯨鰭耳（`DS_WhaleEar_L/R`）、左耳淺藍蝴蝶結（`DS_LeftEarBow`）、4 節獨立骨骼綁定大鯨魚尾＋尾鰭（`DS_WhaleTail` / `DS_Tail_01..04`）、雙弧形符文短刃（`DS_Dagger_L/R`）與腰側算籌飛刃袋（`DS_ThrowingBlades`）。

## 匯出 GLB 動畫與骨骼規格
- **Mesh 節點 (11)**：`Body.baked`, `Face.baked`, `Hair001.baked.001`, `DS_Ahoge`, `DS_WhaleEar_L`, `DS_WhaleEar_R`, `DS_LeftEarBow`, `DS_WhaleTail`, `DS_Dagger_L`, `DS_Dagger_R`, `DS_ThrowingBlades`
- **骨架**：`Armature`（159 joints；含 VRoid 標準人形 `J_Bip_*` 與鯨尾鏈 `DS_Tail_01..04`）
- **動畫 Clips（30fps, NLA Tracks — 共 5 組）**：
  1. `Idle` — 60 frames（2.0s 循環）：雙短刃戒備站姿、呼吸起伏與鯨尾輕擺
  2. `Run` — 24 frames（0.8s 循環）：DMC3 前傾高速刺客奔跑衝刺
  3. `Dash` — 16 frames（0.53s）：超低身位影步高速衝刺
  4. `Attack_Slash_1` — 32 frames（1.07s）：右手對角線重斬起手連擊
  5. `Attack_Slash_2` — 36 frames（1.20s）：反手雙刃交叉終結斬
- **材質策略**：匯出乾淨標準 glTF PBR `Principled BSDF`（BaseColor + Roughness + Metallic + 刀刃符文 `Emission`），NPR 賽璐珞分階／重金屬描邊留給 Godot 4.8 / WebGL 引擎端處理。
