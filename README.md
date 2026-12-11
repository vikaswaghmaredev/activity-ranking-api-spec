# Activity Ranking API: spec-first tests

This folder contains a black-box API acceptance suite for the City-Based Weather
Forecast Integration ticket. It is intentionally separate from the existing
application and Playwright tests. The Gherkin scenarios are in
`features/activity-ranking.feature`; runnable API tests are in
`tests/activity-ranking-api.spec.ts`.

## Run

Start the API under test, then from this folder run:

```sh
npm install
npm test
```

By default, the suite calls `http://127.0.0.1:3000`. To use another deployment,
set `ACTIVITY_API_URL`, for example:

```powershell
$env:ACTIVITY_API_URL = "http://localhost:8080"
npm test
```

`npm run test:list` verifies test discovery without needing a running API. The
tests are expected to fail until an implementation is available.

## API contract assumed by these tests

### Request

`GET /api/activity-rankings?city=<name>`

- A complete city or town name returns a forecast.
- A partial name returns possible location matches instead of a forecast.
- Missing and whitespace-only `city` values are invalid.
- Matching is case-insensitive substring matching for the partial-name case.

### Successful forecast response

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

The sample shows one activity for brevity; each of the seven consecutive
forecast dates must contain exactly these four activities: `Skiing`, `Surfing`,
`Outdoor Sightseeing`, and `Indoor Sightseeing`. Suitability is a numeric score
from 0 to 100. Rank is 1 through 4, with 1 being most suitable; records are
returned in rank order and scores must not increase down the list. Every
assessment has non-empty reasoning. The suite deliberately does not prescribe
the weather-to-score formula or compare forecast dates to the test machine's
clock.

### Partial match response

`200 OK` with a non-empty `matches` array. Every item has `name`, `country`,
`latitude`, and `longitude`. Returned names contain the supplied partial query,
case-insensitively.

### Errors

- Missing or blank city: `400 Bad Request`,
  `{"error":{"code":"CITY_REQUIRED","message":"..."}}`
- No matching city: `404 Not Found`,
  `{"error":{"code":"CITY_NOT_FOUND","message":"..."}}`

Error messages must explain the failure in user-readable terms; tests assert
the code and broad message meaning rather than exact copy.

## Open-Meteo dependency and determinism

The tests exercise only the public API and do not call Open-Meteo directly.
The API implementation is expected to use Open-Meteo geocoding to resolve a
city and its forecast endpoint for seven days of weather data. For stable CI
and repeatable results, run the API with its Open-Meteo client pointed at a
local HTTP stub (or inject a deterministic weather-provider adapter) rather
than depending on the live service. The stub should return fixed geocoding and
seven-day forecast fixtures for `London`, partial query `Lon`, and the unknown
city case. This keeps the acceptance checks independent of upstream outages,
rate limits, and changing weather while still testing the real API boundary.

These are specification tests, not an Open-Meteo adapter test: they assert the
observable API contract and intentionally avoid asserting undocumented scoring
thresholds.
