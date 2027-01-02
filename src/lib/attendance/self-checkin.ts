/**
 * Pure, testable helpers for Teacher GPS self check-in:
 * - Two-stage geolocation acquisition (high-accuracy GPS -> network/Wi-Fi fallback)
 * - Accuracy checks & actionable error messages
 * - Post-location attendance status allow-list validation
 */

export const SELF_CHECKIN_STATUSES = ["present", "late", "half_day"] as const;
export type SelfCheckInStatus = (typeof SELF_CHECKIN_STATUSES)[number];

export type LocationStage = "gps" | "network";

export interface GeoCoordsLike {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export interface GeoPositionLike {
  coords: GeoCoordsLike;
}

export interface GeoErrorLike {
  code?: number;
  message?: string;
}

export interface GeolocationLike {
  getCurrentPosition: (
    successCallback: (pos: GeoPositionLike) => void,
    errorCallback?: (err: GeoErrorLike) => void,
    options?: PositionOptions
  ) => void;
}

export interface AcquiredCampusLocation {
  lat: number;
  lng: number;
  accuracy: number;
  source: LocationStage;
}

export const STAGE1_GPS_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 12000,
  maximumAge: 30000,
};

export const STAGE2_NETWORK_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 15000,
  maximumAge: 60000,
};

/**
 * Maximum acceptable reported GPS/Wi-Fi accuracy radius (meters).
 * Indoor Wi-Fi fixes typically report 25–150m; >500m is usually coarse cell-tower triangulation.
 */
export const MAX_ACCEPTABLE_ACCURACY_METERS = 500;

export function isSelfCheckInStatus(
  value: unknown
): value is SelfCheckInStatus {
  return (
    typeof value === "string" &&
    (SELF_CHECKIN_STATUSES as readonly string[]).includes(value)
  );
}

export function validateSelfCheckInStatus(
  rawStatus: unknown,
  recommendedStatus: "present" | "late"
):
  | { ok: true; status: SelfCheckInStatus }
  | { ok: false; error: string } {
  if (rawStatus === undefined || rawStatus === null || rawStatus === "") {
    return { ok: true, status: recommendedStatus };
  }
  const normalized = String(rawStatus).trim().toLowerCase();
  if (isSelfCheckInStatus(normalized)) {
    return { ok: true, status: normalized };
  }
  return {
    ok: false,
    error: "Invalid attendance status. Choose Present, Late, or Half Day.",
  };
}

export function formatSelfCheckInStatusLabel(status: string): string {
  switch (status) {
    case "present":
      return "Present";
    case "late":
      return "Late";
    case "half_day":
      return "Half Day";
    default:
      return status;
  }
}

export function formatGeolocationError(err: unknown): string {
  const g = err as GeoErrorLike | null | undefined;
  if (g?.code === 1) {
    return "Location permission denied. Please enable GPS / Location permission for this app in your browser or phone settings.";
  }
  if (g?.code === 2) {
    return "Location unavailable. Turn on device Location / GPS (and Wi-Fi) and try again.";
  }
  if (g?.code === 3) {
    return "Location timed out on both GPS and network positioning. Move near a window or open area and tap again.";
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return "Could not read your location. Check device GPS settings and try again.";
}

function getPositionOnce(
  geolocation: GeolocationLike,
  options: PositionOptions
): Promise<GeoPositionLike> {
  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition(resolve, reject, options);
  });
}

/**
 * Two-stage campus location acquisition:
 * - Stage 1: High-accuracy GPS (`enableHighAccuracy: true`, 12s timeout, 30s cache)
 * - Stage 2: On TIMEOUT (3) or POSITION_UNAVAILABLE (2), automatically fall back to
 *   network/Wi-Fi-assisted positioning (`enableHighAccuracy: false`, 15s timeout, 60s cache)
 * - Rejects immediately on PERMISSION_DENIED (1) without pointless retry
 * - Rejects overly coarse readings (> maxAccuracyMeters) so geofence integrity stays strong
 */
export async function acquireCampusLocation(params?: {
  geolocation?: GeolocationLike | null;
  onStageChange?: (stage: LocationStage) => void;
  stage1Options?: PositionOptions;
  stage2Options?: PositionOptions;
  maxAccuracyMeters?: number;
}): Promise<AcquiredCampusLocation> {
  const geolocation =
    params?.geolocation !== undefined
      ? params.geolocation
      : typeof navigator !== "undefined"
        ? navigator.geolocation
        : null;

  if (!geolocation) {
    throw new Error("GPS / Geolocation is not supported on this device.");
  }

  const maxAccuracy = params?.maxAccuracyMeters ?? MAX_ACCEPTABLE_ACCURACY_METERS;
  const stage1Options = params?.stage1Options ?? STAGE1_GPS_OPTIONS;
  const stage2Options = params?.stage2Options ?? STAGE2_NETWORK_OPTIONS;

  let pos: GeoPositionLike;
  let source: LocationStage = "gps";

  params?.onStageChange?.("gps");
  try {
    pos = await getPositionOnce(geolocation, stage1Options);
  } catch (err) {
    const code = (err as GeoErrorLike | null | undefined)?.code;
    // Do NOT retry when permission is denied or unknown error lacks fallback signal
    if (code === 2 || code === 3) {
      params?.onStageChange?.("network");
      source = "network";
      pos = await getPositionOnce(geolocation, stage2Options);
    } else {
      throw err;
    }
  }

  const lat = Number(pos.coords.latitude);
  const lng = Number(pos.coords.longitude);
  const accuracy = Number.isFinite(Number(pos.coords.accuracy))
    ? Math.max(0, Math.round(Number(pos.coords.accuracy)))
    : 0;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("Device returned invalid GPS coordinates. Please try again.");
  }

  if (accuracy > maxAccuracy) {
    throw new Error(
      `Location accuracy is too coarse (±${accuracy}m). Enable Precise Location / Wi-Fi or move near a window and try again.`
    );
  }

  return { lat, lng, accuracy, source };
}
