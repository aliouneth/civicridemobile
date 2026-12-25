import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";

export interface SafetyDefect {
  id: string;
  inspection_id: string;
  driver_id: number;
  question_id: string;
  question_text: string;
  failure_note: string | null;
  status: "OPEN" | "RESOLVED";
  review_status: string | null;
  resolution_photo_url: string | null;
  resolution_note: string | null;
  resolved_at: string | null;
  created_at: string | null;
}

export interface SafetyStatus {
  hasPassedToday: boolean;
  openDefects: SafetyDefect[];
  requiresResolution: boolean;
  requiresInspection: boolean;
  blocked: boolean;
  passed_at: string | null;
  timezone: string;
  questions?: unknown[];
}

export const EMPTY_SAFETY_STATUS: SafetyStatus = {
  hasPassedToday: false,
  openDefects: [],
  requiresResolution: false,
  requiresInspection: true,
  blocked: true,
  passed_at: null,
  timezone: "UTC",
};

export const UNRESTRICTED_SAFETY_STATUS: SafetyStatus = {
  ...EMPTY_SAFETY_STATUS,
  hasPassedToday: true,
  requiresInspection: false,
  blocked: false,
};

export interface ProofImage {
  uri: string;
  name: string;
  type: string;
}

/** Capture or pick a proof photo, compressed to JPEG before upload. */
export async function pickSafetyProof(source: "camera" | "library"): Promise<ProofImage | null> {
  const permission = source === "camera"
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;

  const result = source === "camera"
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8, allowsEditing: false })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8, allowsEditing: false });

  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  let uri = asset.uri;
  try {
    const compressed = await ImageManipulator.manipulateAsync(
      asset.uri,
      [{ resize: { width: 1600 } }],
      { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG },
    );
    uri = compressed.uri;
  } catch {
    // Keep the original capture if manipulation is unavailable.
  }
  const extension = uri.split(".").pop()?.toLowerCase();
  const type = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg";
  const name = `safety-proof-${Date.now()}.${extension === "png" || extension === "webp" ? extension : "jpg"}`;
  return { uri, name, type };
}

/** Optional GPS coordinates attached to the inspection log. */
export async function captureSafetyCoordinates(): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return null;
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  } catch {
    return null;
  }
}

export function formatDefectTimestamp(value: string | null): string {
  if (!value) return "Previous login";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
