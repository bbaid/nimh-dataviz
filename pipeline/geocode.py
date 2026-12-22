"""Give NIMH's rain/snow and river stations coordinates.

NIMH publishes coordinates for 37 climate stations only. Precipitation station
numbers start with an oblast code, so each name is looked up among GeoNames
populated places *inside that oblast*. River gauges get a town + oblast and are
then snapped to the HydroRIVERS reach near it whose modelled mean flow is closest to
NIMH's published long-term mean.

usage: geocode.py <geonames BG.txt> <hydrorivers gpkg>  -> data/stations.json
"""
import csv, json, math, sys
from pathlib import Path
import geopandas as gpd, numpy as np

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw"
OBL = {"1": "Vidin", "2": "Montana", "3": "Vratsa", "4": "Pleven", "5": "Lovech", "6": "Gabrovo", "7": "Veliko Tarnovo",
       "21": "Ruse", "22": "Targovishte", "23": "Razgrad", "24": "Silistra", "25": "Shumen", "26": "Dobrich", "27": "Varna",
       "28": "Burgas", "29": "Yambol", "41": "Sliven", "42": "Stara Zagora", "43": "Haskovo", "44": "Kardzhali", "45": "Smolyan",
       "46": "Plovdiv", "47": "Pazardzhik", "61": "Blagoevgrad", "62": "Kyustendil", "63": "Pernik", "64": "Sofia"}
A1 = {"38": "Blagoevgrad", "39": "Burgas", "40": "Dobrich", "41": "Gabrovo", "42": "Sofia", "43": "Haskovo", "44": "Kardzhali",
      "45": "Kyustendil", "46": "Lovech", "47": "Montana", "48": "Pazardzhik", "49": "Pernik", "50": "Pleven", "51": "Plovdiv",
      "52": "Razgrad", "53": "Ruse", "54": "Shumen", "55": "Silistra", "56": "Sliven", "57": "Smolyan", "58": "Sofia",
      "59": "Stara Zagora", "60": "Targovishte", "61": "Varna", "62": "Veliko Tarnovo", "63": "Vidin", "64": "Vratsa", "65": "Yambol"}
norm = lambda s: s.lower().replace("ё", "е").replace("-", " ").replace(".", " ").strip()


def km(a, b, c, d):
    return 111.2 * math.hypot(a - c, (b - d) * math.cos(math.radians((a + c) / 2)))


def main(gn, hr):
    places = {}
    for r in csv.reader(open(gn, encoding="utf8"), delimiter="\t", quoting=csv.QUOTE_NONE):
        if r[6] not in "PTS" or r[10] not in A1:
            continue
        rec = dict(name=r[1], lat=float(r[4]), lon=float(r[5]), cls=r[6], obl=A1[r[10]], pop=int(r[14] or 0), dem=int(r[16] or 0))
        for n in {norm(x) for x in [r[1], r[2], *r[3].split(",")] if x}:
            places.setdefault(n, []).append(rec)

    known = {}
    for r in list(csv.reader(open(RAW / "meta/monthly_stations.csv", encoding="utf-8-sig")))[1:]:
        if len(r) >= 6 and r[0].strip():
            known[int(r[0])] = dict(wmo=int(r[1]), en=r[2].replace("pick ", "").strip(), lon=float(r[3]), lat=float(r[4]), elev=int(float(r[5])))

    # names the gazetteer spells differently, or stations that are not settlements
    ALIAS = {}
    MANUAL = {}
    ov = ROOT / "pipeline/geocode_overrides.json"
    if ov.exists():
        o = json.loads(ov.read_text("utf8")); ALIAS, MANUAL = o["alias"], o["manual"]

    out, miss = [], []
    for l in (RAW / "meta/snow_stations.csv").read_text("utf-8-sig").splitlines():
        if ";" not in l:
            continue
        sid, name = l.split(";")[:2]; name = name.strip()
        s = str(int(sid)); ob = OBL[s[:1] if len(s) == 4 else s[:2]]
        if int(s) in known:
            k = known[int(s)]; out.append(dict(id=int(s), bg=name, oblast=ob, lat=k["lat"], lon=k["lon"], elev=k["elev"], src="nimh")); continue
        if s in MANUAL:
            m = MANUAL[s]; out.append(dict(id=int(s), bg=name, oblast=ob, lat=m[0], lon=m[1], elev=m[2], src="manual")); continue
        c = [p for p in places.get(norm(ALIAS.get(s, name)), []) if p["obl"] == ob and p["cls"] == "P"]
        if not c:
            miss.append((s, name, ob, [(p["obl"], p["cls"], p["lat"], p["lon"], p["dem"]) for p in places.get(norm(ALIAS.get(s, name)), [])][:4])); continue
        c.sort(key=lambda p: -p["pop"]); p = c[0]
        far = [round(km(p["lat"], p["lon"], q["lat"], q["lon"])) for q in c[1:]]
        if any(f > 5 for f in far): print("ambiguous", s, name, ob, far)
        out.append(dict(id=int(s), bg=name, oblast=ob, lat=p["lat"], lon=p["lon"], elev=p["dem"], src="geonames"))
    print("rain/snow", len(out), "missing", len(miss)); [print("  ", m) for m in miss]
    have = {o["id"] for o in out}
    print("climate stations outside the daily network:", [(k, v["en"]) for k, v in known.items() if k not in have])

    HY = json.loads((ROOT / "pipeline/hydro_places.json").read_text("utf8")) if (ROOT / "pipeline/hydro_places.json").exists() else {}
    riv = gpd.read_file(hr).to_crs(32635)
    gz, hm = [], []
    for l in (RAW / "meta/rivers.txt").read_text("utf-8-sig").splitlines()[1:]:
        p = [x.strip() for x in l.split(",")]
        if len(p) < 7: continue
        basin, sid, river, loc, qn, qa, qx = p[0], p[1], p[2], ",".join(p[3:-3]), *map(float, p[-3:])
        h = HY.get(sid)
        if not h: hm.append((sid, river, loc)); continue
        if isinstance(h[0], str):
            c = [x for x in places.get(norm(h[0]), []) if x["obl"] == h[1] and x["cls"] == "P"]
            if not c: hm.append((sid, river, loc, h, [(x["obl"], x["lat"], x["lon"]) for x in places.get(norm(h[0]), [])][:5])); continue
            c.sort(key=lambda x: -x["pop"]); la, lo = c[0]["lat"], c[0]["lon"]
        else: la, lo = h[:2]
        pt = gpd.GeoSeries.from_xy([lo], [la], crs=4326).to_crs(32635)[0]
        d = riv.distance(pt)
        if len(h) == 4: d = d.where(riv.UPLAND_SKM.between(h[2], h[3]), 1e9)  # known catchment size
        near = riv[d < 8000].assign(d=d[d < 8000] / 1000)
        near["score"] = np.abs(np.log(near.DIS_AV_CMS.clip(lower=.02) / max(qa, .02))) + near.d * .25
        b = near.sort_values("score").iloc[0]
        q = gpd.GeoSeries([b.geometry.interpolate(b.geometry.project(pt))], crs=32635).to_crs(4326)[0]
        gz.append(dict(id=int(sid), basin=basin, river=river, place=loc, qmin=qn, qavg=qa, qmax=qx, lat=round(q.y, 5), lon=round(q.x, 5),
                       area=round(float(b.UPLAND_SKM)), qmod=round(float(b.DIS_AV_CMS), 2), snap=round(float(b.d), 1), reach=int(b.HYRIV_ID)))
    print("gauges", len(gz), "missing", len(hm)); [print("  ", m) for m in hm]
    for g in gz:
        r = g["qmod"] / g["qavg"]
        if not .4 < r < 2.5 or g["snap"] > 3: print("  check", g["id"], g["river"], g["place"], "Q", g["qavg"], "model", g["qmod"], "area", g["area"], "snap", g["snap"])
    (ROOT / "data/stations.json").write_text(json.dumps(dict(climate=known, daily=out, gauges=gz), ensure_ascii=False, indent=1), "utf8")


main(*sys.argv[1:])
