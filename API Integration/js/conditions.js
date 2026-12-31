/* What each weather code means: its words, its icon and the sky it paints.
   Codes are the WMO set that Open-Meteo returns. */
(function (App) {
  // text, icon, sky group, rain strength 0-1, snow strength 0-1
  const CODES = {
    0: ["Clear sky", "clear", "clear", 0, 0],
    1: ["Mostly clear", "clear", "clear", 0, 0],
    2: ["Partly cloudy", "partly", "partly", 0, 0],
    3: ["Overcast", "cloud", "cloudy", 0, 0],
    45: ["Fog", "fog", "fog", 0, 0],
    48: ["Freezing fog", "fog", "fog", 0, 0],
    51: ["Light drizzle", "drizzle", "rain", 0.25, 0],
    53: ["Drizzle", "drizzle", "rain", 0.35, 0],
    55: ["Heavy drizzle", "drizzle", "rain", 0.45, 0],
    56: ["Light freezing drizzle", "sleet", "rain", 0.25, 0.1],
    57: ["Freezing drizzle", "sleet", "rain", 0.4, 0.15],
    61: ["Light rain", "rain", "rain", 0.5, 0],
    63: ["Rain", "rain", "rain", 0.75, 0],
    65: ["Heavy rain", "rain", "rain", 1, 0],
    66: ["Light freezing rain", "sleet", "rain", 0.5, 0.15],
    67: ["Freezing rain", "sleet", "rain", 0.8, 0.2],
    71: ["Light snow", "snow", "snow", 0, 0.4],
    73: ["Snow", "snow", "snow", 0, 0.7],
    75: ["Heavy snow", "snow", "snow", 0, 1],
    77: ["Snow grains", "snow", "snow", 0, 0.35],
    80: ["Light showers", "rain", "rain", 0.5, 0],
    81: ["Showers", "rain", "rain", 0.75, 0],
    82: ["Violent showers", "rain", "rain", 1, 0],
    85: ["Light snow showers", "snow", "snow", 0, 0.5],
    86: ["Heavy snow showers", "snow", "snow", 0, 1],
    95: ["Thunderstorm", "storm", "storm", 0.8, 0],
    96: ["Thunderstorm with hail", "storm", "storm", 0.9, 0],
    97: ["Heavy thunderstorm", "storm", "storm", 1, 0],
    99: ["Thunderstorm with heavy hail", "storm", "storm", 1, 0],
  };

  function condition(code) {
    const [text, icon, group, rain, snow] =
      CODES[code] || ["Conditions not reported", "cloud", "cloudy", 0, 0];
    return { text, icon, group, rain, snow };
  }

  const CLOUD = "M7 17.5h9.6a3.9 3.9 0 0 0 .5-7.77A5.6 5.6 0 0 0 6.3 10.6 3.5 3.5 0 0 0 7 17.5Z";
  const HIGH = "M7 14.2h9.6a3.9 3.9 0 0 0 .5-7.77A5.6 5.6 0 0 0 6.3 7.3 3.5 3.5 0 0 0 7 14.2Z";
  const RAYS = "M12 2.4v2.2M12 19.4v2.2M2.4 12h2.2M19.4 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6";
  const cloud = (d) => `<path class="i-cloud" d="${d}"/>`;
  const drops = (d) => `<path class="i-rain" d="${d}"/>`;
  const FLAKES = (points) => points.map(([x, y]) => `<circle class="i-snow" cx="${x}" cy="${y}" r="1.15"/>`).join("");
  const SMALL_MOON = '<path class="i-moon" d="M17.6 3.2a4.4 4.4 0 1 0 4.3 6.1 3.8 3.8 0 0 1-4.3-6.1Z"/>';

  const ICONS = {
    clear: `<circle class="i-sun" cx="12" cy="12" r="4.6"/><path class="i-ray" d="${RAYS}"/>`,
    clearNight: '<path class="i-moon" d="M13.6 3.4a8.8 8.8 0 1 0 7.2 12.3A7.6 7.6 0 0 1 13.6 3.4Z"/>',
    partly: `<circle class="i-sun" cx="16.6" cy="7.6" r="3.9"/>${cloud(CLOUD)}`,
    partlyNight: SMALL_MOON + cloud(CLOUD),
    cloud: cloud(CLOUD),
    fog: `${cloud(HIGH)}<path class="i-line" d="M5 17.4h14M7.5 20.4h9"/>`,
    drizzle: `${cloud(HIGH)}${drops("M9 17.2v1.4M14.6 17.2v1.4M11.8 19.8v1.4")}`,
    rain: `${cloud(HIGH)}${drops("M8.6 16.8l-1.2 4M12.6 16.8l-1.2 4M16.6 16.8l-1.2 4")}`,
    sleet: `${cloud(HIGH)}${drops("M8.6 16.8l-1.2 4M16.6 16.8l-1.2 4")}${FLAKES([[12.2, 19]])}`,
    snow: cloud(HIGH) + FLAKES([[8, 17.6], [12, 20.4], [16, 17.6]]),
    storm: `${cloud(HIGH)}<path class="i-bolt" d="M12.9 12.6 9.4 17.5h2.5l-1 4.2 4-5.6h-2.6l.6-3.5Z"/>`,
  };

  function icon(code, isDay) {
    let name = condition(code).icon;
    if (!isDay && ICONS[name + "Night"]) name += "Night";
    return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
  }

  /* Sky palettes: [tone, top, middle, horizon, lit cloud, shaded cloud, ground].
     A light sky takes dark text and a dark sky takes light text, so every
     sky colour here has to keep contrast with the text of its own tone. The ground
     is always dark: it is the front of the landscape and the page below it. */
  const SKIES = {
    clear: ["light", "#6db8ee", "#b4dcf2", "#ffdd94", "#ffffff", "#c8dcea", "#10302f"],
    golden: ["light", "#8db4de", "#f0cdb0", "#ffb877", "#fff1df", "#d9b6ae", "#2b1f2c"],
    partly: ["light", "#7dbbe6", "#b9d9ea", "#f6e2b4", "#ffffff", "#9db6c9", "#13303a"],
    cloudy: ["light", "#9cb1c2", "#b9c8d3", "#d3dbdf", "#e2e8ec", "#9fb1bf", "#1d2a35"],
    fog: ["light", "#aeb8be", "#c5cccf", "#d9dcda", "#e3e6e6", "#b0b9bd", "#273035"],
    snow: ["light", "#9fc0da", "#c6dbe9", "#edf4f9", "#f5f9fc", "#abc3d6", "#1c3145"],
    rain: ["dark", "#22313f", "#33485b", "#48617a", "#566b7e", "#24323f", "#131f2a"],
    storm: ["dark", "#10151f", "#1f2937", "#364152", "#475365", "#141a25", "#0d121c"],
    clearNight: ["dark", "#050a1c", "#0e1a3c", "#24335f", "#34436b", "#0c1430", "#080f22"],
    afterglow: ["dark", "#0d1636", "#33305f", "#74465f", "#5d4a70", "#1b1d42", "#140f24"],
    partlyNight: ["dark", "#070d20", "#121e3e", "#27365c", "#3a4869", "#0f1831", "#0a1224"],
    cloudyNight: ["dark", "#0d1420", "#1a2434", "#2b374a", "#3a475a", "#111926", "#0e1520"],
    fogNight: ["dark", "#1b222b", "#2b343e", "#3f4952", "#4a545d", "#222a33", "#161d24"],
    snowNight: ["dark", "#15223a", "#273a59", "#445a7d", "#4d6283", "#1b2a45", "#101c31"],
    rainNight: ["dark", "#0c141e", "#17232f", "#283746", "#344454", "#0e161f", "#0a1119"],
    stormNight: ["dark", "#090c14", "#141a26", "#262e3d", "#343d4e", "#0c1019", "#070a11"],
  };

  /* sun: { day: bool, edge: minutes to the nearest sunrise or sunset } */
  function skyFor(snapshot, sun) {
    const c = condition(snapshot.code);
    const nearEdge = sun.edge !== null && sun.edge < 50;
    const open = c.group === "clear" || c.group === "partly";
    let name = c.group;
    if (open && nearEdge) name = sun.day ? "golden" : "afterglow";
    else if (!sun.day) name += "Night";

    const reported = snapshot.cloud === null ? 0.5 : snapshot.cloud / 100;
    let cover = reported;
    if (c.group === "clear") cover = Math.min(reported, 0.3);
    if (["cloudy", "rain", "storm", "snow"].includes(c.group)) cover = Math.max(reported, 0.85);

    const [tone, top, mid, low, lit, shade, ground] = SKIES[name];
    return {
      name, tone, top, mid, low, lit, shade, ground, cover,
      group: c.group, rain: c.rain, snow: c.snow,
      fog: c.group === "fog" ? 1 : 0,
      storm: c.group === "storm" ? 1 : 0,
      sun: sun.day ? { clear: 1, partly: 0.8 }[c.group] || 0 : 0,
      night: sun.day ? 0 : { clear: 1, partly: 0.75, cloudy: 0.12 }[c.group] || 0,
    };
  }

  Object.assign(App, { condition, icon, skyFor, SKIES });
})((window.WeatherApp = window.WeatherApp || {}));
