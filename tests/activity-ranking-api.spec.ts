import { expect, test } from "@playwright/test";

const supportedActivities = [
  "Skiing",
  "Surfing",
  "Outdoor Sightseeing",
  "Indoor Sightseeing",
];

type Activity = {
  activity: string;
  suitability: number;
  rank: number;
  reasoning: string;
};

type ForecastDay = {
  date: string;
  activities: Activity[];
};

type ErrorResponse = {
  error: {
    code: string;
    message: string;
  };
};

test.describe("Activity ranking API", () => {
  test("returns seven daily assessments for an exact city", async ({ request }) => {
    const response = await request.get("/api/activity-rankings", {
      params: { city: "London" },
    });

    expect(response.status()).toBe(200);
    const body = await response.json();

    expect(body.location.name).toBe("London");
    expect(body.location.country).toEqual(expect.any(String));
    expect(body.location.timezone).toEqual(expect.any(String));
    expect(Array.isArray(body.days)).toBe(true);
    expect(body.days).toHaveLength(7);

    const days = body.days as ForecastDay[];
    const dates = days.map((day) => day.date);
    for (const date of dates) {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    const dateNumbers = dates.map((date) => Date.parse(`${date}T00:00:00Z`));
    for (let index = 1; index < dateNumbers.length; index += 1) {
      expect(dateNumbers[index] - dateNumbers[index - 1]).toBe(86_400_000);
    }

    for (const day of days) {
      expect(day.activities).toHaveLength(supportedActivities.length);
      expect(day.activities.map(({ activity }) => activity).sort()).toEqual(
        [...supportedActivities].sort(),
      );

      for (const activity of day.activities) {
        expect(activity.suitability).toEqual(expect.any(Number));
        expect(activity.suitability).toBeGreaterThanOrEqual(0);
        expect(activity.suitability).toBeLessThanOrEqual(100);
        expect(activity.rank).toEqual(expect.any(Number));
        expect(activity.reasoning).toEqual(expect.any(String));
        expect(activity.reasoning.trim().length).toBeGreaterThan(0);
      }
    }
  });

  test("orders each day's activities from most to least suitable", async ({
    request,
  }) => {
    const response = await request.get("/api/activity-rankings", {
      params: { city: "London" },
    });
    expect(response.status()).toBe(200);

    const body = await response.json();
    for (const day of body.days as ForecastDay[]) {
      expect(day.activities.map(({ rank }) => rank)).toEqual([1, 2, 3, 4]);
      for (let index = 1; index < day.activities.length; index += 1) {
        expect(day.activities[index - 1].suitability).toBeGreaterThanOrEqual(
          day.activities[index].suitability,
        );
      }
    }
  });

  test("returns possible matches for a partial city name", async ({ request }) => {
    const response = await request.get("/api/activity-rankings", {
      params: { city: "Lon" },
    });

    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(Array.isArray(body.matches)).toBe(true);
    expect(body.matches.length).toBeGreaterThan(0);

    for (const match of body.matches) {
      expect(match.name.toLowerCase()).toContain("lon");
      expect(match.country).toEqual(expect.any(String));
      expect(match.latitude).toEqual(expect.any(Number));
      expect(match.longitude).toEqual(expect.any(Number));
    }
  });

  test("rejects a missing city with a clear validation error", async ({
    request,
  }) => {
    const response = await request.get("/api/activity-rankings");

    expect(response.status()).toBe(400);
    const body = (await response.json()) as ErrorResponse;
    expect(body.error.code).toBe("CITY_REQUIRED");
    expect(body.error.message).toMatch(/city/i);
  });

  test("rejects a blank city with a clear validation error", async ({
    request,
  }) => {
    const response = await request.get("/api/activity-rankings", {
      params: { city: "   " },
    });

    expect(response.status()).toBe(400);
    const body = (await response.json()) as ErrorResponse;
    expect(body.error.code).toBe("CITY_REQUIRED");
    expect(body.error.message).toMatch(/city/i);
  });

  test("returns a not-found error for an unknown city", async ({ request }) => {
    const response = await request.get("/api/activity-rankings", {
      params: { city: "NoSuchPlace-ActivityRankingSpec" },
    });

    expect(response.status()).toBe(404);
    const body = (await response.json()) as ErrorResponse;
    expect(body.error.code).toBe("CITY_NOT_FOUND");
    expect(body.error.message).toMatch(/city|location|match/i);
  });
});
