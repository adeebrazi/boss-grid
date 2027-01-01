// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { publishWaiting } from './photos';

const rpc = vi.fn(async () => ({ error: null }));
vi.mock('./supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) }, rpc: (...args: unknown[]) => rpc(...(args as [])) } }));
afterEach(() => vi.unstubAllGlobals());

it('approves only the pictures whose public copy was stored', async () => {
  vi.stubGlobal('fetch', async (url: string, init: { method: string }) =>
    init.method === 'GET'
      ? url.includes('gone') ? Response.json({ error: 'Photo not found.' }, { status: 404 }) : new Response('jpg', { headers: { 'Content-Type': 'image/jpeg' } })
      : Response.json({ ok: true }));
  expect(await publishWaiting([{ id: 1, original_path: 'u/a.jpg' }, { id: 2, original_path: 'u/gone.jpg' }])).toBe(1);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith('review_photo', expect.objectContaining({ p_id: 1, p_approve: true }));
});
