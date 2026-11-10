import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { apiFetch } from "../api";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { colors } from "../theme";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface Window { weekday: number; start_time: string; end_time: string; }

export default function ShiftsScreen() {
  const navigation = useNavigation<any>();
  const [windows, setWindows] = useState<Window[]>([{ weekday: 1, start_time: "08:00", end_time: "17:00" }]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const me = await apiFetch<any>("/auth/me");
        const avail = me?.driver_profile?.availability;
        if (avail && avail.length > 0) {
          setWindows(avail.map((w: any) => ({ weekday: w.weekday, start_time: w.start_time.slice(0, 5), end_time: w.end_time.slice(0, 5) })));
        }
      } catch {}
      finally { setLoading(false); }
    })();
  }, []);

  const set = (i: number, patch: Partial<Window>) => {
    setWindows((w) => w.map((row, j) => (j === i ? { ...row, ...patch } : row)));
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/drivers/availability", { method: "PUT", body: JSON.stringify({ windows }) });
      setSaved(true);
    } catch (e: any) {
      setError(e?.message ?? "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.ink900 }}>My shifts</Text>
      <Text style={{ fontSize: 13, color: colors.ink500 }}>Dispatch only offers you rides inside these windows.</Text>

      {windows.map((w, i) => (
        <Card key={i} style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: colors.ink500 }}>Day</Text>
            <TouchableOpacity onPress={() => setWindows((ws) => ws.filter((_, j) => j !== i))}>
              <Text style={{ color: colors.badFg, fontSize: 18 }}>×</Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
            {DAYS.map((d, n) => (
              <TouchableOpacity key={n} onPress={() => set(i, { weekday: n })} style={[styles.dayChip, w.weekday === n && styles.dayChipActive]}>
                <Text style={{ fontSize: 12, color: w.weekday === n ? "#fff" : colors.ink900 }}>{d.slice(0, 3)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Input label="From" value={w.start_time} onChangeText={(v: string) => set(i, { start_time: v })} /></View>
            <View style={{ flex: 1 }}><Input label="To" value={w.end_time} onChangeText={(v: string) => set(i, { end_time: v })} /></View>
          </View>
        </Card>
      ))}

      <Button title="+ Add window" variant="ghost" onPress={() => setWindows((w) => [...w, { weekday: 1, start_time: "08:00", end_time: "17:00" }])} style={{ borderWidth: 1, borderColor: colors.line }} />

      {error ? <Text style={{ color: colors.badFg }}>{error}</Text> : null}
      {saved ? <Text style={{ color: colors.okFg }}>Availability saved.</Text> : null}
      <Button title={saving ? "Saving…" : "Save shifts"} loading={saving} onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.paper },
  dayChip: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  dayChipActive: { backgroundColor: colors.brand600, borderColor: colors.brand600 },
});