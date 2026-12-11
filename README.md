# Activity Ranking API

A small API implementation and its spec-first acceptance suite for city-based
seven-day activity rankings. The existing workspace application and tests are
not part of this project.

## Run locally

Requirements: Node.js 22.18 or newer.

Run both the Playwright API checks and executable Gherkin scenarios with a
deterministic Open-Meteo stub. Each runner starts a test API on
`http://127.0.0.1:3001` and the stub on port 4010:

```sh
npm ci
npm test
```

The stub is used only by the test run; no live weather requests are made. To
run the API against the real Open-Meteo services, run:

```sh
npm start
```

The server listens at `http://127.0.0.1:3000`. To use different Open-Meteo
service origins, set `OPEN_METEO_GEOCODING_URL` and
`OPEN_METEO_FORECAST_URL` before starting it. The API tests can target another
running service with `ACTIVITY_API_URL`; when set, Playwright does not start
the local API or stub.

## API contract

`GET /api/activity-rankings?city=<name>`

- An exact city name returns a seven-day forecast.
- A partial name returns location matches.
- Missing and whitespace-only names return `400 CITY_REQUIRED`.
- Unknown names return `404 CITY_NOT_FOUND`.
- If Open-Meteo is unavailable or returns unusable forecast data, the API
  returns `503 WEATHER_PROVIDER_UNAVAILABLE`.

Forecast response shape:

```json
{
  "location": {
    "name": "London",
    "country": "United Kingdom",
    "timezone": "Europe/London"
  },
  "days": [
    {
      "date": "2026-12-11",
      "activities": [
        {
          "activity": "Outdoor Sightseeing",
          "suitability": 85,
          "rank": 1,
          "reasoning": "Clear skies and 12°C"
        }
      ]
    }
  ]
}
```

Each forecast date contains `Skiing`, `Surfing`, `Outdoor Sightseeing`, and
`Indoor Sightseeing`. Suitability is a 0–100 score, rank 1 is most suitable,
and items are returned in rank order. Scores use simple, documented
weather-based heuristics in `server.mts`; they are not a meteorological
recommendation. Open-Meteo's standard forecast does not provide wave height, so
surf suitability uses wind speed as a rough proxy and says so in the reasoning.

Partial matches are returned as
`{"matches":[{"name":"...","country":"...","latitude":0,"longitude":0}]}`.

## Test approach

The Gherkin criteria are in `features/activity-ranking.feature`, with Cucumber
step definitions in `features/step-definitions/activity-ranking.steps.mts`.
`npm test` executes these scenarios and the additional Playwright API checks
in `tests/activity-ranking-api.spec.ts`. The test stub provides fixed city and
weather responses so the suite is repeatable and independent of upstream
availability. The tests verify the public API response, not exact
weather-to-score thresholds.
