import React from "react";
import { View, Text, Image, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../auth";
import { colors } from "../theme";

export function AppHeader() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const tenantName =
    user?.driver_profile?.tenant?.name ?? user?.tenant?.name ?? "CivicRide";

  return (
    <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
      <View style={styles.logoPlate}>
        <Image source={require("../../assets/splash-icon.png")} style={styles.logo} resizeMode="contain" />
      </View>
      <View style={styles.textCol}>
        <Text style={styles.agency}>{tenantName}</Text>
        <Text style={styles.driver}>Welcome {user?.name ?? "Driver"}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.brand700,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  logoPlate: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    padding: 6,
  },
  logo: { width: "100%", height: "100%" },
  textCol: { flex: 1 },
  agency: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  driver: { color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: "600", marginTop: 2 },
});