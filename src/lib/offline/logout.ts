import { clearCachedOfflineAuth } from "@/lib/offline/authCache";
import {
  clearOfflineCacheOnLogout,
  countPendingSyncItems,
} from "@/lib/offline/localDb";

export const APP_PAGES_CACHE_NAME = "nz-app-pages";

/**
 * Checks for unsynced offline mutations before logout, warns the user if any exist,
 * clears cached Dexie tables (preserving unsynced `syncQueue` items), clears cached
 * offline identity metadata, and deletes cached tenant HTML pages (`nz-app-pages`)
 * so another school logging in on the same device can never see stale HTML.
 *
 * Returns `false` if the user cancels logout; `true` when safe to proceed with signOut.
 */
export async function confirmAndPrepareOfflineLogout(options?: {
  schoolId?: string | null;
}): Promise<boolean> {
  if (typeof window === "undefined") return true;

  try {
    const pendingCount = await countPendingSyncItems(options?.schoolId);
    if (pendingCount > 0) {
      const noun = pendingCount === 1 ? "item" : "items";
      const proceed = window.confirm(
        `You have ${pendingCount} unsynced offline ${noun} waiting in your sync queue.\n\n` +
          `Logging out will clear cached school data from this device, while keeping those unsynced ${noun} queued until you reconnect and sign back in.\n\n` +
          `Do you still want to log out?`
      );
      if (!proceed) {
        return false;
      }
    }

    await clearOfflineCacheOnLogout();
  } catch {
    // IndexedDB may be disabled in strict private browsing — never block logout on storage errors.
  }

  clearCachedOfflineAuth();

  if (typeof caches !== "undefined") {
    try {
      await caches.delete(APP_PAGES_CACHE_NAME);
    } catch {
      // Ignore Cache API errors
    }
  }

  return true;
}
