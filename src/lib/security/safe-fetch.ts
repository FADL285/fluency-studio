import "server-only";
import { lookup } from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return (
    (((parts[0] ?? 0) << 24) |
      ((parts[1] ?? 0) << 16) |
      ((parts[2] ?? 0) << 8) |
      (parts[3] ?? 0)) >>>
    0
  );
}

function inCidr4(ipInt: number, base: string, prefix: number): boolean {
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (ipv4ToInt(base) & mask);
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to loopback, private, link-local,
 * carrier-grade NAT, multicast, or reserved ranges that must never be reached via SSRF.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const trimmed = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (!trimmed) return true;

  if (net.isIPv4(trimmed)) {
    const ipInt = ipv4ToInt(trimmed);
    return (
      inCidr4(ipInt, "0.0.0.0", 8) ||
      inCidr4(ipInt, "10.0.0.0", 8) ||
      inCidr4(ipInt, "100.64.0.0", 10) ||
      inCidr4(ipInt, "127.0.0.0", 8) ||
      inCidr4(ipInt, "169.254.0.0", 16) ||
      inCidr4(ipInt, "172.16.0.0", 12) ||
      inCidr4(ipInt, "192.0.0.0", 24) ||
      inCidr4(ipInt, "192.0.2.0", 24) ||
      inCidr4(ipInt, "192.168.0.0", 16) ||
      inCidr4(ipInt, "198.18.0.0", 15) ||
      inCidr4(ipInt, "198.51.100.0", 24) ||
      inCidr4(ipInt, "203.0.113.0", 24) ||
      inCidr4(ipInt, "224.0.0.0", 4) ||
      inCidr4(ipInt, "240.0.0.0", 4)
    );
  }

  if (net.isIPv6(trimmed)) {
    const lower = trimmed.toLowerCase();
    if (lower === "::" || lower === "::1") return true;

    const mappedV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mappedV4?.[1]) {
      return isPrivateOrReservedIp(mappedV4[1]);
    }

    // Unique local addresses (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    const firstHex = lower.split(":")[0] ?? "";
    const firstWord = Number.parseInt(firstHex || "0", 16);
    if ((firstWord & 0xfe00) === 0xfc00) return true;
    if ((firstWord & 0xffc0) === 0xfe80) return true;
    if ((firstWord & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

/**
 * Validates that a URL targets a public HTTP(S) host without embedded credentials
 * or private/loopback/metadata IP resolution.
 */
export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL format.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only HTTP and HTTPS URLs are permitted.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not permitted.");
  }

  const host = parsed.hostname.trim().toLowerCase().replace(/\.$/, "");
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    throw new Error("Target host is not permitted.");
  }

  if (net.isIP(host.replace(/^\[|\]$/g, ""))) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Private or reserved IP targets are not permitted.");
    }
    return parsed;
  }

  const resolved = await lookup(host, { all: true });
  if (resolved.length === 0) {
    throw new Error("Unable to resolve target hostname.");
  }
  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error("Target hostname resolved to a private or reserved IP.");
    }
  }

  return parsed;
}

/**
 * Reads a public HTTP(S) text/XML/HTML response safely with SSRF checks,
 * no automatic redirects, timeout enforcement, and a hard byte cap.
 */
export async function safeFetchText(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    maxBytes?: number;
    headers?: Record<string, string>;
  },
): Promise<{ ok: boolean; status: number; text: string }> {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const timeoutMs = options?.timeoutMs ?? 5000;
  const maxBytes = options?.maxBytes ?? 1_500_000;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: options?.headers,
    });

    if (response.status >= 300 && response.status < 400) {
      return { ok: false, status: response.status, text: "" };
    }

    if (!response.ok) {
      return { ok: false, status: response.status, text: "" };
    }

    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error("Remote response exceeded size limit.");
    }

    if (!response.body) {
      return { ok: true, status: response.status, text: "" };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error("Remote response exceeded size limit.");
      }
      chunks.push(value);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const text = new TextDecoder("utf-8", { fatal: false }).decode(combined);
    return { ok: true, status: response.status, text };
  } finally {
    clearTimeout(timer);
  }
}
