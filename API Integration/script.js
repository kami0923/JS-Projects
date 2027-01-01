/* Runs the page: search, chosen place, chosen hour, and drawing the results. */
(function (App) {
  const $ = (id) => document.getElementById(id);
  const input = $("city-input"), list = $("suggestions"), info = $("weather-info"), current = $("current"), tabs = document.querySelector(".tabs");
  const submit = $("get-weather-btn"), message = $("message");
  const messageText = message.querySelector("span"), retry = message.querySelector("button");
  const sky = App.createSky($("sky"));

  const state = { place: null, data: null, hour: null, day: null, units: "metric", loadedAt: 0 };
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
  /* The city's clock right now. A reading's own time is up to 15 minutes older. */
  const cityTime = () => new Date(Date.now() + state.data.utcOffset * 1000).toISOString().slice(0, 16);
  const clock = format({ hour: "numeric", minute: "2-digit" });
  const hourOnly = format({ hour: "numeric" });
  const weekday = format({ weekday: "short" });
  const longDay = format({ weekday: "long", month: "long", day: "numeric" });
  const shortDate = format({ month: "short", day: "numeric" });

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

  const MY_LOCATION = "My location";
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
      sunPos: [wide ? 0.5 + 0.4 * p : 0.6 + 0.26 * p, (wide ? 0.4 : 0.36) + (wide ? 0.32 : 0.28) * Math.sin(Math.PI * p)],
      moonPos: wide ? [0.72, 0.72] : [0.86, 0.71],
      ridge: wide ? 0.58 : 0.4,
      frost: snapshot.temp !== null && snapshot.temp <= 1 ? 1 : 0, // snow on the peaks only near freezing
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
    const s = hour || { ...data.now, time: cityTime() };
    const c = App.condition(s.code);
    const today = dayOf(s.time);
    $("city-name").textContent = place.name;
    $("region").textContent = place.region;
    $("nearer").hidden = !navigator.geolocation || place.name === MY_LOCATION;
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
      : `Local time ${clock(s.time)}, ${longDay(s.time)}`;
    $("conditions-time").textContent = hour ? `Forecast for ${weekday(s.time)} ${clock(s.time)}` : `Latest reading, ${clock(data.now.time)}`;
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
    const tile = (name, text, share) => el("div", { className: "tile" }, el("dt", { textContent: name }), el("dd", { textContent: text }),
      share === null ? null : el("span", { className: "meter", "aria-hidden": "true" }, el("i", { style: `width:${Math.max(0, Math.min(100, share))}%` })));
    $("air").replaceChildren(
      tile("Humidity", percent(s.humidity), s.humidity),
      tile("UV index", uvText(s.uv), s.uv === null ? null : (s.uv / 11) * 100),
      tile("Visibility", distance(s.visibility), null),
      tile("Pressure", s.pressure === null ? NONE : imperial() ? `${(s.pressure * 0.02953).toFixed(2)} inHg` : `${Math.round(s.pressure)} hPa`, null));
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

  const RANGE = 104;

  /* One column a day on a shared temperature scale, so the row reads as a trend. */
  function drawDays() {
    const { days, now } = state.data;
    const today = now.time.slice(0, 10);
    const min = Math.min(...days.map((d) => d.low)), max = Math.max(...days.map((d) => d.high));
    const y = (t) => RANGE * (1 - (t - min) / (max - min || 1));
    $("days-title").textContent = `Next ${days.length} days`;
    const items = el("ol", {});
    days.forEach((d) => {
      const c = App.condition(d.code);
      const chosen = d === state.day;
      const top = y(d.high), height = Math.max(8, y(d.low) - top);
      const button = el("button", {
        type: "button", tabIndex: chosen ? 0 : -1, "aria-pressed": String(chosen),
        "aria-label": `${longDay(d.date)}: ${c.text}, high ${degrees(d.high)}, low ${degrees(d.low)}, rain chance ${percent(d.rainChance)}`,
      },
        el("b", { textContent: d.date === today ? "Today" : weekday(d.date) }),
        el("span", { className: "date", textContent: shortDate(d.date) }),
        el("span", { className: "day-icon", html: App.icon(d.code, true) }),
        el("span", { className: "range" },
          el("span", { style: `top:${top}px`, className: "range-high", textContent: degrees(d.high) }),
          el("i", { style: `top:${top + 24}px;height:${height}px` }),
          el("span", { style: `top:${top + height + 26}px`, className: "range-low", textContent: degrees(d.low) })),
        el("span", { className: "rain-chance" }, el("i", { className: "drop" }), d.rainChance === null ? "–" : `${d.rainChance}%`));
      button.addEventListener("click", () => chooseDay(d));
      items.append(el("li", {}, button));
    });
    const box = $("days"), scrolled = box.scrollLeft;
    box.replaceChildren(items);
    box.scrollLeft = scrolled;
    drawDay();
  }

  function chooseDay(d) {
    state.day = d;
    document.querySelectorAll("#days button").forEach((b, i) => {
      const on = state.data.days[i] === d;
      b.setAttribute("aria-pressed", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    drawDay();
  }

  function drawDay() {
    const d = state.day;
    const fact = (name, text) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: text }));
    const wind = d.wind === null ? NONE : speed(d.wind) + (d.windDir === null ? "" : ` from the ${compass(d.windDir)}`);
    const sun = sunAt({ time: `${d.date}T12:00`, isDay: true });
    const chart = el("div", {});
    const complete = d.hours.length > 1;
    $("day").replaceChildren(
      el("div", { className: "day-facts" },
        el("h3", { textContent: longDay(d.date) }),
        el("p", { textContent: `${App.condition(d.code).text}. High ${degrees(d.high)}, low ${degrees(d.low)}.` }),
        el("dl", {},
          fact("Rain chance", percent(d.rainChance)),
          fact("Rain total", rainfall(d.rainTotal)),
          fact("Strongest wind", wind),
          fact("Highest UV index", uvText(d.uv)),
          fact("Sunrise", sun.progress === null ? "None" : clock(sun.rise)),
          fact("Sunset", sun.progress === null ? "None" : clock(sun.set)))),
      el("div", { className: "day-chart" },
        complete ? chart : el("p", { textContent: "Hourly detail is not available for this day." }),
        complete ? el("p", { className: "legend" }, el("span", {}, el("i", { className: "high" }), "Temperature"), el("span", {}, el("i", { className: "rain" }), "Rain chance")) : null));
    if (!complete) return;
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
    offline: () => (navigator.onLine === false
      ? "You’re offline. Live weather needs an internet connection, and it will load when you’re back online."
      : "The weather service can’t be reached. Check your internet connection and try again."),
    old: (time) => `This weather is from ${time}. The latest update didn’t load.`,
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
      const day = !moved && state.day && data.days.find((d) => d.date === state.day.date);
      Object.assign(state, { place, data, hour: keep || null, day: day || data.days[0], loadedAt: Date.now() });
      store.set("place", place);
      clearProblem();
      info.hidden = current.hidden = tabs.hidden = false;
      document.body.classList.add("ready");
      if (moved) $("hours").scrollLeft = $("days").scrollLeft = 0;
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
    if (quiet) { // the last good forecast stays, clearly marked with its time
      showProblem("old", clock(state.data.now.time), () => loadPlace(state.place));
      return;
    }
    $("status").textContent = "";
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
  /* Arrow keys move along a row of buttons, and moving chooses. */
  function rowKeys(host, choose) {
    host.addEventListener("keydown", (e) => {
      const buttons = [...host.querySelectorAll("button")];
      const from = buttons.indexOf(document.activeElement);
      const to = { ArrowRight: from + 1, ArrowLeft: from - 1, Home: 0, End: buttons.length - 1 }[e.key];
      if (from < 0 || to === undefined) return;
      e.preventDefault();
      if (buttons[to]) { choose(to); buttons[to].focus(); }
    });
  }
  rowKeys($("hours"), chooseHour);
  rowKeys($("days"), (i) => chooseDay(state.data.days[i]));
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

  const locate = () => {
    if (!navigator.geolocation) { showProblem("denied"); return; }
    load((signal) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
      navigator.geolocation.getCurrentPosition(
        // Two decimals is about a kilometre: enough for weather, and less exact than an address.
        ({ coords }) => resolve({ name: MY_LOCATION, region: "", latitude: +coords.latitude.toFixed(2), longitude: +coords.longitude.toFixed(2) }),
        () => reject(new App.WeatherError("denied")),
        { timeout: 12000, maximumAge: 600000 });
    }));
  };
  $("locate").addEventListener("click", locate);
  $("locate-here").addEventListener("click", locate);

  const refresh = () => {
    if (document.hidden || !state.data || request) return;
    const age = Date.now() - state.loadedAt;
    const newHour = cityTime().slice(0, 13) !== state.data.now.time.slice(0, 13);
    if (age > FRESH_FOR || (newHour && age > 60 * 1000)) load(async () => state.place, { quiet: true });
  };
  document.addEventListener("visibilitychange", refresh);
  setInterval(refresh, 60 * 1000);

  /* Keep the clock and the sun moving between readings. */
  let shownMinute = "";
  const tick = () => {
    if (document.hidden || !state.data || state.hour || cityTime() === shownMinute) return;
    shownMinute = cityTime();
    drawMoment();
  };
  setInterval(tick, 1000);
  document.addEventListener("visibilitychange", tick);
  addEventListener("online", () => { if (!message.hidden && !retry.hidden) retry.click(); });

  /* ---------- section tabs on phones ---------- */
  $("tab-search").addEventListener("click", () => { scrollTo({ top: 0 }); input.focus({ preventScroll: true }); });
  const links = [...tabs.querySelectorAll("a")];
  const markTab = () => {
    const line = innerHeight * 0.4;
    const reached = links.filter((a) => document.querySelector(a.hash).getBoundingClientRect().top <= line);
    const here = innerHeight + scrollY >= document.documentElement.scrollHeight - 4 ? links[links.length - 1] : reached[reached.length - 1] || links[0];
    links.forEach((a) => (a === here ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  };
  addEventListener("scroll", markTab, { passive: true });

  /* ---------- first visit: the last place, or the main city of this time zone ---------- */
  const NEUTRAL = { time: "2000-01-01T12:00", code: 45, cloud: 60 }; // a plain misty view until weather arrives
  sky.show(App.skyFor(NEUTRAL, { day: true, edge: null }), {
    sunPos: [0.7, 0.6], moonPos: [0.72, 0.72], phase: 0.5, hemisphere: 1, drift: 0.008, slant: 0,
    frost: 0, ridge: innerWidth > 760 ? 0.58 : 0.4,
  });
  state.units = store.get("units") === "imperial" ? "imperial" : "metric";
  showUnits();
  const saved = store.get("place");
  if (saved && Number.isFinite(saved.latitude) && Number.isFinite(saved.longitude)) loadPlace(saved);
  else {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    loadName(zone.includes("/") && !zone.startsWith("Etc/") ? zone.split("/").pop().replace(/_/g, " ") : "London");
  }
})(window.WeatherApp);
