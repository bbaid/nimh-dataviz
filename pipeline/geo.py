"""Relief image, elevation grid, border and river network -> site/img, site/data/geo.js

usage: geo.py <dir with terrarium z8 tiles x_y.png> <hydrorivers gpkg> <natural earth countries zip>
"""
import base64, json, math, sys
from pathlib import Path
import geopandas as gpd, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
from shapely.geometry import box
from shapely import contains_xy

ROOT = Path(__file__).resolve().parent.parent
B = (22.05, 41.05, 28.95, 44.35)  # lon/lat window
W = 1500
merc = lambda la: math.degrees(math.log(math.tan(math.pi / 4 + math.radians(la) / 2)))
imerc = lambda y: np.degrees(2 * np.arctan(np.exp(np.radians(y))) - np.pi / 2)


def main(dem, hr, ne):
    y0, y1 = merc(B[1]), merc(B[3])
    H = round(W * (y1 - y0) / (B[2] - B[0]))
    xs, ys = range(143, 149), range(92, 97)
    mos = np.vstack([np.hstack([np.asarray(Image.open(f"{dem}/{x}_{y}.png").convert("RGB"), dtype=float) for x in xs]) for y in ys])
    z = mos[..., 0] * 256 + mos[..., 1] + mos[..., 2] / 256 - 32768
    deg = 360 / 256 / 256                                     # degrees lon (and mercator) per tile pixel at z8
    left, top = 143 * 360 / 256 - 180, 180 - 92 * 360 / 256
    def grid(w, h):
        gx = (np.linspace(B[0], B[2], w, endpoint=False) + (B[2] - B[0]) / w / 2 - left) / deg - .5
        gy = (top - (np.linspace(y1, y0, h, endpoint=False) - (y1 - y0) / h / 2)) / deg - .5
        from scipy.ndimage import map_coordinates
        gy, gx = np.meshgrid(gy, gx, indexing="ij")
        return map_coordinates(gaussian_filter(z, max(.01, (B[2] - B[0]) / w / deg / 2.4)), [gy, gx], order=1)
    e = grid(W, H)
    px = 111320 * (B[2] - B[0]) / W * math.cos(math.radians(42.7))
    sea = e <= 0.5
    ez = np.maximum(e, 0) * 3.2
    shade = np.zeros_like(e)
    for az, w in ((315, .6), (270, .2), (0, .2)):            # soft multidirectional light from the north-west
        gy, gx = np.gradient(ez, px)
        sl, asp = np.arctan(np.hypot(gx, gy)), np.arctan2(-gx, gy)
        shade += w * np.clip(np.sin(math.radians(42)) * np.cos(sl) + np.cos(math.radians(42)) * np.sin(sl) * np.cos(math.radians(az) - asp), 0, 1)
    flat = math.sin(math.radians(42))
    s = shade - flat                                          # + lit, - shaded
    a = np.clip(np.abs(s) * 1.25, 0, .85); a[sea] = 0
    img = np.zeros((H, W, 4), np.uint8); img[..., :3] = np.where(s > 0, 255, 0)[..., None]
    img[..., 3] = (a * np.where(s > 0, .55, .8) * 255).astype(np.uint8)
    Image.fromarray(img).save(ROOT / "site/img/relief.webp", quality=70, alpha_quality=35, method=6)

    c = gpd.read_file(f"zip://{ne}")
    bg = c[c.ADM0_A3 == "BGR"].geometry.iloc[0]
    land = c.clip(box(B[0] - 1, B[1] - 1, B[2] + 1, B[3] + 1))
    ring = lambda g, t: [[[round(x, 3), round(y, 3)] for x, y in p.exterior.coords] for p in (g.simplify(t).geoms if hasattr(g.simplify(t), "geoms") else [g.simplify(t)])]
    others = [r for g in land[land.ADM0_A3 != "BGR"].geometry for r in ring(g, .008)]

    gw = 420; gh = round(gw * H / W)
    ge = grid(gw, gh)
    lon = np.linspace(B[0], B[2], gw, endpoint=False) + (B[2] - B[0]) / gw / 2
    lat = imerc(np.linspace(y1, y0, gh, endpoint=False) - (y1 - y0) / gh / 2)
    LO, LA = np.meshgrid(lon, lat)
    ins = contains_xy(bg.buffer(.012), LO, LA)
    g16 = np.where(ins, np.clip(ge, 0, 3000).round(), -1).astype("<i2")

    st = json.loads((ROOT / "data/stations.json").read_text("utf8"))
    r = gpd.read_file(hr); r = r[(r.UPLAND_SKM > 110) & r.intersects(bg.buffer(.03))].copy()
    ids = {int(i): k for k, i in enumerate(r.HYRIV_ID)}
    nxt = [ids.get(int(n), -1) for n in r.NEXT_DOWN]
    area, q = r.UPLAND_SKM.to_numpy(), r.DIS_AV_CMS.to_numpy()
    at = {}
    for gi, g in enumerate(st["gauges"]):
        if g["id"] != 71801 and g["reach"] in ids: at.setdefault(ids[g["reach"]], gi)
        elif g["id"] != 71801: print("gauge off network", g["id"], g["river"])
    ups = {}
    for i, n in enumerate(nxt): ups.setdefault(n, []).append(i)
    own = []
    for i in range(len(r)):                                   # which gauge speaks for this reach?
        g, j = -1, i
        for _ in range(400):
            if j in at:
                if area[j] < 6 * area[i]: g = at[j]
                break
            j = nxt[j]
            if j < 0: break
        if g < 0:                                             # else the nearest gauge upstream on the main stem
            j = i
            for _ in range(400):
                u = ups.get(j)
                if not u: break
                j = max(u, key=lambda k: area[k])
                if j in at:
                    if area[i] < 4 * area[j]: g = at[j]
                    break
        own.append(g)
    lines = [[[round(x, 3), round(y, 3)] for x, y in geom.geoms[0].simplify(.002).coords] if geom.geom_type.startswith("Multi") else [[round(x, 3), round(y, 3)] for x, y in geom.simplify(.002).coords] for geom in r.geometry]
    out = dict(b=B, w=W, h=H, bg=ring(bg, .003), land=others, gw=gw, gh=gh, elev=base64.b64encode(g16.tobytes()).decode(),
               reach=[[round(float(a)), round(float(k), 1), g, l] for a, k, g, l in zip(area, q, own, lines)])
    (ROOT / "site/data/geo.js").write_text("NIMH.geo=" + json.dumps(out, separators=(",", ":")) + ";\n", "utf8")
    print("size", W, H, "grid", gw, gh, "reaches", len(r), "with gauge", sum(g >= 0 for g in own), "gauges on network", len(at),
          "max elev", ge[ins].max(), (ROOT / "site/data/geo.js").stat().st_size // 1024, "KB", (ROOT / "site/img/relief.webp").stat().st_size // 1024, "KB")


main(*sys.argv[1:])
