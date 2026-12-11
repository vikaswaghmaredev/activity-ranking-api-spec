import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

type GeocodingResult = {
  name: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
};

type DailyForecast = {
  time: string[];
  temperature_2m_max: number[];
  precipitation_probability_max: number[];
  snowfall_sum: number[];
  wind_speed_10m_max: number[];
  weather_code: number[];
};

type ForecastResponse = {
  daily: DailyForecast;
};

type ProviderUrls = {
  geocodingUrl: string;
  forecastUrl: string;
};

type Activity = {
  activity: string;
  suitability: number;
  rank: number;
  reasoning: string;
};

const activities = [
  "Skiing",
  "Surfing",
  "Outdoor Sightseeing",
  "Indoor Sightseeing",
];
class ProviderError extends Error {}

function sendJson(
  response: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  response.writeHead(statusCode, { "content-type": "application/json" });
  response.end(JSON.stringify(payload));
}

async function getProviderJson<T>(url: URL): Promise<T> {
  let result: Response;
  try {
    result = await fetch(url);
  } catch (error) {
    throw new ProviderError(
      `Could not connect to Open-Meteo: ${String(error)}`,
    );
  }

  if (!result.ok) {
    throw new ProviderError(
      `Open-Meteo returned HTTP ${result.status} for ${url.pathname}`,
    );
  }

  try {
    return (await result.json()) as T;
  } catch (error) {
    throw new ProviderError(
      `Open-Meteo returned invalid JSON: ${String(error)}`,
    );
  }
}

function isDailyForecast(value: unknown): value is ForecastResponse {
  if (!value || typeof value !== "object" || !("daily" in value)) {
    return false;
  }

  const daily = value.daily;
  if (!daily || typeof daily !== "object") {
    return false;
  }

  const forecast = daily as Record<string, unknown>;
  return (
    isSevenStringArray(forecast.time) &&
    isSevenNumberArray(forecast.temperature_2m_max) &&
    isSevenNumberArray(forecast.precipitation_probability_max) &&
    isSevenNumberArray(forecast.snowfall_sum) &&
    isSevenNumberArray(forecast.wind_speed_10m_max) &&
    isSevenNumberArray(forecast.weather_code)
  );
}

function isSevenStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length === 7 &&
    value.every((item) => typeof item === "string")
  );
}

function isSevenNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === 7 &&
    value.every(
      (item) => typeof item === "number" && Number.isFinite(item),
    )
  );
}

function clampScore(value: number): number {
  return Math.round(Math.max(0, Math.min(100, value)));
}

function describeWeather(
  temperature: number,
  precipitation: number,
  snowfall: number,
  windSpeed: number,
  weatherCode: number,
): string {
  if (snowfall > 0) {
    return `Snowfall of ${snowfall} cm expected and ${temperature}°C`;
  }
  if (weatherCode <= 1) {
    return `Clear skies and ${temperature}°C`;
  }
  if (precipitation >= 50) {
    return `Rain likely with ${precipitation}% precipitation chance and ${temperature}°C`;
  }
  return `${temperature}°C with wind up to ${windSpeed} km/h`;
}

function assessActivities(
  temperature: number,
  precipitation: number,
  snowfall: number,
  windSpeed: number,
  weatherCode: number,
): Activity[] {
  const clearSky = weatherCode <= 3;
  const skiScore =
    (snowfall >= 5 ? 85 : snowfall >= 1 ? 65 : 15) -
    (temperature > 5 ? 15 : 0);
  const surfScore =
    windSpeed >= 8 && windSpeed <= 35
      ? 75
      : windSpeed < 8
        ? 45
        : 25;
  const outdoorScore =
    (clearSky ? 85 : 40) -
    (precipitation >= 50 ? 30 : precipitation >= 25 ? 15 : 0) -
    (temperature < 5 || temperature > 30 ? 15 : 0);
  const indoorScore =
    35 +
    (precipitation >= 50 ? 35 : precipitation >= 25 ? 20 : 0) +
    (!clearSky ? 15 : 0) +
    (temperature < 5 || temperature > 30 ? 15 : 0);
  const weatherSummary = describeWeather(
    temperature,
    precipitation,
    snowfall,
    windSpeed,
    weatherCode,
  );
  const assessments = [
    {
      activity: "Skiing",
      suitability: clampScore(skiScore),
      reasoning:
        snowfall > 0
          ? `Snowfall of ${snowfall} cm expected; temperature is ${temperature}°C`
          : `Low snowfall expected (${snowfall} cm); temperature is ${temperature}°C`,
    },
    {
      activity: "Surfing",
      suitability: clampScore(surfScore),
      reasoning: `Wind up to ${windSpeed} km/h; wind is used as a proxy because wave data is not included`,
    },
    {
      activity: "Outdoor Sightseeing",
      suitability: clampScore(outdoorScore),
      reasoning: weatherSummary,
    },
    {
      activity: "Indoor Sightseeing",
      suitability: clampScore(indoorScore),
      reasoning: `Indoor option for ${weatherSummary.toLowerCase()}`,
    },
  ];

  assessments.sort(
    (left, right) =>
      right.suitability - left.suitability ||
      activities.indexOf(left.activity) - activities.indexOf(right.activity),
  );

  return assessments.map((assessment, index) => ({
    ...assessment,
    rank: index + 1,
  }));
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  providers: ProviderUrls,
): Promise<void> {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/health") {
    sendJson(response, 200, { status: "ok" });
    return;
  }

  if (request.method !== "GET" || url.pathname !== "/api/activity-rankings") {
    sendJson(response, 404, {
      error: { code: "ROUTE_NOT_FOUND", message: "Route not found" },
    });
    return;
  }

  const city = url.searchParams.get("city")?.trim();
  if (!city) {
    sendJson(response, 400, {
      error: {
        code: "CITY_REQUIRED",
        message: "A non-empty city or town name is required",
      },
    });
    return;
  }

  try {
    const geocodingRequest = new URL("/v1/search", providers.geocodingUrl);
    geocodingRequest.searchParams.set("name", city);
    geocodingRequest.searchParams.set("count", "10");
    geocodingRequest.searchParams.set("language", "en");
    geocodingRequest.searchParams.set("format", "json");
    const geocoding = await getProviderJson<{
      results?: GeocodingResult[];
    }>(geocodingRequest);
    const results = geocoding.results ?? [];
    const normalizedCity = city.toLocaleLowerCase();
    const exactMatch = results.find(
      (location) =>
        location.name.toLocaleLowerCase() === normalizedCity,
    );

    if (!exactMatch) {
      const matches = results.filter((location) =>
        location.name.toLocaleLowerCase().includes(normalizedCity),
      );
      if (matches.length === 0) {
        sendJson(response, 404, {
          error: {
            code: "CITY_NOT_FOUND",
            message: `No city or location matched "${city}"`,
          },
        });
        return;
      }

      sendJson(response, 200, {
        matches: matches.map((location) => ({
          name: location.name,
          country: location.country ?? "",
          latitude: location.latitude,
          longitude: location.longitude,
        })),
      });
      return;
    }

    const forecastRequest = new URL("/v1/forecast", providers.forecastUrl);
    forecastRequest.searchParams.set("latitude", String(exactMatch.latitude));
    forecastRequest.searchParams.set("longitude", String(exactMatch.longitude));
    forecastRequest.searchParams.set(
      "daily",
      [
        "temperature_2m_max",
        "precipitation_probability_max",
        "snowfall_sum",
        "wind_speed_10m_max",
        "weather_code",
      ].join(","),
    );
    forecastRequest.searchParams.set("forecast_days", "7");
    forecastRequest.searchParams.set(
      "timezone",
      exactMatch.timezone ?? "auto",
    );
    const forecast = await getProviderJson<unknown>(forecastRequest);
    if (!isDailyForecast(forecast)) {
      throw new ProviderError(
        "Open-Meteo did not return all required fields for seven forecast days",
      );
    }

    const days = forecast.daily.time.map((date, index) => ({
      date,
      activities: assessActivities(
        forecast.daily.temperature_2m_max[index],
        forecast.daily.precipitation_probability_max[index],
        forecast.daily.snowfall_sum[index],
        forecast.daily.wind_speed_10m_max[index],
        forecast.daily.weather_code[index],
      ),
    }));

    sendJson(response, 200, {
      location: {
        name: exactMatch.name,
        country: exactMatch.country ?? "",
        timezone: exactMatch.timezone ?? "auto",
      },
      days,
    });
  } catch (error) {
    if (error instanceof ProviderError) {
      console.error(error.message);
      sendJson(response, 503, {
        error: {
          code: "WEATHER_PROVIDER_UNAVAILABLE",
          message: "Weather data is temporarily unavailable",
        },
      });
      return;
    }

    console.error("Unexpected activity ranking API error", error);
    sendJson(response, 500, {
      error: {
        code: "INTERNAL_ERROR",
        message: "The activity ranking request could not be completed",
      },
    });
  }
}

export async function startApiServer(
  port: number,
  providers: ProviderUrls,
): Promise<Server> {
  const server = createServer((request, response) => {
    void handleRequest(request, response, providers);
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", rejectListen);
      console.log(`Activity ranking API listening on http://127.0.0.1:${port}`);
      resolveListen();
    });
  });

  return server;
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  startApiServer(Number(process.env.PORT ?? 3000), {
    geocodingUrl:
      process.env.OPEN_METEO_GEOCODING_URL ??
      "https://geocoding-api.open-meteo.com",
    forecastUrl:
      process.env.OPEN_METEO_FORECAST_URL ?? "https://api.open-meteo.com",
  }).catch((error) => {
    console.error("Could not start activity ranking API", error);
    process.exitCode = 1;
  });
}
