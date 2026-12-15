import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, Linking, TouchableOpacity } from "react-native";
import { useNavigation, useRoute, useFocusEffect } from "@react-navigation/native";
import { apiFetch, API_BASE, getToken } from "../api";
import { parseApiDate } from "../dates";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Select } from "../components/Select";
import { Modal } from "../components/Modal";
import { colors, statusColors } from "../theme";
import * as Location from "expo-location";
import { startRideLocationTracking, stopRideLocationTracking } from "../locationTracking";

interface Ride {
  id: number;
  status: { code: string; label: string };
  passenger_info: { name: string; phone: string; additional_riders?: number; destination_phone?: string };
  pickup_address: string;
  dropoff_address: string;
  scheduled_pickup_at: string;
  trip_type?: string;
  return_pickup_at?: string;
  return_ride_id?: number | null;
  return_ride?: { id: number; status: { code: string; label: string }; scheduled_pickup_at: string } | null;
  outbound_ride?: { id: number } | null;
  active_assignment?: {
    vehicle?: { label?: string | null; make?: string | null; model?: string | null; year?: number | null; plate?: string | null } | null;
  } | null;
  notes?: string;
  price_cents?: number;
  total_distance_miles?: number;
  gps_distance_miles?: number | null;
  events?: any[];
}

const nextDriverActions = (code: string) => {
  // map status -> actions
  const map: Record<string, { to: string; label: string }[]> = {
    assigned: [{ to: "en_route", label: "Start ride" }],
    en_route: [{ to: "at_pickup", label: "Arrived at pickup" }],
    at_pickup: [{ to: "transporting", label: "Pick up passenger" }],
    transporting: [{ to: "at_destination", label: "At Destination" }],
    at_destination: [{ to: "completed", label: "Complete ride" }],
  };
  return map[code] ?? [];
};
const previousDriverAction = (code: string) => {
  const map: Record<string, { to: string; label: string }> = {
    en_route: { to: "assigned", label: "Back" },
    at_pickup: { to: "en_route", label: "Back" },
    transporting: { to: "at_pickup", label: "Back" },
    at_destination: { to: "transporting", label: "Back" },
  };
  return map[code];
};

function vehicleLabel(v: NonNullable<NonNullable<Ride["active_assignment"]>["vehicle"]>): string {
  const name = (v.label ?? "").trim() || [v.make, v.model, v.year].filter(Boolean).join(" ");
  return v.plate ? `${name} — ${v.plate}` : name;
}

function formatMoney(cents?: number): string {
  if (cents == null) return "—";
  return `$${(cents / 100).toFixed(2)}`;
}

function localDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// The backend refuses a driver starting a ride scheduled for another day.
function isScheduledToday(iso: string): boolean {
  return localDateKey(parseApiDate(iso)) === localDateKey(new Date());
}

// Location is helpful for the transition audit trail but must never block the
// action: resolve to null if the device has no cheap fix.
async function currentCoords(): Promise<{ lat: number; lng: number } | null> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== "granted") return null;
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
    ]);
    if (!position) return null;
    return { lat: position.coords.latitude, lng: position.coords.longitude };
  } catch {
    return null;
  }
}

export default function RideDetailScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const rideId = route.params?.rideId;
  const [ride, setRide] = useState<Ride | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [incident, setIncident] = useState("");
  const [mileage, setMileage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showCancel, setShowCancel] = useState(false);
  const [showReject, setShowReject] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelReturnRide, setCancelReturnRide] = useState(false);
  const [cancelReasons, setCancelReasons] = useState<{ value: string; label: string }[]>([]);
  const [showNotes, setShowNotes] = useState(false);
  const mileageEdited = useRef(false);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<Ride>(`/rides/${rideId}`);
      setRide(r);
      if (!mileageEdited.current && r.gps_distance_miles != null && r.gps_distance_miles > 0) setMileage(String(r.gps_distance_miles));
    } catch (e: any) {
      setError(e?.message ?? "Not found");
    } finally {
      setLoading(false);
    }
  }, [rideId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  useEffect(() => {
    if (!ride) return;
    if (["completed", "cancelled"].includes(ride.status.code)) {
      void stopRideLocationTracking(ride.id);
      return;
    }
    if (!["en_route", "at_pickup", "transporting", "at_destination"].includes(ride.status.code)) return;
    let active = true;
    let subscription: Location.LocationSubscription | null = null;
    (async () => {
      const backgroundStarted = await startRideLocationTracking(ride.id);
      if (!active || backgroundStarted) return;
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!active || permission.status !== "granted") return;
      subscription = await Location.watchPositionAsync({
        accuracy: Location.Accuracy.High,
        timeInterval: 30000,
        distanceInterval: 25,
      }, (position) => {
        void apiFetch<{ gps_distance_miles?: number | null }>(`/drivers/me/location`, {
          method: "PUT",
          body: JSON.stringify({
            ride_id: ride.id,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy_meters: position.coords.accuracy,
            recorded_at: new Date(position.timestamp).toISOString(),
          }),
        }).then((result) => {
          if (!mileageEdited.current && result.gps_distance_miles != null && result.gps_distance_miles > 0) setMileage(String(result.gps_distance_miles));
        }).catch(() => {});
      });
      if (!active) subscription.remove();
    })().catch(() => {});
    return () => { active = false; subscription?.remove(); };
  }, [ride]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/cancellation-reasons`, {
          headers: { Authorization: `Bearer ${await getToken()}` },
        });
        if (res.ok) {
          const data = await res.json();
          const list = (data?.data ?? data ?? []).filter((r: any) => r.is_active).map((r: any) => ({ value: r.code, label: r.label }));
          setCancelReasons(list);
        }
      } catch {}
    })();
  }, []);

  const advance = async (to: string, extra?: { reason?: string; cancelReturnRide?: boolean }) => {
    if (to === "completed" && !mileage) { setError("Mileage claimed is required."); return; }
    setSaving(to);
    setError(null);
    try {
      const coords = await currentCoords();
      await apiFetch(`/rides/${rideId}/transition`, {
        method: "POST",
        body: JSON.stringify({
          to_code: to,
          note: note || undefined,
          incident: incident || undefined,
          reason: extra?.reason,
          cancel_return_ride: to === "cancelled" && extra?.cancelReturnRide ? true : undefined,
          lat: coords?.lat,
          lng: coords?.lng,
          mileage_claimed: to === "completed" && mileage ? Number(mileage) : undefined,
        }),
      });
      setNote(""); setIncident(""); setShowCancel(false);
      await load();
    } catch (e: any) {
      setError(e?.message ?? "Update failed.");
    } finally {
      setSaving(null);
    }
  };

  const saveNotes = async () => {
    if (!note && !incident) { setError("Enter a note or incident to save."); return; }
    setSaving("save-notes");
    setError(null);
    try {
      await apiFetch(`/drivers/me/rides/${rideId}/notes`, {
        method: "PATCH",
        body: JSON.stringify({ note, incident }),
      });
      setNote(""); setIncident("");
      await load();
    } catch (e: any) {
      setError(e?.message ?? "Save failed.");
    } finally {
      setSaving(null);
    }
  };

  /**
   * Rejecting an assignment returns the ride to the dispatch board as
   * unassigned; the driver no longer has it, so send them back to the jobs list.
   */
  const rejectAssignment = async () => {
    setSaving("unassigned");
    setError(null);
    try {
      await apiFetch(`/rides/${rideId}/transition`, {
        method: "POST",
        body: JSON.stringify({ to_code: "unassigned", reason: "Rejected by driver" }),
      });
      setShowReject(false);
      navigation.navigate("Main", { screen: "Jobs" });
    } catch (e: any) {
      setError(e?.message ?? "Could not reject the assignment.");
    } finally {
      setSaving(null);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  if (!ride) return <View style={styles.center}><Text>{error ?? "Not found"}</Text></View>;

  const isTerminal = ["completed", "cancelled"].includes(ride.status.code);
  const canStart = isScheduledToday(ride.scheduled_pickup_at);
  const actions = nextDriverActions(ride.status.code).filter((a) => a.to !== "en_route" || canStart);
  const backAction = previousDriverAction(ride.status.code);
  // A driver rejects an assignment while it is still `assigned`; once the ride
  // is under way the driver cancels instead.
  const canReject = ride.status.code === "assigned";
  const showCancelBtn = ["en_route", "at_pickup", "transporting"].includes(ride.status.code);
  const pickupTime = parseApiDate(ride.scheduled_pickup_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const openNav = (addr: string) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;
    Linking.openURL(url);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16 }}>
      {ride.trip_type === "roundtrip" && ride.return_pickup_at && (
        <View style={styles.noteBlue}>
          <Text style={{ color: colors.brand800, fontWeight: "600", fontSize: 13 }}>
            ⇄ Round trip — you bring the passenger back at {parseApiDate(ride.return_pickup_at).toLocaleString()}
            {ride.return_ride_id ? (
              <>
                {" "}(as{" "}
                <Text
                  onPress={() => navigation.push("RideDetail", { rideId: ride.return_ride_id! })}
                  style={{ textDecorationLine: "underline" }}
                >
                  ride #{ride.return_ride_id}
                </Text>
                )
              </>
            ) : " under this ride"}.
          </Text>
        </View>
      )}
      {ride.outbound_ride && (
        <View style={styles.noteGray}>
          <Text style={{ color: colors.ink500, fontSize: 13 }}>
            ↩ This is the return leg of ride #
            <Text
              onPress={() => navigation.push("RideDetail", { rideId: ride.outbound_ride!.id })}
              style={{ textDecorationLine: "underline" }}
            >
              {ride.outbound_ride.id}
            </Text>
            .
          </Text>
        </View>
      )}

      <Card style={{ marginTop: 8 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <TouchableOpacity onPress={() => Linking.openURL(`tel:${ride.passenger_info.phone}`)}>
              <Text style={{ fontSize: 18, fontWeight: "600", color: colors.brand700, textDecorationLine: "underline" }}>{ride.passenger_info.name}</Text>
            </TouchableOpacity>
            {(ride.passenger_info.additional_riders ?? 0) > 0 && (
              <Text style={{ fontSize: 13, color: colors.ink500 }}>+{ride.passenger_info.additional_riders} additional rider(s)</Text>
            )}
          </View>
          <Text style={{ fontSize: 36, fontWeight: "700", color: colors.ink900 }}>{pickupTime}</Text>
        </View>

        <View style={{ borderTopWidth: 1, borderTopColor: colors.line, marginTop: 12, paddingTop: 12, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: colors.ink500 }}>Status</Text>
            <View style={{ backgroundColor: statusColors(ride.status?.code ?? "").bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: statusColors(ride.status?.code ?? "").fg }}>{ride.status?.label ?? ride.status?.code ?? "Unknown"}</Text>
            </View>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Pickup</Text>
            <TouchableOpacity onPress={() => openNav(ride.pickup_address)}><Text style={styles.link}>{ride.pickup_address} ↗</Text></TouchableOpacity>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Drop-off</Text>
            <TouchableOpacity onPress={() => openNav(ride.dropoff_address)}><Text style={styles.link}>{ride.dropoff_address} ↗</Text></TouchableOpacity>
          </View>
          {ride.passenger_info.destination_phone && (
            <View style={styles.row}>
              <Text style={styles.label}>Dest. phone</Text>
              <TouchableOpacity onPress={() => Linking.openURL(`tel:${ride.passenger_info.destination_phone}`)}>
                <Text style={styles.link}>{ride.passenger_info.destination_phone}</Text>
              </TouchableOpacity>
            </View>
          )}
          {ride.notes && (
            <View style={styles.row}><Text style={styles.label}>Notes</Text><Text style={{ flex: 1, color: colors.ink900 }}>{ride.notes}</Text></View>
          )}
          {ride.active_assignment?.vehicle && (
            <View style={styles.row}><Text style={styles.label}>Vehicle</Text><Text style={{ flex: 1, color: colors.ink900 }}>{vehicleLabel(ride.active_assignment.vehicle)}</Text></View>
          )}
          {ride.price_cents != null && (
            <View style={styles.row}><Text style={styles.label}>Fare</Text><Text style={{ color: colors.ink900 }}>{formatMoney(ride.price_cents)}</Text></View>
          )}
          {ride.total_distance_miles != null && (
            <View style={styles.row}><Text style={styles.label}>Distance</Text><Text style={{ color: colors.ink900 }}>{ride.total_distance_miles} mi</Text></View>
          )}
          {ride.gps_distance_miles != null && (
            <View style={styles.row}><Text style={styles.label}>GPS tracked</Text><Text style={{ color: colors.ink900 }}>{ride.gps_distance_miles} mi</Text></View>
          )}
        </View>

        {/* Execution controls */}
        {!isTerminal || showCancelBtn ? (
          <View style={{ marginTop: 16, gap: 12 }}>
            <TouchableOpacity onPress={() => setShowNotes((v) => !v)} style={styles.details}>
              <Text style={{ fontWeight: "600", color: colors.ink900, fontSize: 14 }}>Add a note or incident (optional)</Text>
            </TouchableOpacity>
            {showNotes && (
              <View style={{ gap: 8 }}>
                <Input label="Note" value={note} onChangeText={setNote} placeholder="Gate B, passenger called…" multiline />
                <Input label="Incident" value={incident} onChangeText={setIncident} placeholder="Flat tire, delay 15 min…" multiline />
                <Button title="Save note" variant="accent" loading={saving === "save-notes"} onPress={saveNotes} style={{ backgroundColor: colors.okFg }} />
              </View>
            )}

            {actions.some((a) => a.to === "completed") && (
              <Input label="Mileage Claimed" value={mileage} onChangeText={(value: string) => { mileageEdited.current = true; setMileage(value); }} placeholder="Miles claimed" keyboardType="numeric" hint={ride.gps_distance_miles != null ? `GPS tracked ${ride.gps_distance_miles} mi so far. Adjust if needed.` : "GPS tracking will suggest the distance when updates are available."} />
            )}

            {canReject && (
              <>
                <Button
                  title="Reject Assignment"
                  variant="danger"
                  loading={saving === "unassigned"}
                  onPress={() => setShowReject(true)}
                  style={{ width: "100%", borderWidth: 1, borderColor: colors.badFg }}
                />
                <Modal
                  visible={showReject}
                  title="Reject this assignment?"
                  body="The ride returns to the dispatch board as unassigned and the dispatcher is notified. This cannot be undone."
                  confirmLabel="Yes, reject assignment"
                  cancelLabel="Keep assignment"
                  confirming={saving === "unassigned"}
                  onConfirm={rejectAssignment}
                  onClose={() => setShowReject(false)}
                />
              </>
            )}

            {(actions.length > 0 || backAction) && (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                {backAction && (
                  <TouchableOpacity style={styles.backBtn} onPress={() => advance(backAction.to)} disabled={!!saving}>
                    <Text style={{ fontSize: 20, color: colors.ink500 }}>←</Text>
                  </TouchableOpacity>
                )}
                <View style={{ flex: 1, gap: 8 }}>
                  {actions.map((a) => (
                    <Button key={a.to} title={a.label} loading={saving === a.to} onPress={() => advance(a.to)} style={{ width: "100%" }} />
                  ))}
                </View>
              </View>
            )}

            {showCancelBtn && (
              <>
                <Button title="Cancel ride" variant="danger" loading={saving === "cancelled"} onPress={() => setShowCancel(true)} style={{ width: "100%", borderWidth: 1, borderColor: colors.badFg }} />
                <Modal
                  visible={showCancel}
                  title="Cancel this ride?"
                  body="This action cannot be undone. Please select a reason for cancellation."
                  confirmLabel="Confirm cancellation"
                  cancelLabel="Keep ride"
                  confirming={saving === "cancelled"}
                  onConfirm={() => {
                    if (!cancelReason) { setError("Please select a cancellation reason."); return; }
                    advance("cancelled", { reason: cancelReason, cancelReturnRide });
                  }}
                  onClose={() => { setShowCancel(false); setCancelReason(""); setCancelReturnRide(false); }}
                >
                  <Select label="Cancellation reason" value={cancelReason} onChange={(e: any) => setCancelReason(e.target.value)} options={cancelReasons} />
                  {cancelReasons.length === 0 && <Text style={{ fontSize: 13, color: colors.ink500, marginTop: 8 }}>No predefined reasons available.</Text>}
                  {ride.return_ride && !["completed", "cancelled"].includes(ride.return_ride.status.code) ? (
                    <TouchableOpacity
                      onPress={() => setCancelReturnRide((value) => !value)}
                      style={styles.checkRow}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: cancelReturnRide }}
                    >
                      <View style={[styles.checkBox, cancelReturnRide && styles.checkBoxOn]}>
                        {cancelReturnRide ? <Text style={styles.checkMark}>✓</Text> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.checkLabel}>Also cancel return ride #{ride.return_ride.id}</Text>
                        <Text style={{ fontSize: 12, color: colors.ink500 }}>
                          {parseApiDate(ride.return_ride.scheduled_pickup_at).toLocaleString()} · {ride.return_ride.status.label}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ) : null}
                </Modal>
              </>
            )}
          </View>
        ) : null}

        {error ? <Text style={{ color: colors.badFg, fontSize: 13, marginTop: 8 }}>{error}</Text> : null}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.paper },
  row: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  label: { width: 72, fontSize: 13, fontWeight: "600", color: colors.ink500 },
  link: { color: colors.brand700, fontWeight: "500", textDecorationLine: "underline", flex: 1 },
  noteBlue: { backgroundColor: colors.brand50, borderWidth: 1, borderColor: colors.brand200, borderRadius: 12, padding: 12, marginBottom: 8 },
  noteGray: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, marginBottom: 8 },
  details: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 12, backgroundColor: colors.card },
  backBtn: { width: 40, height: 40, borderRadius: 8, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 12, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  checkBox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  checkBoxOn: { borderColor: colors.brand700, backgroundColor: colors.brand700 },
  checkMark: { color: colors.card, fontWeight: "700", fontSize: 14 },
  checkLabel: { fontSize: 14, fontWeight: "600", color: colors.ink900 },
});
