import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { apiFetch, getToken } from "./api";

const LOCATION_TASK = "civicride-active-ride-location";
const ACTIVE_RIDE_KEY = "civicride_location_ride_id";

if (Platform.OS !== "web") {
  TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const rideId = await SecureStore.getItemAsync(ACTIVE_RIDE_KEY);
    const token = await getToken();
    if (!rideId || !token) return;

    const locations = (data as { locations?: Location.LocationObject[] }).locations ?? [];
    for (const location of locations) {
      try {
        await apiFetch("/drivers/me/location", {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            ride_id: Number(rideId),
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            accuracy_meters: location.coords.accuracy,
            recorded_at: new Date(location.timestamp).toISOString(),
          }),
        });
      } catch {
        // The next location update retries when connectivity returns.
      }
    }
  });
}

/** Start location reporting only while a driver has an active assigned ride. */
export async function startRideLocationTracking(rideId: number): Promise<boolean> {
  await SecureStore.setItemAsync(ACTIVE_RIDE_KEY, String(rideId));
  if (Platform.OS === "web" || !(await TaskManager.isAvailableAsync())) return false;

  const foreground = await Location.requestForegroundPermissionsAsync();
  if (foreground.status !== "granted") return false;
  const background = await Location.requestBackgroundPermissionsAsync();
  if (background.status !== "granted") return false;

  if (!(await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK))) {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 30000,
      distanceInterval: 25,
      deferredUpdatesInterval: 0,
      deferredUpdatesDistance: 0,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      ...(Platform.OS === "android" ? {
        foregroundService: {
          notificationTitle: "CivicRide trip tracking is on",
          notificationBody: "Your location is shared with dispatch during this active ride.",
        },
      } : {}),
    });
  }
  return true;
}

export async function stopRideLocationTracking(rideId?: number): Promise<void> {
  const activeRideId = await SecureStore.getItemAsync(ACTIVE_RIDE_KEY);
  if (rideId !== undefined && activeRideId !== String(rideId)) return;
  await SecureStore.deleteItemAsync(ACTIVE_RIDE_KEY);
  if (Platform.OS !== "web" && await TaskManager.isAvailableAsync() && await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}
