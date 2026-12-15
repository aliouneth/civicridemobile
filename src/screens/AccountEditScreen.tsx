import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { apiFetch } from "../api";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { colors } from "../theme";

export default function AccountEditScreen() {
  const navigation = useNavigation<any>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [assignedVehicle, setAssignedVehicle] = useState<any>(null);
  const [agencyOwnsFleet, setAgencyOwnsFleet] = useState(false);
  const [form, setForm] = useState({
    name: "", email: "", phone: "",
    license_number: "", license_expiry: "",
    vehicle_make: "", vehicle_model: "", vehicle_year: "", vehicle_color: "", vehicle_plate: "",
  });

  useEffect(() => {
    (async () => {
      try {
        const [me, tenant] = await Promise.all([
          apiFetch<any>("/auth/me"),
          apiFetch<any>("/tenant").catch(() => null),
        ]);
        const p = me?.driver_profile;
        setAssignedVehicle(p?.default_vehicle ?? null);
        setAgencyOwnsFleet(tenant?.settings?.agency_owns_fleet === true);
        setForm({
          name: me?.name ?? "",
          email: me?.email ?? "",
          phone: me?.phone ?? "",
          license_number: p?.license_number ?? "",
          license_expiry: p?.license_expiry?.slice(0, 10) ?? "",
          vehicle_make: p?.vehicle_make ?? "",
          vehicle_model: p?.vehicle_model ?? "",
          vehicle_year: p?.vehicle_year != null ? String(p.vehicle_year) : "",
          vehicle_color: p?.vehicle_color ?? "",
          vehicle_plate: p?.vehicle_plate ?? "",
        });
      } catch {}
      finally { setLoading(false); }
    })();
  }, []);

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      const payload = {
        ...form,
        vehicle_year: form.vehicle_year === "" ? null : Number(form.vehicle_year),
      };
      await apiFetch("/drivers/me", { method: "PUT", body: JSON.stringify(payload) });
      navigation.goBack();
    } catch (e: any) {
      setError(e?.message ?? "Update failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;

  const fields: { key: string; label: string; type?: string }[] = [
    { key: "name", label: "Full name" },
    { key: "email", label: "Work email", type: "email-address" },
    { key: "phone", label: "Phone", type: "phone-pad" },
    { key: "license_number", label: "License number" },
    { key: "license_expiry", label: "License expiry" },
    { key: "vehicle_make", label: "Vehicle make" },
    { key: "vehicle_model", label: "Vehicle model" },
    { key: "vehicle_year", label: "Vehicle year", type: "numeric" },
    { key: "vehicle_color", label: "Vehicle color" },
    { key: "vehicle_plate", label: "License plate" },
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {fields.map((f) => (
        <View key={f.key} style={{ gap: 12 }}>
          {f.key === "vehicle_make" && assignedVehicle ? (
            <Text style={styles.note}>Agency vehicle: <Text style={{ fontWeight: "700" }}>{vehicleLabel(assignedVehicle)}</Text></Text>
          ) : null}
          {f.key === "vehicle_make" && !assignedVehicle && agencyOwnsFleet ? (
            <Text style={styles.note}>Your agency provides vehicles. Personal vehicle details are optional.</Text>
          ) : null}
          <Input label={vehicleFieldLabel(f, assignedVehicle, agencyOwnsFleet)} value={(form as any)[f.key]} onChangeText={(v: string) => set(f.key, v)} keyboardType={f.type as any} error={fieldErrors[f.key]} />
        </View>
      ))}
      {error ? <Text style={{ color: colors.badFg }}>{error}</Text> : null}
      <View style={{ gap: 8, marginTop: 8 }}>
        <Button title={saving ? "Saving…" : "Save changes"} loading={saving} onPress={submit} />
        <Button title="Cancel" variant="ghost" onPress={() => navigation.goBack()} disabled={saving} style={{ borderWidth: 1, borderColor: colors.line }} />
      </View>
    </ScrollView>
  );
}

function vehicleLabel(v: any): string {
  const name = String(v?.label ?? "").trim() || [v?.make, v?.model, v?.year].filter(Boolean).join(" ");
  return v?.plate ? `${name} — ${v.plate}` : name;
}

const VEHICLE_KEYS = ["vehicle_make", "vehicle_model", "vehicle_year", "vehicle_color", "vehicle_plate"];

function vehicleFieldLabel(
  field: { key: string; label: string },
  assigned: any,
  agencyOwnsFleet: boolean,
): string {
  if (!VEHICLE_KEYS.includes(field.key)) return field.label;
  // An agency vehicle or a fleet-owning agency makes personal details optional.
  const required = !(agencyOwnsFleet || assigned);
  return required ? field.label : `${field.label} (optional)`;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.paper },
  note: { fontSize: 13, color: colors.ink600, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 12 },
});
