/* Runs the page: search, chosen place, chosen hour, and drawing the results. */
(function (App) {
  const $ = (id) => document.getElementById(id);
  const input = $("city-input"), list = $("suggestions"), info = $("weather-info");
  const submit = $("get-weather-btn"), message = $("message"), skeleton = $("skeleton");
  const messageText = message.querySelector("span"), retry = message.querySelector("button");
  const sky = App.createSky($("sky"));

  const state = { place: null, data: null, hour: null, units: "metric", loadedAt: 0 };
  const FRESH_FOR = 15 * 60 * 1000;

  /* ---------- saved choices (private browsing may refuse storage) ---------- */
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(`weather:${key}`)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(`weather:${key}`, JSON.stringify(value)); } catch { /* not saved */ } },
  };

  /* ---------- times: the provider sends the city's own clock time ---------- */
  const at = (iso) => new Date(`${iso.length === 10 ? `${iso}T00:00` : iso}Z`);
  const minutes = (iso) => at(iso).getTime() / 60000;
  const format = (options) => {
    const f = new Intl.DateTimeFormat("en", { ...options, timeZone: "UTC" });
    return (iso) => f.format(at(iso)).replace(/\s(?=[AP]M)/, "\u00a0"); // keeps "5 PM" on one line
  };
  const clock = format({ hour: "numeric", minute: "2-digit" });
  const hourOnly = format({ hour: "numeric" });
  const weekday = format({ weekday: "short" });
  const longDay = format({ weekday: "long", month: "long", day: "numeric" });
  const shortDate = format({ month: "short", day: "numeric" });
  const dayNumber = format({ day: "numeric" });

  /* ---------- units ---------- */
  const NONE = "Not available";
  const imperial = () => state.units === "imperial";
  const toDegrees = (c) => Math.round(imperial() ? c * 1.8 + 32 : c) || 0;
  const signed = (n) => `${n < 0 ? "−" : ""}${Math.abs(n)}°`;
  const degrees = (c) => (c === null ? "–" : signed(toDegrees(c)));
  const asShown = (c) => (c === null ? null : imperial() ? c * 1.8 + 32 : c);
  const shown = (v) => signed(Math.round(v));
  const speed = (k) => (k === null ? NONE : imperial() ? `${Math.round(k * 0.6214)} mph` : `${Math.round(k)} km/h`);
  const distance = (m) => {
    if (m === null) return NONE;
    const d = m / (imperial() ? 1609.34 : 1000);
    return `${d < 10 ? d.toFixed(1) : Math.round(d)} ${imperial() ? "mi" : "km"}`;
  };
  const rainfall = (mm) => (mm === null ? NONE : imperial() ? `${(mm / 25.4).toFixed(2)} in` : `${mm.toFixed(1)} mm`);
  const percent = (v) => (v === null ? NONE : `${v}%`);
  const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  const compass = (deg) => COMPASS[Math.round(deg / 45) % 8];
  const uvWord = (uv) => ["Low", "Moderate", "High", "Very high", "Extreme"][[3, 6, 8, 11].filter((n) => Math.round(uv) >= n).length];
  const uvText = (uv) => (uv === null ? NONE : `${Math.round(uv)}, ${uvWord(uv).toLowerCase()}`);

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const key in props) {
      if (key === "html") node.innerHTML = props.html; // only our own icon markup
      else if (key in node) node[key] = props[key];
      else node.setAttribute(key, props[key]);
    }
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
  }

  /* ---------- the sun and moon at a given moment ---------- */
  const dayOf = (iso) => state.data.days.find((d) => d.date === iso.slice(0, 10)) || null;

  function sunAt(snapshot) {
    const day = dayOf(snapshot.time);
    const valid = day && day.sunrise && day.sunset && at(day.sunset) > at(day.sunrise) && at(day.sunrise).getUTCFullYear() > 2000;
    if (!valid) return { day: snapshot.isDay, edge: null, progress: null };
    const now = minutes(snapshot.time), rise = minutes(day.sunrise), set = minutes(day.sunset);
    return {
      day: now >= rise && now < set,
      edge: Math.min(Math.abs(now - rise), Math.abs(now - set)),
      progress: (now - rise) / (set - rise),
      rise: day.sunrise, set: day.sunset, length: set - rise,
    };
  }

  const LUNAR_MONTH = 29.530588853;
  const moonPhase = (iso) => {
    const days = (at(iso) - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
    return (((days / LUNAR_MONTH) % 1) + 1) % 1;
  };

  function paintSky(snapshot) {
    const sun = sunAt(snapshot);
    const wide = innerWidth > 760;
    const p = sun.day && sun.progress !== null ? sun.progress : 0.5;
    const wind = snapshot.wind || 0;
    // Wind is reported by where it comes from, so a westerly moves clouds to the right.
    const heading = snapshot.windDir !== null && Math.sin((snapshot.windDir * Math.PI) / 180) > 0 ? -1 : 1;
    sky.show(App.skyFor(snapshot, sun), {
      sunPos: [wide ? 0.55 + 0.37 * p : 0.62 + 0.26 * p, 0.42 + 0.38 * Math.sin(Math.PI * p)],
      moonPos: wide ? [0.78, 0.7] : [0.8, 0.78],
      phase: moonPhase(snapshot.time),
      hemisphere: state.place.latitude < 0 ? -1 : 1,
      drift: heading * (0.006 + Math.min(wind, 90) * 0.0007),
      slant: heading * Math.min(0.4, wind / 110),
    });
  }

  /* ---------- drawing ---------- */
  function outlook() {
    const next = state.data.upcoming.slice(0, 12).filter((h) => h.rainChance !== null);
    if (!next.length) return "";
    const peak = next.reduce((a, b) => (b.rainChance > a.rainChance ? b : a));
    const kind = App.condition(peak.code).group === "snow" ? "snow" : "rain";
    if (peak.rainChance < 20) return "Rain is unlikely in the next 12 hours.";
    const when = peak === state.data.upcoming[0] ? "this hour" : `around ${hourOnly(peak.time)}`;
    return `The chance of ${kind} peaks at ${peak.rainChance}% ${when}.`;
  }

  /* Everything that follows the chosen hour, or now when none is chosen. */
  function drawMoment() {
    const { data, place, hour } = state;
    const s = hour || data.now;
    const c = App.condition(s.code);
    const today = dayOf(s.time);
    $("city-name").textContent = place.name;
    $("region").textContent = place.region;
    $("temperature").textContent = degrees(s.temp);
    $("description").textContent = c.text;
    $("feels").textContent = [
      s.feels !== null && `Feels like ${degrees(s.feels)}.`,
      today && `High ${degrees(today.high)}, low ${degrees(today.low)}.`,
    ].filter(Boolean).join(" ");
    $("outlook").textContent = hour
      ? (s.rainChance === null ? "" : `${s.rainChance}% chance of ${c.group === "snow" ? "snow" : "rain"}.`)
      : outlook();
    $("moment").textContent = hour
      ? `Forecast for ${longDay(s.time)}, ${clock(s.time)}`
      : `Now, ${clock(s.time)} on ${longDay(s.time)}, local time`;
    $("back-to-now").hidden = !hour;
    document.title = `${degrees(data.now.temp)} ${place.name} | Weather App`;
    paintSky(s);
    drawSun(s);
    drawWind(s);
    drawAir(s);
  }

  function drawSun(s) {
    const sun = sunAt(s);
    if (sun.progress === null) {
      $("sun").replaceChildren(el("p", { textContent: `No sunrise or sunset on this date. It is ${s.isDay ? "daylight" : "dark"} at this hour.` }));
      return;
    }
    // One sine wave: above the horizon between sunrise and sunset, below it otherwise.
    const X = (p) => 60 + 180 * p, Y = (p) => 88 - 66 * Math.sin(Math.PI * p);
    const curve = (from, to) => {
      let d = "";
      for (let p = from; p <= to + 0.001; p += 0.05) d += `${d ? "L" : "M"}${X(p).toFixed(1)} ${Y(p).toFixed(1)}`;
      return d;
    };
    const p = Math.max(-0.32, Math.min(1.32, sun.progress));
    const below = !sun.day;
    const length = `${Math.floor(sun.length / 60)} h ${Math.round(sun.length % 60)} min`;
    const wrap = el("div", { className: "sun-arc", html: `
      <svg viewBox="0 0 300 150" aria-hidden="true">
        <path class="arc" d="${curve(-0.32, 1.32)}"/>
        ${p > 0 ? `<path class="arc done" d="${curve(0, Math.min(1, p))}"/>` : ""}
        <line class="horizon" x1="0" x2="300" y1="88" y2="88"/>
        <circle class="sun-dot${below ? " below" : ""}" cx="${X(p)}" cy="${Y(p)}" r="8"/>
      </svg>` });
    $("sun").replaceChildren(wrap, el("dl", { className: "sun-times" },
      el("div", {}, el("dt", { textContent: "Sunrise" }), el("dd", { textContent: clock(sun.rise) })),
      el("div", {}, el("dt", { textContent: "Daylight" }), el("dd", { textContent: length })),
      el("div", {}, el("dt", { textContent: "Sunset" }), el("dd", { textContent: clock(sun.set) }))));
  }

  function drawWind(s) {
    const known = s.windDir !== null;
    const dial = el("div", { html: `
      <svg class="compass" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="36"/>
        <path class="marks" d="M50 14v6M86 50h-6M50 86v-6M14 50h6"/>
        <text x="50" y="9">N</text><text x="95" y="53.5">E</text><text x="50" y="98">S</text><text x="5" y="53.5">W</text>
        ${known ? `<path class="needle" transform="rotate(${Number(s.windDir) + 180} 50 50)" d="M50 24l8 14h-5.6v36h-4.8V38H42z"/>` : ""}
      </svg>` });
    $("wind").replaceChildren(dial, el("div", {},
      el("p", { className: "figure", textContent: speed(s.wind) }),
      el("p", { textContent: known ? `From the ${compass(s.windDir)}` : "Direction not available" }),
      el("p", { textContent: s.gusts === null ? "Gusts not available" : `Gusts up to ${speed(s.gusts)}` })));
  }

  function drawAir(s) {
    const row = (name, text, extra) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: text }), extra);
    const meter = (share) => el("span", { className: "meter", "aria-hidden": "true" }, el("i", { style: `width:${Math.max(0, Math.min(100, share))}%` }));
    $("air").replaceChildren(
      row("Humidity", percent(s.humidity), s.humidity === null ? null : meter(s.humidity)),
      row("UV index", uvText(s.uv), s.uv === null ? null : meter((s.uv / 11) * 100)),
      row("Visibility", distance(s.visibility)),
      row("Pressure", s.pressure === null ? NONE : imperial() ? `${(s.pressure * 0.02953).toFixed(2)} inHg` : `${Math.round(s.pressure)} hPa`),
      row("Cloud cover", percent(s.cloud)));
  }

  const COLUMN = 66, PLOT_TOP = 92, PLOT = 62, RAIN_BASE = 222, RAIN = 34;

  function drawHours() {
    const hours = state.data.upcoming;
    const temps = hours.map((h) => h.temp);
    const min = Math.min(...temps), span = Math.max(...temps) - min || 1;
    const y = (t) => PLOT_TOP + PLOT * (1 - (t - min) / span);
    const x = (i) => COLUMN * (i + 0.5);
    const bars = hours.map((h, i) => (h.rainChance
      ? `<path class="bar" d="${App.topRounded(x(i) - 11, RAIN_BASE - (RAIN * h.rainChance) / 100, 22, (RAIN * h.rainChance) / 100)}"/>` : "")).join("");
    const strip = el("div", { className: "strip", html: `
      <svg width="${COLUMN * hours.length}" height="250" aria-hidden="true">
        <path class="line high" d="${App.linePath(hours.map((h, i) => [x(i), y(h.temp)]))}"/>
        ${hours.map((h, i) => `<circle class="dot high" cx="${x(i)}" cy="${y(h.temp).toFixed(1)}" r="4"/>`).join("")}
        <line class="grid" x1="0" x2="${COLUMN * hours.length}" y1="${RAIN_BASE}" y2="${RAIN_BASE}"/>${bars}
      </svg>` });
    const items = el("ol", {});
    hours.forEach((h, i) => {
      const c = App.condition(h.code);
      const newDay = i > 0 && h.time.slice(0, 10) !== hours[i - 1].time.slice(0, 10);
      const chosen = state.hour ? state.hour === h : i === 0;
      const button = el("button", {
        type: "button",
        tabIndex: chosen ? 0 : -1,
        "aria-pressed": String(chosen),
        "aria-label": `${i === 0 ? "Now" : `${weekday(h.time)} ${hourOnly(h.time)}`}: ${degrees(h.temp)}, ${c.text}, rain chance ${percent(h.rainChance)}`,
      },
        el("span", { className: `time${newDay ? " new-day" : ""}`, textContent: i === 0 ? "Now" : newDay ? weekday(h.time) : hourOnly(h.time) }),
        el("span", { className: "hour-icon", html: App.icon(h.code, sunAt(h).day) }),
        el("span", { className: "hour-temp", style: `top:${y(h.temp) - 28}px`, textContent: degrees(h.temp) }),
        el("span", { className: "hour-rain", textContent: h.rainChance === null ? "–" : `${h.rainChance}%` }));
      button.addEventListener("click", () => chooseHour(i));
      items.append(el("li", {}, button));
    });
    strip.append(items);
    const box = $("hours"), scrolled = box.scrollLeft;
    box.replaceChildren(strip);
    box.scrollLeft = scrolled;
  }

  function chooseHour(i) {
    state.hour = i === 0 ? null : state.data.upcoming[i];
    document.querySelectorAll("#hours button").forEach((b, n) => {
      b.setAttribute("aria-pressed", String(n === i));
      b.tabIndex = n === i ? 0 : -1;
    });
    drawMoment();
    $("status").textContent = `${$("moment").textContent}: ${$("temperature").textContent}, ${$("description").textContent}`;
  }

  function drawDays() {
    const { days, now } = state.data;
    const today = now.time.slice(0, 10);
    const name = (d) => (d.date === today ? "Today" : weekday(d.date));
    const min = Math.min(...days.map((d) => d.low)), max = Math.max(...days.map((d) => d.high));
    const share = (t) => ((t - min) / (max - min || 1)) * 100;
    $("days-title").textContent = `Next ${days.length} days`;

    App.drawChart($("trend"), {
      label: `Daily high and low temperatures and rain chance for ${days.length} days. Every value is in the list below.`,
      x: days.map((d) => dayNumber(d.date)),
      titles: days.map((d) => longDay(d.date)),
      lines: [
        { name: "high", className: "high", values: days.map((d) => asShown(d.high)), end: true },
        { name: "low", className: "low", values: days.map((d) => asShown(d.low)), end: true },
      ],
      rain: days.map((d) => d.rainChance),
      degrees: shown,
    });

    const open = new Set([...document.querySelectorAll('#days [aria-expanded="true"]')].map((b) => b.dataset.date));
    $("days").replaceChildren(...days.map((d) => {
      const c = App.condition(d.code);
      const id = `day-${d.date}`;
      const detail = el("div", { id, className: "day-detail", hidden: true });
      const button = el("button", { type: "button", className: "day", "aria-expanded": "false", "aria-controls": id },
        el("span", { className: "day-name" }, el("b", { textContent: name(d) }), ` ${shortDate(d.date)}`),
        el("span", { className: "day-icon", html: App.icon(d.code, true) }),
        el("span", { className: "day-text", textContent: c.text }),
        el("span", { className: "day-rain", title: "Rain chance" }, el("span", { className: "sr-only", textContent: "Rain chance " }), d.rainChance === null ? "–" : `${d.rainChance}%`),
        el("span", { className: "day-low" }, el("span", { className: "sr-only", textContent: "Low " }), degrees(d.low)),
        el("span", { className: "range", "aria-hidden": "true" }, el("i", { style: `left:${share(d.low)}%;right:${100 - share(d.high)}%` })),
        el("span", { className: "day-high" }, el("span", { className: "sr-only", textContent: "High " }), degrees(d.high)));
      button.dataset.date = d.date;
      const toggle = (show) => {
        button.setAttribute("aria-expanded", String(show));
        detail.hidden = !show;
        if (show && !detail.childElementCount) fillDay(detail, d);
      };
      button.addEventListener("click", () => toggle(detail.hidden));
      if (open.has(d.date)) queueMicrotask(() => toggle(true));
      return el("li", {}, button, detail);
    }));
  }

  function fillDay(host, d) {
    const fact = (name, text) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: text }));
    const wind = d.wind === null ? NONE : speed(d.wind) + (d.windDir === null ? "" : ` from the ${compass(d.windDir)}`);
    const sun = sunAt({ time: `${d.date}T12:00`, isDay: true });
    const chart = el("div", {});
    host.append(el("dl", { className: "facts" },
      fact("Rain total", rainfall(d.rainTotal)),
      fact("Strongest wind", wind),
      fact("Highest UV index", uvText(d.uv)),
      fact("Sun", sun.progress === null ? "No sunrise or sunset" : `${clock(sun.rise)} to ${clock(sun.set)}`)));
    if (d.hours.length < 2) {
      host.append(el("p", { textContent: "Hourly detail is not available for this day." }));
      return;
    }
    host.append(chart);
    App.drawChart(chart, {
      label: `Hourly temperature and rain chance for ${longDay(d.date)}. Use the arrow keys to read each hour.`,
      x: d.hours.map((h) => hourOnly(h.time)),
      titles: d.hours.map((h) => `${hourOnly(h.time)}, ${App.condition(h.code).text.toLowerCase()}`),
      lines: [{ name: "temperature", className: "high", values: d.hours.map((h) => asShown(h.temp)) }],
      rain: d.hours.map((h) => h.rainChance),
      degrees: shown,
    });
  }

  function drawAll() {
    drawMoment();
    drawHours();
    drawDays();
  }

  /* ---------- messages ---------- */
  const PROBLEMS = {
    notfound: (name) => `No place called “${name}” was found. Check the spelling, or try a larger city nearby.`,
    offline: () => "The weather service can’t be reached. Check your internet connection and try again.",
    slow: () => "The weather service took too long to answer. Try again in a moment.",
    busy: () => "The weather service has had too many requests from this connection. Try again later.",
    service: () => "The weather service sent an answer this app couldn’t use. Try again in a moment.",
    empty: () => "Type a city name first.",
    denied: () => "Your browser didn’t share your location. Search for your city instead.",
  };
  function showProblem(kind, name, again) {
    messageText.textContent = PROBLEMS[kind](name);
    retry.hidden = !again;
    retry.onclick = again || null;
    message.hidden = false;
    document.body.classList.toggle("no-data", !state.data);
  }
  function clearProblem() { message.hidden = true; }

  /* ---------- loading: only the newest request may draw ---------- */
  let request = null;

  async function load(findPlace, { quiet = false, name = "" } = {}) {
    if (request) request.abort();
    const mine = (request = new AbortController());
    if (!quiet) {
      clearProblem();
      document.body.classList.add("loading");
      document.body.classList.remove("no-data");
      $("status").textContent = "Loading the weather";
    }
    const late = setTimeout(() => { if (!quiet) $("status").textContent = submit.textContent = "Still waiting…"; }, 5000);
    if (!quiet) submit.textContent = "Loading…";
    let failed = null;
    try {
      const place = await findPlace(mine.signal);
      if (!place) throw new App.WeatherError("notfound");
      const data = await App.getForecast(place, mine.signal);
      if (request !== mine) return;
      const moved = !state.place || state.place.latitude !== place.latitude || state.place.longitude !== place.longitude;
      const keep = !moved && state.hour && data.upcoming.find((h) => h.time === state.hour.time);
      Object.assign(state, { place, data, hour: keep || null, loadedAt: Date.now() });
      store.set("place", place);
      clearProblem();
      info.hidden = false;
      skeleton.hidden = true;
      if (moved) { $("hours").scrollLeft = 0; $("days").replaceChildren(); }
      drawAll();
      if (!quiet) $("status").textContent = `${place.name}: ${$("temperature").textContent}, ${$("description").textContent}`;
    } catch (error) {
      if (request !== mine || error.name === "AbortError") return;
      failed = error;
    } finally {
      clearTimeout(late);
      if (request === mine) {
        request = null;
        document.body.classList.remove("loading");
        submit.textContent = "Get weather";
      }
    }
    if (!failed) return;
    if (!(failed instanceof App.WeatherError)) { console.error(failed); failed = new App.WeatherError("service"); }
    if (quiet) return; // the last good forecast stays, with its time shown
    $("status").textContent = "";
    if (!state.data) skeleton.hidden = true;
    showProblem(failed.kind, name, failed.kind === "notfound" ? null : () => load(findPlace, { name }));
  }

  const loadPlace = (place) => load(async () => place, { name: place.name });
  const loadName = (name) => load(async (signal) => (await App.searchPlaces(name, signal, 1))[0], { name });

  /* ---------- search with suggestions ---------- */
  let places = [], marked = -1, typing = 0, lookup = null;

  function closeList() {
    clearTimeout(typing);
    if (lookup) lookup.abort();
    list.hidden = true;
    marked = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function mark(i) {
    marked = i;
    [...list.children].forEach((item, n) => item.setAttribute("aria-selected", String(n === i)));
    if (i >= 0) {
      input.setAttribute("aria-activedescendant", `place-${i}`);
      list.children[i].scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }
  function pick(place) {
    closeList();
    input.value = "";
    input.blur();
    loadPlace(place);
  }
  async function suggest() {
    const name = input.value.trim();
    if (name.length < 2) return;
    const mine = (lookup = new AbortController());
    try {
      const found = await App.searchPlaces(name, mine.signal);
      if (lookup !== mine || mine.signal.aborted) return;
      places = found;
    } catch { return; } // pressing the button reports any real problem
    if (!places.length) { closeList(); return; }
    list.replaceChildren(...places.map((place, i) => {
      const item = el("li", { id: `place-${i}`, role: "option" }, el("b", { textContent: place.name }), ` ${place.region}`);
      item.addEventListener("pointerdown", (e) => e.preventDefault());
      item.addEventListener("click", () => pick(place));
      return item;
    }));
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    mark(-1);
  }
  input.addEventListener("input", () => { closeList(); typing = setTimeout(suggest, 250); });
  input.addEventListener("blur", closeList);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeList();
    if (list.hidden || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const n = places.length;
    mark(e.key === "ArrowDown" ? (marked + 1) % n : (marked - 1 + n) % n);
  });
  $("search").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!list.hidden && marked >= 0) { pick(places[marked]); return; }
    const name = input.value.trim();
    closeList();
    if (!name) { showProblem("empty"); input.focus(); return; }
    loadName(name);
  });

  /* ---------- other controls ---------- */
  $("back-to-now").addEventListener("click", () => {
    chooseHour(0);
    $("hours").scrollTo({ left: 0 });
    $("hours").querySelector("button").focus({ preventScroll: true });
  });
  $("hours").addEventListener("keydown", (e) => {
    const buttons = [...document.querySelectorAll("#hours button")];
    const from = buttons.indexOf(document.activeElement);
    const to = { ArrowRight: from + 1, ArrowLeft: from - 1, Home: 0, End: buttons.length - 1 }[e.key];
    if (from < 0 || to === undefined) return;
    e.preventDefault();
    if (buttons[to]) { chooseHour(to); buttons[to].focus(); }
  });
  document.querySelectorAll("[data-scroll]").forEach((button) => button.addEventListener("click", () => {
    $("hours").scrollBy({ left: Number(button.dataset.scroll) * $("hours").clientWidth * 0.8 });
  }));

  function showUnits() {
    document.documentElement.dataset.units = state.units;
    $("units").setAttribute("aria-label", imperial() ? "Switch to Celsius and kilometres" : "Switch to Fahrenheit and miles");
  }
  $("units").addEventListener("click", () => {
    state.units = imperial() ? "metric" : "imperial";
    store.set("units", state.units);
    showUnits();
    if (state.data) drawAll();
  });

  $("locate").addEventListener("click", () => {
    if (!navigator.geolocation) { showProblem("denied"); return; }
    load((signal) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
      navigator.geolocation.getCurrentPosition(
        // Two decimals is about a kilometre: enough for weather, and less exact than an address.
        ({ coords }) => resolve({ name: "My location", region: "", latitude: +coords.latitude.toFixed(2), longitude: +coords.longitude.toFixed(2) }),
        () => reject(new App.WeatherError("denied")),
        { timeout: 12000, maximumAge: 600000 });
    }));
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.place && !request && Date.now() - state.loadedAt > FRESH_FOR) load(async () => state.place, { quiet: true });
  });

  /* ---------- first visit: the last place, or the main city of this time zone ---------- */
  state.units = store.get("units") === "imperial" ? "imperial" : "metric";
  showUnits();
  const saved = store.get("place");
  if (saved && Number.isFinite(saved.latitude) && Number.isFinite(saved.longitude)) loadPlace(saved);
  else {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    loadName(zone.includes("/") && !zone.startsWith("Etc/") ? zone.split("/").pop().replace(/_/g, " ") : "London");
  }
})(window.WeatherApp);
