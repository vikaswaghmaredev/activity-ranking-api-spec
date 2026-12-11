import {
  Given,
  setWorldConstructor,
  Then,
  When,
  World,
} from "@cucumber/cucumber";
import { expect } from "@playwright/test";

type ActivityAssessment = {
  activity: string;
  suitability: number;
  rank: number;
  reasoning: string;
};

type ForecastDay = {
  date: string;
  activities: ActivityAssessment[];
};

type CityMatch = {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
};

type ApiResponse = {
  location?: {
    name: string;
  };
  days?: ForecastDay[];
  matches?: CityMatch[];
  error?: {
    code: string;
    message: string;
  };
};

const supportedActivities = [
  "Skiing",
  "Surfing",
  "Outdoor Sightseeing",
  "Indoor Sightseeing",
];

class ActivityRankingWorld extends World {
  readonly apiUrl =
    process.env.ACTIVITY_API_URL ?? "http://127.0.0.1:3001";
  responseStatus: number | undefined;
  responseBody: ApiResponse | undefined;
}

setWorldConstructor(ActivityRankingWorld);

function bodyFor(world: ActivityRankingWorld): ApiResponse {
  if (!world.responseBody) {
    throw new Error("The API response body has not been captured");
  }
  return world.responseBody;
}

function forecastDays(world: ActivityRankingWorld): ForecastDay[] {
  const days = bodyFor(world).days;
  if (!days) {
    throw new Error("The API response did not contain forecast days");
  }
  return days;
}

async function get(world: ActivityRankingWorld, path: string): Promise<void> {
  const response = await fetch(new URL(path, world.apiUrl));
  world.responseStatus = response.status;
  world.responseBody = (await response.json()) as ApiResponse;
}

Given("the API is available", async function (this: ActivityRankingWorld) {
  const response = await fetch(new URL("/health", this.apiUrl));
  expect(response.status).toBe(200);
});

When(
  "I request activity rankings for {string}",
  async function (this: ActivityRankingWorld, city: string) {
    const url = new URL("/api/activity-rankings", this.apiUrl);
    url.searchParams.set("city", city);
    await get(this, `${url.pathname}${url.search}`);
  },
);

When(
  "I request activity rankings without a city",
  async function (this: ActivityRankingWorld) {
    await get(this, "/api/activity-rankings");
  },
);

When(
  "I request activity rankings for a blank city",
  async function (this: ActivityRankingWorld) {
    const url = new URL("/api/activity-rankings", this.apiUrl);
    url.searchParams.set("city", "   ");
    await get(this, `${url.pathname}${url.search}`);
  },
);

When(
  "I request activity rankings for an unknown city",
  async function (this: ActivityRankingWorld) {
    const url = new URL("/api/activity-rankings", this.apiUrl);
    url.searchParams.set("city", "NoSuchPlace-ActivityRankingSpec");
    await get(this, `${url.pathname}${url.search}`);
  },
);

Then(
  "the response identifies London",
  function (this: ActivityRankingWorld) {
    expect(this.responseStatus).toBe(200);
    expect(bodyFor(this).location?.name).toBe("London");
  },
);

Then(
  "the response contains seven consecutive forecast dates",
  function (this: ActivityRankingWorld) {
    const days = forecastDays(this);
    expect(days).toHaveLength(7);
    const dates = days.map(({ date }) => date);
    for (const date of dates) {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    const dateNumbers = dates.map((date) =>
      Date.parse(`${date}T00:00:00Z`),
    );
    for (let index = 1; index < dateNumbers.length; index += 1) {
      expect(dateNumbers[index] - dateNumbers[index - 1]).toBe(86_400_000);
    }
  },
);

Then(
  "each date contains all four supported activities",
  function (this: ActivityRankingWorld) {
    for (const day of forecastDays(this)) {
      expect(day.activities.map(({ activity }) => activity).sort()).toEqual(
        [...supportedActivities].sort(),
      );
    }
  },
);

Then(
  "every activity has a suitability score and reasoning",
  function (this: ActivityRankingWorld) {
    for (const day of forecastDays(this)) {
      for (const activity of day.activities) {
        expect(activity.suitability).toEqual(expect.any(Number));
        expect(activity.suitability).toBeGreaterThanOrEqual(0);
        expect(activity.suitability).toBeLessThanOrEqual(100);
        expect(activity.reasoning.trim().length).toBeGreaterThan(0);
      }
    }
  },
);

Then(
  "each day's activities are ranked from most to least suitable",
  function (this: ActivityRankingWorld) {
    for (const day of forecastDays(this)) {
      expect(day.activities.map(({ rank }) => rank)).toEqual([1, 2, 3, 4]);
      for (let index = 1; index < day.activities.length; index += 1) {
        expect(day.activities[index - 1].suitability).toBeGreaterThanOrEqual(
          day.activities[index].suitability,
        );
      }
    }
  },
);

Then(
  "the response contains possible locations matching {string}",
  function (this: ActivityRankingWorld, partialName: string) {
    expect(this.responseStatus).toBe(200);
    const matches = bodyFor(this).matches;
    expect(matches?.length).toBeGreaterThan(0);
    for (const match of matches ?? []) {
      expect(match.name.toLowerCase()).toContain(partialName.toLowerCase());
      expect(match.country).toEqual(expect.any(String));
      expect(match.latitude).toEqual(expect.any(Number));
      expect(match.longitude).toEqual(expect.any(Number));
    }
  },
);

Then(
  "the response is a bad request explaining that city is required",
  function (this: ActivityRankingWorld) {
    expect(this.responseStatus).toBe(400);
    expect(bodyFor(this).error?.code).toBe("CITY_REQUIRED");
    expect(bodyFor(this).error?.message).toMatch(/city/i);
  },
);

Then(
  "the response says that no matching city was found",
  function (this: ActivityRankingWorld) {
    expect(this.responseStatus).toBe(404);
    expect(bodyFor(this).error?.code).toBe("CITY_NOT_FOUND");
    expect(bodyFor(this).error?.message).toMatch(/city|location|match/i);
  },
);
