"""data/raw + data/stations.json -> compact, quality-checked data for the site (site/data/*.js)."""
import base64, datetime as dt, glob, json, re, zipfile
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data/raw", ROOT / "site/data"
NA = -32768
ST = json.loads((ROOT / "data/stations.json").read_text("utf8"))
b64 = lambda a: base64.b64encode(np.where(np.isnan(a), NA, np.round(a)).astype("<i2").tobytes()).decode()


def write(name, obj):
    p = OUT / f"{name}.js"
    p.write_text(f"NIMH.{name}=" + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ";\n", "utf8")
    print(f"{name}.js {p.stat().st_size // 1024} KB")


# ---------- monthly climate 1961- ----------
# The precipitation files mark gaps with 999.9 as well as the 9999.9 used elsewhere.
VARS = [("tmean", "temperature-mean", 99.9, 10), ("tmax", "temperature-max", 99.9, 10), ("tmin", "temperature-min", 99.9, 10),
        ("prec", "precipitation-sum", 999.9, 10), ("rh", "relative-humidity", 999, 1), ("pres", "air-pressure", 9999.9, 10)]
EN = {15614: "Sofia", 15536: "Ruse", 15600: "Murgash", 15615: "Musala", 15627: "Botev", 15628: "Pazardzhik", 15650: "Cape Emine", 15562: "Cape Kaliakra"}
BGN = {28030: "нос Емине", 21011: "Русе", 24011: "Силистра"}


def monthly():
    Y0, Y1 = 1961, 1961
    raw = {}
    for key, f, miss, _ in VARS:
        Z = zipfile.ZipFile(RAW / f"monthly/{f}.zip")
        for m in Z.namelist():
            for l in Z.read(m).decode("utf-8-sig", "replace").splitlines()[1:]:
                p = re.split("[;,]", l.strip())
                try: s, y, mo, x = int(p[0]), int(p[1]), int(p[2]), float(p[3])
                except (ValueError, IndexError): continue
                Y1 = max(Y1, y)
                raw[key, s, y, mo] = np.nan if x >= miss - .05 else x
    ny = Y1 - Y0 + 1
    names = {o["id"]: o["bg"] for o in ST["daily"]}
    ids = sorted({k[1] for k in raw}, key=lambda s: ST["climate"][str(s)]["wmo"])
    A = {k: np.full((len(ids), ny * 12), np.nan) for k, *_ in VARS}
    for (k, s, y, mo), x in raw.items(): A[k][ids.index(s), (y - Y0) * 12 + mo - 1] = x

    # quality control: departure from the network's median anomaly for that month
    flags = []
    for k in ("tmax", "tmin"):
        X = A[k].reshape(len(ids), ny, 12)
        an = X - np.nanmedian(X, 1, keepdims=True)
        res = an - np.nanmedian(an, 0, keepdims=True)
        sd = np.maximum(1.4826 * np.nanmedian(np.abs(res), 1, keepdims=True), .35)
        for i, y, m in np.argwhere((np.abs(res / sd) > 7) & (np.abs(res) > 5.5)):
            flags.append([int(i), k, int(y) + Y0, int(m) + 1, float(X[i, y, m]), round(float(X[i, y, m] - res[i, y, m]), 1)])
    for i, k, y, m, *_ in flags: A[k][i, (y - Y0) * 12 + m - 1] = np.nan

    # homogeneity (SNHT) of annual mean temperature against the median of the other stations
    T = A["tmean"].reshape(len(ids), ny, 12); ann = T.mean(2); breaks = []
    ref = ann - np.nanmean(ann[:, 30:60], 1, keepdims=True)
    for i in range(len(ids)):
        d = ref[i] - np.nanmedian(np.delete(ref, i, 0), 0); ok = np.flatnonzero(~np.isnan(d)); v = d[ok]
        if len(v) < 25: continue
        zz = (v - v.mean()) / v.std(ddof=1); n = len(zz)
        t = [k * zz[:k].mean() ** 2 + (n - k) * zz[k:].mean() ** 2 for k in range(5, n - 5)]
        k = int(np.argmax(t)) + 5
        if max(t) > 9.0 + (n > 60) * .3:                       # approx. 95 % critical value for n = 50-70
            breaks.append([i, int(ok[k]) + Y0, round(float(v[k:].mean() - v[:k].mean()), 2), round(float(max(t)), 1)])
    st = []
    for s in ids:
        c = ST["climate"][str(s)]
        st.append(dict(id=s, wmo=c["wmo"], en=EN.get(c["wmo"], c["en"]), bg=BGN.get(s, names.get(s, "")), lat=c["lat"], lon=c["lon"], elev=c["elev"]))
    write("monthly", dict(built=dt.date.today().isoformat(), y0=Y0, ny=ny, stations=st, scale={k: d for k, _, _, d in VARS}, data={k: b64(A[k] * d) for k, _, _, d in VARS}, flags=flags, breaks=breaks))
    print(" stations", len(ids), "years", Y0, Y1, "flags", len(flags), "breaks", [(st[b[0]]["en"], *b[1:]) for b in breaks])


# ---------- daily precipitation, phenomena and snow 2022- ----------
def daily():
    files = sorted(glob.glob(str(RAW / "snow/*.csv")))
    d0 = dt.date(int(files[0][-10:-6]), int(files[0][-6:-4]), 1)
    ids = [o["id"] for o in ST["daily"]]; ix = {s: i for i, s in enumerate(ids)}
    nd = (dt.date.today() - d0).days + 1
    P, S = np.full((len(ids), nd), np.nan), np.full((len(ids), nd), np.nan)
    F = np.zeros((len(ids), nd)); rep = np.zeros((len(ids), nd), bool); disagree = both = 0; latin = {}; unk = set()
    for f in files:
        ym = f[-10:-4]; first = (dt.date(int(ym[:4]), int(ym[4:]), 1) - d0).days
        rain = {}
        for l in open(RAW / f"rain/{ym}.csv", encoding="utf-8-sig").read().splitlines()[1:]:
            c = l.split(",")
            if c[0].strip().isdigit(): rain[int(c[0])] = [x.strip() for x in c[2:]]
        for l in open(f, encoding="utf-8-sig").read().splitlines()[1:]:
            c = l.split(",")
            if not c[0].strip().isdigit(): continue
            s = int(c[0]); i = ix.get(s); latin[s] = c[1].strip()
            if i is None: unk.add(s); continue
            for k, x in enumerate(c[2:]):
                t = first + k
                if t >= nd: break
                p = x.split("|"); r = rain.get(s, [])[k] if k < len(rain.get(s, [])) else "n.a."
                a = p[0].strip()
                if a.isdigit():
                    P[i, t] = int(a)                          # tenths of a millimetre
                    try: both += 1; disagree += abs(int(a) / 10 - float(r)) > 1
                    except ValueError: both -= 1
                elif r not in ("", "n.a."): P[i, t] = float(r) * 10
                elif r == "" and a != "n.a.": P[i, t] = 0      # NIMH: no value = no precipitation
                if len(p) == 3:
                    rep[i, t] = True; code, sn = p[1].strip(), p[2].strip()
                    if code not in ("n.a", "err"):
                        F[i, t] = ("o" in code) | ("*" in code) << 1 | ("G" in code) << 2 | ("p" in code) << 3
                    if sn == "": S[i, t] = 0
                    elif sn.isdigit(): S[i, t] = int(sn)
                    elif m := re.match(r"([pP])%(\d+)", sn): S[i, t] = int(m[2])
                    elif sn == "n.a": S[i, t] = .5              # patchy: rounds to 0 but is not "no snow"
    today = nd - 1
    while today > 0 and rep[:, today].sum() < 40: today -= 1  # today's column may still be filling in
    nd = today + 1; P, S, F, rep = P[:, :nd], S[:, :nd], F[:, :nd], rep[:, :nd]
    # a station that shows nothing at all for a month while its neighbours were wet did not report
    lat, lon = (np.array([o[k] for o in ST["daily"]]) for k in ("lat", "lon")); silent = 0
    months = [((d0 + dt.timedelta(t)).year * 12 + (d0 + dt.timedelta(t)).month) for t in range(nd)]
    for m in sorted(set(months)):
        w = np.array(months) == m; tot = np.nansum(P[:, w], 1); non = ~rep[:, w].any(1)
        for i in np.flatnonzero(non & (tot == 0)):
            d = np.hypot(lat - lat[i], (lon - lon[i]) * .74); near = np.argsort(d)[1:7]
            if np.median(tot[near]) > 15: P[i, w] = np.nan; silent += 1
    freq = rep.mean(1); S[freq < .9] = np.nan                  # snow depth only from stations that report every day
    z = np.nan_to_num(S); spike = np.zeros_like(S, bool)
    spike[:, 1:-1] = (z[:, 1:-1] > 20) & (z[:, :-2] == 0) & (z[:, 2:] == 0); S[spike] = np.nan
    print(" one-day snow spikes removed", spike.sum())
    S[ids.index(64215)] = np.nan                              # NIMH: snow is not measured on Musala
    st = [dict(id=o["id"], bg=o["bg"], en=latin.get(o["id"], ""), lat=o["lat"], lon=o["lon"], elev=o["elev"], ob=o["oblast"], src=o["src"], every=bool(f >= .9)) for o, f in zip(ST["daily"], freq)]
    write("daily", dict(d0=d0.isoformat(), nd=nd, stations=st, prec=b64(P), snow=b64(S), ph=base64.b64encode(F.astype(np.uint8).tobytes()).decode()))
    print(" stations", len(ids), "days", nd, "last", d0 + dt.timedelta(nd - 1), "pairs", both, "disagree", disagree, "silent station-months", silent,
          "missing %", round(100 * np.isnan(P).mean(), 1), "daily reporters", int((freq >= .9).sum()), "unknown ids", unk, "max", np.nanmax(P) / 10, np.nanmax(S))


# ---------- rivers ----------
RIV = {"Лом": "Lom", "Огоста": "Ogosta"}


def runoff():
    files = sorted(glob.glob(str(RAW / "runoff/*.csv")))
    days = [dt.datetime.strptime(Path(f).stem, "%Y%m%d").date() for f in files]
    n = (days[-1] - days[0]).days + 1; G = ST["gauges"]; ix = {g["id"]: i for i, g in enumerate(G)}
    H, Q = np.full((len(G), n), np.nan), np.full((len(G), n), np.nan)
    for f, d in zip(files, days):
        for l in open(f, encoding="utf-8-sig").read().splitlines()[1:]:
            p = l.split(",")
            if int(p[0]) not in ix: print("unknown gauge", p[0]); continue
            for A, x in ((H, p[1]), (Q, p[2])):
                try: v = float(x)
                except ValueError: continue
                if v > -900: A[ix[int(p[0])], (d - days[0]).days] = v
    while n and np.isnan(Q[:, n - 1]).all(): n -= 1
    g2 = [{k: (None if g[k] == -999 else g[k]) for k in ("id", "basin", "river", "place", "qmin", "qavg", "qmax", "lat", "lon", "area", "qmod")} for g in G]
    r3 = lambda a: [[None if np.isnan(v) else round(float(v), 3) for v in row[:n]] for row in a]
    write("runoff", dict(d0=days[0].isoformat(), nd=n, gauges=g2, q=r3(Q), h=r3(H)))
    print(" days", n, days[0], days[-1], "missing %", round(100 * np.isnan(Q).mean(), 1), "neg", (Q < 0).sum())


# ---------- SYNOP (FM-12) ----------
SV = ["t", "td", "slp", "p0", "dd", "ff", "fg", "n", "vis", "rr", "ww", "tend", "tx", "tn", "sun", "r24", "sno", "gp"]


def vis(vv):
    v = int(vv)
    return v * 100 if v <= 50 else (v - 50) * 1000 if 56 <= v <= 80 else (30 + (v - 80) * 5) * 1000 if 81 <= v <= 89 else {90: 0, 91: 50, 92: 200, 93: 500, 94: 1000, 95: 2000, 96: 4000, 97: 10000, 98: 20000, 99: 50000}.get(v)


def decode(rep, iw, hour):
    """One station report (list of 5-figure groups after IIiii) -> dict in the units of SV."""
    o = {}; sec = 1; num = re.compile(r"^\d+$")
    sgn = lambda g: (int(g[2:]) * (-1 if g[1] == "1" else 1)) if num.match(g[1:]) and g[1] in "01" else None
    if len(rep) < 2: return o
    a, b = rep[0], rep[1]
    if num.match(a[3:]): o["vis"] = vis(a[3:])
    if b[0].isdigit(): o["n"] = int(b[0])
    if num.match(b[1:]):
        dd, ff = int(b[1:3]), int(b[3:])
        if iw in "34": ff = round(ff * .5144, 1)
        o["ff"] = ff; o["dd"] = dd * 10 if 1 <= dd <= 36 else (0 if dd == 0 else None)
    for g in rep[2:]:
        if g in ("333", "444", "555", "222//") or g.startswith("222"):
            sec = int(g[0]); continue
        if len(g) != 5: continue
        k = g[0]
        if sec == 1:
            if k == "0" and g[:2] == "00" and num.match(g): o["ff"] = int(g[2:])
            elif k == "1" and sgn(g) is not None: o["t"] = sgn(g)
            elif k == "2" and g[1] != "9" and sgn(g) is not None: o["td"] = sgn(g)
            elif k == "3" and num.match(g): p = int(g[1:]); o["p0"] = p + 10000 if p < 5000 else p
            elif k == "4" and num.match(g):
                if g[1] in "09": p = int(g[1:]); o["slp"] = p + 10000 if p < 5000 else p
                elif g[1] in "578": o["gp"] = int(g[2:]) + {"8": 1000, "7": 2000 if int(g[2:]) > 500 else 3000, "5": 5000}[g[1]]
            elif k == "5" and num.match(g): o["tend"] = int(g[2:]) * (-1 if int(g[1]) >= 5 else 1)
            elif k == "6" and num.match(g):
                r = int(g[1:4]); r = 0 if r == 990 else r - 990 if r > 990 else r * 10
                if g[4] in "124": o["rr"] = r; o["rh"] = int(g[4]) * 6
            elif k == "7" and num.match(g[1:3]): o["ww"] = int(g[1:3])
        elif sec == 3:
            if k == "1" and sgn(g) is not None: o["tx"] = sgn(g)
            elif k == "2" and sgn(g) is not None: o["tn"] = sgn(g)
            elif k == "4" and num.match(g[2:]): v = int(g[2:]); o["sno"] = v if v < 997 else 0
            elif g[:2] == "55" and num.match(g[2:]) and hour == 6 and int(g[2:]) <= 170: o["sun"] = int(g[2:])
            elif k == "7" and num.match(g[1:]): v = int(g[1:]); o["r24"] = 0 if v == 9999 else v
            elif g[:3] in ("910", "911") and num.match(g[3:]): o["fg"] = max(o.get("fg") or 0, int(g[3:]))
    return o


def synop():
    man = json.loads((RAW / "synop/manifest.json").read_text("utf8"))["files"]
    C = {c["wmo"]: k for k, c in ST["climate"].items()}
    reps = {}
    for f in sorted(man, key=lambda f: f["receivedAt"]):       # later bulletins correct earlier ones
        t = dt.datetime.fromisoformat(f["observationTime"].replace("Z", "+00:00"))
        txt = (RAW / "synop/bulletins" / re.sub(r"[^\w.-]", "_", f["filename"])).read_text("latin-1")
        h = re.search(r"AAXX\s+(\d\d)(\d\d)(\d)", txt)
        if not h: print("no header", f["filename"]); continue
        if (int(h[1]), int(h[2])) != (t.day, t.hour): print("time mismatch", f["filename"], h[0])
        for r in txt[h.end():].split("="):
            g = r.split()
            if len(g) > 2 and re.match(r"^\d{5}$", g[0]): reps[int(g[0]), t] = decode(g[1:], h[3], t.hour)
    # Two WMO numbers are not in NIMH's metadata. 15613 reports as a 2286 m summit (Cherni Vrah); 15646 sits about
    # 200 m up (station vs sea-level pressure) and tracks Sliven, Elhovo and Burgas (r > .97): Karnobat.
    C.update({15613: "64205", 15646: "28040"}); dl = {str(o["id"]): o for o in ST["daily"]}
    ts = sorted({k[1] for k in reps}); t0 = ts[0].replace(hour=0); n = int((ts[-1] - t0).total_seconds() // 10800) + 1
    ids = sorted({k[0] for k in reps}); D = {v: np.full((len(ids), n), np.nan) for v in SV}
    for (s, t), o in reps.items():
        j = int((t - t0).total_seconds() // 10800)
        for v in SV:
            x = o.get(v)
            if x is not None: D[v][ids.index(s), j] = x / 100 if v == "vis" else x
    qc = {}
    def drop(v, bad, to=np.nan):
        qc[v] = qc.get(v, 0) + int(bad.sum()); D[v][bad] = to
    with np.errstate(invalid="ignore"):
        drop("p0", (D["p0"] > 10700) | (D["p0"] < 6500)); drop("tend", np.abs(D["tend"]) > 120); drop("sno", D["sno"] > 400)
        bad = D["tn"] > D["tx"]; drop("tn", bad); drop("tx", bad); drop("td", D["td"] > D["t"] + 1)
        for v in ("ff", "fg"): drop(v, D[v] > 60, 40)         # mountain wind vanes top out at 40 m/s; 88 is sent for "more"
    st = []
    for w in ids:
        c = ST["climate"].get(C[w]) or dl[C[w]]
        st.append(dict(wmo=w, id=int(C[w]), en={15613: "Cherni Vrah", 15646: "Karnobat"}.get(w) or EN.get(w, c["en"]), bg=dl.get(C[w], {}).get("bg") or BGN.get(int(C[w]), ""), lat=c["lat"], lon=c["lon"], elev=c["elev"] if w != 15646 else 194))
    la, lo = (np.array([s[k] for s in st]) for k in ("lat", "lon"))
    has = np.flatnonzero(np.isfinite(D["slp"]).any(1)); ref = np.full_like(D["slp"], np.nan)
    for i in has:                                             # sea-level pressure must agree with the six nearest stations
        near = [j for j in np.argsort(np.hypot(la - la[i], (lo - lo[i]) * .74)) if j != i and j in has][:6]
        ref[i] = np.nanmedian(D["slp"][near], 0)
    # A station whose typical difference from its neighbours exceeds 5 hPa has a wrong barometer or reference height: drop its
    # series. Other readings may differ by a few hPa (valley heat lows are real), so only differences above 10 hPa go.
    with np.errstate(invalid="ignore"):
        diff = D["slp"] - ref; biased = np.zeros(len(diff), bool); biased[has] = np.abs(np.nanmedian(diff[has], 1)) > 50
        print("  sea-level pressure offset > 5 hPa:", [st[i]["en"] for i in np.flatnonzero(biased)])
        drop("slp", (np.abs(diff) > 100) | (biased[:, None] & np.isfinite(D["slp"])))
    print(" qc", qc)
    write("synop", dict(t0=t0.strftime("%Y-%m-%dT%H:%MZ"), n=n, stations=st, data={v: b64(D[v]) for v in SV}))
    print(" stations", len(ids), "steps", n, ts[0], ts[-1], {v: (round(100 * np.isfinite(D[v]).mean()), np.nanmin(D[v]), np.nanmax(D[v])) for v in SV})


if __name__ == "__main__":
    import sys
    OUT.mkdir(parents=True, exist_ok=True)
    for f in sys.argv[1:] or ["monthly", "daily", "runoff", "synop"]: globals()[f]()
