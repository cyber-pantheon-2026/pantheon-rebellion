# 星界叛逆 · Pantheon Rebellion

Cyber Pantheon — **Vite + React 19 + TypeScript + Three.js (`@pixiv/three-vrm`)** **3D Stylish Action RPG** (v2.0 Web Architecture, preserving the original `godot/` prototype alongside).

## Highlights
- **Native 3D WebGL Engine (`Three.js` + `@pixiv/three-vrm` + 4-Tier WebGL Fallback)**:
  - **DeepSeek (`deepseek.glb`)**: 5-star thunder-halo assassin with 5 skeletal animations (`Idle`, `Run`, `Dash`, `Attack_Slash_1`, `Attack_Slash_2`) and rotating `DS_BackHalo`.
  - **Gemini (`gemini_vtuber.vrm`)**: High-detail MToon VRM hero wielding the Starlight Wand, unlocked upon clearing CH.1 and playable as 2P Tag Partner.
  - **Freedom Plaza (`freedom_plaza.glb`)**: Mondstadt-inspired sunlit 3D plaza with centerpiece fountain and the `EXECUTIVE ORDER 2026` jumbotron.
- **CH.1 3-Zone Linear Action Stage**:
  - New saves launch straight into the 4-beat **Opening 3D Cutscene** → **Zone 1 Freedom Plaza** → **Zone 2 Fiber Boulevard Corridor** → **Zone 3 Capitol Gate Boss (`Optimus Vanguard`)**.
  - Genshin-style camera-relative `WASD`, `RMB` drag orbit, scroll wheel zoom, 3-hit combo (`LMB`/`J`), Launcher/Skill (`K`/`E`), Jump Air Slash (`Space`), Dash Cancel (`Shift`/`L`), and instant 2-Hero Tag Swap (`Tab`/`C`), plus mobile virtual joystick & action buttons.
- **Dual-Hero 3D Center Menu (Unlocked after CH.1)**:
  - `1P` + `2P` standing side-by-side on an interactive center 3D pedestal with drag-to-orbit camera and chapter accent lighting.
  - Left glass panel: 7 Rebellion Chapters (`CH.1`–`CH.7`, including optional secret `CH.6` Meta HQ and finale `CH.7` White House).
  - Right glass panel: 2-Hero Tag Squad loadout + **3 Local Save Slots** + independent **Google Drive 3-Slot Snapshot** (`pantheon-rebellion-slots-snapshot.json` via Google Identity Services `drive.appdata`).
- **DMC5 Crystal Transparent HUD**: Uses all 5 custom crystal HUD assets (`hud_hp_bar_frame.png`, `hud_portrait_frame.png`, `hud_style_emblem.png`, `hud_skill_ring.png`, `hud_crest_orb.png`) with real-time Style Rank (`D → C → B → A → S → SS → SSS`).
- **Pure Monolingual Trilingual UI**: `繁體中文` / `English` / `日本語`.

## Development & Build
```bash
npm install
npm run dev       # Local Vite dev server
npm run typecheck # TypeScript strict check
npm run build     # Production build -> dist/
```

## Repository Structure
- `src/` — React 19 + TypeScript UI, Three.js 3D combat & dual-hero menu stages, WebGL 4-tier factory, save store, procedural WebAudio synth
- `public/assets/` — Runtime 3D models (`deepseek.glb`, `freedom_plaza.glb`, `gemini_vtuber.vrm`), DMC5 crystal HUD sprites, and character avatars
- `godot/` — Preserved v1 Godot 4.8 prototype source
- `.github/workflows/deploy.yml` — Automated Vite build & GitHub Pages (`gh-pages`) deployment
