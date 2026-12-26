# Freedom Plaza (`freedom_plaza.glb`) — 《Pantheon Rebellion》 Chapter 1 主場景

Blender 5.3.1 建置之風格化 **《原神》蒙德廣場 × 賽博微光** 3D 開場主場景。

## 交付檔案
- **`godot/assets/models/freedom_plaza.glb`**（`1,459 KB`, `12,294 tris`, 內嵌 10 張手繪感貼圖，WebGL2 60FPS 友善）
- **`assets/blender/plaza_ch1/freedom_plaza.blend`**（Blender 5.3.1 完整原始檔）
- **`assets/blender/plaza_ch1/build_freedom_plaza.py`** / **`generate_plaza_textures.py`**（一鍵重現腳本）
- **`assets/blender/plaza_ch1/preview_4view.png`**（4 視角目視 QA 預覽圖）

## Godot 座標對齊（glTF `Y-up`，已套用 `export_yup=True`）
- **廣場範圍**：`±16m`（總鋪面 `37m × 37m`），中央走道淨寬 `7–10m`（參考主角身高 `1.45m`）
- **玩家建議出生點**：`(0, 0, 10.5)`（面朝 `-Z` 北方，正對噴水池與全息廣播電視牆！）
- **主要獨立網格（方便掛 Collision & Shader）**：
  - `Plaza_Ground`, `Plaza_Center_Floor`（可鋪平 StaticBody3D 地板）
  - `Plaza_Walls`（四周矮石牆＋北側石階）
  - `Plaza_Fountain`（中央三層雕花噴水池，基礎半徑 `~3.3m`）＋ **`Fountain_Water`**（獨立水面與水流網格，可直接覆寫動態水波 Shader！）
  - `Plaza_Jumbotron`（北側大拱門＆雙塔＆框架，`z ≈ -13.5m`）＋ **`Jumbotron_Screen`**（獨立正面螢幕面，預設已貼 `BREAKING BROADCAST // EXECUTIVE ORDER 2026`，可隨時動態替換！）
  - `Building_W1`, `Building_W2`, `Building_E1`, `Building_E2`, `Building_NW`, `Building_NE`（6 棟朝內半木造雙層歐風建築，含 X 型斜木樑、陽台、花窗、斜瓦屋頂）
  - `Stall_Weapon`, `Stall_Cafe`（紅白 / 藍白條紋波浪遮雨棚市集攤位、櫃檯藥水與木桶）
  - `Street_Lamps`, `Bunting_Strings`, `Plaza_Benches`, `Plaza_Trees`, `Alchemy_Pedestal`
