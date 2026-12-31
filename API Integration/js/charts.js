/* One small chart: temperature lines on top, rain chance columns below,
   sharing the same time axis. Used for the 16-day trend and for each day. */
(function (App) {
  const NS = "http://www.w3.org/2000/svg";
  const make = (tag, attributes, parent) => {
    const node = document.createElementNS(NS, tag);
    for (const key in attributes) node.setAttribute(key, attributes[key]);
    if (parent) parent.append(node);
    return node;
  };

  /* A line that breaks where the provider sent no value. */
  function linePath(points) {
    let path = "", open = false;
    for (const p of points) {
      if (!p) { open = false; continue; }
      path += `${open ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
      open = true;
    }
    return path;
  }

  const topRounded = (x, y, w, h) => {
    const r = Math.min(4, w / 2, h);
    return `M${x} ${y + h}v${r - h}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`;
  };

  function ticks(min, max) {
    const step = [1, 2, 5, 10, 20, 50].find((s) => (max - min) / s <= 4) || 100;
    const list = [];
    for (let t = Math.floor(min / step) * step; t < max + step; t += step) list.push(t);
    return list;
  }

  /* options: { label, x: [text], titles: [text], lines: [{ name, className, values, end }],
                rain: [number|null], degrees: fn } */
  function drawChart(host, options) {
    const { x, titles, lines, rain, degrees, label } = options;
    host.replaceChildren();
    host.classList.add("chart");
    const hasRain = rain.some((v) => v !== null);
    const svg = make("svg", { role: "img", tabindex: "0", "aria-label": label }, host);
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.setAttribute("role", "status");
    tip.hidden = true;
    host.append(tip);
    let width = 0, step = 0, active = -1, cursor, dots = [];
    const left = 42, right = 32, top = 14, plot = 120, gap = 26, rainHeight = 46;
    const height = top + plot + (hasRain ? gap + rainHeight : 0) + 24;

    const all = lines.flatMap((l) => l.values).filter((v) => v !== null);
    const scale = ticks(Math.min(...all), Math.max(...all));
    const min = scale[0], max = scale[scale.length - 1];
    const px = (i) => left + step * (i + 0.5);
    const py = (v) => top + plot * (1 - (v - min) / (max - min || 1));

    function render() {
      width = host.clientWidth;
      if (!width) return;
      step = (width - left - right) / x.length;
      svg.replaceChildren();
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      svg.setAttribute("height", height);
      const text = (string, tx, ty, anchor) => {
        const node = make("text", { x: tx, y: ty, "text-anchor": anchor }, svg);
        node.textContent = string;
      };
      for (const t of scale) {
        make("line", { class: "grid", x1: left, x2: width - right, y1: py(t), y2: py(t) }, svg);
        text(degrees(t), left - 8, py(t) + 4, "end");
      }
      const base = top + plot + gap + rainHeight;
      if (hasRain) {
        make("line", { class: "grid", x1: left, x2: width - right, y1: base, y2: base }, svg);
        text("100%", left - 6, base - rainHeight + 4, "end");
        text("0", left - 8, base + 4, "end");
        const w = Math.max(2, Math.min(24, step - 2));
        rain.forEach((v, i) => {
          if (v) make("path", { class: "bar", d: topRounded(px(i) - w / 2, base - (rainHeight * v) / 100, w, (rainHeight * v) / 100) }, svg);
        });
      }
      const every = Math.ceil(38 / step);
      x.forEach((name, i) => { if (i % every === 0) text(name, px(i), height - 4, "middle"); });

      cursor = make("line", { class: "cursor", y1: top, y2: hasRain ? base : top + plot, visibility: "hidden" }, svg);
      dots = lines.map((line) => {
        const points = line.values.map((v, i) => (v === null ? null : [px(i), py(v)]));
        make("path", { class: `line ${line.className}`, d: linePath(points) }, svg);
        const end = points.length - 1;
        if (line.end && points[end]) {
          make("circle", { class: `dot ${line.className}`, cx: points[end][0], cy: points[end][1], r: 4 }, svg);
          text(degrees(line.values[end]), points[end][0] + 8, points[end][1] + 4, "start");
        }
        return make("circle", { class: `dot ${line.className}`, r: 5, visibility: "hidden" }, svg);
      });
      if (active >= 0) focus(active);
    }

    function focus(i) {
      active = i;
      cursor.setAttribute("x1", px(i));
      cursor.setAttribute("x2", px(i));
      cursor.setAttribute("visibility", "visible");
      tip.replaceChildren();
      const heading = document.createElement("p");
      heading.textContent = titles[i];
      tip.append(heading);
      const row = (key, figure, name) => {
        const line = document.createElement("p");
        const mark = document.createElement("i");
        mark.className = key;
        const strong = document.createElement("b");
        strong.textContent = figure;
        line.append(mark, strong, ` ${name}`);
        tip.append(line);
      };
      lines.forEach((line, l) => {
        const v = line.values[i];
        dots[l].setAttribute("visibility", v === null ? "hidden" : "visible");
        if (v !== null) { dots[l].setAttribute("cx", px(i)); dots[l].setAttribute("cy", py(v)); }
        row(line.className, v === null ? "No data" : degrees(v), line.name);
      });
      if (hasRain) row("rain", rain[i] === null ? "No data" : `${rain[i]}%`, "rain chance");
      tip.hidden = false;
      const half = tip.offsetWidth / 2;
      tip.style.left = `${Math.max(half, Math.min(width - half, px(i)))}px`;
    }
    function leave() {
      active = -1;
      tip.hidden = true;
      if (cursor) cursor.setAttribute("visibility", "hidden");
      dots.forEach((d) => d.setAttribute("visibility", "hidden"));
    }
    const clamp = (i) => Math.max(0, Math.min(x.length - 1, i));
    svg.addEventListener("pointermove", (e) => focus(clamp(Math.floor((e.clientX - svg.getBoundingClientRect().left - left) / step))));
    svg.addEventListener("pointerleave", leave);
    svg.addEventListener("focus", () => { if (active < 0 && svg.matches(":focus-visible")) focus(0); });
    svg.addEventListener("blur", leave);
    svg.addEventListener("keydown", (e) => {
      const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (move) { e.preventDefault(); focus(clamp(active + move)); }
      if (e.key === "Escape") leave();
    });
    if (host.chartWatcher) host.chartWatcher.disconnect();
    host.chartWatcher = new ResizeObserver(() => { if (host.clientWidth !== width) render(); });
    host.chartWatcher.observe(host);
    render();
  }

  Object.assign(App, { drawChart, linePath, topRounded });
})((window.WeatherApp = window.WeatherApp || {}));
