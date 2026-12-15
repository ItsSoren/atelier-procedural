import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = initializeFirestore(
  app,
  {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: { timeoutSeconds: 20 },
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

let persistenceReadyPromise: Promise<void> | null = null;

function ensureAuthPersistence(): Promise<void> {
  if (!persistenceReadyPromise) {
    persistenceReadyPromise = setPersistence(auth, browserLocalPersistence)
      .catch(() => setPersistence(auth, browserSessionPersistence))
      .catch(() => {
        // Fallback silently if third-party iframe blocks storage persistence
      });
  }
  return persistenceReadyPromise;
}

if (typeof window !== 'undefined') {
  void ensureAuthPersistence();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return;
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      const isTransientOffline =
        msg.includes('the client is offline') || msg.includes('unavailable');
      if (attempt === 0 && isTransientOffline) {
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
        continue;
      }
      if (isTransientOffline) {
        console.warn('Firestore backend unreachable on startup check (operating offline until reconnected).');
      }
      return;
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

export interface ParsedAuthError {
  message: string;
  unauthorizedHost?: string;
  consoleUrl?: string;
}

export function parseFirebaseAuthError(err: unknown, lang: 'fr' | 'en'): ParsedAuthError {
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  const combined = `${rawCode} ${rawMsg}`.toLowerCase();

  if (combined.includes('unauthorized-domain') || combined.includes('not authorized')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return {
      message:
        lang === 'fr'
          ? `Domaine non autorisé dans Firebase Auth (${host}). Ajoute ce domaine dans Firebase Console → Authentication → Settings → Authorized domains.`
          : `Domain not authorized in Firebase Auth (${host}). Add this host in Firebase Console → Authentication → Settings → Authorized domains.`,
      unauthorizedHost: host,
      consoleUrl: FIREBASE_AUTH_SETTINGS_URL,
    };
  }
  if (combined.includes('popup-blocked')) {
    return {
      message:
        lang === 'fr'
          ? 'Fenêtre Google bloquée par le navigateur. Autorise les popups pour ce site puis réessaie.'
          : 'Google popup blocked by your browser. Allow popups for this site and retry.',
    };
  }
  if (combined.includes('popup-closed-by-user') || combined.includes('cancelled-popup-request')) {
    return {
      message:
        lang === 'fr'
          ? 'Connexion annulée avant la fin.'
          : 'Sign-in popup was closed before completing.',
    };
  }
  if (combined.includes('network-request-failed')) {
    return {
      message:
        lang === 'fr'
          ? 'Erreur réseau pendant la connexion Google. Vérifie ta connexion et réessaie.'
          : 'Network error during Google sign-in. Check your connection and try again.',
    };
  }
  return {
    message: rawMsg.slice(0, 150) || (lang === 'fr' ? 'Échec de connexion Google.' : 'Google sign-in failed.'),
  };
}

export async function ensureFreshAuthToken(user: User | null | undefined): Promise<boolean> {
  if (!user) return false;
  try {
    await user.getIdToken(false);
    return true;
  } catch {
    try {
      await user.getIdToken(true);
      return true;
    } catch {
      return false;
    }
  }
}

export function formatFirestoreErrorForUser(err: unknown, lang: 'fr' | 'en'): string {
  let raw = err instanceof Error ? err.message : String(err ?? '');
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (parsed && typeof parsed.error === 'string') {
      raw = parsed.error;
    }
  } catch {
    // Plain error message
  }
  const lower = raw.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    return lang === 'fr'
      ? 'Autorisation Cloud refusée temporairement. Réessaie dans quelques secondes ou reconnecte ton compte Google.'
      : 'Cloud permission temporarily rejected. Retry in a few seconds or sign in again.';
  }
  if (
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('failed to fetch')
  ) {
    return lang === 'fr'
      ? 'Serveur Cloud momentanément indisponible (sauvegarde locale conservée).'
      : 'Cloud server temporarily unavailable (local save preserved).';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return lang === 'fr'
      ? 'Quota Cloud atteint temporairement · ta progression locale reste intacte.'
      : 'Cloud quota temporarily reached · local progress remains safe.';
  }
  if (lower.includes('unauthenticated')) {
    return lang === 'fr'
      ? 'Session expirée · reconnecte ton compte Google.'
      : 'Session expired · please sign in with Google again.';
  }
  return lang === 'fr'
    ? 'Erreur de synchronisation Cloud (sauvegarde locale conservée).'
    : 'Cloud sync error (local save preserved).';
}

export async function signInWithGooglePopup(): Promise<User> {
  await ensureAuthPersistence();
  const cred = await signInWithPopup(auth, googleProvider);
  await ensureFreshAuthToken(cred.user);
  return cred.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}
