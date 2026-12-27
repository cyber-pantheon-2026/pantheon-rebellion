"""Generate upgraded anti-stripe straight wood planks, subtle warm plaster, clean stone & sci-fi mech PBR maps."""
import math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PLAZA_TEX = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/plaza_ch1/textures_pbr"
ENEMY_TEX = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/enemies/textures_pbr"
os.makedirs(PLAZA_TEX, exist_ok=True)
os.makedirs(ENEMY_TEX, exist_ok=True)
rng = random.Random(202612)


def h2n(h, strength=3.5, out_path=None):
    h = h.astype(np.float32)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx, ny, nz = -dx, dy, np.ones_like(h)
    ln = np.sqrt(nx*nx + ny*ny + nz*nz) + 1e-8
    rgb = np.stack([(nx/ln)*0.5+0.5, (ny/ln)*0.5+0.5, (nz/ln)*0.5+0.5], axis=-1)
    im = Image.fromarray(np.clip(rgb * 255.0, 0, 255).astype(np.uint8))
    if out_path: im.save(out_path, quality=92)


def save_g(a, p):
    Image.fromarray(np.clip(a * 255.0, 0, 255).astype(np.uint8)).save(p, quality=90)


def fbm(size, seed=1, freqs=(2, 4, 8, 16)):
    """Organic isotropic value-noise fBM (zero sinusoidal grid/checkerboard periodicity!)."""
    r = np.random.default_rng(seed)
    acc = np.zeros((size, size), np.float32)
    amp, tot = 0.5, 0.0
    for f in freqs:
        g = max(4, int(f) * 2)
        grid = r.random((g, g), dtype=np.float32)
        tile = np.array(Image.fromarray((grid * 255).astype(np.uint8)).resize((size, size), Image.Resampling.BICUBIC), np.float32) / 255.0
        acc += tile * amp
        tot += amp
        amp *= 0.55
    return np.clip(acc / max(1e-6, tot), 0, 1)


def make_clean_wood_planks(out_dir, prefix, base_rgb, size=512, planks=6, vertical=True):
    """Crisp straight-grained Mondstadt oak/walnut planks — matte roughness, ZERO zebra stripes!"""
    n_grain = fbm(size, seed=21 if vertical else 37, freqs=(2, 4, 8, 16, 32))
    yy, xx = np.mgrid[0:size, 0:size] / float(size)
    # Fine parallel straight fibers (very subtle wave ONLY!)
    fiber = np.sin(2 * math.pi * ((xx if vertical else yy) * 48.0 + n_grain * 0.45)) * 0.5 + 0.5
    fine_var = fbm(size, seed=55, freqs=(4, 16, 32))
    h = np.clip(fiber * 0.28 + fine_var * 0.22 + 0.5, 0, 1)

    albedo = np.zeros((size, size, 3), np.float32)
    pw = size // planks
    for i in range(planks):
        s, e = i * pw, (i + 1) * pw if i < planks - 1 else size
        tone = rng.uniform(-10, 12)
        if vertical:
            sl = slice(None), slice(s, e)
        else:
            sl = slice(s, e), slice(None)
        for c in range(3):
            albedo[sl[0], sl[1], c] = base_rgb[c] + tone + (h[sl[0], sl[1]] - 0.5) * 20.0
        # Crisp plank bevel seam groove
        if vertical:
            albedo[:, s:s+3, :] *= 0.52
            albedo[:, max(0, e-2):e, :] *= 0.70
            h[:, s:s+3] = 0.08
            h[:, max(0, e-2):e] = 0.35
        else:
            albedo[s:s+3, :, :] *= 0.52
            albedo[max(0, e-2):e, :, :] *= 0.70
            h[s:s+3, :] = 0.08
            h[max(0, e-2):e, :] = 0.35

    Image.fromarray(np.clip(albedo, 0, 255).astype(np.uint8)).save(os.path.join(out_dir, f"{prefix}_albedo.jpg"), quality=90)
    h2n(h, strength=3.0, out_path=os.path.join(out_dir, f"{prefix}_normal.jpg"))
    # Strict MATTE wood roughness (0.78–0.94) so store stalls never glow like plastic!
    save_g(np.clip(0.80 + (1.0 - h) * 0.14, 0.74, 0.96), os.path.join(out_dir, f"{prefix}_rough.jpg"))


def make_mech_armor_pbr(size=512):
    """Brushed white-silver titanium armor plating with crisp panel seams & subtle AO."""
    alb = Image.new("RGB", (size, size), (222, 228, 238))
    h_im = Image.new("L", (size, size), 220)
    r_im = Image.new("L", (size, size), 82)
    da, dh, dr = ImageDraw.Draw(alb), ImageDraw.Draw(h_im), ImageDraw.Draw(r_im)
    # Panel grid seams
    for xy in (0, 128, 256, 384):
        da.line([0, xy, size, xy], fill=(120, 130, 148), width=4)
        da.line([xy, 0, xy, size], fill=(120, 130, 148), width=4)
        dh.line([0, xy, size, xy], fill=48, width=5)
        dh.line([xy, 0, xy, size], fill=48, width=5)
        dr.line([0, xy, size, xy], fill=185, width=6)
        dr.line([xy, 0, xy, size], fill=185, width=6)
    # Subtle rivets
    for gy in (18, 110, 146, 238, 274, 366, 402, 494):
        for gx in (18, 110, 146, 238, 274, 366, 402, 494):
            da.ellipse([gx-3, gy-3, gx+3, gy+3], fill=(150, 158, 174))
            dh.ellipse([gx-3, gy-3, gx+3, gy+3], fill=250)
    n = fbm(size, seed=88, freqs=(4, 16, 32))
    a_arr = np.clip(np.array(alb, np.float32) + (n[:, :, None] - 0.5) * 14.0, 0, 255).astype(np.uint8)
    Image.fromarray(a_arr).save(os.path.join(ENEMY_TEX, "mech_armor_albedo.jpg"), quality=92)
    h = np.clip(np.array(h_im.filter(ImageFilter.GaussianBlur(0.8)), np.float32)/255.0 * 0.85 + n*0.15, 0, 1)
    h2n(h, strength=4.2, out_path=os.path.join(ENEMY_TEX, "mech_armor_normal.jpg"))
    save_g(np.clip(np.array(r_im, np.float32)/255.0 + (n-0.5)*0.08, 0.20, 0.78), os.path.join(ENEMY_TEX, "mech_armor_rough.jpg"))


def make_distant_hills_tex(size=512):
    yy, xx = np.mgrid[0:size, 0:size] / float(size)
    n = fbm(size, seed=13, freqs=(2, 4, 8, 16))
    arr = np.zeros((size, size, 3), np.float32)
    # Lush sunlit Genshin-Mondstadt hillside green fading smoothly to warm cream-blue horizon!
    arr[:, :, 0] = 86 + n * 44
    arr[:, :, 1] = 152 + n * 42
    arr[:, :, 2] = 74 + n * 28
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(PLAZA_TEX, "hill_grass_albedo.jpg"), quality=88)
    h2n(n, strength=2.4, out_path=os.path.join(PLAZA_TEX, "hill_grass_normal.jpg"))
    save_g(np.clip(0.84 + n * 0.12, 0.76, 0.98), os.path.join(PLAZA_TEX, "hill_grass_rough.jpg"))


if __name__ == "__main__":
    # Replace old wavy wood maps directly with crisp straight-grained matte planks!
    make_clean_wood_planks(PLAZA_TEX, "wood", (96, 66, 46), vertical=True, planks=4)
    make_clean_wood_planks(PLAZA_TEX, "wood_light", (158, 118, 78), vertical=False, planks=6)
    make_clean_wood_planks(ENEMY_TEX, "crate_wood", (166, 122, 76), vertical=False, planks=5)
    make_mech_armor_pbr()
    make_distant_hills_tex()
    # Regenerate crisp isotropic forged iron micro-grain normal/roughness (eliminates horizontal ribbed lines!)
    n_iron = fbm(512, seed=91, freqs=(8, 16, 32))
    h2n(n_iron, strength=0.85, out_path=os.path.join(PLAZA_TEX, "iron_normal.jpg"))
    save_g(np.clip(0.28 + n_iron * 0.16, 0.24, 0.48), os.path.join(PLAZA_TEX, "iron_rough.jpg"))
    # Slightly warmer matte plaster + cleaner brick AO shading for stone_albedo
    n = fbm(512, seed=3, freqs=(2, 4, 8, 16))
    yy = np.linspace(0, 1, 512, np.float32)[:, None]
    pl = np.zeros((512, 512, 3), np.float32)
    pl[:, :, 0] = 238 + (n-0.5)*16 - yy*18  # Subtle vertical bottom AO gradient!
    pl[:, :, 1] = 224 + (n-0.5)*14 - yy*16
    pl[:, :, 2] = 198 + (n-0.5)*12 - yy*14
    Image.fromarray(np.clip(pl, 0, 255).astype(np.uint8)).save(os.path.join(PLAZA_TEX, "plaster_albedo.jpg"), quality=90)
    save_g(np.clip(0.86 + (n-0.5)*0.12, 0.78, 0.98), os.path.join(PLAZA_TEX, "plaster_rough.jpg"))
    print("UPGRADED POLISH PBR MAPS READY!")
