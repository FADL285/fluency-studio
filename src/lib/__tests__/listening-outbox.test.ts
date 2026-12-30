import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendListening, sendUnsavedListening } from "@/lib/media/listening-outbox";

const fetchMock = vi.fn();
const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
const row = (over: object = {}) => ({
  id: "row-1", mediaId: "podcast", durationSec: 60, startedAt: Date.now() - 60_000, ...over,
});

/** Like the browser's: its saved entries are its own keys. */
const emptyStorage = (): Record<string, string> =>
  Object.create({
    getItem(this: Record<string, string>, key: string) {
      return this[key] ?? null;
    },
    setItem(this: Record<string, string>, key: string, value: string) {
      this[key] = value;
    },
    removeItem(this: Record<string, string>, key: string) {
      delete this[key];
    },
  });

beforeEach(() => {
  vi.stubGlobal("localStorage", emptyStorage());
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("listening time that couldn't be saved", () => {
  it("waits on the device and is sent later, once, on the day it was heard", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(await sendListening("sara", row({ startedAt: Date.now() - 3_600_000 }))).toBe(false);

    fetchMock.mockResolvedValue(new Response("{}"));
    expect(await sendUnsavedListening("sara")).toBe(true);
    const last = sent().at(-1);
    expect(last).toMatchObject({ id: "row-1", mediaId: "podcast", durationSec: 60, userId: "sara" });
    expect(last.startedAgoMs).toBeGreaterThanOrEqual(3_600_000);
    expect(await sendUnsavedListening("sara")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("is never sent under another account", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 403 }));
    await sendListening("sara", row());
    await sendUnsavedListening("omar");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await sendUnsavedListening("sara");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the part heard while an earlier total was on its way", async () => {
    let answer: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve)));
    const first = sendListening("sara", row());
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await sendListening("sara", row({ durationSec: 75 }));
    answer(new Response("{}"));
    await first;

    fetchMock.mockResolvedValue(new Response("{}"));
    await sendUnsavedListening("sara");
    expect(sent().at(-1)).toMatchObject({ durationSec: 75 });
  });

  it("gives up on a row that the server refuses for good, or that is too old", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 409 }));
    await sendListening("sara", row());
    fetchMock.mockClear();
    await sendListening("sara", row({ id: "row-2", startedAt: Date.now() - 8 * 86_400_000 }));
    await sendUnsavedListening("sara");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
