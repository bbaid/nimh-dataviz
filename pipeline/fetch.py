"""Download everything NIMH publishes at info.meteo.bg/openData into data/raw.

Files that cannot change any more are cached; the current month, the last few
runoff days and the SYNOP manifest are refetched. Standard library only.
"""
import concurrent.futures as cf, datetime as dt, json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"
BASE = "https://info.meteo.bg/openData"
IMIT = "https://imit.meteo.bg/api/synop"
MONTHLY = ["temperature-mean", "temperature-max", "temperature-min",
           "precipitation-sum", "relative-humidity", "air-pressure"]
WORKERS = 4  # per host; the server drops connections when hit harder


def get(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "opendata-fetch/1.0"})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except Exception:
            if k == tries - 1:
                raise
            time.sleep(1.5 * (k + 1))


def save(job):
    url, path, fresh = job
    if path.exists() and path.stat().st_size and not fresh:
        return "cached"
    body = get(url)
    if body.lstrip()[:9].lower() == b"<!doctype":
        return f"HTML instead of data: {url}"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)
    return "ok"


def nimh_jobs():
    today = dt.date.today()
    this_month = {today.strftime("%Y%m"), (today.replace(day=1) - dt.timedelta(1)).strftime("%Y%m")}
    jobs = [(f"{BASE}/static/sniagStantsii.csv", RAW / "meta/snow_stations.csv", False),
            (f"{BASE}/static/legendSnow.zip", RAW / "meta/legend_snow.zip", False),
            (f"{BASE}/static/rekiDataConstB.txt", RAW / "meta/rivers.txt", False),
            (f"{BASE}/monthly_values/temperature-mean/?download=metadata", RAW / "meta/monthly_stations.csv", False)]
    jobs += [(f"{BASE}/monthly_values/{v}/?download=all", RAW / f"monthly/{v}.zip", False) for v in MONTHLY]
    for kind, key in (("rain", "prec"), ("snow", "snow")):
        html = get(f"{BASE}/{kind}/").decode("utf8")
        for ym in sorted(set(re.findall(rf"mosv_{key}_(\d{{6}})\.csv", html))):
            jobs.append((f"{BASE}/static/csvs/mosv_{key}_{ym}.csv", RAW / f"{kind}/{ym}.csv", ym in this_month))
    html = get(f"{BASE}/river-runoff/").decode("utf8")
    lo, hi = (dt.date.fromisoformat(re.search(rf'{k}: "([\d-]+)"', html)[1]) for k in ("minDate", "maxDate"))
    for i in range((hi - lo).days + 1):
        d = lo + dt.timedelta(i)
        f = urllib.parse.quote(f"../static/hydro/maps/WEB_stations_HYDRO{d:%Y%m%d}.csv", safe="")
        jobs.append((f"{BASE}/river-runoff/download_river_runoff.php?file={f}",
                     RAW / f"runoff/{d:%Y%m%d}.csv", (hi - d).days < 3))
    return jobs


def synop_jobs():
    man = json.loads(get(f"{IMIT}/files"))
    (RAW / "synop").mkdir(parents=True, exist_ok=True)
    (RAW / "synop/manifest.json").write_text(json.dumps(man), "utf8")
    out = []
    for f in man["files"]:
        name = re.sub(r"[^\w.-]", "_", f["filename"])
        out.append((f"{IMIT}/file?" + urllib.parse.urlencode({"path": f["relativePath"]}),
                    RAW / "synop/bulletins" / name, False))
    return out


def run(label, make):
    t = time.time()
    tally = {}
    with cf.ThreadPoolExecutor(WORKERS) as ex:
        futs = {ex.submit(save, j): j for j in make()}
        for f in cf.as_completed(futs):
            try:
                r = f.result()
            except Exception as e:
                r = f"FAILED {futs[f][0]} {e}"
            tally[r] = tally.get(r, 0) + 1
    print(label, tally, f"{time.time() - t:.0f}s", flush=True)
    return not any(k.startswith("FAILED") for k in tally)


if __name__ == "__main__":
    RAW.mkdir(parents=True, exist_ok=True)
    with cf.ThreadPoolExecutor(2) as ex:  # two different hosts, so side by side
        ok = list(ex.map(lambda a: run(*a), [("nimh", nimh_jobs), ("synop", synop_jobs)]))
    sys.exit(0 if all(ok) else 1)
