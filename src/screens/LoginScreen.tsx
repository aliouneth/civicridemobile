import React, { useState } from "react";
import { View, Text, TextInput, Button, StyleSheet, ActivityIndicator, Image } from "react-native";
import { useAuth } from "../auth";
import { colors } from "../theme";

export default function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (e: any) {
      setError(e?.message ?? "Login failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Image source={require("../../assets/splash-icon.png")} style={styles.logo} resizeMode="contain" />
      <Text style={styles.title}>CivicRide Driver</Text>
      <TextInput style={styles.input} placeholder="Email" autoCapitalize="none" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} />
      {error && <Text style={styles.error}>{error}</Text>}
      {submitting ? <ActivityIndicator /> : <Button title="Log in" onPress={onSubmit} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: colors.paper },
  logo: { width: 96, height: 96, alignSelf: "center", marginBottom: 12 },
  title: { fontSize: 24, fontWeight: "bold", marginBottom: 12, textAlign: "center", color: colors.ink900 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 12, fontSize: 16, backgroundColor: colors.card, color: colors.ink900 },
  error: { color: colors.badFg, textAlign: "center" },
});
