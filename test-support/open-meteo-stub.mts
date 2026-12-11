import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const cities = [
  {
    name: "London",
    country: "United Kingdom",
    latitude: 51.5072,
    longitude: -0.1276,
    timezone: "Europe/London",
  },
  {
    name: "Long Beach",
    country: "United States",
    latitude: 33.7701,
    longitude: -118.1937,
    timezone: "America/Los_Angeles",
  },
];

const dates = Array.from({ length: 7 }, (_, index) => {
  const date = new Date(Date.UTC(2026, 11, 11 + index));
  return date.toISOString().slice(0, 10);
});

export async function startOpenMeteoStub(port: number) {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    response.setHeader("content-type", "application/json");

    if (request.method === "GET" && url.pathname === "/health") {
      response.writeHead(200).end(JSON.stringify({ status: "ok" }));
      return;
    }

    if (request.method === "GET" && url.pathname === "/v1/search") {
      const query = url.searchParams.get("name")?.toLocaleLowerCase() ?? "";
      const results = cities.filter((city) =>
        city.name.toLocaleLowerCase().includes(query),
      );
      response.writeHead(200).end(JSON.stringify({ results }));
      return;
    }

    if (request.method === "GET" && url.pathname === "/v1/forecast") {
      response.writeHead(200).end(
        JSON.stringify({
          daily: {
            time: dates,
            temperature_2m_max: [12, 13, 9, 7, 10, 14, 16],
            precipitation_probability_max: [10, 5, 50, 80, 40, 0, 5],
            snowfall_sum: [0, 0, 2, 8, 3, 0, 0],
            wind_speed_10m_max: [15, 20, 12, 25, 30, 18, 8],
            weather_code: [0, 1, 61, 73, 71, 2, 0],
          },
        }),
      );
      return;
    }

    response.writeHead(404).end(
      JSON.stringify({ error: { message: "Stub route not found" } }),
    );
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", rejectListen);
      resolveListen();
    });
  });

  return server;
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  startOpenMeteoStub(Number(process.env.PORT ?? 4010))
    .then(() => {
      console.log(
        `Open-Meteo test stub listening on http://127.0.0.1:${process.env.PORT ?? 4010}`,
      );
    })
    .catch((error) => {
      console.error("Could not start Open-Meteo test stub", error);
      process.exitCode = 1;
    });
}
