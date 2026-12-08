const ns = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs))
    node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}
const pathData = (points) =>
  points.map(([x, y], i) => (i ? "L" : "M") + x + " " + y).join("");
const codeOf = (lift) => lift.corridor || lift.code;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const majorPeaks = [
  "Greitspitze",
  "Flimspitze",
  "Palinkopf",
  "Piz Val Gronda",
  "Vesulspitze",
  "Piz Rots",
  "Bürkelkopf",
  "Grübelekopf",
  "Rauher Kopf",
  "Berglerhorn",
  "Madleinkopf",
  "Piz Motnair",
  "Velillspitze",
];
const primaryPlaces = ["Ischgl", "Samnaun", "Idalpe", "Alp Trida", "Mathon"];
const lengths = (points) =>
  points
    .slice(1)
    .map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
function along(line, t) {
  if (line.length === 1) return line[0];
  const parts = lengths(line);
  let d = parts.reduce((a, b) => a + b, 0) * t;
  for (let i = 0; i < parts.length; i++) {
    if (d <= parts[i] && parts[i] > 0) {
      const frac = d / parts[i];
      return [
        line[i][0] + frac * (line[i + 1][0] - line[i][0]),
        line[i][1] + frac * (line[i + 1][1] - line[i][1]),
      ];
    }
    d -= parts[i];
  }
  return line.at(-1);
}
export class TerrainMap {
  constructor(canvas, geo, color, choose, dismiss) {
    Object.assign(this, { canvas, geo, color, choose, dismiss });
    this.lines = new Map(geo.lifts.map((line) => [line.code, line]));
    this.flags = { pistes: true, names: true, codes: true };
    this.visible = [];
    this.selected = null;
    this.points = new Map();
    this.base = svg("g");
    this.routes = svg("g");
    this.labels = svg("g");
    this.base.append(
      svg("image", {
        href: "terrain.webp",
        x: -900,
        y: -300,
        width: 3400,
        height: 1797,
        "pointer-events": "none",
      }),
    );
    this.pistes = svg("g", {
      "pointer-events": "none",
      fill: "none",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });
    const pistes = geo.pistes.map(pathData).join(" ");
    this.pistes.append(
      svg("path", {
        d: pistes,
        stroke: "#fffefa",
        "stroke-width": 3.3,
        "vector-effect": "non-scaling-stroke",
        opacity: 0.8,
      }),
      svg("path", {
        d: pistes,
        stroke: "#5896af",
        "stroke-width": 1.05,
        "vector-effect": "non-scaling-stroke",
        opacity: 0.74,
      }),
    );
    const border = geo.border.map(pathData).join(" ");
    this.base.append(
      this.pistes,
      svg("path", {
        d: border,
        fill: "none",
        stroke: "#69787e",
        "stroke-width": 1.4,
        "stroke-dasharray": "5 5",
        opacity: 0.85,
        "vector-effect": "non-scaling-stroke",
      }),
    );
    this.canvas.append(this.base, this.routes, this.labels);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.bindGestures();
    this.fit();
  }
  fit() {
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    if (!this.w || !this.h) return;
    // Allow room for the first and last valley stations even on narrow screens.
    const all = [...this.lines.values()].flatMap((line) => line.points);
    const xs = all.map((p) => p[0]),
      ys = all.map((p) => p[1]);
    const l = Math.min(...xs),
      r = Math.max(...xs),
      t = Math.min(...ys),
      b = Math.max(...ys);
    this.cx = (l + r) / 2;
    this.cy = (t + b) / 2;
    this.baseScale = Math.min((this.w - 52) / (r - l), (this.h - 80) / (b - t));
    this.scale = this.baseScale;
    this.render();
  }
  show(records, selected) {
    this.visible = records;
    this.selected = selected;
    this.render();
  }
  layer(key, on) {
    this.flags[key] = on;
    this.render();
  }
  project([x, y]) {
    return [
      (x - this.cx) * this.scale + this.w / 2,
      (y - this.cy) * this.scale + this.h / 2,
    ];
  }
  world(x, y) {
    return [
      this.cx + (x - this.w / 2) / this.scale,
      this.cy + (y - this.h / 2) / this.scale,
    ];
  }
  limit() {
    // Keep the viewport inside the shaded terrain while allowing a full-resort view.
    const halfW = this.w / 2 / this.scale,
      halfH = this.h / 2 / this.scale;
    this.cx = clamp(
      this.cx,
      -900 + Math.min(halfW, 1700),
      2500 - Math.min(halfW, 1700),
    );
    this.cy = clamp(
      this.cy,
      -300 + Math.min(halfH, 898.5),
      1497 - Math.min(halfH, 898.5),
    );
  }
  zoomBy(mult, x = this.w / 2, y = this.h / 2) {
    const [wx, wy] = this.world(x, y);
    this.scale = clamp(this.scale * mult, this.baseScale, 8 * this.baseScale);
    this.cx = wx - (x - this.w / 2) / this.scale;
    this.cy = wy - (y - this.h / 2) / this.scale;
    this.limit();
    this.render();
  }
  focus(code) {
    const points = this.lines.get(code).points;
    const [x, y] = along(points, 0.5);
    this.scale = Math.max(this.scale, this.baseScale * 1.6);
    this.cx = x;
    this.cy = y;
    this.limit();
    this.render();
  }
  bindGestures() {
    const node = this.canvas,
      location = (e) => {
        const box = node.getBoundingClientRect();
        return [e.clientX - box.left, e.clientY - box.top];
      };
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    node.onpointerdown = (e) => {
      if (e.button !== 0) return;
      this.points.set(e.pointerId, location(e));
      this.start = location(e);
      if (this.points.size === 1) {
        this.dragged = false;
        this.pressed = e.target
          .closest("[data-code]")
          ?.getAttribute("data-code");
      } else this.dragged = true;
      node.setPointerCapture(e.pointerId);
    };
    node.onpointermove = (e) => {
      if (!this.points.has(e.pointerId)) return;
      const before = [...this.points.values()],
        prev = this.points.get(e.pointerId),
        pos = location(e);
      this.points.set(e.pointerId, pos);
      if (!this.dragged && distance(this.start, pos) < 4) return;
      this.dragged = true;
      node.classList.add("dragging");
      if (this.points.size === 2) {
        const [a, b] = this.points.values(),
          midX = (a[0] + b[0]) / 2,
          midY = (a[1] + b[1]) / 2;
        const oldX = (before[0][0] + before[1][0]) / 2,
          oldY = (before[0][1] + before[1][1]) / 2;
        this.cx -= (midX - oldX) / this.scale;
        this.cy -= (midY - oldY) / this.scale;
        this.zoomBy(
          distance(a, b) / Math.max(1, distance(...before)),
          midX,
          midY,
        );
      } else if (this.points.size === 1) {
        this.cx -= (pos[0] - prev[0]) / this.scale;
        this.cy -= (pos[1] - prev[1]) / this.scale;
        this.limit();
        this.render();
      }
    };
    const finish = (e) => {
      if (!this.points.has(e.pointerId)) return;
      this.points.delete(e.pointerId);
      if (!this.points.size) {
        node.classList.remove("dragging");
        if (!this.dragged && e.type === "pointerup") {
          if (this.pressed)
            this.choose(this.visible.find((l) => l.code === this.pressed));
          else if (this.selected) this.dismiss();
        }
      }
    };
    node.onpointerup = finish;
    node.onpointercancel = finish;
    node.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.zoomBy(
          Math.exp(clamp(-e.deltaY * 0.0025, -0.65, 0.65)),
          ...location(e),
        );
      },
      { passive: false },
    );
    node.ondblclick = (e) => this.zoomBy(1.6, ...location(e));
  }
  render() {
    if (!this.scale) return;
    const [tx, ty] = this.project([0, 0]);
    this.base.setAttribute(
      "transform",
      "translate(" + tx + " " + ty + ") scale(" + this.scale + ")",
    );
    this.pistes.style.display = this.flags.pistes ? "" : "none";
    const routes = document.createDocumentFragment(),
      labels = document.createDocumentFragment(),
      boxes = [];
    const inFrame = ([x, y], pad = 5) =>
      x > pad && x < this.w - pad && y > pad && y < this.h - pad;
    const reserve = (x, y, w, h) => {
      const rect = [x - w / 2 - 2, y - h / 2 - 2, x + w / 2 + 2, y + h / 2 + 2];
      if (
        rect[0] < 2 ||
        rect[2] > this.w - 2 ||
        rect[1] < 2 ||
        rect[3] > this.h - 2
      )
        return false;
      if (
        boxes.some(
          (b) =>
            rect[0] < b[2] &&
            b[0] < rect[2] &&
            rect[1] < b[3] &&
            b[1] < rect[3],
        )
      )
        return false;
      boxes.push(rect);
      return true;
    };
    boxes.push([0, 0, 124, 53], [this.w - 58, 0, this.w, 147]);
    const addPlace = (place) => {
      const [x, y] = this.project([place.x, place.y]);
      if (!inFrame([x, y], 2)) return;
      const town = ["Ischgl", "Samnaun", "Mathon"].includes(place.name);
      const name = place.name === "Idalpe" ? "Idalp" : place.name;
      const size = town ? 17 : 12,
        label = town ? name.toUpperCase() : name;
      const ty = [y - 10, y + 19, y - 22].find((candidate) =>
        reserve(x, candidate - 4, label.length * size * 0.57, size + 1),
      );
      if (ty === undefined) return;
      labels.append(
        svg("circle", {
          cx: x,
          cy: y,
          r: town ? 3.6 : 2.6,
          fill: "#244346",
          stroke: "#f9fff9",
          "stroke-width": 1.2,
        }),
        svg(
          "text",
          { x, y: ty, class: "map-place" + (town ? " town" : "") },
          label,
        ),
      );
    };
    const addPeak = (peak) => {
      const [x, y] = this.project([peak.x, peak.y]);
      if (!inFrame([x, y], 13)) return;
      if (!reserve(x, y - 2, peak.name.length * 5.2 + 18, 24)) return;
      const group = svg("g", {
        class: "map-peak",
        transform: "translate(" + x + " " + y + ")",
      });
      group.append(
        svg("text", { y: -3 }, "▴ " + peak.name),
        svg(
          "text",
          { y: 8, class: "peak-height" },
          peak.elevation.toLocaleString("en-GB") + " m",
        ),
      );
      labels.append(group);
    };
    const places = this.geo.places;
    if (this.flags.names)
      primaryPlaces.forEach((name) => {
        const p = places.find((p) => p.name === name);
        if (p) addPlace(p);
      });
    const selectable = this.visible
      .slice()
      .sort((a, b) => (a === this.selected) - (b === this.selected));
    for (const lift of selectable) {
      const line = this.lines.get(codeOf(lift));
      if (!line) continue;
      const points = line.points.map((p) => this.project(p));
      const data = pathData(points);
      if (
        points.every(([x]) => x < -20) ||
        points.every(([x]) => x > this.w + 20) ||
        points.every(([, y]) => y < -20) ||
        points.every(([, y]) => y > this.h + 20)
      )
        continue;
      const active = lift === this.selected,
        color = this.color(lift.year);
      const g = svg("g", {
        "data-code": lift.code,
        class: "lift-geometry",
        fill: "none",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      });
      g.append(svg("title", {}, lift.name + " · " + lift.year));
      if (active)
        g.append(
          svg("path", {
            d: data,
            stroke: "#142f34",
            "stroke-width": 8,
            opacity: 0.8,
          }),
        );
      g.append(
        svg("path", {
          d: data,
          stroke: "#fffff5",
          "stroke-width": active ? 5.7 : 4.3,
        }),
        svg("path", {
          d: data,
          stroke: color,
          "stroke-width": active ? 3.7 : 2.45,
          ...(lift.endYear ? { "stroke-dasharray": "5 2" } : {}),
        }),
      );
      const length = lengths(points).reduce((a, b) => a + b, 0);
      if (length > 36 && !lift.endYear) {
        const towers = Math.min(8, Math.floor(length / 26));
        for (let i = 1; i <= towers; i++) {
          const t = i / (towers + 1),
            [x, y] = along(points, t),
            [x2, y2] = along(points, Math.min(0.999, t + 0.003));
          const angle = Math.atan2(y2 - y, x2 - x);
          g.append(
            svg("path", {
              d: "M-2.4 0h4.8",
              transform:
                "translate(" +
                x +
                " " +
                y +
                ") rotate(" +
                ((angle * 180) / Math.PI + 90) +
                ")",
              stroke: color,
              "stroke-width": 1.3,
            }),
          );
        }
      }
      for (const [x, y] of points.length > 1
        ? [points[0], points.at(-1)]
        : points) {
        g.append(
          svg("circle", {
            cx: x,
            cy: y,
            r: active ? 4 : 2.5,
            stroke: color,
            "stroke-width": 1.6,
            fill: "#fffef6",
          }),
        );
      }
      g.append(
        points.length === 1
          ? svg("circle", {
              cx: points[0][0],
              cy: points[0][1],
              r: 8,
              fill: "transparent",
            })
          : svg("path", { d: data, stroke: "transparent", "stroke-width": 13 }),
      );
      routes.append(g);
    }
    if (this.flags.codes) {
      const priority = selectable.map((lift) => ({
        lift,
        points: this.lines.get(codeOf(lift)).points.map((p) => this.project(p)),
      }));
      priority.sort(
        (a, b) =>
          (b.lift === this.selected) - (a.lift === this.selected) ||
          lengths(b.points).reduce((x, y) => x + y, 0) -
            lengths(a.points).reduce((x, y) => x + y, 0),
      );
      for (const { lift, points } of priority) {
        const code = codeOf(lift),
          size = code.length > 2 ? 28 : 23;
        if (
          lift !== this.selected &&
          lengths(points).reduce((a, b) => a + b, 0) < 13
        )
          continue;
        for (const t of [0.5, 0.32, 0.7, 0.18, 0.84]) {
          const [x, y] = along(points, t);
          if (!reserve(x, y, size, 14)) continue;
          const g = svg("g", {
            "data-code": lift.code,
            class: "map-code",
            transform: "translate(" + x + " " + y + ")",
          });
          g.append(
            svg("rect", {
              x: -size / 2,
              y: -7,
              width: size,
              height: 14,
              rx: 3.3,
              fill: this.color(lift.year),
              stroke: "#fffff7",
              "stroke-width": 1,
            }),
            svg("text", { y: 3.5 }, code),
            svg("title", {}, lift.name + " · " + lift.year),
          );
          labels.append(g);
          break;
        }
      }
    }
    if (this.flags.names) {
      const zoom = this.scale / this.baseScale;
      for (const name of majorPeaks) {
        const p = this.geo.peaks.find((p) => p.name === name);
        if (p) addPeak(p);
      }
      if (zoom > 1.3) {
        places.filter((p) => !primaryPlaces.includes(p.name)).forEach(addPlace);
        this.geo.peaks
          .filter((p) => !majorPeaks.includes(p.name))
          .forEach(addPeak);
      }
      for (const area of [
        { name: "AUSTRIA", pos: [300, 508] },
        { name: "SWITZERLAND", pos: [1043, 945] },
      ]) {
        const [x, y] = this.project(area.pos);
        if (reserve(x, y, area.name.length * 9, 13))
          labels.append(
            svg("text", { x, y, class: "country-label" }, area.name),
          );
      }
    }
    this.routes.replaceChildren(routes);
    this.labels.replaceChildren(labels);
    const metresPerPixel = 10.21 / this.scale;
    const metres =
      [100, 200, 500, 1000, 2000, 5000].find((m) => m / metresPerPixel >= 34) ||
      5000;
    document.getElementById("scale-line").style.width =
      metres / metresPerPixel + "px";
    document.getElementById("scale-text").textContent =
      metres >= 1000 ? metres / 1000 + " km" : metres + " m";
    this.canvas.setAttribute(
      "aria-label",
      "Terrain map of Ischgl–Samnaun with " +
        this.visible.length +
        " documented lifts. Use the lift directory to explore each installation.",
    );
  }
}
