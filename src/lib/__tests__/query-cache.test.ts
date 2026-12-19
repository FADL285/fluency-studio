import { afterEach, expect, it, vi } from "vitest";
import { errorMessage, fetchJson, HttpError } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import {
  invalidateStudyData,
  makeQueryClient,
  shouldPersistQuery,
} from "@/lib/query/query-provider";
import { fetchDailyPlan, fetchProfile } from "@/lib/query/study-queries";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

it("throws the server's error message with its status", async () => {
  stubFetch(401, { error: "Unauthorized" });
  const error = await fetchJson("/api/profile", { fallbackMessage: "fallback" }).catch(
    (err: unknown) => err,
  );
  expect(error).toBeInstanceOf(HttpError);
  expect((error as HttpError).status).toBe(401);
  expect(errorMessage(error, "x")).toBe("Unauthorized");
});

it("uses the fallback message when the server sends no error text", async () => {
  stubFetch(500, null);
  await expect(fetchJson("/api/x", { fallbackMessage: "Could not load." })).rejects.toMatchObject({
    message: "Could not load.",
    status: 500,
  });
});

it("unwraps the profile and daily plan payload shapes", async () => {
  stubFetch(200, { profile: { userId: "u1", name: "Mona" }, apiKeys: [] });
  expect(await fetchProfile()).toMatchObject({ userId: "u1" });

  stubFetch(200, { dueCardsCount: 3, totalCardsCount: 10 });
  expect(await fetchDailyPlan()).toMatchObject({ dueCardsCount: 3 });

  stubFetch(200, { summary: { dueCardsCount: 0, totalCardsCount: 0 } });
  expect(await fetchDailyPlan()).toMatchObject({ dueCardsCount: 0 });
});

it("does not retry client errors but retries server and network errors", () => {
  const retry = makeQueryClient().getDefaultOptions().queries?.retry;
  expect(typeof retry).toBe("function");
  const shouldRetry = retry as (count: number, error: unknown) => boolean;
  expect(shouldRetry(0, new HttpError("Unauthorized", 401))).toBe(false);
  expect(shouldRetry(0, new HttpError("Down", 503))).toBe(true);
  expect(shouldRetry(0, new HttpError("Offline", 0))).toBe(true);
  expect(shouldRetry(2, new HttpError("Down", 503))).toBe(false);
});

it("persists only successful study queries", async () => {
  const client = makeQueryClient();
  await client.prefetchQuery({ queryKey: queryKeys.dailyPlan(), queryFn: () => ({ dueCardsCount: 1 }) });
  await client.prefetchQuery({ queryKey: ["media"], queryFn: () => [] });
  await client.prefetchQuery({
    queryKey: queryKeys.vocab({}),
    queryFn: () => Promise.reject(new HttpError("Down", 500)),
    retry: false,
  });

  const cache = client.getQueryCache();
  expect(shouldPersistQuery(cache.find({ queryKey: queryKeys.dailyPlan() })!)).toBe(true);
  expect(shouldPersistQuery(cache.find({ queryKey: ["media"] })!)).toBe(false);
  expect(shouldPersistQuery(cache.find({ queryKey: queryKeys.vocab({}) })!)).toBe(false);
});

it("marks plan, vocabulary and grammar stale after a study write, and leaves the profile", async () => {
  const client = makeQueryClient();
  for (const key of [
    queryKeys.profile(),
    queryKeys.dailyPlan(),
    queryKeys.vocab({ cefr: "B1" }),
    queryKeys.grammar({}),
  ]) {
    await client.prefetchQuery({ queryKey: key, queryFn: () => ({ ok: true }) });
  }

  await invalidateStudyData(client);

  const cache = client.getQueryCache();
  expect(cache.find({ queryKey: queryKeys.profile() })?.isStale()).toBe(false);
  expect(cache.find({ queryKey: queryKeys.dailyPlan() })?.state.isInvalidated).toBe(true);
  expect(cache.find({ queryKey: queryKeys.vocab({ cefr: "B1" }) })?.state.isInvalidated).toBe(true);
  expect(cache.find({ queryKey: queryKeys.grammar({}) })?.state.isInvalidated).toBe(true);
});
