const R = 6378137,
  C = 2 * Math.PI * R,
  $ = (id) => document.getElementById(id);
const STY = {
  light: { vec: 1, base: "positron", pal: "light" },
  dark: { vec: 1, base: "positron", pal: "dark" },
  blue: { vec: 1, base: "positron", pal: "blue" },
  streets: { vec: 1, base: "liberty" },
  sat: {
    u: (z, x, y) =>
      [
        `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
        ...["2025", "2024", "2023", "2022", "2021", "2020"].map(
          (v) =>
            `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${v}_3857/default/g/${z}/${y}/${x}.jpg`,
        ),
      ],
    max: 19,
  },
};
const PAL = {
  light: {
    bg: "#F5F3ED",
    park: "#CFDAC9",
    water: "#BCD0DC",
    road: "#DAD8D0",
    main: "#BDBBB3",
    casing: "#F5F3ED",
    building: "#E9E6DD",
    text: "#222522",
    halo: "#F5F3ED",
  },
  dark: {
    bg: "#222522",
    park: "#2F4A36",
    water: "#1F4A4F",
    road: "#4A4D48",
    main: "#6A6E67",
    casing: "#222522",
    building: "#2B2E2B",
    text: "#F5F3ED",
    halo: "#222522",
  },
  blue: {
    bg: "#0A1A33",
    park: "#12384A",
    water: "#18508F",
    road: "#27456E",
    main: "#3D679E",
    casing: "#0A1A33",
    building: "#10264A",
    text: "#E8F0FF",
    halo: "#0A1A33",
  },
};
function recolor(st, P) {
  for (const l of st.layers) {
    const sl = l["source-layer"],
      id = l.id,
      t = l.type;
    l.paint = l.paint || {};
    l.layout = l.layout || {};
    const hide = () => {
      l.layout.visibility = "none";
    };
    if (t === "background") {
      l.paint["background-color"] = P.bg;
      continue;
    }
    if (
      t === "fill-extrusion" ||
      t === "hillshade" ||
      t === "raster" ||
      t === "heatmap" ||
      t === "circle"
    ) {
      hide();
      continue;
    }
    if (sl === "housenumber" || sl === "mountain_peak" || sl === "boundary") {
      hide();
      continue;
    }
    if (sl === "poi") {
      if (t !== "symbol") {
        hide();
        continue;
      }
      l.filter = ["in", ["get", "class"], ["literal", ["park", "stadium"]]];
    }
    if (t === "fill") {
      let c = P.bg;
      if (sl === "water") c = P.water;
      else if (
        sl === "park" ||
        (sl === "landcover" && /wood|forest|grass|park|nature/i.test(id)) ||
        (sl === "landuse" &&
          /park|cemetery|pitch|playground|stadium|zoo|garden|golf|recreation/i.test(
            id,
          ))
      )
        c = P.park;
      else if (sl === "building" || sl === "aeroway") c = P.building;
      else if (sl === "transportation") c = P.road;
      l.paint["fill-color"] = c;
      l.paint["fill-outline-color"] = c;
      delete l.paint["fill-pattern"];
    } else if (t === "line") {
      let c = P.road;
      if (sl === "water" || sl === "waterway") c = P.water;
      else if (/casing/i.test(id)) c = P.casing;
      else if (/motorway|trunk|primary/i.test(id)) c = P.main;
      l.paint["line-color"] = c;
      delete l.paint["line-pattern"];
    } else if (t === "symbol") {
      l.paint["text-color"] = P.text;
      l.paint["text-halo-color"] = P.halo;
      l.paint["icon-opacity"] = 0;
      if (
        /shield|oneway|ref/i.test(id) &&
        sl === "transportation_name" &&
        /shield/i.test(id)
      )
        hide();
    }
  }
}
const styleCache = {};
async function getStyle(S) {
  if (!styleCache[S.base])
    styleCache[S.base] = fetch(
      `https://tiles.openfreemap.org/styles/${S.base}`,
    ).then((r) => {
      if (!r.ok) throw new Error("Could not load the OpenFreeMap style.");
      return r.json();
    });
  const st = JSON.parse(JSON.stringify(await styleCache[S.base]));
  if (S.pal) recolor(st, PAL[S.pal]);
  return st;
}
async function vecMap(S, g, pw, ph) {
  const cssW = 1000,
    cssH = Math.round((1000 * ph) / pw),
    div = document.createElement("div");
  div.style.cssText = `position:fixed;left:-99999px;top:0;width:${cssW}px;height:${cssH}px`;
  document.body.appendChild(div);
  let map;
  try {
    const st = await getStyle(S);
    if (typeof maplibregl === "undefined")
      throw new Error(
        "The map library did not load. Check your internet connection.",
      );
    const lon = ((g.cx / R) * 180) / Math.PI,
      lat = ((2 * Math.atan(Math.exp(g.cy / R)) - Math.PI / 2) * 180) / Math.PI;
    map = new maplibregl.Map({
      container: div,
      style: st,
      center: [lon, lat],
      zoom: Math.log2(((cssW / g.W) * g.scale * C) / 512),
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: pw / cssW,
      preserveDrawingBuffer: true,
      maxZoom: 24,
    });
    await new Promise((res, rej) => {
      const t = setTimeout(
        () => rej(new Error("The map took too long to load.")),
        40000,
      );
      map.once("idle", () => {
        clearTimeout(t);
        res();
      });
    });
    const c = document.createElement("canvas");
    c.width = pw;
    c.height = ph;
    c.getContext("2d").drawImage(map.getCanvas(), 0, 0, pw, ph);
    return c;
  } finally {
    if (map) map.remove();
    div.remove();
  }
}
let taint = false,
  meta = {},
  start = [0, 0],
  detTok = 0,
  venue = null,
  pts = [],
  lenKm = 0,
  style = "light",
  token = 0,
  fails = 0,
  name = "route",
  pan = { x: 0, y: 0 };
const cache = new Map();
const num = (id) => Math.max(0, parseFloat($(id).value) || 0);
const SIZE_KEY = "mm-route-studio.map-size";
const CUSTOM_KEY = "mm-route-studio.custom-presets";
const SIZES = {
  "a4-landscape": [297, 210],
  "a4-portrait": [210, 297],
};
function customPresets() {
  try {
    const v = JSON.parse(localStorage.getItem(CUSTOM_KEY));
    if (!Array.isArray(v)) return [];
    return v
      .filter(
        (c) =>
          c &&
          c.id &&
          c.id !== "custom" &&
          !SIZES[c.id] &&
          c.name &&
          +c.W > 0 &&
          +c.H > 0,
      )
      .map((c) => ({
        id: String(c.id),
        name: String(c.name),
        W: +c.W,
        H: +c.H,
      }));
  } catch {
    return [];
  }
}
function saveCustomPresets(list) {
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
  } catch {}
}
function sizeDimensions(id) {
  if (SIZES[id]) return SIZES[id];
  const c = customPresets().find((x) => x.id === id);
  return c ? [c.W, c.H] : null;
}
function renderPresetOptions(selected) {
  const p = $("preset");
  const keep = selected || p.value;
  p.replaceChildren();
  for (const [value, label] of [
    ["a4-landscape", "A4 landscape (297 × 210 mm)"],
    ["a4-portrait", "A4 portrait (210 × 297 mm)"],
  ])
    p.add(new Option(label, value));
  for (const c of customPresets())
    p.add(new Option(`${c.name} (${c.W} × ${c.H} mm)`, c.id));
  p.value = [...p.options].some((o) => o.value === keep)
    ? keep
    : "a4-landscape";
}
function renderPresetList() {
  const list = $("cpList");
  const presets = customPresets();
  list.replaceChildren();
  if (!presets.length) {
    const empty = document.createElement("p");
    empty.className = "note";
    empty.textContent = "No saved custom presets yet.";
    list.append(empty);
    return;
  }
  for (const c of presets) {
    const row = document.createElement("div");
    row.className = "preset-row";
    const label = document.createElement("span");
    label.textContent = `${c.name} (${c.W} × ${c.H} mm)`;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "del-preset";
    del.dataset.id = c.id;
    del.textContent = "Delete";
    row.append(label, del);
    list.append(row);
  }
}
function deleteCustomPreset(id) {
  const active = $("preset").value === id;
  saveCustomPresets(customPresets().filter((c) => c.id !== id));
  renderPresetOptions(active ? "a4-landscape" : $("preset").value);
  if (active) applySizePreset();
  renderPresetList();
}
function saveSize() {
  try {
    localStorage.setItem(
      SIZE_KEY,
      JSON.stringify({ preset: $("preset").value, W: num("W"), H: num("H") }),
    );
  } catch {}
}
function syncSizeLabels() {
  $("dx").textContent = num("W") + " mm";
  $("dy").textContent = num("H") + " mm";
}
function applySizePreset() {
  const d = sizeDimensions($("preset").value) || SIZES["a4-landscape"];
  $("W").value = d[0];
  $("H").value = d[1];
  syncSizeLabels();
  saveSize();
  refresh();
}
function restoreSize() {
  renderPresetOptions();
  renderPresetList();
  try {
    const s = JSON.parse(localStorage.getItem(SIZE_KEY));
    if (!s) return;
    const d = sizeDimensions(s.preset);
    if (d) {
      $("preset").value = s.preset;
      $("W").value = d[0];
      $("H").value = d[1];
    } else if (s.preset === "custom") {
      const match = customPresets().find(
        (c) => c.W === +s.W && c.H === +s.H,
      );
      if (!match) return;
      $("preset").value = match.id;
      $("W").value = match.W;
      $("H").value = match.H;
    } else return;
    syncSizeLabels();
  } catch {}
}
function openPresetDialog() {
  renderPresetList();
  $("cpName").value = "";
  $("cpW").value = $("W").value;
  $("cpH").value = $("H").value;
  $("cpMsg").textContent = "";
  $("cpMsg").classList.remove("err");
  $("presetDialog").showModal();
  $("cpName").focus();
}
function saveCustomPreset() {
  const msg = $("cpMsg");
  const label = $("cpName").value.trim();
  const w = num("cpW"),
    h = num("cpH");
  if (!label || !w || !h) {
    msg.textContent = "Enter a name, width and height.";
    msg.classList.add("err");
    return;
  }
  const list = customPresets();
  const old = list.find((c) => c.name.toLowerCase() === label.toLowerCase());
  const c = {
    id: old ? old.id : `custom-${Date.now().toString(36)}`,
    name: label,
    W: w,
    H: h,
  };
  if (old) Object.assign(old, c);
  else list.push(c);
  saveCustomPresets(list);
  renderPresetOptions(c.id);
  renderPresetList();
  $("W").value = w;
  $("H").value = h;
  syncSizeLabels();
  saveSize();
  refresh();
  $("presetDialog").close();
}
const proj = (la, lo) => [
  (R * lo * Math.PI) / 180,
  R * Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)),
];

function parseGpx(txt) {
  const d = new DOMParser().parseFromString(txt, "application/xml");
  if (d.querySelector("parsererror"))
    throw new Error("This file is not valid GPX XML.");
  let n = [...d.getElementsByTagName("trkpt")];
  if (!n.length) n = [...d.getElementsByTagName("rtept")];
  const ll = n
    .map((e) => [+e.getAttribute("lat"), +e.getAttribute("lon")])
    .filter((p) => isFinite(p[0]) && isFinite(p[1]));
  if (ll.length < 2) throw new Error("No track points found in this GPX file.");
  let L = 0;
  for (let i = 1; i < ll.length; i++) {
    const a = ll[i - 1],
      b = ll[i],
      p = Math.PI / 180,
      h =
        Math.sin(((b[0] - a[0]) * p) / 2) ** 2 +
        Math.cos(a[0] * p) *
          Math.cos(b[0] * p) *
          Math.sin(((b[1] - a[1]) * p) / 2) ** 2;
    L += 12742000 * Math.asin(Math.sqrt(h));
  }
  lenKm = L / 1000;
  pts = ll.map((p) => proj(p[0], p[1]));
  start = ll[0];
  const trk = d.getElementsByTagName("trk")[0],
    tx = (el, t) => {
      const e = el && el.getElementsByTagName(t)[0];
      return e ? e.textContent.trim() : "";
    };
  const t0 =
      tx(d.getElementsByTagName("metadata")[0], "time") || tx(n[0], "time"),
    dt = new Date(t0);
  meta = {
    name: tx(trk, "name"),
    date:
      t0 && !isNaN(dt)
        ? dt.toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : "",
  };
}
function geom() {
  const W = num("W") || 180,
    H = num("H") || 130,
    m = num("M");
  let bw = 0,
    bh = 0,
    cx = 0,
    cy = 0,
    scale,
    fit = false;
  if (pts.length) {
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    bw = x1 - x0;
    bh = y1 - y0;
    cx = (x0 + x1) / 2;
    cy = (y0 + y1) / 2;
  }
  if (venue && (!pts.length || $("fr").value === "venue")) {
    cx = venue.x;
    cy = venue.y;
    scale =
      W /
      ((Math.max(0.2, num("gw") || 5) * 1000) /
        Math.cos(Math.atan(Math.sinh(cy / R))));
  } else {
    fit = true;
    const aw = Math.max(1, W - 2 * m),
      ah = Math.max(1, H - 2 * m);
    scale = Math.min(bw ? aw / bw : 1e9, bh ? ah / bh : 1e9);
  }
  cx += pan.x;
  cy += pan.y;
  const lat = Math.atan(Math.sinh(cy / R));
  return {
    W,
    H,
    m,
    scale,
    cx,
    cy,
    fit,
    rw: bw * scale,
    rh: bh * scale,
    N: (1000 * Math.cos(lat)) / scale,
  };
}
function tile(us) {
  const k = us[0];
  if (cache.has(k)) return cache.get(k);
  const ld = (u, cors) =>
    new Promise((r) => {
      const i = new Image();
      if (cors) i.crossOrigin = "anonymous";
      i.onload = () => {
        i._t = !cors;
        r(i);
      };
      i.onerror = () => r(null);
      i.src = u;
    });
  const p = (async () => {
    for (const u of us) {
      const i = await ld(u, true);
      if (i) return i;
    }
    for (const u of us) {
      const i = await ld(u, false);
      if (i) return i;
    }
    return null;
  })();
  cache.set(k, p);
  p.then((i) => {
    if (!i) cache.delete(k);
  });
  return p;
}
async function render(cv, pw, ph, o) {
  const g = geom(),
    x = cv.getContext("2d"),
    ppm = pw / g.W,
    sp = ppm * g.scale,
    S = STY[o.style];
  cv.width = pw;
  cv.height = ph;
  if (!o.only) {
    x.fillStyle = "#e8e6df";
    x.fillRect(0, 0, pw, ph);
  }
  if (o.only) {
  } else if (S.vec) {
    const c = await vecMap(S, g, pw, ph);
    if (o.token !== undefined && o.token !== token) return null;
    fails = 0;
    taint = false;
    x.drawImage(c, 0, 0, pw, ph);
  } else {
    const xa = g.cx - pw / 2 / sp,
      xb = g.cx + pw / 2 / sp,
      ya = g.cy - ph / 2 / sp,
      yb = g.cy + ph / 2 / sp;
    let z = S.max,
      r;
    for (; ; z--) {
      const n = 2 ** z,
        cl = (v) => Math.max(0, Math.min(n - 1, v));
      r = {
        n,
        x0: cl(Math.floor(((xa + C / 2) / C) * n)),
        x1: cl(Math.floor(((xb + C / 2) / C) * n)),
        y0: cl(Math.floor(((C / 2 - yb) / C) * n)),
        y1: cl(Math.floor(((C / 2 - ya) / C) * n)),
      };
      if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) <= 110 || z <= 2) break;
    }
    const jobs = [];
    for (let tx = r.x0; tx <= r.x1; tx++)
      for (let ty = r.y0; ty <= r.y1; ty++)
        jobs.push(tile(S.u(z, tx, ty)).then((im) => ({ im, tx, ty })));
    const done = await Promise.all(jobs);
    fails = done.filter((t) => !t.im).length;
    taint = done.some((t) => t.im && t.im._t);
    if (o.token !== undefined && o.token !== token) return null;
    const ts = (C / r.n) * sp;
    for (const t of done) {
      if (!t.im) continue;
      const dx = ((t.tx / r.n) * C - C / 2 - g.cx) * sp + pw / 2,
        dy = ph / 2 - (C / 2 - (t.ty / r.n) * C - g.cy) * sp;
      x.drawImage(t.im, dx, dy, ts + 0.6, ts + 0.6);
    }
  }
  const P = (p) => [(p[0] - g.cx) * sp + pw / 2, ph / 2 - (p[1] - g.cy) * sp];
  if (o.route && pts.length) {
    const lw = Math.max(1.5, num("LW") * ppm);
    x.lineJoin = x.lineCap = "round";
    x.strokeStyle = o.color || "#F28C28";
    x.lineWidth = lw;
    x.beginPath();
    pts.forEach((p, i) => {
      const q = P(p);
      i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]);
    });
    x.stroke();
    if (o.markers) {
      const mr = Math.max(lw * 1.5, 7),
        s = P(pts[0]),
        f = P(pts[pts.length - 1]);
      x.fillStyle = "#2e9e4f";
      x.strokeStyle = "#fff";
      x.lineWidth = mr * 0.3;
      x.beginPath();
      x.arc(s[0], s[1], mr, 0, 7);
      x.fill();
      x.stroke();
      x.save();
      x.beginPath();
      x.arc(f[0], f[1], mr, 0, 7);
      x.clip();
      for (let i = 0; i < 4; i++) {
        x.fillStyle = (i + (i >> 1)) % 2 ? "#fff" : "#222522";
        x.fillRect(f[0] - mr + (i % 2) * mr, f[1] - mr + (i >> 1) * mr, mr, mr);
      }
      x.restore();
      x.beginPath();
      x.arc(f[0], f[1], mr, 0, 7);
      x.stroke();
    }
  }
  if (o.overlay && pts.length && g.fit) {
    const rw = g.rw * ppm,
      rh = g.rh * ppm,
      fs = Math.max(12, pw / 65);
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]),
      [ox, oy] = P([
        (Math.min(...xs) + Math.max(...xs)) / 2,
        (Math.min(...ys) + Math.max(...ys)) / 2,
      ]);
    x.setLineDash([fs * 0.6, fs * 0.4]);
    x.lineWidth = Math.max(1.5, fs / 9);
    x.strokeStyle = "#F28C28";
    x.strokeRect(ox - rw / 2, oy - rh / 2, rw, rh);
    x.setLineDash([]);
    x.font = `600 ${fs}px Inter,sans-serif`;
    x.textAlign = "center";
    x.lineJoin = "round";
    x.lineWidth = fs / 3;
    x.strokeStyle = "rgba(255,255,255,.9)";
    x.fillStyle = "#222522";
    const t = `3D route ${g.rw.toFixed(1)} × ${g.rh.toFixed(1)} mm`;
    x.strokeText(t, ox, oy - rh / 2 - fs * 0.5);
    x.fillText(t, ox, oy - rh / 2 - fs * 0.5);
  }
  if (o.credits && !o.only) {
    const txt = S.vec
      ? "© OpenFreeMap · © OpenMapTiles · Data © OpenStreetMap contributors"
      : "Source: Esri, Vantor, Earthstar Geographics, GIS User Community · Sentinel-2 © EOX";
    const fs = Math.max(10, Math.round(pw / 110)),
      pad = Math.round(fs * 0.5),
      tx = pw - pad * 2,
      by = ph - pad * 2;
    x.font = `500 ${fs}px Inter,sans-serif`;
    x.textAlign = "right";
    x.textBaseline = "alphabetic";
    const tw = x.measureText(txt).width;
    x.fillStyle = "rgba(20,22,20,.72)";
    x.fillRect(tx - tw - pad, by - fs - pad, tw + pad * 2, fs + pad * 2);
    x.fillStyle = "#fff";
    x.fillText(txt, tx, by);
  }
  return true;
}
function stats() {
  if (!pts.length && !venue) return;
  const g = geom(),
    dpi = +$("dpi").value,
    pw = Math.min(8000, Math.round((g.W / 25.4) * dpi)),
    ph = Math.round((pw * g.H) / g.W),
    rows = [];
  if (venue) rows.push(["Venue", venue.name]);
  if (pts.length)
    rows.push(
      ["Route length", lenKm.toFixed(2) + " km"],
      ["Track points", pts.length.toLocaleString()],
    );
  rows.push(["Map (background)", `${g.W} × ${g.H} mm`]);
  if (pts.length)
    rows.push(
      ["3D route footprint", `${g.rw.toFixed(1)} × ${g.rh.toFixed(1)} mm`],
      ["Route width × height", `${num("LW")} × ${num("RH")} mm`],
    );
  if (g.fit) rows.push(["Margin to edge", g.m + " mm"]);
  rows.push(
    ["Map scale", `1 : ${Math.round(g.N).toLocaleString()}`],
    [
      "Ground area shown",
      `${((g.W * g.N) / 1e6).toFixed(2)} × ${((g.H * g.N) / 1e6).toFixed(2)} km`,
    ],
    ["Image export", `${pw} × ${ph} px`],
  );
  $("stats").innerHTML = rows
    .map((r) => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`)
    .join("");
  $("dx").textContent = g.W + " mm";
  $("dy").textContent = g.H + " mm";
}
let tm;
function refresh(immediate) {
  if (!pts.length && !venue) return;
  stats();
  clearTimeout(tm);
  const run = async () => {
    const g = geom(),
      my = ++token;
    $("msg").className = "";
    $("msg").textContent = "Loading map…";
    let ok;
    try {
      ok = await render($("cv"), 1000, Math.round((1000 * g.H) / g.W), {
        style,
        route: true,
        overlay: $("ovl").checked,
        markers: $("mk").checked,
        credits: true,
        token: my,
      });
    } catch (e) {
      if (my === token) {
        $("msg").className = "err";
        $("msg").textContent = e.message || "The map could not be drawn.";
      }
      return;
    }
    if (ok) {
      $("msg").textContent = fails
        ? `${fails} map tiles did not load. Check your internet connection, turn off any ad blocker, and open this file directly in your browser (not inside a preview pane).`
        : pts.length
          ? g.fit
            ? "Map view matches the 3D route scale. Drag to adjust."
            : "Venue view: route and 3MF are at true map scale. Drag to adjust."
          : "Venue map loaded. Add a GPX to place the route on it. Drag to adjust.";
      if (fails) $("msg").className = "err";
    }
  };
  if (immediate) return run();
  tm = setTimeout(run, 200);
}
const PUB = typeof claude !== "undefined" && !!claude.use;
let DL = null;
if (PUB)
  claude
    .use("downloads")
    .then((d) => {
      DL = d;
    })
    .catch(() => {});
async function dl(blob, fn) {
  try {
    if (PUB) {
      const d = DL || (await claude.use("downloads"));
      if (!d) throw { code: "unavailable" };
      await d.save({
        filename: fn.endsWith(".3mf") ? fn + ".zip" : fn,
        data: blob,
      });
      return true;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fn;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  } catch (e) {
    $("msg").className = "err";
    $("msg").textContent =
      e && e.code === "declined"
        ? "Save cancelled."
        : "This view cannot save files. Open the artifact in a browser to download.";
    return false;
  }
}

function simplify(p, tol) {
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const st = [[0, p.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let md = 0,
      mi = -1;
    const [ax, ay] = p[a],
      dx = p[b][0] - ax,
      dy = p[b][1] - ay,
      l = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((p[i][0] - ax) * dy - (p[i][1] - ay) * dx) / l;
      if (d > md) {
        md = d;
        mi = i;
      }
    }
    if (md > tol) {
      keep[mi] = 1;
      st.push([a, mi], [mi, b]);
    }
  }
  return p.filter((_, i) => keep[i]);
}
function build3mf() {
  const g = geom();
  let q = pts.map((p) => [
    (p[0] - g.cx) * g.scale + g.W / 2,
    (p[1] - g.cy) * g.scale + g.H / 2,
  ]);
  const thin = [q[0]];
  for (let i = 1; i < q.length; i++) {
    const p = q[i],
      last = thin[thin.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.1) thin.push(p);
  }
  const end = q[q.length - 1],
    last = thin[thin.length - 1];
  if (last !== end && Math.hypot(end[0] - last[0], end[1] - last[1]) > 1e-9)
    thin.push(end);
  q = simplify(thin, 0.04);
  const hw = num("LW") / 2,
    h = num("RH"),
    V = [],
    T = [];
  const prism = (poly) => {
    const m = poly.length,
      b = V.length / 3;
    poly.forEach((p) => V.push(p[0], p[1], 0));
    poly.forEach((p) => V.push(p[0], p[1], h));
    for (let i = 1; i < m - 1; i++) {
      T.push(b, b + i + 1, b + i, b + m, b + m + i, b + m + i + 1);
    }
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      T.push(b + i, b + j, b + m + j, b + i, b + m + j, b + m + i);
    }
  };
  const ng = [...Array(12)].map((_, i) => [
    Math.cos((i * Math.PI) / 6) * hw,
    Math.sin((i * Math.PI) / 6) * hw,
  ]);
  q.forEach((p, i) => {
    prism(ng.map((o) => [p[0] + o[0], p[1] + o[1]]));
    if (i) {
      const a = q[i - 1],
        dx = p[0] - a[0],
        dy = p[1] - a[1],
        l = Math.hypot(dx, dy),
        nx = (-dy / l) * hw,
        ny = (dx / l) * hw;
      prism([
        [a[0] - nx, a[1] - ny],
        [p[0] - nx, p[1] - ny],
        [p[0] + nx, p[1] + ny],
        [a[0] + nx, a[1] + ny],
      ]);
    }
  });
  const vs = [];
  for (let i = 0; i < V.length; i += 3)
    vs.push(
      `<vertex x="${V[i].toFixed(3)}" y="${V[i + 1].toFixed(3)}" z="${V[i + 2].toFixed(3)}"/>`,
    );
  const ts = [];
  for (let i = 0; i < T.length; i += 3)
    ts.push(`<triangle v1="${T[i]}" v2="${T[i + 1]}" v3="${T[i + 2]}"/>`);
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">Meter Mark route</metadata><resources><object id="1" type="model"><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`;
  const z = new JSZip();
  z.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
  );
  z.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
  );
  z.file("3D/3dmodel.model", model);
  return { zip: z, tris: T.length / 3, n: q.length };
}

const esc = (t) =>
  t.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
async function search() {
  const q = $("q").value.trim(),
    ul = $("res");
  if (!q) return;
  ul.innerHTML = '<li class="note">Searching…</li>';
  try {
    const j = await (
      await fetch(
        "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=" +
          encodeURIComponent(q),
      )
    ).json();
    ul.innerHTML = j.length
      ? j
          .map(
            (p, i) =>
              `<li><button data-i="${i}">${esc(p.display_name)}</button></li>`,
          )
          .join("")
      : '<li class="note">No place found. Try a nearby park, stadium or city.</li>';
    ul.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const p = j[b.dataset.i],
        [x, y] = proj(+p.lat, +p.lon);
      venue = {
        x,
        y,
        name: p.display_name.split(",").slice(0, 2).join(",").trim(),
      };
      pan = { x: 0, y: 0 };
      $("fr").value = "venue";
      if (!pts.length) name = venue.name.replace(/[^\w]+/g, "_");
      $("dlPng").disabled = false;
      ul.innerHTML = "";
      refresh();
    };
  } catch (e) {
    ul.innerHTML =
      '<li class="note">Venue search failed. Check your internet connection.</li>';
  }
}
async function detect() {
  const el = $("det"),
    my = ++detTok,
    head = esc([meta.name, meta.date].filter(Boolean).join(" · "));
  el.innerHTML = head + (head ? "<br>" : "") + "Detecting location…";
  try {
    const j = await (
      await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&lat=${start[0]}&lon=${start[1]}`,
      )
    ).json();
    if (my !== detTok) return;
    const a = j.address || {},
      place = [
        ...new Set(
          [
            a.park ||
              a.leisure ||
              a.stadium ||
              a.suburb ||
              a.neighbourhood ||
              a.road,
            a.city || a.town || a.village || a.state_district,
            a.state,
          ].filter(Boolean),
        ),
      ].join(", ");
    if (!place) throw 0;
    const g = geom();
    venue = { x: g.cx, y: g.cy, name: place };
    el.innerHTML =
      head + (head ? "<br>" : "") + "Venue detected: " + esc(place);
    refresh();
  } catch (e) {
    if (my === detTok)
      el.innerHTML =
        head +
        (head ? "<br>" : "") +
        "Venue not detected. You can search for it below.";
  }
}
$("go").onclick = search;
$("q").addEventListener("keydown", (e) => e.key === "Enter" && search());
async function load(f) {
  try {
    if (!/\.gpx$/i.test(f.name)) throw new Error("Choose a .gpx file.");
    parseGpx(await f.text());
    name = (meta.name || f.name.replace(/\.gpx$/i, ""))
      .replace(/[^\w]+/g, "_")
      .slice(0, 50);
    $("fname").textContent = f.name;
    $("dlPng").disabled =
      $("dl3mf").disabled =
      $("dlRoute").disabled =
      $("dlGrey").disabled =
        false;
    venue = null;
    pan = { x: 0, y: 0 };
    $("fr").value = "fit";
    refresh();
    detect();
  } catch (e) {
    $("msg").className = "err";
    $("msg").textContent = e.message;
  }
}
$("file").onchange = (e) => e.target.files[0] && load(e.target.files[0]);
const dz = $("drop");
["dragover", "dragenter"].forEach((t) =>
  dz.addEventListener(t, (e) => {
    e.preventDefault();
    dz.classList.add("on");
  }),
);
["dragleave", "drop"].forEach((t) =>
  dz.addEventListener(t, (e) => {
    e.preventDefault();
    dz.classList.remove("on");
  }),
);
dz.addEventListener(
  "drop",
  (e) => e.dataTransfer.files[0] && load(e.dataTransfer.files[0]),
);
["M", "LW", "RH", "dpi", "ovl", "mk", "gw"].forEach((id) =>
  $(id).addEventListener("input", () => refresh()),
);
$("fr").addEventListener("input", () => {
  pan = { x: 0, y: 0 };
  refresh();
});
$("preset").addEventListener("change", applySizePreset);
$("savePreset").onclick = openPresetDialog;
$("cpCancel").onclick = () => $("presetDialog").close();
$("cpForm").addEventListener("submit", (e) => {
  e.preventDefault();
  saveCustomPreset();
});
$("cpList").addEventListener("click", (e) => {
  const b = e.target.closest(".del-preset");
  if (b) deleteCustomPreset(b.dataset.id);
});
["cpName", "cpW", "cpH"].forEach((id) =>
  $(id).addEventListener("input", () => {
    $("cpMsg").textContent = "";
    $("cpMsg").classList.remove("err");
  }),
);
$("styles").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  style = b.dataset.s;
  document
    .querySelectorAll("#styles button")
    .forEach((x) => x.setAttribute("aria-pressed", x === b));
  refresh();
};
async function exportPng(o, tag, done) {
  const g = geom(),
    pw = Math.min(8000, Math.round((g.W / 25.4) * +$("dpi").value)),
    ph = Math.round((pw * g.H) / g.W),
    c = document.createElement("canvas");
  $("msg").className = "";
  $("msg").textContent = `Rendering ${pw} × ${ph} px…`;
  try {
    await render(c, pw, ph, o);
  } catch (e) {
    $("msg").className = "err";
    $("msg").textContent = e.message || "The map could not be drawn.";
    return;
  }
  if (taint) {
    $("msg").className = "err";
    $("msg").textContent =
      "The browser blocked saving this map because the tile server did not allow it. Try another map view or reload.";
    return;
  }
  c.toBlob((b) => {
    if (!b) {
      $("msg").className = "err";
      $("msg").textContent =
        "Export blocked: the image could not be read. Check your connection and try again.";
      return;
    }
    dl(b, `${name}_${tag}_${g.W}x${g.H}mm_${pw}px.png`).then((ok) => {
      if (ok)
        $("msg").textContent = fails
          ? `Saved, but ${fails} tiles were missing.`
          : done;
    });
  }, "image/png");
}
$("dlPng").onclick = () =>
  exportPng(
    {
      style,
      route: $("rte").checked,
      overlay: false,
      markers: $("mk").checked,
      credits: true,
    },
    style,
    "Image saved.",
  );
$("dlRoute").onclick = () =>
  exportPng(
    { only: true, route: true, overlay: false, markers: $("mk").checked },
    "route_transparent",
    "Transparent route image saved, same size as the map image.",
  );
$("dlGrey").onclick = () =>
  exportPng(
    {
      style,
      route: true,
      overlay: false,
      color: $("gc").value,
      markers: $("mk").checked,
      credits: true,
    },
    style + "_greyroute",
    "Map with grey route saved.",
  );
$("dl3mf").onclick = async () => {
  $("msg").className = "";
  $("msg").textContent = "Building 3MF…";
  await new Promise((r) => setTimeout(r, 30));
  const r = build3mf(),
    b = await r.zip.generateAsync({ type: "blob", compression: "DEFLATE" }),
    g = geom();
  if (await dl(b, `${name}_route_${g.rw.toFixed(0)}x${g.rh.toFixed(0)}mm.3mf`))
    $("msg").textContent =
      `3MF saved: ${r.n.toLocaleString()} path points, ${r.tris.toLocaleString()} triangles, ${g.rw.toFixed(1)} × ${g.rh.toFixed(1)} × ${num("RH")} mm.` +
      (PUB ? " Rename the saved .zip to .3mf before slicing." : "");
};
restoreSize();

$("resetPan").onclick = () => {
  pan = { x: 0, y: 0 };
  refresh();
};

(() => {
  const cv = $("cv");
  let drag = null;
  cv.addEventListener("pointerdown", (e) => {
    if (!pts.length && !venue) return;
    drag = { x: e.clientX, y: e.clientY, pan: { ...pan } };
    cv.classList.add("dragging");
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const rect = cv.getBoundingClientRect();
    const g = geom();
    const sp = (cv.width / g.W) * g.scale;
    const dx = ((e.clientX - drag.x) * cv.width) / rect.width;
    const dy = ((e.clientY - drag.y) * cv.height) / rect.height;
    pan = { x: drag.pan.x - dx / sp, y: drag.pan.y + dy / sp };
    refresh(true);
  });
  const end = (e) => {
    if (!drag) return;
    drag = null;
    cv.classList.remove("dragging");
    if (e && cv.hasPointerCapture(e.pointerId))
      cv.releasePointerCapture(e.pointerId);
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
})();
