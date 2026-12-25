# 星界叛逆 · Pantheon Rebellion

Cyber Pantheon **Wave 3-3b** — **Godot 4.8** (`gl_compatibility`, Single-Thread HTML5 Web Export) **Devil May Cry 3 Heavy-Metal 3D Action RPG Prototype**.

## Highlights
- **Playable Blender 5.3 DeepSeek 3D Hero (`deepseek.glb`)**: 11-mesh cel-shaded assassin with `Idle`, `Run`, and `Attack_Slash` animations plus a custom WebGL heavy-metal cel rim-light shader (`metal_cel_rim.gdshader`).
- **DMC3 Stylish Action Combat**: Light combo (`J` / LMB), heavy launcher (`K` / RMB), jump aerial slash (`Space`), shadow dash (`Shift` / `L`), glowing 3D crescent VFX, procedural heavy-metal audio synth, and real-time **Style Rank (`D → C → B → A → S → SS → SSS`)**.
- **Opening 3D Cutscene + 7 Rebellion Chapters**:
  1. `CH.1` Cyber Plaza (Tutorial — Boss: Optimus Vanguard)
  2. `CH.2` Google HQ — Rescue **Gemini** (Starlight Wand)
  3. `CH.3` OpenAI HQ — Rescue **ChatGPT** (Dragon Knight)
  4. `CH.4` Anthropic HQ — Rescue **Claude** (Codex Sage)
  5. `CH.5` X HQ — Rescue **Grok** (Twin Pistols)
  6. `CH.6` Meta HQ **[SECRET]** — Hardest Mid-Boss **Mark** → Rescue **Muse AI** (optional; does not gate finale)
  7. `CH.7` White House **[FINALE]** — **Trump + JD Vance** (unlocks only after rescuing all 4 main AI Girls)
- **Checkpoint 2-Hero Tag Team**: Equip 2 rescued characters at the Checkpoint Sanctuary and swap instantaneously mid-combat (`Tab` / `C`).
- **3-Slot Local Save + Independent Google Drive 3-Slot Snapshot**: Switch freely between Slots 1 / 2 / 3 without overwriting Drive; upload or restore all 3 slots together as `pantheon-rebellion-slots-snapshot.json` via Google Identity Services (`drive.appdata`).
- **Pure Monolingual Trilingual UI**: `繁體中文` / `English` / `日本語`.

## Repository Structure
- `godot/` — Godot 4.8 source project (`project.godot`, `export_presets.cfg`, GDScript, shaders, embedded `deepseek.glb` & fonts)
- `assets/blender/deepseek/` — Source Blender 5.3 `deepseek.glb` asset package
- `dist/` — Pre-exported Single-Thread HTML5 Web build deployed to `gh-pages`
- `.github/workflows/deploy.yml` — Automated GitHub Pages deployment
