/* Talks to Open-Meteo and turns its columns into plain objects.
   Anything the provider leaves out stays null, and the page says so. */
(function (App) {
  const SEARCH_URL = "https://geocoding-api.open-meteo.com/v1/search";
  const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
  const TIMEOUT = 15000;

  const SHARED = [
    "temperature_2m", "apparent_temperature", "relative_humidity_2m", "weather_code",
    "is_day", "cloud_cover", "pressure_msl", "wind_speed_10m", "wind_direction_10m",
    "wind_gusts_10m", "visibility", "uv_index",
  ];
  const DAILY = [
    "weather_code", "temperature_2m_max", "temperature_2m_min", "sunrise", "sunset",
    "uv_index_max", "precipitation_sum", "precipitation_probability_max",
    "wind_speed_10m_max", "wind_direction_10m_dominant",
  ];

  class WeatherError extends Error {
    constructor(kind) {
      super(kind);
      this.kind = kind; // "notfound" | "offline" | "slow" | "busy" | "service"
    }
  }

  async function getJson(url, params, signal) {
    const timer = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; timer.abort(); }, TIMEOUT);
    const cancel = () => timer.abort();
    if (signal) {
      if (signal.aborted) cancel();
      signal.addEventListener("abort", cancel);
    }
    try {
      const address = `${url}?${new URLSearchParams(params)}`;
      let response = await fetch(address, { signal: timer.signal });
      if (response.status === 429) { // often only a brief clash on a shared connection, so try once more
        await new Promise((resolve) => setTimeout(resolve, 1500));
        response = await fetch(address, { signal: timer.signal });
      }
      if (response.status === 429) throw new WeatherError("busy");
      if (!response.ok) throw new WeatherError("service");
      return await response.json();
    } catch (error) {
      if (error instanceof WeatherError) throw error;
      if (timedOut) throw new WeatherError("slow");
      if (error.name === "AbortError") throw error;
      throw new WeatherError(error instanceof SyntaxError ? "service" : "offline");
    } finally {
      clearTimeout(timeout);
      if (signal) signal.removeEventListener("abort", cancel);
    }
  }

  async function searchPlaces(name, signal, count = 6) {
    const data = await getJson(SEARCH_URL, { name, count, language: "en", format: "json" }, signal);
    return (data.results || []).map((r) => ({
      name: r.name,
      region: [r.admin1 !== r.name && r.admin1, r.country !== r.name && r.country].filter(Boolean).join(", "),
      latitude: r.latitude,
      longitude: r.longitude,
    }));
  }

  const value = (columns, key, i) => {
    const v = columns[key] && columns[key][i];
    return v === undefined || v === null ? null : v;
  };

  function snapshot(get) {
    return {
      time: get("time"),
      temp: get("temperature_2m"),
      feels: get("apparent_temperature"),
      humidity: get("relative_humidity_2m"),
      code: get("weather_code"),
      isDay: get("is_day") !== 0,
      cloud: get("cloud_cover"),
      pressure: get("pressure_msl"),
      wind: get("wind_speed_10m"),
      windDir: get("wind_direction_10m"),
      gusts: get("wind_gusts_10m"),
      visibility: get("visibility"),
      uv: get("uv_index"),
      rainChance: get("precipitation_probability"),
    };
  }

  function normalise(data) {
    if (!data.current || !data.hourly || !data.daily) throw new WeatherError("service");
    const hours = data.hourly.time
      .map((_, i) => snapshot((key) => value(data.hourly, key, i)))
      .filter((h) => h.temp !== null);
    const days = data.daily.time
      .map((date, i) => {
        const get = (key) => value(data.daily, key, i);
        return {
          date,
          code: get("weather_code"),
          high: get("temperature_2m_max"),
          low: get("temperature_2m_min"),
          sunrise: get("sunrise"),
          sunset: get("sunset"),
          uv: get("uv_index_max"),
          rainTotal: get("precipitation_sum"),
          rainChance: get("precipitation_probability_max"),
          wind: get("wind_speed_10m_max"),
          windDir: get("wind_direction_10m_dominant"),
          hours: hours.filter((h) => h.time.startsWith(date)),
        };
      })
      .filter((d) => d.high !== null && d.low !== null);

    const now = snapshot((key) => (key in data.current ? data.current[key] : null));
    const thisHour = now.time.slice(0, 13);
    const upcoming = hours.filter((h) => h.time.slice(0, 13) >= thisHour).slice(0, 48);
    if (upcoming[0]) {
      now.rainChance = upcoming[0].rainChance;
      upcoming[0] = now; // the "Now" column shows the same reading as the top of the page
    }
    if (!days.length || !upcoming.length || now.temp === null) throw new WeatherError("service");
    return { now, upcoming, days, utcOffset: data.utc_offset_seconds || 0 };
  }

  async function getForecast(place, signal) {
    const data = await getJson(FORECAST_URL, {
      latitude: place.latitude,
      longitude: place.longitude,
      current: SHARED.join(","),
      hourly: [...SHARED, "precipitation_probability"].join(","),
      daily: DAILY.join(","),
      forecast_days: 16,
      timezone: "auto",
    }, signal);
    return normalise(data);
  }

  Object.assign(App, { searchPlaces, getForecast, WeatherError });
})((window.WeatherApp = window.WeatherApp || {}));
