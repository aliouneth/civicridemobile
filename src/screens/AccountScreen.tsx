import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity, Alert, Linking } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useAuth } from "../auth";
import { apiFetch, API_BASE, getToken } from "../api";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import * as DocumentPicker from "expo-document-picker";
import { colors } from "../theme";

export default function AccountScreen() {
  const navigation = useNavigation<any>();
  const { user, logout } = useAuth();
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [docType, setDocType] = useState("license");
  const [uploading, setUploading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docMsg, setDocMsg] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [savingHome, setSavingHome] = useState(false);
  const [homeMsg, setHomeMsg] = useState<string | null>(null);
  const [homeErr, setHomeErr] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const m = await apiFetch<any>("/auth/me");
      setMe(m);
      const p = m?.driver_profile;
      setAddress(p?.home_address ?? "");
      setLat(p?.home_lat != null ? String(p.home_lat) : "");
      setLng(p?.home_lng != null ? String(p.home_lng) : "");
    } catch {}
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const uploadDoc = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"] });
      if (res.canceled) return;
      const file = res.assets[0];
      setUploading(true);
      setDocError(null);
      setDocMsg(null);
      const form = new FormData();
      form.append("type", docType);
      form.append("file", { uri: file.uri, name: file.name, type: file.mimeType ?? "application/octet-stream" } as any);
      const r = await fetch(`${API_BASE}/drivers/me/documents`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await getToken()}` },
        body: form,
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({}));
        throw new Error(body?.message ?? "Upload failed.");
      }
      setDocMsg(`${docType} uploaded.`);
      await load();
    } catch (e: any) {
      setDocError(e?.message ?? "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const openDoc = async (doc: any) => {
    try {
      const r = await apiFetch<{ url: string }>(`/drivers/me/documents/${doc.id}`);
      Linking.openURL(r.url);
    } catch {
      Alert.alert("Could not open document");
    }
  };

  const saveHome = async () => {
    setSavingHome(true);
    setHomeErr(null);
    setHomeMsg(null);
    try {
      await apiFetch("/drivers/me/home", {
        method: "PUT",
        body: JSON.stringify({ home_address: address, home_lat: lat ? Number(lat) : null, home_lng: lng ? Number(lng) : null }),
      });
      setHomeMsg("Home address saved.");
      await load();
    } catch (e: any) {
      setHomeErr(e?.message ?? "Save failed.");
    } finally {
      setSavingHome(false);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;

  const profile = me?.driver_profile;
  const isApproved = profile?.onboarding_status === "approved";

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <Text style={{ fontSize: 22, fontWeight: "700", color: colors.ink900 }}>Account</Text>
        <TouchableOpacity onPress={() => navigation.navigate("AccountEdit")} style={styles.editBtn}>
          <Text style={{ color: "#fff", fontWeight: "600", fontSize: 14 }}>Edit My Info</Text>
        </TouchableOpacity>
      </View>

      <Card style={{ marginTop: 4 }}>
        <View style={{ gap: 6 }}>
          <Row label="Name" value={me?.name} />
          <Row label="Email" value={me?.email} />
          <Row label="Role" value={me?.role?.name} />
        </View>
      </Card>

      {!isApproved && (
        <View style={styles.pendingBox}>
          <Text style={{ fontWeight: "600", color: "#8A5A00" }}>Registration pending approval</Text>
          <Text style={{ fontSize: 13, color: "#8A5A00", marginTop: 2 }}>Your registration is being reviewed. You can update your info and upload documents in the Account section.</Text>
        </View>
      )}

      {profile && (
        <>
          <Card style={{ marginTop: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink900, marginBottom: 8 }}>Documents</Text>
            <Text style={{ fontSize: 13, color: colors.ink500, marginBottom: 12 }}>License, insurance, registration, or background check files.</Text>
            {(profile.documents ?? []).length > 0 && (
              <View style={{ gap: 8, marginBottom: 12 }}>
                {(profile.documents ?? []).map((d: any) => (
                  <View key={d.id} style={styles.docRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: "600", color: colors.ink900 }}>{docLabel(d.type)}</Text>
                      <Text style={{ fontSize: 12, color: colors.ink500 }}>{d.file_path.split("/").pop()}</Text>
                    </View>
                    <TouchableOpacity onPress={() => openDoc(d)} style={styles.viewBtn}>
                      <Text style={{ color: colors.brand600, fontWeight: "600", fontSize: 13 }}>View</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.ink500 }}>Document type</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {["license", "insurance", "vehicle_registration", "background_check", "other"].map((t) => (
                  <TouchableOpacity key={t} onPress={() => setDocType(t)} style={[styles.chip, docType === t && styles.chipActive]}>
                    <Text style={{ fontSize: 12, color: docType === t ? "#fff" : colors.ink900 }}>{docLabel(t)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Button title={uploading ? "Uploading…" : "Pick & Upload Doc"} loading={uploading} onPress={uploadDoc} />
              {docMsg ? <Text style={{ color: colors.okFg, fontSize: 13 }}>{docMsg}</Text> : null}
              {docError ? <Text style={{ color: colors.badFg, fontSize: 13 }}>{docError}</Text> : null}
            </View>
          </Card>

          <Card style={{ marginTop: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink900, marginBottom: 8 }}>Home base</Text>
            <Text style={{ fontSize: 13, color: colors.ink500, marginBottom: 12 }}>Home base drives total ride mileage (home → pickup → drop-off → home).</Text>
            <Input label="Home address" value={address} onChangeText={setAddress} placeholder="123 Main St, Springfield" />
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              <View style={{ flex: 1 }}><Input label="Latitude" value={lat} onChangeText={setLat} keyboardType="numeric" /></View>
              <View style={{ flex: 1 }}><Input label="Longitude" value={lng} onChangeText={setLng} keyboardType="numeric" /></View>
            </View>
            {homeErr ? <Text style={{ color: colors.badFg, fontSize: 13, marginTop: 4 }}>{homeErr}</Text> : null}
            {homeMsg ? <Text style={{ color: colors.brand700, fontSize: 13, marginTop: 4 }}>{homeMsg}</Text> : null}
            <View style={{ marginTop: 12 }}>
              <Button title={savingHome ? "Saving…" : "Save home address"} loading={savingHome} onPress={saveHome} />
            </View>
          </Card>

          {profile.availability && profile.availability.length > 0 && (
            <Card style={{ marginTop: 16 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink900, marginBottom: 8 }}>Shifts</Text>
              {profile.availability.map((w: any, i: number) => (
                <Text key={i} style={{ fontSize: 13, color: colors.ink900 }}>{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][w.weekday]} {w.start_time?.slice(0,5)}–{w.end_time?.slice(0,5)}</Text>
              ))}
            </Card>
          )}
        </>
      )}

      <View style={{ marginTop: 24 }}>
        <Button title="Log out" variant="ghost" onPress={logout} style={{ width: "100%", borderWidth: 1, borderColor: colors.line }} />
      </View>
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: any }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Text style={{ width: 64, fontSize: 13, fontWeight: "600", color: colors.ink500 }}>{label}</Text>
      <Text style={{ flex: 1, color: colors.ink900 }}>{value ?? "—"}</Text>
    </View>
  );
}
function docLabel(t: string) {
  return ({ license: "License", insurance: "Insurance", vehicle_registration: "Vehicle Registration", background_check: "Background Check", other: "Other" } as any)[t] ?? t;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.paper },
  editBtn: { backgroundColor: colors.brand600, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  pendingBox: { marginTop: 12, padding: 12, borderRadius: 8, backgroundColor: "#FDF3DC", borderWidth: 1, borderColor: "#F0D9A0" },
  docRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  viewBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.line },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  chipActive: { backgroundColor: colors.brand600, borderColor: colors.brand600 },
});