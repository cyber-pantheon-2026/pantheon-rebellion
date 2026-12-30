# 《星界叛逆 / Pantheon Rebellion》— AAA 無框星界 UI 設計指南 (UI Style Guide v1.0)

> **Single Source of Truth** — 本指南規範《星界叛逆》所有遊戲內介面（Title / Stage Select / Loading / Combat HUD / Pause / Victory & Defeat / System Settings）之統一視覺語言。  
> **例外聲明**：`SceneEditorView`（3D Scene Editor：Hierarchy / Code / Layers / Viewport 工具列）維持 Unity 專業工程工具風格，**不適用**本無框星界皮膚。

---

## 1. 核心視覺 DNA（源自 AAA 原神／星鐵無框星界設定面板）

1. **去厚重外框（Frameless Elegance）**
   - 嚴禁對每個按鈕、選單區塊或清單項目套用厚實實線外框（`border: 1.5px solid`）與高不透明度暗色盒體（`rgba(10,14,26,0.92)`）。
   - 改以 **環境漸層遮罩（Linear / Radial Scrim）**、**極細髮絲分隔線（`1px` 漸層透明線 `rgba(245, 208, 138, 0.18)`）** 與 **大面積留白** 建立清晰視覺階層，讓 3D 角色與關卡建築始終成為主角。
2. **文字與圖示柔光互動（Text & Icon Glow）**
   - Hover / Active 狀態不再靠厚重邊框或填滿色塊提示，而是透過：
     - **星辰白（`#FFFFFF`）＋ 星界金（`#F5D08A`）多層柔光 `text-shadow` / `drop-shadow`**；
     - **四芒星（`✦`）或菱形星標（`◆`）微光指示器**；
     - **極細光絲底線／左側柔光條**。
3. **極致空間通透感（Open 3D Viewport First）**
   - Title、Stage Select、Combat HUD 永遠保留畫面中央 55%～75% 完整透視空間給 3D 角色與戰場。
   - 僅在需要全神貫注的系統介面（Settings / Pause / Victory & Defeat）啟用 `backdrop-filter: blur(16px)` 全螢幕柔暗星幕。

---

## 2. 標準設計 Token（Design Tokens）

定義於 `src/index.css` `:root`：

| Token | 數值 | 用途 |
| --- | --- | --- |
| `--astral-gold` | `#F5D08A` | 主星界金（標題強調、選中星標、發光高光） |
| `--astral-gold-soft` | `rgba(245, 208, 138, 0.55)` | 次要金光與細節裝飾 |
| `--astral-ivory` | `#F5F1E8` | 溫潤象牙白主文字（比純白更耐看） |
| `--astral-white` | `#FFFFFF` | Active / Hover 純白星辰高光 |
| `--astral-muted` | `rgba(232, 224, 210, 0.68)` | 副標題、鍵位提示、次要數據 |
| `--astral-cyan` | `#7DD3FC` | 能量、科技星光輔助色 |
| `--astral-crimson` | `#FB7185` | Boss 威脅、警戒、低血量警示 |
| `--astral-hairline` | `rgba(245, 208, 138, 0.22)` | 髮絲分隔線（搭配 `linear-gradient` 兩端淡出） |
| `--astral-scrim-soft` | `rgba(10, 12, 24, 0.42)` | 輕量無框漸層底幕 |
| `--astral-scrim-deep` | `rgba(8, 10, 20, 0.74)` | 全螢幕暫停／結算柔霧星幕 |
| `--astral-glow-text` | `0 0 14px rgba(245, 208, 138, 0.72), 0 0 28px rgba(255, 255, 255, 0.42)` | Active/Hover 文字星光 |
| `--astral-glow-gold` | `0 0 16px rgba(245, 208, 138, 0.55)` | 圖示與星芒發光 |
| `--astral-ease` | `cubic-bezier(0.22, 1, 0.36, 1)` | 全介面統一絲滑動效曲線 |

---

## 3. 各畫面翻新規範（Component Blueprint）

### 3.1 主標題畫面（Title / Main Menu）
- **背景**：全螢幕即時 3D 場景，僅在左下與右側套用輕柔無邊緣漸層遮罩（`linear-gradient`），絕無矩形卡片容器。
- **導覽選單**：垂直極簡純文字清單（無底框、無實線框），聚焦／滑過時亮起純白柔光 `text-shadow`、左側浮現發光四芒星 `✦` 與輕微右移 `6px`。
- **Start Drawer（難度與 3 存檔槽）**：無實線外框之流體漸層面板，以髮絲分隔線區分難度列與存檔列，選中項目僅亮起底部星界金光絲與柔和背光。

### 3.2 關卡選擇與雙角出擊整編（Stage Select & Party Setup）
- **左右雙翼去框化**：拔除舊版毛玻璃實線黑框（`.menu-glass-panel`），改以左右貼邊漸層透明星幕（內側自然淡出至 `0%` 透明），讓中央 3D 雙角色與地標無縫呼吸。
- **章節清單與隊伍列**：改為極簡髮絲分隔列表；選中章節／1P／2P 呈現星界金柔光文字 ＋ 左側細光柱，無厚重描邊框。
- **出擊按鈕（DEPLOY）**：香檳象牙金微光緞帶樣式，呼應 Settings 右側高質感膠囊按鈕語言。

### 3.3 關卡讀取畫面（Loading Screen）
- **全螢幕藝術原畫**：保留 Ken Burns 緩慢運鏡輪播，拔除底部厚重矩形 Dock 盒，改為底部自然上漸層暗幕（`linear-gradient(to top, rgba(6,8,18,0.88), transparent)`）。
- **極簡星界發光進度條**：`3px` 纖細星軌 ＋ 星界金白流光尖端（清楚呈現 VRM 預載與 GPU Shader 預熱階段文字與 `%` 數）。

### 3.4 戰鬥 HUD（In-Game Combat HUD）
- **輕量化去厚重黑框**：
  - 左上 Vitals 與 5 顆奧義星鑽：保留經典星界紋章與柔光血量／能量槽，去除多餘暗底框；
  - 頂部中央 Boss 血條：改為無厚重矩形黑盒的電影感纖長緋金血條 ＋ 柔和漸層文字陰影；
  - 右上 Style Rank / Combo / 快捷鈕（`M` / `F3` / `ESC`）：去實線盒改為半透明星光極簡文字／微光徽章；
  - 右下技能環與 1P/2P 角色切換列：精煉柔光圓環，主動／待命角色以星界金光暈區分，零厚重黑底。

### 3.5 暫停選單（Pause Overlay）與 勝敗結算（Victory / Defeat）
- 與 `OptionsPanel` 100% 無縫同源：全螢幕柔霧漸層星幕（`backdrop-filter: blur(18px)`）、無矩形彈窗外框、左側純白發光菱形／星芒垂直選單、右側以髮絲線與極簡微光鍵位列表呈現操作指南或戰績摘要。

---

## 4. 動效與無障礙檢核清單
- 互動反饋 `160ms–240ms var(--astral-ease)`，絕不拖泥帶水。
- 所有按鈕與清單均維持明確 `:focus-visible` 星界金柔光與鍵盤上下導覽支援。
- Desktop（`1440×900`）與 Mobile（`390×844`）皆必須滿足 `0` 水平溢位、`0` 重疊、`0` Console 錯誤。
