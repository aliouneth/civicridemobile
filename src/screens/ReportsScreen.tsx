import React, { useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { apiFetch } from "../api";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { colors } from "../theme";

function currentMonthKey() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default function ReportsScreen() {
  const [month, setMonth] = useState(currentMonthKey());
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attesting, setAttesting] = useState(false);
  const [attestMsg, setAttestMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`/drivers/report?month=${month}`);
      setReport(res);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load.");
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  const attest = async () => {
    if (!report) return;
    const attestable = (report.rides ?? []).filter((r: any) => r.status?.code === "completed" || r.status?.code === "cancelled");
    if (attestable.length === 0) { setError("No attestable rides (only completed or cancelled)."); return; }
    setAttesting(true);
    setError(null);
    setAttestMsg(null);
    try {
      await apiFetch("/drivers/me/rides/attest", { method: "POST", body: JSON.stringify({ ride_ids: attestable.map((r: any) => r.id) }) });
      const ids = new Set(attestable.map((r: any) => r.id));
      setReport((prev: any) => {
        if (!prev) return prev;
        const rides = prev.rides.map((ride: any) => ids.has(ride.id) && !ride.attested_at ? { ...ride, attested_at: new Date().toISOString() } : ride);
        return { ...prev, rides, summary: { ...prev.summary, attested: rides.filter((r: any) => r.attested_at).length } };
      });
      setAttestMsg(`${attestable.length} ride(s) attested.`);
    } catch (e: any) {
      setError(e?.message ?? "Attestation failed.");
    } finally {
      setAttesting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.ink900 }}>Reports</Text>
      <Text style={{ fontSize: 13, color: colors.ink500 }}>Your monthly rides — count, completed/cancelled, fares, and distance.</Text>

      <Card>
        <View style={{ gap: 8 }}>
          <Input label="Month (YYYY-MM)" value={month} onChangeText={setMonth} />
          <Button title={loading ? "Loading…" : "Load report"} loading={loading} onPress={load} />
          {error ? <Text style={{ color: colors.badFg, fontSize: 13 }}>{error}</Text> : null}
        </View>
      </Card>

      {report && (
        <>
          <Text style={{ fontSize: 16, fontWeight: "600", color: colors.ink900, marginTop: 8 }}>
            {report.driver?.name} — {month}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Stat label="Total rides" value={String(report.summary?.rides ?? 0)} />
            <Stat label="Completed" value={String(report.summary?.completed ?? 0)} />
            <Stat label="Cancelled" value={String(report.summary?.cancelled ?? 0)} />
            <Stat label="Attested" value={`${report.summary?.attested ?? 0}/${(report.summary?.completed ?? 0) + (report.summary?.cancelled ?? 0)}`} />
            <Stat label="Mileage claimed" value={`${report.summary?.mileage_claimed_miles ?? report.summary?.mileage_claimed ?? 0} mi`} />
          </View>

          <View style={{ gap: 8, marginTop: 8 }}>
            {(report.rides ?? []).map((r: any) => (
              <View key={r.id} style={styles.rideRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "600", color: colors.ink900 }}>{r.passenger_info?.name}</Text>
                  <Text style={{ fontSize: 12, color: colors.ink500 }}>{new Date(r.scheduled_pickup_at.slice(0, 19).replace('T', ' ')).toLocaleString()}</Text>
                  <Text style={{ fontSize: 12, color: colors.ink500 }}>{r.status?.label ?? r.status?.code}</Text>
                  {r.attested_at ? <Text style={{ fontSize: 12, color: colors.okFg }}>Attested {new Date(r.attested_at.slice(0, 19).replace('T', ' ')).toLocaleString()}</Text> : null}
                </View>
              </View>
            ))}
          </View>

          <View style={styles.disclaimer}>
            <Text style={{ fontSize: 12, color: colors.ink600, lineHeight: 18 }}>
              I declare this account of daily expenses is true and correct. These are actual, reasonable and necessary expenses incurred by me in the performance of my duties...
            </Text>
            <View style={{ marginTop: 12 }}>
              <Button title={attesting ? "Attesting…" : "I attest"} variant="danger" loading={attesting} onPress={attest} />
            </View>
            {attestMsg ? <Text style={{ color: colors.okFg, fontSize: 13, marginTop: 8 }}>{attestMsg}</Text> : null}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={{ fontSize: 12, color: colors.ink500 }}>{label}</Text>
      <Text style={{ fontSize: 18, fontWeight: "700", color: colors.ink900, marginTop: 2 }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  stat: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, minWidth: 100, flex: 1 },
  rideRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  disclaimer: { marginTop: 16, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.badFg, backgroundColor: "#FDE8E9" },
});
