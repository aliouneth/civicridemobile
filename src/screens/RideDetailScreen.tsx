import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, Linking, TextInput, TouchableOpacity, Alert } from "react-native";
import { useRoute, useNavigation } from "@react-navigation/native";
import { apiFetch, API_BASE, getToken } from "../api";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Select } from "../components/Select";
import { Modal } from "../components/Modal";
import { colors, statusColors } from "../theme";

interface Ride {
  id: number;
  status: { code: string; label: string };
  passenger_info: { name: string; phone: string; additional_riders?: number; destination_phone?: string };
  pickup_address: string;
  dropoff_address: string;
  scheduled_pickup_at: string;
  trip_type?: string;
  return_pickup_at?: string;
  return_ride_id?: number;
  outbound_ride?: { id: number };
  notes?: string;
  price_cents?: number;
  total_distance_miles?: number;
  events?: any[];
}

const nextDriverActions = (code: string) => {
  // map status -> actions
  const map: Record<string, { to: string; label: string }[]> = {
    assigned: [{ to: "en_route", label: "Start ride" }],
    en_route: [{ to: "at_pickup", label: "Arrived at pickup" }],
    at_pickup: [{ to: "transporting", label: "Pick up passenger" }],
    transporting: [{ to: "completed", label: "Complete ride" }],
  };
  return map[code] ?? [];
};
const previousDriverAction = (code: string) => {
  const map: Record<string, { to: string; label: string }> = {
    en_route: { to: "assigned", label: "Back" },
    at_pickup: { to: "en_route", label: "Back" },
    transporting: { to: "at_pickup", label: "Back" },
  };
  return map[code];
};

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
  const [cancelReason, setCancelReason] = useState("");
  const [cancelReasons, setCancelReasons] = useState<{ value: string; label: string }[]>([]);
  const [showNotes, setShowNotes] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await apiFetch<Ride>(`/rides/${rideId}`);
      setRide(r);
    } catch (e: any) {
      setError(e?.message ?? "Not found");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [rideId]);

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

  const advance = async (to: string, extra?: { reason?: string }) => {
    if (to === "completed" && !mileage) { setError("Mileage claimed is required."); return; }
    setSaving(to);
    setError(null);
    try {
      const res = await apiFetch(`/rides/${rideId}/transition`, {
        method: "POST",
        body: JSON.stringify({
          to_code: to,
          note: note || undefined,
          incident: incident || undefined,
          reason: extra?.reason,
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

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  if (!ride) return <View style={styles.center}><Text>{error ?? "Not found"}</Text></View>;

  const isTerminal = ["completed", "cancelled"].includes(ride.status.code);
  const actions = nextDriverActions(ride.status.code);
  const backAction = previousDriverAction(ride.status.code);
  const showCancelBtn = ["assigned", "en_route", "at_pickup", "transporting"].includes(ride.status.code);
  const pickupTime = new Date(ride.scheduled_pickup_at.slice(0, 19).replace('T', ' ')).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const openNav = (addr: string) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;
    Linking.openURL(url);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
      </View>

      {ride.trip_type === "roundtrip" && ride.return_pickup_at && (
        <View style={styles.noteBlue}>
          <Text style={{ color: colors.brand800, fontWeight: "600", fontSize: 13 }}>Round trip — you bring the passenger back at {new Date(ride.return_pickup_at.slice(0, 19).replace('T', ' ')).toLocaleString()}.</Text>
        </View>
      )}
      {ride.outbound_ride && (
        <View style={styles.noteGray}>
          <Text style={{ color: colors.ink500, fontSize: 13 }}>This is a return leg.</Text>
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
          {ride.total_distance_miles != null && (
            <View style={styles.row}><Text style={styles.label}>Distance</Text><Text style={{ color: colors.ink900 }}>{ride.total_distance_miles} mi</Text></View>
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
              <Input label="Mileage Claimed" value={mileage} onChangeText={setMileage} placeholder="Miles claimed" keyboardType="numeric" hint="Miles claimed for this ride." />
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
                    advance("cancelled", { reason: cancelReason });
                  }}
                  onClose={() => { setShowCancel(false); setCancelReason(""); }}
                >
                  <Select label="Cancellation reason" value={cancelReason} onChange={(e: any) => setCancelReason(e.target.value)} options={cancelReasons} />
                  {cancelReasons.length === 0 && <Text style={{ fontSize: 13, color: colors.ink500, marginTop: 8 }}>No predefined reasons available.</Text>}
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
});
