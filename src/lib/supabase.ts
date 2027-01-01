// Auth & API client backed 100% by Firebase Auth + Node/MongoDB/Cloudinary (/api/v1/*).
// Zero Supabase runtime dependency or connectivity.
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { firebaseEnabled, firebaseGetIdToken, firebaseSignInWithGoogle, firebaseSignOut, onFirebaseUser } from './firebase';

export type Role = 'visitor' | 'member' | 'buyer' | 'seller' | 'trader' | 'admin' | 'super_admin';
export type Auth = { loading: boolean; user: { id: string; email: string; name: string } | null; role: Role };
export const ROLE_NAMES: Record<Role, string> = { visitor: 'Visitor', member: 'Member', buyer: 'Buyer', seller: 'Seller', trader: 'Trader', admin: 'Admin', super_admin: 'Super admin' };
export const isStaff = (role: Role) => role === 'admin' || role === 'super_admin';
export const isAdmin = (role: Role) => role === 'admin' || role === 'super_admin';
export const RECOVERING = 'bg-recovering';

type ApiError = { message: string; code?: string };
type ApiResult<T = unknown> = { data: T; error: null } | { data: null; error: ApiError };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

async function authHeaders(extra?: Record<string, string>) {
  const token = await firebaseGetIdToken();
  return { ...(extra ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

async function apiFetch<T = unknown>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: await authHeaders(body !== undefined ? { 'Content-Type': 'application/json' } : undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
    if (!res.ok) return { data: null, error: { message: json.error ?? `Request failed (${res.status})`, code: String(res.status) } };
    return { data: ('data' in json ? json.data : json) as T, error: null };
  } catch {
    return { data: null, error: { message: 'Could not reach the server. Check your connection.' } };
  }
}

interface QueryBuilder extends PromiseLike<ApiResult<Row[]>> {
  select: (cols?: string) => QueryBuilder;
  eq: (col: string, val: unknown) => QueryBuilder;
  neq: (col: string, val: unknown) => QueryBuilder;
  or: (expr: string) => QueryBuilder;
  order: (col: string, opts?: { ascending?: boolean }) => QueryBuilder;
  limit: (n: number) => QueryBuilder;
  maybeSingle: () => Promise<ApiResult<Row | null>>;
  single: () => Promise<ApiResult<Row>>;
  insert: (row: unknown) => QueryBuilder;
  delete: () => QueryBuilder;
}

// Minimal chainable query facade matching the existing callers in src/ without importing the Supabase client.
function makeQuery(table: string): QueryBuilder {
  const filters: Record<string, string> = {};
  const notEq: [string, string][] = [];
  let sortField = '';
  let sortAsc = true;
  let maxRows = 0;
  let mode: 'select' | 'insert' | 'delete' = 'select';
  let payload: unknown = undefined;

  const execList = async (): Promise<ApiResult<Row[]>> => {
    if (mode === 'insert') return apiFetch<Row[]>('POST', `/api/v1/data/${encodeURIComponent(table)}`, payload);
    if (mode === 'delete') {
      const id = filters.id;
      return apiFetch<Row[]>('DELETE', `/api/v1/data/${encodeURIComponent(table)}/${encodeURIComponent(id ?? '')}`);
    }
    const qs = new URLSearchParams(filters).toString();
    const res = await apiFetch<Row[]>('GET', `/api/v1/data/${encodeURIComponent(table)}${qs ? `?${qs}` : ''}`);
    if (res.error || !Array.isArray(res.data)) return res;
    let rows = res.data;
    for (const [k, v] of notEq) rows = rows.filter((r) => String(r[k]) !== v);
    if (sortField) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortField] as string | number | null | undefined;
        const bv = b[sortField] as string | number | null | undefined;
        if (av === bv) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        return (av < bv ? -1 : 1) * (sortAsc ? 1 : -1);
      });
    }
    if (maxRows > 0) rows = rows.slice(0, maxRows);
    return { data: rows, error: null };
  };

  const builder: QueryBuilder = {
    select: () => builder,
    eq: (col, val) => { filters[col] = String(val); return builder; },
    neq: (col, val) => { notEq.push([col, String(val)]); return builder; },
    or: () => builder, // ownership filtering is enforced server-side in server/queries.mjs
    order: (col, opts) => { sortField = col; sortAsc = opts?.ascending !== false; return builder; },
    limit: (n) => { maxRows = n; return builder; },
    maybeSingle: async () => {
      const res = await execList();
      if (res.error) return res;
      return { data: res.data[0] ?? null, error: null };
    },
    single: async () => {
      const res = await execList();
      if (res.error) return res;
      if (!res.data[0]) return { data: null, error: { message: 'Row not found.', code: '404' } };
      return { data: res.data[0], error: null };
    },
    insert: (row) => { mode = 'insert'; payload = row; return builder; },
    delete: () => { mode = 'delete'; return builder; },
    then: (onFulfilled, onRejected) => execList().then(onFulfilled, onRejected),
  };
  return builder;
}

export const supabase = {
  from: (table: string) => makeQuery(table),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: <T = any>(name: string, args: Record<string, unknown> = {}) =>
    apiFetch<T>('POST', `/api/v1/rpc/${encodeURIComponent(name)}`, args),
  auth: {
    getSession: async () => {
      const token = await firebaseGetIdToken();
      return { data: { session: token ? { access_token: token } : null }, error: null };
    },
    updateUser: async (update: { data?: { full_name?: string }; password?: string }) => {
      if (update.data?.full_name !== undefined) {
        return apiFetch('POST', '/api/v1/rpc/set_my_name', { p_name: update.data.full_name });
      }
      return { data: null, error: { message: 'Use Forgot password on the login page to change your password.' } };
    },
    signOut: async (_opts?: { scope?: string }) => {
      await firebaseSignOut();
      return { error: null };
    },
  },
};

export function mayBeSignedIn() {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith('firebase:authUser:'));
  } catch {
    return false;
  }
}

// Shared auth store: runs ONE Firebase listener and ONE /api/v1/auth/me call per session across all components.
// Eliminates redundant "Checking your session..." delays on /sell, /chat, /orders, /buyers, /settings, and /admin.
let authState: Auth = { loading: firebaseEnabled, user: null, role: 'visitor' };
const authListeners = new Set<(next: Auth) => void>();
let authStarted = false;
let authSeq = 0;
let lastResolvedUid: string | null = null;

function setAuthState(next: Auth) {
  authState = next;
  for (const listener of authListeners) listener(next);
}

function startAuthOnce() {
  if (authStarted) return;
  authStarted = true;
  if (!firebaseEnabled) {
    setAuthState({ loading: false, user: null, role: 'visitor' });
    return;
  }
  onFirebaseUser(async (fbUser) => {
    const run = ++authSeq;
    if (!fbUser) {
      lastResolvedUid = null;
      setAuthState({ loading: false, user: null, role: 'visitor' });
      return;
    }
    // Skip redundant /api/v1/auth/me calls on silent background token refreshes for the same user.
    if (lastResolvedUid === fbUser.uid && !authState.loading && authState.user) return;
    try {
      const token = await fbUser.getIdToken();
      const res = await fetch('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } });
      if (run !== authSeq) return;
      if (res.ok) {
        const me = (await res.json()) as { id: string; email: string; name: string; role: Role };
        lastResolvedUid = fbUser.uid;
        setAuthState({
          loading: false,
          user: { id: me.id, email: me.email || fbUser.email || '', name: me.name || fbUser.displayName || '' },
          role: me.role ?? 'member',
        });
        return;
      }
    } catch {
      // temporary network issue
    }
    if (run === authSeq) {
      lastResolvedUid = fbUser.uid;
      setAuthState({ loading: false, user: { id: fbUser.uid, email: fbUser.email ?? '', name: fbUser.displayName ?? '' }, role: 'member' });
    }
  });
}

export function useAuth(): Auth {
  const [auth, setAuth] = useState<Auth>(() => (firebaseEnabled ? authState : { loading: false, user: null, role: 'visitor' }));
  useEffect(() => {
    startAuthOnce();
    setAuth(authState);
    authListeners.add(setAuth);
    return () => { authListeners.delete(setAuth); };
  }, []);
  return auth;
}

export async function signInWithGoogle(_back: string): Promise<string | null> {
  return firebaseSignInWithGoogle();
}

export const signOut = () => firebaseSignOut();

export async function stillSignedIn() {
  return Boolean(await firebaseGetIdToken());
}

export function report(result: { error: { message: string } | null }, done?: string) {
  if (result.error) toast.error(result.error.message);
  else if (done) toast.success(done);
  return !result.error;
}
