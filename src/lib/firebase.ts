// Firebase Auth client wrapper loading the official Firebase JS SDK v11.6.0 from Google's CDN (gstatic.com).
// Uses public Web App config only — zero npm bundle bloat and zero service-account secrets.

type FbUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
};

type FbAuthModule = {
  browserLocalPersistence: unknown;
  createUserWithEmailAndPassword: (auth: unknown, email: string, password: string) => Promise<{ user: FbUser }>;
  getAuth: (app: unknown) => { currentUser: FbUser | null };
  GoogleAuthProvider: new () => unknown;
  onIdTokenChanged: (auth: unknown, cb: (user: FbUser | null) => void) => () => void;
  sendEmailVerification: (user: FbUser) => Promise<void>;
  sendPasswordResetEmail: (auth: unknown, email: string) => Promise<void>;
  setPersistence: (auth: unknown, persistence: unknown) => Promise<void>;
  signInWithEmailAndPassword: (auth: unknown, email: string, password: string) => Promise<{ user: FbUser }>;
  signInWithPopup: (auth: unknown, provider: unknown) => Promise<{ user: FbUser }>;
  signOut: (auth: unknown) => Promise<void>;
  updateProfile: (user: FbUser, data: { displayName: string }) => Promise<void>;
};

type FbAppModule = {
  initializeApp: (config: Record<string, string>) => unknown;
  getApps: () => unknown[];
  getApp: () => unknown;
};

const SDK_BASE = 'https://www.gstatic.com/firebasejs/11.6.0';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
};

export const firebaseEnabled =
  import.meta.env.VITE_BACKEND === 'mongo' &&
  Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId);

let sdkPromise: Promise<{ authMod: FbAuthModule; auth: { currentUser: FbUser | null } }> | null = null;

async function loadFirebase() {
  if (!firebaseEnabled) throw new Error('Firebase Auth is not configured.');
  if (!sdkPromise) {
    sdkPromise = (async () => {
      const [appMod, authMod] = (await Promise.all([
        import(/* @vite-ignore */ `${SDK_BASE}/firebase-app.js`),
        import(/* @vite-ignore */ `${SDK_BASE}/firebase-auth.js`),
      ])) as [FbAppModule, FbAuthModule];
      const app = appMod.getApps().length > 0 ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      await authMod.setPersistence(auth, authMod.browserLocalPersistence).catch((err) => {
        if (import.meta.env.DEV) console.warn('Auth persistence unavailable:', (err as { code?: string })?.code ?? 'unknown');
      });
      return { authMod, auth };
    })();
  }
  return sdkPromise;
}

export function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Wrong email or password.';
    case 'auth/email-already-in-use':
      return 'That email is already registered. Log in instead or use Google Sign-In.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    case 'auth/weak-password':
      return 'Use a stronger password (at least 8 characters).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing sign-in.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in popup is already open. Close it and try again.';
    case 'auth/unauthorized-domain':
      return 'Add this domain in Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Authentication.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is blocked. Enable cookies/storage for this site (or lower Brave Shields for login) and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting sign-in. Check your connection or browser privacy shields and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    default:
      return String((err as { message?: string })?.message ?? 'Authentication failed.');
  }
}

const friendlyError = friendlyAuthError;

export async function firebaseGetIdToken(): Promise<string | null> {
  if (!firebaseEnabled) return null;
  try {
    const { auth } = await loadFirebase();
    return auth.currentUser ? await auth.currentUser.getIdToken() : null;
  } catch {
    return null;
  }
}

export function onFirebaseUser(cb: (user: FbUser | null) => void): () => void {
  if (!firebaseEnabled) return () => {};
  let unsub: (() => void) | null = null;
  let stopped = false;
  void loadFirebase()
    .then(({ authMod, auth }) => {
      if (stopped) return;
      unsub = authMod.onIdTokenChanged(auth, cb);
    })
    .catch(() => {
      if (!stopped) cb(null);
    });
  return () => {
    stopped = true;
    unsub?.();
  };
}

export async function firebaseSignInWithGoogle(): Promise<string | null> {
  try {
    const { authMod, auth } = await loadFirebase();
    await authMod.signInWithPopup(auth, new authMod.GoogleAuthProvider());
    return null;
  } catch (err) {
    return friendlyError(err);
  }
}

export async function firebaseSignInWithEmail(email: string, password: string): Promise<{ error: string | null; needsVerification?: boolean }> {
  try {
    const { authMod, auth } = await loadFirebase();
    const cred = await authMod.signInWithEmailAndPassword(auth, email, password);
    if (!cred.user.emailVerified) {
      await authMod.signOut(auth).catch(() => {});
      return { error: 'Please verify your email first. Check your inbox (and spam folder) for the link.', needsVerification: true };
    }
    return { error: null };
  } catch (err) {
    return { error: friendlyError(err) };
  }
}

export async function firebaseResendVerificationEmail(email: string, password: string): Promise<string | null> {
  try {
    const { authMod, auth } = await loadFirebase();
    const cred = await authMod.signInWithEmailAndPassword(auth, email, password);
    if (cred.user.emailVerified) {
      return null;
    }
    await authMod.sendEmailVerification(cred.user);
    await authMod.signOut(auth).catch(() => {});
    return null;
  } catch (err) {
    return friendlyError(err);
  }
}

export async function firebaseSendCurrentVerificationEmail(): Promise<string | null> {
  try {
    const { authMod, auth } = await loadFirebase();
    if (!auth.currentUser) return 'Please sign in first.';
    if (auth.currentUser.emailVerified) return null;
    await authMod.sendEmailVerification(auth.currentUser);
    return null;
  } catch (err) {
    return friendlyError(err);
  }
}

export async function firebaseRegisterWithEmail(name: string, email: string, password: string): Promise<{ error: string | null; needsVerification: boolean }> {
  try {
    const { authMod, auth } = await loadFirebase();
    const cred = await authMod.createUserWithEmailAndPassword(auth, email, password);
    if (name) await authMod.updateProfile(cred.user, { displayName: name });
    await authMod.sendEmailVerification(cred.user);
    const needsVerification = !cred.user.emailVerified;
    if (needsVerification) await authMod.signOut(auth).catch(() => {});
    return { error: null, needsVerification };
  } catch (err) {
    return { error: friendlyError(err), needsVerification: false };
  }
}

export async function firebaseResetPassword(email: string): Promise<string | null> {
  try {
    const { authMod, auth } = await loadFirebase();
    await authMod.sendPasswordResetEmail(auth, email);
    return null;
  } catch (err) {
    return friendlyError(err);
  }
}

export async function firebaseSignOut() {
  if (!firebaseEnabled) return;
  const { authMod, auth } = await loadFirebase();
  await authMod.signOut(auth);
}
