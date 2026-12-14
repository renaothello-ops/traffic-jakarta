import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type FirestoreError,
} from "firebase/firestore";
import { deleteUser, GoogleAuthProvider, reauthenticateWithPopup } from "firebase/auth";
import { deleteObject, ref as storageRef } from "firebase/storage";
import { auth, db, storage } from "./firebase";
import type {
  AppLanguage,
  NotificationSettings,
  PrivacySettings,
  UserProfile,
} from "../../types";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_PRIVACY_SETTINGS,
  detectDefaultLanguage,
  mergeUserProfileFromFirestore,
  readStoredLanguage,
  storeLanguageLocal,
} from "./userProfileDefaults";
import { validateUsername } from "./username";
import { collection, getDocs, query, where, limit, writeBatch } from "firebase/firestore";
import { ensurePublicProfileShell, syncPublicProfileFromUserProfile } from "./publicProfile";

function userRef(uid: string) {
  return doc(db, "users", uid);
}

function usernameRef(lower: string) {
  return doc(db, "usernames", lower);
}

export function listenUserProfile(
  uid: string,
  callback: (profile: UserProfile | null) => void,
  onError?: (message: string) => void
): () => void {
  return onSnapshot(
    userRef(uid),
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      const authUser = auth.currentUser;
      callback(
        mergeUserProfileFromFirestore(
          uid,
          snap.data() as Record<string, unknown>,
          authUser?.displayName ?? null,
          authUser?.photoURL ?? null,
          authUser?.email ?? null
        )
      );
    },
    (err) => {
      console.error("[userProfile] listen error", err);
      onError?.(err.message);
    }
  );
}

export async function ensureUserProfileDocument(): Promise<UserProfile | null> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) return null;
  const uid = firebaseUser.uid;
  const ref = userRef(uid);
  const existing = await getDoc(ref);
  const now = Date.now();
  const language = readStoredLanguage() ?? detectDefaultLanguage();

  if (!existing.exists()) {
    const payload = {
      displayName: firebaseUser.displayName?.trim() || "",
      photoURL: firebaseUser.photoURL ?? "",
      email: firebaseUser.email ?? "",
      language,
      avatarSource: "google" as const,
      notificationSettings: DEFAULT_NOTIFICATION_SETTINGS,
      privacySettings: {
        ...DEFAULT_PRIVACY_SETTINGS,
        accountVisibility: "public" as const,
      },
      bio: "",
      createdAt: now,
      updatedAt: now,
      createdAtServer: serverTimestamp(),
    };
    await setDoc(ref, payload, { merge: true });
    await ensurePublicProfileShell(uid);
  } else {
    await updateDoc(ref, {
      email: firebaseUser.email ?? existing.data()?.email ?? "",
      updatedAt: now,
      ...(existing.data()?.language ? {} : { language }),
    });
  }

  const merged = await getDoc(ref);
  const profile = mergeUserProfileFromFirestore(
    uid,
    merged.data() as Record<string, unknown>,
    firebaseUser.displayName,
    firebaseUser.photoURL,
    firebaseUser.email
  );
  await ensurePublicProfileShell(uid);
  if (profile) await syncPublicProfileFromUserProfile(profile);
  return profile;
}

export async function updateUserProfileFields(
  uid: string,
  patch: Partial<
    Pick<
      UserProfile,
      | "displayName"
      | "photoURL"
      | "avatarSource"
      | "language"
      | "licensePlate"
      | "ganjilGenapEnabled"
      | "notificationSettings"
      | "privacySettings"
      | "bio"
    >
  >
): Promise<void> {
  if (auth.currentUser?.uid !== uid) {
    throw new Error("Not authorized");
  }
  await updateDoc(userRef(uid), {
    ...patch,
    updatedAt: Date.now(),
  });
  if (patch.language) {
    storeLanguageLocal(patch.language);
  }
  const merged = await getDoc(userRef(uid));
  if (merged.exists()) {
    const profile = mergeUserProfileFromFirestore(
      uid,
      merged.data() as Record<string, unknown>,
      auth.currentUser?.displayName ?? null,
      auth.currentUser?.photoURL ?? null,
      auth.currentUser?.email ?? null
    );
    await syncPublicProfileFromUserProfile(profile);
  }
}

export async function checkUsernameAvailability(
  lower: string,
  currentUid: string
): Promise<"available" | "taken" | "invalid"> {
  const validated = validateUsername(lower);
  if (!validated.ok) return "invalid";
  const snap = await getDoc(usernameRef(validated.normalized));
  if (!snap.exists()) return "available";
  if (snap.data()?.uid === currentUid) return "available";
  return "taken";
}

export type CompleteOnboardingInput = {
  displayName: string;
  username: string;
  previousUsernameLower: string | null;
  termsAcceptedVersion: string | null;
  privacyNoticeAcknowledgedAt: number | null;
};

export async function completeOnboardingProfile(
  uid: string,
  input: CompleteOnboardingInput
): Promise<void> {
  const displayName = input.displayName.trim().slice(0, 120);
  if (!displayName) {
    throw new Error("onboarding.errors.displayNameRequired");
  }

  const now = Date.now();
  const completionPatch: Record<string, unknown> = {
    displayName,
    onboardingCompletedAt: now,
    updatedAt: now,
  };
  if (input.termsAcceptedVersion) {
    completionPatch.termsAcceptedVersion = input.termsAcceptedVersion;
    completionPatch.termsAcceptedAt = now;
  }
  if (input.privacyNoticeAcknowledgedAt) {
    completionPatch.privacyNoticeAcknowledgedAt = input.privacyNoticeAcknowledgedAt;
  }

  await claimUsername(uid, input.username, input.previousUsernameLower, completionPatch);
}

export async function claimUsername(
  uid: string,
  rawUsername: string,
  previousUsernameLower: string | null,
  userCompletionPatch?: Record<string, unknown>
): Promise<void> {
  if (auth.currentUser?.uid !== uid) {
    throw new Error("Not authorized");
  }
  const validated = validateUsername(rawUsername);
  if (!validated.ok) {
    throw new Error(validated.errorKey);
  }
  const lower = validated.normalized;
  const sameHandle = previousUsernameLower === lower;
  if (sameHandle && !userCompletionPatch) return;

  const userSnap = await getDoc(userRef(uid));
  const prev = (userSnap.data()?.usernameLower as string | undefined) ?? null;

  try {
    if (!sameHandle) {
      await runTransaction(db, async (tx) => {
        const nameSnap = await tx.get(usernameRef(lower));
        if (nameSnap.exists()) {
          if (nameSnap.data()?.uid !== uid) {
            throw new Error("profile.username.errors.taken");
          }
          return;
        }
        tx.set(usernameRef(lower), {
          uid,
          createdAt: Date.now(),
        });
      });
    }

    await updateDoc(userRef(uid), {
      username: lower,
      usernameLower: lower,
      updatedAt: Date.now(),
      ...(userCompletionPatch ?? {}),
    });

    if (!sameHandle && prev && prev !== lower) {
      const prevRef = usernameRef(prev);
      const prevSnap = await getDoc(prevRef);
      if (prevSnap.exists() && prevSnap.data()?.uid === uid) {
        await deleteDoc(prevRef);
      }
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("profile.username.")) {
      throw e;
    }
    const fe = e as FirestoreError;
    if (fe.code === "permission-denied") {
      throw new Error("profile.username.errors.permission");
    }
    throw e;
  }

  const merged = await getDoc(userRef(uid));
  if (merged.exists()) {
    const profile = mergeUserProfileFromFirestore(
      uid,
      merged.data() as Record<string, unknown>,
      auth.currentUser?.displayName ?? null,
      auth.currentUser?.photoURL ?? null,
      auth.currentUser?.email ?? null
    );
    await syncPublicProfileFromUserProfile(profile);
  }
}

/**
 * Delete the signed-in account and the data the client is allowed to remove.
 *
 * Order matters: re-authenticate first (Firebase rejects deleteUser with
 * auth/requires-recent-login otherwise), so we never end up with Firestore data
 * deleted but the Auth account still alive.
 *
 * Own (non-anonymous) posts are deleted, not renamed: the posts update rule only
 * allows type/text/lat/lng/imageURL/flood* changes, so the previous
 * `username: "Deleted user"` update was rejected and the whole deletion failed
 * for every user who had posted.
 */
export async function deleteAccountAndData(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("auth.required");

  await reauthenticateWithPopup(user, new GoogleAuthProvider());

  const uid = user.uid;
  const profileSnap = await getDoc(userRef(uid));
  const usernameLower = profileSnap.data()?.usernameLower as string | undefined;

  for (let round = 0; round < 20; round++) {
    const postsSnap = await getDocs(
      query(collection(db, "posts"), where("ownerUid", "==", uid), limit(400))
    );
    if (postsSnap.empty) break;
    await Promise.all(
      postsSnap.docs.map((d) =>
        deleteObject(storageRef(storage, `postPhotos/${uid}/${d.id}.jpg`)).catch(() => {
          /* no photo for this post, or already removed */
        })
      )
    );
    const batch = writeBatch(db);
    for (const d of postsSnap.docs) batch.delete(d.ref);
    await batch.commit();
    if (postsSnap.size < 400) break;
  }

  await deleteObject(storageRef(storage, `profilePhotos/${uid}/avatar.jpg`)).catch(() => {
    /* no custom avatar */
  });

  await deleteDoc(doc(db, "publicProfiles", uid));

  if (usernameLower) {
    const unRef = usernameRef(usernameLower);
    const unSnap = await getDoc(unRef);
    if (unSnap.exists() && unSnap.data()?.uid === uid) {
      await deleteDoc(unRef);
    }
  }

  await deleteDoc(userRef(uid));
  await deleteUser(user);
}

export function resolveProfileLanguage(profile: UserProfile | null): AppLanguage {
  return (
    profile?.language ??
    readStoredLanguage() ??
    detectDefaultLanguage()
  );
}

export async function saveNotificationSettings(
  uid: string,
  settings: NotificationSettings
): Promise<void> {
  await updateUserProfileFields(uid, { notificationSettings: settings });
}

export async function savePrivacySettings(
  uid: string,
  settings: PrivacySettings
): Promise<void> {
  await updateUserProfileFields(uid, { privacySettings: settings });
}

export async function saveLanguageToFirestore(
  uid: string,
  language: AppLanguage
): Promise<void> {
  if (auth.currentUser?.uid !== uid) {
    throw new Error("Not authorized");
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(userRef(uid), {
      language,
      updatedAt: Date.now(),
    });
    storeLanguageLocal(language);
    if (import.meta.env.DEV) {
      console.info("[language] Firestore sync ok", { uid, path, language });
    }
  } catch (error) {
    const fe = error as FirestoreError;
    if (import.meta.env.DEV) {
      console.warn("[language] Firestore sync failed", {
        uid,
        path,
        code: fe.code,
        message: fe.message,
      });
    }
    throw error;
  }
}
