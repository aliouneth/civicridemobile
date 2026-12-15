import React, { useState } from "react";
import { View, Text, ScrollView, StyleSheet, Image, TouchableOpacity, Alert } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useAuth } from "../auth";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { colors } from "../theme";

/**
 * Shown instead of the tabs when an administrator created the account (or
 * forced a reset) and the temporary password has not been replaced yet.
 * The API answers 423 on every other endpoint until this succeeds.
 */
export default function ChangePasswordScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  // Forced by the server after a temporary password: shown instead of the app.
  const forced = route?.params?.forced !== false;
  const { changePassword, logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError(null);
    if (!forced && !current) { setError("Enter your current password."); return; }
    if (!current) { setError("Enter your current (temporary) password."); return; }
    if (next.length < 10 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) {
      setError("The new password must be at least 10 characters and include a letter and a number.");
      return;
    }
    if (next !== confirm) { setError("The new passwords do not match."); return; }

    setSaving(true);
    try {
      await changePassword(current, next);
      if (!forced) {
        Alert.alert("Password changed", "Use your new password the next time you sign in.");
        navigation.goBack();
      }
    } catch (e: any) {
      setError(e?.message ?? "Could not change the password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Image source={require("../../assets/splash-icon.png")} style={styles.logo} resizeMode="contain" />
      <Text style={styles.title}>{forced ? "Choose a new password" : "Change password"}</Text>
      <Text style={styles.lead}>
        {forced
          ? "Your agency gave you a temporary password. Replace it before you start taking rides."
          : "Enter your current password, then choose a new one."}
      </Text>

      <View style={{ gap: 12 }}>
        <Input label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" />
        <Input
          label="New password"
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          hint="At least 10 characters, including a letter and a number."
        />
        <Input label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button title={saving ? "Saving…" : "Save new password"} loading={saving} onPress={submit} style={{ marginTop: 8 }} />
      {forced ? (
        <TouchableOpacity onPress={logout} style={styles.logout} disabled={saving}>
          <Text style={styles.logoutText}>Log out</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  content: { flexGrow: 1, justifyContent: "center", padding: 24 },
  logo: { width: 96, height: 96, alignSelf: "center", marginBottom: 12 },
  title: { fontSize: 24, fontWeight: "700", color: colors.ink900, textAlign: "center" },
  lead: { fontSize: 14, color: colors.ink500, textAlign: "center", marginTop: 8, marginBottom: 20 },
  error: { color: colors.badFg, fontSize: 13, marginTop: 12 },
  logout: { alignItems: "center", paddingVertical: 16 },
  logoutText: { color: colors.brand700, fontWeight: "600", fontSize: 14 },
});
