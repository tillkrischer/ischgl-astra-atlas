import { TerrainMap } from "./terrain-map.js";

const $ = (id) => document.getElementById(id);
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const glyphs = {
  map: '<path d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1"/>',
  book: '<path d="M3 4c4-1 6 0 9 2 3-2 5-3 9-2v14c-4-1-6 0-9 2-3-2-5-3-9-2zM12 6v14"/>',
  layers: '<path d="m2 8 10-5 10 5-10 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  fit: '<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  north: '<path d="m12 1 7 21-7-5-7 5z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  play: '<path d="m7 4 13 8-13 8z"/>',
  pause: '<path d="M6 4h4v16H6zM15 4h4v16h-4z"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  gondola:
    '<path d="m2 5 20-3M11 4v3l3 2M8 9h8c2 0 3 2 4 6v3c0 2-1 3-3 3H7c-2 0-3-1-3-3v-3c1-4 2-6 4-6zM5 16h14M11.9 10v6"/>',
  chair: '<path d="m2 5 20-3m-9 1v6l-4 6m-2-3 2 4h8m-11 0 3 4h10M17 16v4"/>',
  surface: '<path d="m2 5 20-3m-9 2-1 9m-6 1 6 4 6-4"/>',
  conveyor:
    '<path d="m3 16 16-7a2 2 0 0 1 2 4L5 20a2 2 0 0 1-2-4zM6 11l1-2m4 0 1-2m4 0 1-2"/>',
};
const icon = (name) =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">' +
  glyphs[name] +
  "</svg>";
document
  .querySelectorAll("[data-icon]")
  .forEach((el) =>
    el.replaceWith(
      document.createRange().createContextualFragment(icon(el.dataset.icon)),
    ),
  );
const eraBands = [
  { from: 1963, label: "1963–79", color: "#755388" },
  { from: 1980, label: "1980–99", color: "#a26316" },
  { from: 2000, label: "2000–09", color: "#206894" },
  { from: 2010, label: "2010–19", color: "#187966" },
  { from: 2020, label: "2020–26", color: "#c54429" },
];
const colorOf = (year) => eraBands.findLast((band) => year >= band.from).color;
const corridor = (lift) => lift.corridor || lift.code;
const activeFrom = (lift) => (lift.code === "F2" ? 2014 : lift.year);
const typeIcon = (type) =>
  /chair/i.test(type)
    ? "chair"
    : /surface|tow/i.test(type)
      ? "surface"
      : /conveyor/i.test(type)
        ? "conveyor"
        : "gondola";
const fmt = (value) => value.toLocaleString("en-GB");
const compare = (a, b) =>
  corridor(a).localeCompare(corridor(b), "en", { numeric: true }) ||
  b.year - a.year;
const normalize = (str) =>
  str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss");
const matches = (lift, query) =>
  normalize(
    [lift.name, corridor(lift), lift.year, lift.type].join(" "),
  ).includes(normalize(query.trim()));
const params = new URLSearchParams(location.search);
const first = 1963,
  last = 2026;
let year = /^\d{4}$/.test(params.get("year") || "")
  ? Math.max(first, Math.min(last, +params.get("year")))
  : last;
let all = [],
  current = [],
  historical = [],
  visible = [],
  geo,
  map,
  selected,
  timer;
const legend = $("era-legend");
legend.innerHTML = eraBands
  .map(
    (e) =>
      '<span class="legend-item"><i class="swatch" style="--color:' +
      e.color +
      '"></i>' +
      e.label +
      "</span>",
  )
  .join("");
for (const t of [1963, 1980, 1990, 2000, 2010, 2026]) {
  const btn = document.createElement("button");
  btn.textContent = t;
  btn.style.left = ((t - first) / (last - first)) * 100 + "%";
  btn.title = "View " + t;
  btn.onclick = () => {
    stop();
    setYear(t);
  };
  $("ticks").append(btn);
}
function row(lift, full = false) {
  const code = corridor(lift);
  const el = document.createElement("button");
  el.className =
    (full ? "index-row" : "lift-row") +
    (selected?.code === lift.code ? " selected" : "");
  el.dataset.code = lift.code;
  const sub =
    code +
    " · " +
    lift.type +
    (full && lift.endYear ? " · Retired " + lift.endYear : "");
  el.innerHTML =
    '<span class="lift-symbol">' +
    icon(typeIcon(lift.type)) +
    '</span><span class="row-text"><b>' +
    escape(lift.name) +
    "</b><small>" +
    escape(sub) +
    '</small></span><span class="built"><i class="year-dot" style="--color:' +
    colorOf(lift.year) +
    '"></i>' +
    lift.year +
    "</span>";
  el.onclick = () => {
    stop();
    if (full) {
      $("dialog").close();
      if (!visible.includes(lift)) setYear(activeFrom(lift));
    }
    select(lift, true);
  };
  return el;
}
function renderDirectory() {
  const filtered = visible.filter((lift) => matches(lift, $("search").value));
  $("dir-heading").textContent = "Lifts in " + year;
  $("count").textContent = filtered.length;
  $("lift-list").replaceChildren(...filtered.map((l) => row(l)));
  if (!filtered.length)
    $("lift-list").innerHTML =
      '<p class="empty">No lifts match this search in ' + year + ".</p>";
  document.querySelector(".directory-end").innerHTML =
    year === last
      ? '<span class="small-line"></span>Select a lift to see its history'
      : "Documented lifts · Historic routes are approximate";
}
function syncURL() {
  const url = new URL(location.href);
  if (year === last) url.searchParams.delete("year");
  else url.searchParams.set("year", year);
  if (selected) url.searchParams.set("lift", selected.code);
  else url.searchParams.delete("lift");
  history.replaceState(null, "", url);
}
function setYear(value) {
  year = value;
  visible = all
    .filter((l) => activeFrom(l) <= year && (!l.endYear || year < l.endYear))
    .sort(compare);
  if (selected && !visible.includes(selected)) removeDetail();
  $("year").value = year;
  $("year-value").value = year;
  $("year").style.setProperty(
    "--progress",
    ((year - first) / (last - first)) * 100 + "%",
  );
  map.show(visible, selected);
  renderDirectory();
  syncURL();
}
function removeDetail() {
  document.querySelector(".detail-card")?.remove();
  selected = null;
}
function closeDetail() {
  removeDetail();
  map.show(visible, null);
  renderDirectory();
  syncURL();
}
function select(lift, focus = false) {
  if (!lift) return;
  removeDetail();
  selected = lift;
  map.show(visible, lift);
  if (focus) {
    map.focus(corridor(lift));
    if (matchMedia("(max-width:760px)").matches)
      $("map").scrollIntoView({ block: "start", behavior: "instant" });
  }
  renderDirectory();
  syncURL();
  const el = document.createElement("article");
  el.className = "detail-card";
  el.setAttribute("aria-label", "Selected lift details");
  const g = geo.lifts.find((l) => l.code === corridor(lift));
  const summary = lift.endYear
    ? "Approximate historic corridor · replaced " + lift.endYear
    : g.approximate
      ? "Approximate map location"
      : "Stations " + fmt(lift.valley) + "–" + fmt(lift.summit) + " m";
  el.innerHTML =
    '<button class="icon-btn close-detail" aria-label="Close lift details">' +
    icon("x") +
    '</button><span class="eyebrow">' +
    (lift.endYear ? "HISTORIC CORRIDOR " : "LIFT ") +
    escape(corridor(lift)) +
    "</span><h3>" +
    escape(lift.name) +
    "</h3><p><strong>Built " +
    lift.year +
    "</strong> · " +
    escape(lift.type) +
    "</p><p>" +
    escape(summary) +
    '</p><button class="history-link">Lift history &amp; source</button>';
  el.querySelector(".close-detail").onclick = closeDetail;
  el.querySelector(".history-link").onclick = () => openHistory(lift);
  $("map").append(el);
}
function dialog(title, kicker, html) {
  stop();
  $("dialog-kicker").textContent = kicker;
  $("dialog-body").innerHTML =
    '<h2 id="modal-title">' + escape(title) + "</h2>" + html;
  $("dialog").setAttribute("aria-labelledby", "modal-title");
  $("dialog").showModal();
  $("close").focus();
}
function openHistory(lift) {
  const code = corridor(lift);
  const generations = all
    .filter((l) => corridor(l) === code)
    .sort((a, b) => a.year - b.year);
  const rows = generations
    .map(
      (g) =>
        '<div class="generation"><strong style="--color:' +
        colorOf(g.year) +
        '">' +
        g.year +
        "</strong><div><b>" +
        escape(g.name) +
        "</b><div>" +
        escape(g.type) +
        (g.endYear ? " · retired " + g.endYear : " · current installation") +
        "</div>" +
        (g.notes ? "<p>" + escape(g.notes) + "</p>" : "") +
        (g.code === "F2"
          ? "<p>Built in 1990 as the upper section of the Pardatschgratbahn. It became the separate F2 lift in 2014.</p>"
          : "") +
        '<a href="' +
        escape(g.source) +
        '" target="_blank" rel="noopener">Source record</a></div></div>',
    )
    .join("");
  dialog(lift.name, "CORRIDOR " + code, rows);
}
function openIndex() {
  dialog(
    "Lift index",
    "ALL YEARS",
    '<label class="search">' +
      icon("search") +
      '<input type="search" id="index-query" placeholder="Search by name, code, year or type" aria-label="Search all lift installations"></label><p class="index-count" id="index-count"></p><div class="index-rows" id="index-rows"></div>',
  );
  const render = () => {
    const result = all
      .filter((l) => matches(l, $("index-query").value))
      .sort(compare);
    $("index-count").textContent = result.length + " documented installations";
    $("index-rows").replaceChildren(...result.map((l) => row(l, true)));
  };
  $("index-query").oninput = render;
  render();
}
function openSources() {
  dialog(
    "Sources & map notes",
    "ALPINE ARCHIVE",
    "<h3>Lift construction years</h3><p>The operator lists " +
      current.length +
      ' current facilities across Ischgl and Samnaun, including practice lifts and conveyors. Each date refers to the installation shown. Replacement lifts have their own construction year. <a href="https://www.ischgl.com/en/winter/silvretta-arena/open-facilities" target="_blank" rel="noopener">Operator lift directory</a></p><h3>Reading past years</h3><p>The timeline includes ' +
      historical.length +
      ' documented predecessors. Earlier years show the lifts covered by this archive. Historical lines follow their approximate modern corridors. The pistes and place names are present-day references. Select any lift for its individual sources. <a href="https://www.ischgl.com/en/silvrettaseilbahnag/about-the-company/history" target="_blank" rel="noopener">Resort chronology</a></p><h3>Terrain and cartography</h3><p>Lift routes, pistes, peaks, settlements and the international border use © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, licensed under ODbL 1.0, with ski data via <a href="https://openskimap.org" target="_blank" rel="noopener">OpenSkiMap</a>. N7 Alp Trida Förderband has an approximate location marker.</p><p>Shaded relief uses Mapzen Terrain Tiles. Austrian terrain © offene Daten Österreichs, Digitales Geländemodell Österreich. European terrain uses EU-DEM layers produced with Copernicus data and information funded by the European Union. <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain credits</a></p>',
  );
}
function stop() {
  clearInterval(timer);
  timer = null;
  $("play").innerHTML = icon("play");
  $("play").title = $("play").ariaLabel = "Play timeline";
}
function togglePlay() {
  if (timer) {
    stop();
    return;
  }
  if (year === last) setYear(first);
  $("play").innerHTML = icon("pause");
  $("play").title = $("play").ariaLabel = "Pause timeline";
  timer = setInterval(() => {
    setYear(Math.min(last, year + 1));
    if (year === last) stop();
  }, 650);
}
async function load(file) {
  const r = await fetch(file);
  if (!r.ok) throw Error("Failed to load " + file);
  return r.json();
}
async function init() {
  [current, historical, geo] = await Promise.all(
    ["lifts.json", "history.json", "geography.json"].map(load),
  );
  all = [...current, ...historical];
  map = new TerrainMap(
    $("map-canvas"),
    geo,
    colorOf,
    (lift) => {
      stop();
      select(lift);
    },
    closeDetail,
  );
  $("current-total").textContent = current.length;
  setYear(year);
  const initial = visible.find((l) => l.code === params.get("lift"));
  if (initial) select(initial, true);
  $("loading").hidden = true;
  $("search").oninput = renderDirectory;
  $("year").oninput = (e) => {
    stop();
    setYear(+e.target.value);
  };
  $("play").onclick = togglePlay;
  $("nav-index").onclick = openIndex;
  $("nav-sources").onclick = $("attribution").onclick = openSources;
  $("nav-map").onclick = () => {
    stop();
    closeDetail();
    map.fit();
    $("map").scrollIntoView({ block: "nearest" });
  };
  $("close").onclick = () => $("dialog").close();
  $("dialog").onclick = (e) => {
    if (e.target === $("dialog")) $("dialog").close();
  };
  $("fit").onclick = () => map.fit();
  $("zoom-in").onclick = () => map.zoomBy(1.45);
  $("zoom-out").onclick = () => map.zoomBy(1 / 1.45);
  $("layers").onclick = () => {
    const open = $("layer-options").hidden;
    $("layer-options").hidden = !open;
    $("layers").setAttribute("aria-expanded", open);
  };
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".layer-control")) {
      $("layer-options").hidden = true;
      $("layers").setAttribute("aria-expanded", false);
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("dialog").open) {
      closeDetail();
      $("layer-options").hidden = true;
      $("layers").setAttribute("aria-expanded", false);
    }
  });
  for (const id of ["pistes", "names", "codes"])
    $(id + "-toggle").onchange = (e) => map.layer(id, e.target.checked);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
}
init().catch((error) => {
  console.error(error);
  $("loading").textContent = "The atlas could not load. Refresh to try again.";
});
