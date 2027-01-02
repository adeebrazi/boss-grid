// @vitest-environment node
// Regression tests for Google sign-in caching safety & login error handling (synthetic data only).
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { friendlyAuthError } from './firebase';

function loadServiceWorkerHarness(fetchImpl: (req: { url: string; method: string; mode?: string }) => Promise<unknown>) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const put = vi.fn(async () => {});
  const self = {
    location: { origin: 'https://market.bossgrid.in' },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    addEventListener: (name: string, fn: (event: unknown) => void) => {
      listeners[name] = fn;
    },
  };
  const caches = {
    open: vi.fn(async () => ({ put, addAll: vi.fn(async () => {}) })),
    keys: vi.fn(async () => []),
    delete: vi.fn(async () => true),
    match: vi.fn(async () => undefined),
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, fetch: fetchImpl, URL });
  return { listeners, put, caches };
}

function dispatchFetch(
  sw: ReturnType<typeof loadServiceWorkerHarness>,
  url: string,
  opts: { method?: string; mode?: string } = {},
) {
  let responded: Promise<unknown> | null = null;
  sw.listeners.fetch({
    request: { url, method: opts.method ?? 'GET', mode: opts.mode ?? 'navigate' },
    respondWith: (p: Promise<unknown>) => {
      responded = p;
    },
  });
  return responded;
}

describe('service worker auth & cache bypass', () => {
  it('never intercepts or caches /api/ or /__/auth or /__/firebase requests', async () => {
    const fetchSpy = vi.fn();
    const sw = loadServiceWorkerHarness(fetchSpy);

    for (const url of [
      'https://market.bossgrid.in/api/v1/auth/me',
      'https://market.bossgrid.in/__/auth/handler?code=synthetic',
      'https://market.bossgrid.in/__/auth/iframe',
      'https://market.bossgrid.in/__/firebase/init.json',
      'https://other.example.com/page',
    ]) {
      expect(dispatchFetch(sw, url)).toBeNull();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(sw.put).not.toHaveBeenCalled();
  });

  it('never caches responses marked no-store or private', async () => {
    const makeRes = (cc: string) => ({
      ok: true,
      headers: { get: (k: string) => (k.toLowerCase() === 'cache-control' ? cc : k.toLowerCase() === 'content-type' ? 'text/html' : null) },
      clone: () => ({}),
    });

    for (const cc of ['no-store', 'private, max-age=0']) {
      const sw = loadServiceWorkerHarness(async () => makeRes(cc));
      await dispatchFetch(sw, 'https://market.bossgrid.in/login');
      expect(sw.put).not.toHaveBeenCalled();
    }

    const swCacheable = loadServiceWorkerHarness(async () => makeRes('public, max-age=60'));
    await dispatchFetch(swCacheable, 'https://market.bossgrid.in/accounts');
    expect(swCacheable.put).toHaveBeenCalledTimes(1);
  });
});

describe('friendlyAuthError', () => {
  it('maps Google popup, storage, network, and domain errors to actionable user messages', () => {
    expect(friendlyAuthError({ code: 'auth/popup-blocked' })).toMatch(/blocked the Google sign-in popup/i);
    expect(friendlyAuthError({ code: 'auth/popup-closed-by-user' })).toMatch(/closed before completing/i);
    expect(friendlyAuthError({ code: 'auth/cancelled-popup-request' })).toMatch(/already open/i);
    expect(friendlyAuthError({ code: 'auth/unauthorized-domain' })).toMatch(/Authorized domains/i);
    expect(friendlyAuthError({ code: 'auth/operation-not-allowed' })).toMatch(/not enabled/i);
    expect(friendlyAuthError({ code: 'auth/web-storage-unsupported' })).toMatch(/storage is blocked/i);
    expect(friendlyAuthError({ code: 'auth/network-request-failed' })).toMatch(/Network error/i);
    expect(friendlyAuthError({ code: 'auth/account-exists-with-different-credential' })).toMatch(/different sign-in method/i);
    expect(friendlyAuthError({ code: 'auth/too-many-requests' })).toMatch(/Too many attempts/i);
    expect(friendlyAuthError({ message: 'Custom failure' })).toBe('Custom failure');
    expect(friendlyAuthError({})).toBe('Authentication failed.');
  });
});
