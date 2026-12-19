import { afterEach, expect, it, vi } from "vitest";
import { errorMessage, fetchJson, HttpError } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import {
  invalidateStudyData,
  makeQueryClient,
  shouldPersistQuery,
} from "@/lib/query/query-provider";
import { fetchMe } from "@/lib/query/study-queries";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(async (..._args: unknown[]) =>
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

it("reads profile and daily plan from one /api/me response", async () => {
  const fetchMock = stubFetch(200, {
    profile: { userId: "u1", name: "Mona" },
    dailyPlan: { dueCardsCount: 3, totalCardsCount: 10 },
  });
  expect(await fetchMe()).toMatchObject({
    profile: { userId: "u1" },
    dailyPlan: { dueCardsCount: 3 },
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith("/api/me", expect.anything());
});

it("serves the shell's profile and plan from the demo store in one request", async () => {
  vi.stubEnv("DATABASE_URL", "");
  try {
    const { GET } = await import("@/app/api/me/route");
    const response = await GET(new Request("http://localhost/api/me"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { profile: { userId: string }; dailyPlan: { dueCardsCount: number } };
    expect(body.profile.userId).toBeTruthy();
    expect(typeof body.dailyPlan.dueCardsCount).toBe("number");
  } finally {
    vi.unstubAllEnvs();
  }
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
  await client.prefetchQuery({ queryKey: queryKeys.me(), queryFn: () => ({ profile: null, dailyPlan: null }) });
  await client.prefetchQuery({ queryKey: ["media"], queryFn: () => [] });
  await client.prefetchQuery({
    queryKey: queryKeys.vocab({}),
    queryFn: () => Promise.reject(new HttpError("Down", 500)),
    retry: false,
  });

  const cache = client.getQueryCache();
  expect(shouldPersistQuery(cache.find({ queryKey: queryKeys.me() })!)).toBe(true);
  expect(shouldPersistQuery(cache.find({ queryKey: ["media"] })!)).toBe(false);
  expect(shouldPersistQuery(cache.find({ queryKey: queryKeys.vocab({}) })!)).toBe(false);
});

it("marks the shell data, vocabulary and grammar stale after a study write, and nothing else", async () => {
  const client = makeQueryClient();
  for (const key of [
    queryKeys.me(),
    queryKeys.vocab({ cefr: "B1" }),
    queryKeys.grammar({}),
    ["media"],
  ]) {
    await client.prefetchQuery({ queryKey: key, queryFn: () => ({ ok: true }) });
  }

  await invalidateStudyData(client);

  const cache = client.getQueryCache();
  expect(cache.find({ queryKey: ["media"] })?.state.isInvalidated).toBe(false);
  expect(cache.find({ queryKey: queryKeys.me() })?.state.isInvalidated).toBe(true);
  expect(cache.find({ queryKey: queryKeys.vocab({ cefr: "B1" }) })?.state.isInvalidated).toBe(true);
  expect(cache.find({ queryKey: queryKeys.grammar({}) })?.state.isInvalidated).toBe(true);
});
