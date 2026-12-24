import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { ACCOUNT_CACHE_NAME, ACCOUNT_KEY, pageCacheName } from "@/lib/offline/page-cache";

const SOURCE = readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");
const ORIGIN = "https://x.test";

function pageOf(account: string): string {
  return `<html><meta name="offline-account" content="${encodeURIComponent(account)}"/></html>`;
}

/** Runs the real public/sw.js with Ali marked and /media saved, and opens pages through it. */
function worker(network: (store: Map<string, Map<string, string>>) => Promise<Response>) {
  const store = new Map([
    [ACCOUNT_CACHE_NAME, new Map([[ACCOUNT_KEY, "v1:ali"]])],
    [pageCacheName("v1:ali"), new Map([[`${ORIGIN}/media`, "ali's saved page"]])],
  ]);
  const caches = {
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
    open: async (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const entries = store.get(name)!;
      return {
        keys: async () => [...entries.keys()],
        match: async (key: string) =>
          entries.has(key) ? new Response(entries.get(key)) : undefined,
        put: async (key: string, response: Response) => {
          entries.set(key, await response.text());
        },
      };
    },
  };
  type Listener = (event: unknown) => void;
  const listeners = new Map<string, Listener>();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    clients: { claim: () => undefined },
  };
  new Function("self", "caches", "fetch", SOURCE)(self, caches, () => network(store));

  async function open(pathname: string): Promise<Response> {
    let answer: Promise<Response> | undefined;
    const background: Promise<unknown>[] = [];
    listeners.get("fetch")!({
      request: { method: "GET", mode: "navigate", url: ORIGIN + pathname },
      respondWith: (response: Promise<Response>) => (answer = response),
      waitUntil: (work: Promise<unknown>) => background.push(work),
    });
    const response = await answer!;
    await Promise.all(background);
    return response;
  }
  async function activate(): Promise<void> {
    let work: Promise<unknown> | undefined;
    listeners.get("activate")!({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  }
  return {
    open,
    activate,
    addCache: (name: string) => store.set(name, new Map()),
    caches: () => [...store.keys()],
    saved: () => store.get(pageCacheName("v1:ali"))!,
  };
}

/** A page from the server; `type: "basic"` is what the browser gives same-origin answers. */
function served(account: string): Response {
  const response = new Response(pageOf(account), { headers: { "Content-Type": "text/html" } });
  Object.defineProperty(response, "type", { value: "basic" });
  return response;
}

it("saves the marked account's page", async () => {
  const sw = worker(async () => served("v1:ali"));
  await sw.open("/vault");
  expect(sw.saved().get(`${ORIGIN}/vault`)).toBe(pageOf("v1:ali"));
});

it("ends the marked account's offline access when a page names another account", async () => {
  let online = true;
  const sw = worker(async () => {
    if (online) return served("v1:mona");
    throw new TypeError("offline");
  });
  await sw.open("/media");
  expect(sw.caches()).toEqual([]);
  online = false;
  await expect(sw.open("/media")).rejects.toThrow("offline");
});

it("drops pages saved by a version that didn't check whose they were", async () => {
  const sw = worker(async () => served("v1:ali"));
  const old = "fluency-studio-pages:v1%3Aali";
  sw.addCache(old);
  await sw.activate();
  expect(sw.caches()).toEqual([ACCOUNT_CACHE_NAME, pageCacheName("v1:ali")]);
});

it("serves the saved page when the network fails", async () => {
  const sw = worker(() => Promise.reject(new TypeError("offline")));
  expect(await (await sw.open("/media")).text()).toBe("ali's saved page");
});

it.each(["v1:mona", null])(
  "doesn't serve the saved page if the marked account became %s meanwhile",
  async (next) => {
    const sw = worker((store) => {
      if (next) store.get(ACCOUNT_CACHE_NAME)!.set(ACCOUNT_KEY, next);
      else store.delete(ACCOUNT_CACHE_NAME);
      return Promise.reject(new TypeError("offline"));
    });
    await expect(sw.open("/media")).rejects.toThrow("offline");
  },
);

it("shows the offline notice for a home page with no saved copy", async () => {
  const sw = worker(() => Promise.reject(new TypeError("offline")));
  expect((await sw.open("/")).status).toBe(503);
});
