import React, { useCallback, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, RefreshControl } from "react-native";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { apiFetch, API_BASE, getToken } from "../api";
import { parseApiDate } from "../dates";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { colors, statusColors } from "../theme";

interface Ride {
  id: number;
  status: { code: string; label: string };
  passenger_info: { name: string; phone: string; additional_riders?: number };
  pickup_address: string;
  dropoff_address: string;
  scheduled_pickup_at: string;
  trip_type?: string;
  return_pickup_at?: string;
  price_cents?: number;
  total_distance_miles?: number;
}

const OPEN_STATUSES = ["assigned", "en_route", "at_pickup", "transporting", "at_destination"];
const IN_PROGRESS = ["en_route", "at_pickup", "transporting", "at_destination"];

function localDateKey(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export default function HomeScreen() {
  const navigation = useNavigation<any>();
  const [today, setToday] = useState<Ride[]>([]);
  const [later, setLater] = useState<Ride[]>([]);
  const [completedToday, setCompletedToday] = useState<Ride[]>([]);
  const [open, setOpen] = useState<Ride[] | null>(null);
  const [selfAssign, setSelfAssign] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availOpen, setAvailOpen] = useState(false);

  const load = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const todayKey = localDateKey();
      const [t, l, c, o, tenant] = await Promise.all([
        apiFetch<{ data: Ride[] }>("/drivers/me/rides?scope=today").catch(() => null),
        apiFetch<{ data: Ride[] }>("/drivers/me/rides?scope=later").catch(() => null),
        apiFetch<{ data: Ride[] }>(`/drivers/me/rides?status=completed&month=${todayKey.slice(0, 7)}&sort=desc`).catch(() => null),
        apiFetch<{ data: Ride[] }>("/rides?status=pending&scope=upcoming").catch(() => null),
        apiFetch<{ settings?: { allow_driver_self_assignment?: boolean } }>("/tenant").catch(() => null),
      ]);
      const openRides = (page: any) => (page?.data ?? []).filter((r: Ride) => OPEN_STATUSES.includes(r.status.code));
      setToday(openRides(t));
      setLater(openRides(l));
      setCompletedToday((c?.data ?? []).filter((r: Ride) => localDateKey(parseApiDate(r.scheduled_pickup_at)) === todayKey));
      setOpen(o ? (o.data ?? []) : null);
      setSelfAssign(tenant?.settings?.allow_driver_self_assignment === true);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load");
    } finally {
    if (isRefresh) setRefreshing(false); else setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { load(); }, []));

  const nowRides = today.filter((r) => IN_PROGRESS.includes(r.status.code));
  const todayList = today.filter((r) => !IN_PROGRESS.includes(r.status.code));
  const hasWork = nowRides.length > 0 || todayList.length > 0 || later.length > 0 || completedToday.length > 0;

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}>
      {error ? <Text style={{ color: colors.badFg }}>{error}</Text> : null}
      {error ? <TouchableOpacity onPress={() => load()} style={{ marginTop: 8 }}><Text style={{ color: colors.brand600, fontWeight: "600" }}>Retry</Text></TouchableOpacity> : null}

      {!hasWork ? (
        <Card style={{ marginTop: 16 }}>
          <Text style={styles.emptyTitle}>No rides scheduled</Text>
          <Text style={styles.emptyBody}>Nothing is on your schedule today. Check the available rides below, or wait for dispatch to assign you one.</Text>
        </Card>
      ) : (
        <>
          {nowRides.length > 0 && (
            <View style={{ marginTop: 16 }}>
              <Text style={styles.section}>Now</Text>
              {nowRides.map((r) => <RideCard key={r.id} ride={r} onPress={() => navigation.navigate("RideDetail", { rideId: r.id })} />)}
            </View>
          )}
          {todayList.length > 0 && (
            <View style={{ marginTop: 8 }}>
              <Text style={styles.section}>Today</Text>
              {todayList.map((r) => <RideCard key={r.id} ride={r} onPress={() => navigation.navigate("RideDetail", { rideId: r.id })} />)}
            </View>
          )}
          {later.length > 0 && (
            <View style={{ marginTop: 16 }}>
              <Text style={styles.section}>Upcoming</Text>
              {later.map((r) => <RideCard key={r.id} ride={r} onPress={() => navigation.navigate("RideDetail", { rideId: r.id })} />)}
            </View>
          )}
          {completedToday.length > 0 && (
            <View style={{ marginTop: 16 }}>
              <Text style={styles.section}>Completed today</Text>
              {completedToday.map((r) => <RideCard key={r.id} ride={r} onPress={() => navigation.navigate("RideDetail", { rideId: r.id })} />)}
            </View>
          )}
        </>
      )}

      {open !== null && (
        <View style={{ marginTop: 24 }}>
          <TouchableOpacity style={styles.accordion} onPress={() => setAvailOpen((v) => !v)}>
            <Text style={styles.accordionText}>{availOpen ? "Hide available rides" : "Available rides"}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={styles.badge}><Text style={styles.badgeText}>{open.length}</Text></View>
              <Text style={{ color: colors.ink500 }}>{availOpen ? "Hide" : "Show"}</Text>
            </View>
          </TouchableOpacity>
          {availOpen && open.length === 0 && (
            <Text style={{ color: colors.ink500, fontSize: 14, marginTop: 12 }}>No available rides right now.</Text>
          )}
          {availOpen && open.map((r) => (
            <Card key={r.id} style={{ marginTop: 12 }}>
              <RideCard ride={r} onPress={() => navigation.navigate("RideDetail", { rideId: r.id })} />
              <View style={{ marginTop: 12 }}>
                {selfAssign ? (
                  <ClaimButton rideId={r.id} onClaimed={() => navigation.navigate("RideDetail", { rideId: r.id })} />
                ) : (
                  <Text style={{ textAlign: "center", color: colors.ink500, fontSize: 14 }}>Self-assignment is disabled by your agency.</Text>
                )}
              </View>
            </Card>
          ))}
        </View>
      )}

      <TouchableOpacity style={styles.historyLink} onPress={() => navigation.navigate("History")}>
        <Text style={{ fontWeight: "600", color: colors.ink900 }}>Completed rides</Text>
        <Text style={{ color: colors.ink500 }}>›</Text>
      </TouchableOpacity>

      <Text style={styles.thanks}>
        Thank you so much for volunteering! You make a difference in many lives!
      </Text>
    </ScrollView>
  );
}

function RideCard({ ride, onPress }: { ride: Ride; onPress: () => void }) {
  const pickupAt = parseApiDate(ride.scheduled_pickup_at);
  const pickupTime = pickupAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const pickupDate = pickupAt.toLocaleDateString([], { month: "short", day: "numeric" });
  return (
    <TouchableOpacity onPress={onPress} style={styles.rideCard}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontWeight: "600", color: colors.ink900, flex: 1 }}>
          {ride.passenger_info.name}{(ride.passenger_info.additional_riders ?? 0) > 0 ? ` +${ride.passenger_info.additional_riders}` : ""}
        </Text>
        <Text style={{ fontSize: 12, color: colors.ink500, marginHorizontal: 8 }}>{pickupDate}</Text>
  <Text style={{ fontSize: 22, fontWeight: "700", color: colors.ink900 }}>{pickupTime}</Text>
      </View>
      <Text style={{ color: colors.ink500, fontSize: 12, marginTop: 4 }}>{ride.pickup_address} to {ride.dropoff_address}</Text>
      {ride.trip_type === "roundtrip" && (
        <Text style={{ color: colors.brand800, fontSize: 12, fontWeight: "600", marginTop: 4 }}>
          ⇄ Round trip{ride.return_pickup_at ? ` · back ${parseApiDate(ride.return_pickup_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}
        </Text>
      )}
      <View style={{ marginTop: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: colors.ink900, fontSize: 13, fontWeight: "700" }}>{formatMoney(ride.price_cents)}</Text>
        <View style={{ backgroundColor: statusColors(ride.status?.code ?? "").bg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
          <Text style={{ color: statusColors(ride.status?.code ?? "").fg, fontSize: 11, fontWeight: "700" }}>{ride.status?.label ?? ride.status?.code}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

function formatMoney(cents?: number | null): string {
  if (cents == null) return "—";
  return `$${(cents / 100).toFixed(2)}`;
}

function ClaimButton({ rideId, onClaimed }: { rideId: number; onClaimed: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const claim = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/rides/${rideId}/self-assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getToken()}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message ?? "Could not claim this ride.");
      }
      onClaimed();
    } catch (e: any) {
      setError(e?.message ?? "Could not claim this ride.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <View>
      <Button title="Claim this ride" variant="accent" loading={saving} onPress={claim} style={{ width: "100%" }} />
      {error ? <Text style={{ color: colors.badFg, fontSize: 13, marginTop: 4 }}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.paper },
  section: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, color: colors.ink500, marginBottom: 8 },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: colors.ink900 },
  emptyBody: { fontSize: 14, color: colors.ink500, marginTop: 4 },
  accordion: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 12, minHeight: 48 },
  accordionText: { fontWeight: "600", color: colors.ink900 },
  badge: { backgroundColor: "#E8ECF2", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 13, fontWeight: "700", color: colors.ink900 },
  rideCard: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, marginTop: 8 },
  historyLink: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 12, marginTop: 24, minHeight: 48 },
  thanks: { marginTop: 24, marginBottom: 8, textAlign: "center", fontSize: 14, fontWeight: "500", color: colors.ink500 },
});
