const PREFIX = "openworld:api:";
const MAX_ENTRY_BYTES = 262144;

interface CachedEntry {
  expiresAt: number;
  body: unknown;
}

const inFlight = new Map<string, Promise<unknown>>();

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function keyFor(url: string) {
  return `${PREFIX}${url}`;
}

function maxAgeFrom(header: string | null): number {
  if (!header) return 0;
  if (/(^|,)\s*(no-store|no-cache)\s*(,|$)/i.test(header)) return 0;

  const match = /max-age\s*=\s*(\d+)/i.exec(header);
  return match ? Number.parseInt(match[1], 10) : 0;
}

function purgeExpired(store: Storage) {
  const now = Date.now();
  const doomed: string[] = [];

  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (!key?.startsWith(PREFIX)) continue;

    try {
      const entry = JSON.parse(store.getItem(key) || "") as CachedEntry;
      if (!entry || entry.expiresAt <= now) doomed.push(key);
    } catch {
      doomed.push(key);
    }
  }

  doomed.forEach((key) => store.removeItem(key));
}

function read(url: string): unknown | undefined {
  const store = storage();
  if (!store) return undefined;

  try {
    const raw = store.getItem(keyFor(url));
    if (!raw) return undefined;

    const entry = JSON.parse(raw) as CachedEntry;
    if (!entry || entry.expiresAt <= Date.now()) {
      store.removeItem(keyFor(url));
      return undefined;
    }
    return entry.body;
  } catch {
    return undefined;
  }
}

function write(url: string, body: unknown, maxAgeSeconds: number) {
  const store = storage();
  if (!store || maxAgeSeconds <= 0) return;

  const payload = JSON.stringify({
    expiresAt: Date.now() + maxAgeSeconds * 1000,
    body,
  } satisfies CachedEntry);

  if (payload.length > MAX_ENTRY_BYTES) return;

  try {
    store.setItem(keyFor(url), payload);
  } catch {
    try {
      purgeExpired(store);
      store.setItem(keyFor(url), payload);
    } catch {
      /* storage is full or unavailable; the request simply is not cached */
    }
  }
}

export function invalidateApiCache(urlPrefix?: string) {
  const store = storage();
  if (!store) return;

  const scope = urlPrefix ? keyFor(urlPrefix) : PREFIX;
  const doomed: string[] = [];

  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key?.startsWith(scope)) doomed.push(key);
  }

  doomed.forEach((key) => store.removeItem(key));
}

export async function apiGet<T>(url: string, init?: RequestInit): Promise<T> {
  // Versions can be amended and permissions can change. Also bypass entries
  // persisted by older clients, regardless of their original cache lifetime.
  const noStore = init?.cache === "no-store" || /\/worlds\/\d+(?:[/?#]|$)/.test(url);
  if (!noStore) {
    const cached = read(url);
    if (cached !== undefined) return cached as T;
  }

  // Permission-sensitive reads must not reuse an older in-flight response either.
  const deduplicate = !init?.signal && !noStore;
  if (deduplicate) {
    const pending = inFlight.get(url);
    if (pending) return pending as Promise<T>;
  }

  const request = fetch(url, { credentials: "include", ...init, ...(noStore ? { cache: "no-store" } : {}) })
    .then(async (response) => {
      if (!response.ok) {
        const error = new Error(`Request failed with ${response.status}`) as Error & {
          status?: number;
        };
        error.status = response.status;
        throw error;
      }

      const body = await response.json();
      if (!noStore) write(url, body, maxAgeFrom(response.headers.get("Cache-Control")));
      return body;
    })
    .finally(() => {
      if (deduplicate) inFlight.delete(url);
    });

  if (deduplicate) inFlight.set(url, request);
  return request as Promise<T>;
}

export async function apiMutate(url: string, init: RequestInit): Promise<Response> {
  const response = await fetch(url, { credentials: "include", ...init });
  if (response.ok) invalidateApiCache();
  return response;
}
