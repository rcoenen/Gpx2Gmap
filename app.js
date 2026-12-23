(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const dropzone = $("dropzone");
  const fileInput = $("file");
  const errorEl = $("error");
  const workspace = $("workspace");
  const fileName = $("fileName");
  const clearBtn = $("clearBtn");

  const optStartEnd = $("optStartEnd");
  const optWaypoints = $("optWaypoints");
  const wptWrap = $("wptWrap");
  const downloadKmlBtn = $("downloadKmlBtn");

  const statPoints = $("statPoints");
  const statDistance = $("statDistance");
  const statWaypoints = $("statWaypoints");
  const statSegments = $("statSegments");

  const mobileBrowser = $("mobileBrowser");
  const optDirWaypoints = $("optDirWaypoints");
  const dirWptWrap = $("dirWptWrap");
  const dirContent = $("dirContent");
  const dirEmpty = $("dirEmpty");
  const linkList = $("linkList");
  const splitHint = $("splitHint");
  const copyAllBtn = $("copyAllBtn");

  const state = {
    trackSegments: [],
    routeSegments: [],
    waypoints: [],
    routeName: "",
    fileBaseName: "route",
  };

  function getElementsByLocalName(root, localName) {
    const all = root.getElementsByTagName("*");
    const out = [];
    for (let i = 0; i < all.length; i++) {
      if (all[i].localName === localName) out.push(all[i]);
    }
    return out;
  }

  function childText(parent, tag) {
    const els = getElementsByLocalName(parent, tag);
    return els.length ? els[0].textContent.trim() : "";
  }

  function parsePointEl(el) {
    const lat = parseFloat(el.getAttribute("lat"));
    const lon = parseFloat(el.getAttribute("lon"));
    if (!isFinite(lat) || !isFinite(lon)) return null;
    const eleText = childText(el, "ele");
    const ele = eleText ? parseFloat(eleText) : NaN;
    return { lat, lon, ele: isFinite(ele) ? ele : undefined };
  }

  function findRouteName(doc) {
    const parents = ["metadata", "trk", "rte"];
    for (const tag of parents) {
      const nodes = getElementsByLocalName(doc, tag);
      for (const node of nodes) {
        const names = getElementsByLocalName(node, "name");
        if (names.length && names[0].textContent.trim()) return names[0].textContent.trim();
      }
    }
    return "";
  }

  function parseGpx(text) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "application/xml");
    const parseError = doc.getElementsByTagName("parsererror")[0];
    if (parseError) throw new Error("Could not parse the file. Make sure it is a valid GPX/XML file.");

    const trackSegments = [];
    getElementsByLocalName(doc, "trkseg").forEach((seg) => {
      const pts = getElementsByLocalName(seg, "trkpt").map(parsePointEl).filter(Boolean);
      if (pts.length) trackSegments.push(pts);
    });

    const routeSegments = [];
    getElementsByLocalName(doc, "rte").forEach((rte) => {
      const pts = getElementsByLocalName(rte, "rtept").map(parsePointEl).filter(Boolean);
      if (pts.length) routeSegments.push(pts);
    });

    const waypoints = getElementsByLocalName(doc, "wpt")
      .map((el) => {
        const p = parsePointEl(el);
        if (!p) return null;
        const name = childText(el, "name");
        const desc = childText(el, "desc") || childText(el, "cmt");
        return { ...p, name, desc };
      })
      .filter(Boolean);

    if (!trackSegments.length && !routeSegments.length && !waypoints.length) {
      throw new Error("No track points (trkpt), route points (rtept), or waypoints (wpt) found in this file.");
    }

    return { trackSegments, routeSegments, waypoints, routeName: findRouteName(doc) };
  }

  const toRad = (d) => (d * Math.PI) / 180;
  function haversine(a, b) {
    const R = 6371;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function segmentsDistance(segments) {
    let km = 0;
    for (const seg of segments) {
      for (let i = 1; i < seg.length; i++) km += haversine(seg[i - 1], seg[i]);
    }
    return km;
  }

  function allRoutePoints() {
    return [...state.trackSegments, ...state.routeSegments].flat();
  }

  function round6(n) {
    return Math.round(n * 1e6) / 1e6;
  }

  function fmtCoord(p) {
    return `${round6(p.lat)},${round6(p.lon)}`;
  }

  function buildUrl(origin, destination, waypoints, travelmode) {
    const o = fmtCoord(origin);
    const d = fmtCoord(destination);
    const w = waypoints.map(fmtCoord).join("|");
    let url = `https://www.google.com/maps/dir/?api=1&origin=${o}&destination=${d}&travelmode=${encodeURIComponent(travelmode)}`;
    if (w) url += `&waypoints=${w}`;
    return url;
  }

  function buildLinks(points, travelmode, maxWp) {
    const links = [];
    if (points.length < 2) return links;
    let i = 0;
    while (i < points.length - 1) {
      const origin = points[i];
      const waypoints = [];
      for (let j = 1; j <= maxWp; j++) {
        if (i + j < points.length - 1) waypoints.push(points[i + j]);
        else break;
      }
      const destIndex = Math.min(i + maxWp + 1, points.length - 1);
      const destination = points[destIndex];
      links.push({
        url: buildUrl(origin, destination, waypoints, travelmode),
        startIndex: i + 1,
        endIndex: destIndex + 1,
        pointCount: waypoints.length + 2,
      });
      if (destIndex >= points.length - 1) break;
      i = destIndex;
    }
    return links;
  }

  function kmlEscape(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function kmlCoord(p) {
    const lon = round6(p.lon);
    const lat = round6(p.lat);
    const ele = isFinite(p.ele) ? round6(p.ele) : 0;
    return `${lon},${lat},${ele}`;
  }

  function generateKml(opts) {
    const routeName = state.routeName || state.fileBaseName || "Route";
    const segments = [...state.trackSegments, ...state.routeSegments];
    const flat = segments.flat();
    const L = [];
    L.push('<?xml version="1.0" encoding="UTF-8"?>');
    L.push('<kml xmlns="http://www.opengis.net/kml/2.2">');
    L.push("<Document>");
    L.push(`<name>${kmlEscape(routeName)}</name>`);
    L.push(`<description>Exported from GPX. ${flat.length} route point(s), ${state.waypoints.length} waypoint(s).</description>`);

    L.push(
      '<Style id="routeStyle"><LineStyle><color>FFE8731A</color><width>5</width></LineStyle><PolyStyle><fill>0</fill></PolyStyle></Style>'
    );
    L.push('<Style id="startStyle"><IconStyle><color>FF14E014</color><scale>1.15</scale></IconStyle><LabelStyle><scale>0.85</scale></LabelStyle></Style>');
    L.push('<Style id="endStyle"><IconStyle><color>FF0A42E0</color><scale>1.15</scale></IconStyle><LabelStyle><scale>0.85</scale></LabelStyle></Style>');
    L.push('<Style id="wptStyle"><IconStyle><color>FFE8731A</color></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>');

    const routeSegs = segments.filter((seg) => seg.length >= 2);
    const multi = routeSegs.length > 1;
    routeSegs.forEach((seg, idx) => {
      const segName = multi ? `${routeName} (part ${idx + 1})` : routeName;
      L.push("<Placemark>");
      L.push(`<name>${kmlEscape(segName)}</name>`);
      L.push("<styleUrl>#routeStyle</styleUrl>");
      L.push('<LineString><tessellate>1</tessellate><coordinates>');
      L.push(seg.map(kmlCoord).join(" "));
      L.push("</coordinates></LineString>");
      L.push("</Placemark>");
    });

    if (opts.includeStartEnd && flat.length >= 2) {
      const start = flat[0];
      const end = flat[flat.length - 1];
      L.push(
        `<Placemark><name>Start</name><styleUrl>#startStyle</styleUrl><Point><coordinates>${kmlCoord(
          start
        )}</coordinates></Point></Placemark>`
      );
      L.push(
        `<Placemark><name>End</name><styleUrl>#endStyle</styleUrl><Point><coordinates>${kmlCoord(
          end
        )}</coordinates></Point></Placemark>`
      );
    }

    if (opts.includeWaypoints && state.waypoints.length) {
      state.waypoints.forEach((w, idx) => {
        const name = w.name || `Waypoint ${idx + 1}`;
        L.push("<Placemark>");
        L.push(`<name>${kmlEscape(name)}</name>`);
        if (w.desc) L.push(`<description>${kmlEscape(w.desc)}</description>`);
        L.push("<styleUrl>#wptStyle</styleUrl>");
        L.push(`<Point><coordinates>${kmlCoord(w)}</coordinates></Point>`);
        L.push("</Placemark>");
      });
    }

    L.push("</Document>");
    L.push("</kml>");
    return L.join("\n");
  }

  function downloadBlob(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function formatDistance(km) {
    if (!isFinite(km) || km <= 0) return "0 m";
    if (km < 1) return `${Math.round(km * 1000)} m`;
    const mi = km * 0.621371;
    return `${km.toFixed(km < 10 ? 2 : 1)} km (${mi.toFixed(1)} mi)`;
  }

  function renderStats() {
    const points = allRoutePoints();
    const segments = [...state.trackSegments, ...state.routeSegments];
    statPoints.textContent = points.length.toLocaleString();
    statDistance.textContent = formatDistance(segmentsDistance(segments));
    statWaypoints.textContent = state.waypoints.length.toLocaleString();
    statSegments.textContent = segments.length.toLocaleString();
  }

  function renderDirections() {
    const basePoints = allRoutePoints();
    const hasWpt = state.waypoints.length > 0;
    optDirWaypoints.disabled = !hasWpt || basePoints.length === 0;
    dirWptWrap.classList.toggle("disabled", optDirWaypoints.disabled);

    let points = basePoints.slice();
    if (optDirWaypoints.checked && !optDirWaypoints.disabled && hasWpt) {
      points = points.concat(state.waypoints);
    }

    linkList.innerHTML = "";

    if (points.length < 2) {
      dirContent.classList.add("hidden");
      dirEmpty.textContent = "Need at least 2 route points to build directions links.";
      dirEmpty.classList.remove("hidden");
      return;
    }
    dirEmpty.classList.add("hidden");

    const travelmode = document.querySelector('input[name="travelmode"]:checked').value;
    const maxWp = mobileBrowser.checked ? 3 : 9;
    const links = buildLinks(points, travelmode, maxWp);

    const frag = document.createDocumentFragment();
    links.forEach((link, idx) => {
      const li = document.createElement("li");
      li.className = "link-item";

      const head = document.createElement("div");
      head.className = "link-item-head";
      const badge = document.createElement("span");
      badge.className = "link-badge";
      badge.textContent = `Link ${idx + 1}`;
      const range = document.createElement("span");
      range.className = "link-range";
      range.textContent = `Points ${link.startIndex} → ${link.endIndex} · ${link.pointCount} points`;
      head.append(badge, range);

      const urlEl = document.createElement("code");
      urlEl.className = "link-url";
      urlEl.textContent = link.url;
      urlEl.title = link.url;

      const actions = document.createElement("div");
      actions.className = "link-actions";
      const openA = document.createElement("a");
      openA.className = "btn btn-secondary";
      openA.href = link.url;
      openA.target = "_blank";
      openA.rel = "noopener noreferrer";
      openA.textContent = "Open";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-primary copy-btn";
      copyBtn.dataset.url = link.url;
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", () => copyText(link.url, copyBtn));
      actions.append(openA, copyBtn);

      li.append(head, urlEl, actions);
      frag.appendChild(li);
    });
    linkList.appendChild(frag);

    if (links.length > 1) {
      splitHint.textContent = `This route has ${points.length.toLocaleString()} points. Each link includes up to ${maxWp} intermediate stops, so it was split into ${links.length} consecutive links. Open them in order to follow the full route.`;
      splitHint.classList.remove("hidden");
    } else {
      splitHint.textContent = "";
      splitHint.classList.add("hidden");
    }

    dirContent.classList.remove("hidden");
  }

  function refreshWptToggles() {
    const hasWpt = state.waypoints.length > 0;
    wptWrap.classList.toggle("disabled", !hasWpt);
    optWaypoints.disabled = !hasWpt;
    if (!hasWpt) optWaypoints.checked = false;
  }

  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand("copy");
      } catch {}
      document.body.removeChild(ta);
    }
    if (btn) flash(btn, "Copied!");
  }

  function flash(btn, text) {
    if (!btn.dataset.originalText) btn.dataset.originalText = btn.textContent;
    btn.textContent = text;
    btn.classList.add("flash");
    clearTimeout(btn._t);
    btn._t = setTimeout(() => {
      btn.textContent = btn.dataset.originalText;
      btn.classList.remove("flash");
    }, 1500);
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.remove("hidden");
  }
  function clearError() {
    errorEl.classList.add("hidden");
    errorEl.textContent = "";
  }

  function handleFile(file) {
    clearError();
    if (!file) return;
    const looksGpx = /\.gpx$/i.test(file.name) || /xml/i.test(file.type);
    if (!looksGpx) {
      showError("Please choose a .gpx file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseGpx(String(reader.result));
        state.trackSegments = parsed.trackSegments;
        state.routeSegments = parsed.routeSegments;
        state.waypoints = parsed.waypoints;
        state.routeName = parsed.routeName;
        state.fileBaseName = (file.name.replace(/\.[^.]+$/, "") || "route").replace(/[^\w\-]+/g, "_");

        fileName.textContent = file.name;
        workspace.classList.remove("hidden");
        refreshWptToggles();
        renderStats();
        renderDirections();
        workspace.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (err) {
        showError(err && err.message ? err.message : "Failed to read the GPX file.");
        reset();
      }
    };
    reader.onerror = () => showError("Could not read the file.");
    reader.readAsText(file);
  }

  function reset() {
    state.trackSegments = [];
    state.routeSegments = [];
    state.waypoints = [];
    state.routeName = "";
    workspace.classList.add("hidden");
    linkList.innerHTML = "";
    fileInput.value = "";
    dropzone.classList.remove("drag");
    clearError();
  }

  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener("change", (e) => handleFile(e.target.files[0]));

  ["dragenter", "dragover"].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.add("drag");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag");
    })
  );
  dropzone.addEventListener("drop", (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    handleFile(f);
  });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  clearBtn.addEventListener("click", reset);

  downloadKmlBtn.addEventListener("click", () => {
    const kml = generateKml({
      includeStartEnd: optStartEnd.checked,
      includeWaypoints: optWaypoints.checked,
    });
    const name = (state.routeName || state.fileBaseName || "route").replace(/[^\w\-]+/g, "_");
    downloadBlob(`${name}.kml`, kml, "application/vnd.google-earth.kml+xml");
  });

  optStartEnd.addEventListener("change", () => {});
  optWaypoints.addEventListener("change", () => {});

  document.querySelectorAll('input[name="travelmode"]').forEach((r) =>
    r.addEventListener("change", renderDirections)
  );
  mobileBrowser.addEventListener("change", renderDirections);
  optDirWaypoints.addEventListener("change", renderDirections);

  copyAllBtn.addEventListener("click", () => {
    const urls = Array.from(linkList.querySelectorAll(".copy-btn")).map((b) => b.dataset.url);
    if (!urls.length) return;
    copyText(urls.join("\n"), copyAllBtn);
  });
})();
