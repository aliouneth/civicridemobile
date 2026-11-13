import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity, RefreshControl } from "react-native";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { apiFetch } from "../api";
import { parseApiDate } from "../dates";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { colors } from "../theme";

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default function HistoryScreen() {
  const navigation = useNavigation<any>();
  const [month, setMonth] = useState(currentMonthKey());
  const [rides, setRides] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (m: string, isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: any[] }>(`/drivers/me/rides?status=completed&month=${m}`);
      setRides(res?.data ?? []);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load");
    } finally {
    if (isRefresh) setRefreshing(false); else setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { load(month); }, [month]));

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(month, true)} />}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.ink900 }}>Completed rides</Text>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}><Input label="Month (YYYY-MM)" value={month} onChangeText={setMonth} /></View>
        <Button title="Show" onPress={() => load(month)} />
      </View>
      {loading ? <ActivityIndicator /> : null}
      {error ? <Text style={{ color: colors.badFg }}>{error}</Text> : null}
      {!loading && rides.length === 0 ? (
        <Text style={{ color: colors.ink500, textAlign: "center", marginTop: 24 }}>No completed rides for this month.</Text>
      ) : null}
      {rides.map((r) => (
        <TouchableOpacity key={r.id} style={styles.row} onPress={() => navigation.navigate("RideDetail", { rideId: r.id })}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "600", color: colors.ink900 }}>{r.passenger_info?.name}</Text>
            <Text style={{ fontSize: 12, color: colors.ink500 }}>{parseApiDate(r.scheduled_pickup_at).toLocaleString()}</Text>
            <Text style={{ fontSize: 12, color: colors.ink500 }} >{r.pickup_address} → {r.dropoff_address}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  row: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, marginTop: 8 },
});
