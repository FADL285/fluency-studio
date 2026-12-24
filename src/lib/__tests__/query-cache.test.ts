import { dehydrate, hydrate, onlineManager, QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { errorMessage, fetchJson, HttpError } from "@/lib/query/fetch-json";
import { confirmedAccount } from "@/lib/query/account";
import { queryKeys } from "@/lib/query/keys";
import {
  invalidateStudyData,
  isUnauthorized,
  makeQueryClient,
  shouldPersistQuery,
} from "@/lib/query/query-provider";
import {
  fetchMe,
  isAnsweredHere,
  keepLastGoodPlan,
  meQueryOptions,
  type MeResponse,
} from "@/lib/query/study-queries";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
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

it("fails a 2xx response whose body is not JSON, so cached data is kept", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{broken", { status: 200 })));
  await expect(fetchJson("/api/me", { fallbackMessage: "Could not load." })).rejects.toMatchObject({
    message: "Could not load.",
    status: 0,
  });
});

it("passes a caller abort through unchanged", async () => {
  const controller = new AbortController();
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }),
    ),
  );
  const pending = fetchJson("/api/me", { signal: controller.signal, fallbackMessage: "x" });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
});

it("passes a caller abort during a non-2xx body read through unchanged", async () => {
  const controller = new AbortController();
  const response = new Response("{}", { status: 500 });
  vi.spyOn(response, "json").mockImplementation(() => {
    controller.abort();
    return Promise.reject(new DOMException("aborted", "AbortError"));
  });
  vi.stubGlobal("fetch", vi.fn(async () => response));
  await expect(
    fetchJson("/api/me", { signal: controller.signal, fallbackMessage: "x" }),
  ).rejects.toMatchObject({ name: "AbortError" });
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

    // A failing plan still returns the profile, with the plan error beside it.
    const summary = await import("@/lib/daily-plan/summary");
    const spy = vi.spyOn(summary, "buildDailyPlan").mockRejectedValueOnce(new Error("db down"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const degraded = (await (await GET(new Request("http://localhost/api/me"))).json()) as {
      profile: { userId: string } | null;
      dailyPlan: unknown;
      dailyPlanError?: string;
    };
    expect(degraded.profile?.userId).toBeTruthy();
    expect(degraded.dailyPlan).toBeNull();
    expect(degraded.dailyPlanError).toBeTruthy();
    spy.mockRestore();
    errSpy.mockRestore();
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

it("keeps saving the last good data after a background refresh fails offline", async () => {
  const client = makeQueryClient();
  const key = queryKeys.grammar({});
  await client.prefetchQuery({ queryKey: key, queryFn: () => [{ id: "g1" }] });
  await client
    .fetchQuery({ queryKey: key, queryFn: () => Promise.reject(new HttpError("offline", 0)), retry: false, staleTime: 0 })
    .catch(() => undefined);
  const query = client.getQueryCache().find({ queryKey: key })!;
  expect(query.state.status).toBe("error");
  expect(shouldPersistQuery(query)).toBe(true);
});

it("keeps a 401 a 401 when its error body cannot be read", async () => {
  const response = new Response("{}", { status: 401 });
  vi.spyOn(response, "json").mockRejectedValue(new TypeError("body stream broke"));
  vi.stubGlobal("fetch", vi.fn(async () => response));
  await expect(fetchJson("/api/vocab", { fallbackMessage: "x" })).rejects.toMatchObject({ status: 401 });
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

it("keeps the last good plan when only the plan fails on refresh", () => {
  const good = { profile: { userId: "u1" }, dailyPlan: { dueCardsCount: 4 } } as unknown as MeResponse;
  const failed = { profile: { userId: "u1" }, dailyPlan: null, dailyPlanError: "boom" } as unknown as MeResponse;
  expect(keepLastGoodPlan(good, failed)).toMatchObject({ dailyPlan: { dueCardsCount: 4 }, dailyPlanError: "boom" });
  // No earlier plan: the failure stays visible.
  expect(keepLastGoodPlan(undefined, failed).dailyPlan).toBeNull();
  // A real new plan always wins.
  const fresh = { profile: null, dailyPlan: { dueCardsCount: 1 } } as unknown as MeResponse;
  expect(keepLastGoodPlan(good, fresh)).toBe(fresh);
});

it("never mixes one account's plan into another account's profile", () => {
  const a = { profile: { userId: "a" }, dailyPlan: { dueCardsCount: 4 } } as unknown as MeResponse;
  const bFailed = { profile: { userId: "b" }, dailyPlan: null, dailyPlanError: "boom" } as unknown as MeResponse;
  expect(keepLastGoodPlan(a, bFailed).dailyPlan).toBeNull();
  const aFailed = { profile: { userId: "a" }, dailyPlan: null, dailyPlanError: "boom" } as unknown as MeResponse;
  expect(keepLastGoodPlan(a, aFailed).dailyPlan).toMatchObject({ dueCardsCount: 4 });
});

it("treats only HTTP 401 as signed out", () => {
  expect(isUnauthorized(new HttpError("x", 401))).toBe(true);
  expect(isUnauthorized(new HttpError("x", 403))).toBe(false);
  expect(isUnauthorized(new HttpError("x", 0))).toBe(false);
  expect(isUnauthorized(new Error("x"))).toBe(false);
});

it("fails a first load with no cache instead of pausing while offline", async () => {
  const client = makeQueryClient();
  onlineManager.setOnline(false);
  try {
    // Network errors are retried; while offline a paused retry would never settle.
    const result = client.fetchQuery({
      queryKey: ["vocab", "offline"],
      queryFn: () => Promise.reject(new HttpError("Network error.", 0)),
      retryDelay: 0,
    });
    await expect(result).rejects.toMatchObject({ status: 0 });
  } finally {
    onlineManager.setOnline(true);
  }
});

it("announces an account only after a successful /api/me answer in this tab", () => {
  const base = { shellUserId: "a", fetchedUserId: "a", isSuccess: true, isAnsweredHere: true, isPlaceholderData: false };
  expect(confirmedAccount(base)).toBe("a");
  // Cached A profile kept after this tab's request failed: not proof A is signed in.
  expect(confirmedAccount({ ...base, isSuccess: false })).toBeNull();
  // Restored from the device, no answer yet in this tab.
  expect(confirmedAccount({ ...base, isAnsweredHere: false })).toBeNull();
  // Server answered for another account.
  expect(confirmedAccount({ ...base, fetchedUserId: "b" })).toBeNull();
});

it("asks the server again for a just-saved profile restored from the device", async () => {
  const fetchMock = stubFetch(200, { profile: { userId: "a" }, dailyPlan: null });
  const earlier = makeQueryClient();
  await earlier.fetchQuery(meQueryOptions(earlier));

  const client = makeQueryClient();
  hydrate(client, JSON.parse(JSON.stringify(dehydrate(earlier))));
  const me = () => client.getQueryData(meQueryOptions(client).queryKey);
  expect(me()?.profile?.userId).toBe("a");
  expect(isAnsweredHere(client, me())).toBe(false);

  const observer = new QueryObserver(client, meQueryOptions(client));
  const stop = observer.subscribe(() => {});
  await vi.waitFor(() => expect(isAnsweredHere(client, me())).toBe(true));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  stop();

  // A page that mounts later reuses that answer.
  new QueryObserver(client, meQueryOptions(client)).subscribe(() => {})();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
