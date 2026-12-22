<img src="assets/icon.svg" width="64" height="64" alt="">

# nimh_dataviz

An interactive atlas of the open data published by Bulgaria's National Institute of Meteorology and Hydrology (NIMH) at [info.meteo.bg/openData](https://info.meteo.bg/openData/). It is an independent project, not a NIMH product.

**View it at [bbaid.github.io/nimh-dataviz](https://bbaid.github.io/nimh-dataviz/)**, or open `site/index.html` in a browser. There is no build step and no server.

| Section | What it shows |
|---|---|
| Overview | Warming since 1961, climate stripes linked to a map, six main results |
| Map | Every dataset on an animated relief map: monthly climate, daily rain, snow, three-hourly weather |
| Stations | One climate station in depth: every month since 1961, trends, drought index, extremes, records |
| Climate change | Trends by station, month and period; drought history; freezing level; climate classes; rainfall regions |
| Rain and snow | 166 daily gauges: calendars, heaviest storms, dry runs, hail, snow cover |
| Rivers | 68 gauges against their long-term mean, response to rain, fastest rises |
| Weather | Decoded SYNOP telegrams: meteograms, temperature by height, wind roses |
| Data and methods | Coverage, quality checks, methods, known problems |

## Refresh the data

Needs Python 3.10 or later with NumPy.

```sh
python pipeline/fetch.py    # downloads new files into data/raw (first run takes a few minutes)
python pipeline/build.py    # writes site/data/*.js
```

Commit and push the changed files in `site/` to `main` to update the public site.

`build.py monthly`, `daily`, `runoff` or `synop` rebuilds one dataset. On Windows, set `PYTHONUTF8=1` first.

The portal keeps only about 100 days of river data. Runoff files already in `data/raw` are kept, so running `fetch.py` regularly builds a longer record.

## Rebuild the map base

Only needed to change the relief, rivers or station locations. Needs GeoPandas, SciPy and Pillow, and these downloads:

- GeoNames `BG.zip` (place names, CC BY 4.0)
- HydroRIVERS v1.0 Europe, clipped to Bulgaria as a GeoPackage
- AWS Terrain Tiles, terrarium format, zoom 8, x 143–148, y 92–96, saved as `x_y.png`
- Natural Earth 1:10m countries

```sh
python pipeline/geocode.py BG.txt hydrorivers.gpkg
python pipeline/geo.py tiles/ hydrorivers.gpkg countries.zip
```

## Know before you quote a number

- NIMH describes the data as operational and unverified.
- NIMH gives coordinates for its climate stations only. Rain and river gauges are placed from their names and can be off by a few kilometres.
- Colours between stations are estimates.
- The Data and methods section lists what was left out and why.
