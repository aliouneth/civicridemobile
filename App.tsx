import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { useEffect, useState } from "react";
import "./src/locationTracking";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { ActivityIndicator, AppState, View, Text, TouchableOpacity } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "./src/auth";
import { AppHeader } from "./src/components/AppHeader";
import LoginScreen from "./src/screens/LoginScreen";
import HomeScreen from "./src/screens/HomeScreen";
import RideDetailScreen from "./src/screens/RideDetailScreen";
import AccountScreen from "./src/screens/AccountScreen";
import AccountEditScreen from "./src/screens/AccountEditScreen";
import ShiftsScreen from "./src/screens/ShiftsScreen";
import HistoryScreen from "./src/screens/HistoryScreen";
import ReportsScreen from "./src/screens/ReportsScreen";
import ChangePasswordScreen from "./src/screens/ChangePasswordScreen";
import SafetyGateScreen from "./src/screens/SafetyGateScreen";
import { colors } from "./src/theme";
import { flushOfflineQueue, getOfflineSyncState, OfflineSyncState, retryFailedOfflineMutations, subscribeOfflineSync } from "./src/api";

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

/**
 * The web driver footer uses geometric text glyphs rather than emoji; reuse
 * them so both apps show the same four marks.
 */
const TAB_ICONS = {
  Jobs: "\u25C9", // ◉
  Shifts: "\u25F7", // ◷
  Reports: "\u25A4", // ▤
  Account: "\u26C9", // ⛉
} as const;

function TabIcon({ name, color }: { name: keyof typeof TAB_ICONS; color: string }) {
  return <Text style={{ fontSize: 18, lineHeight: 22, color }}>{TAB_ICONS[name]}</Text>;
}


function MainTabs() {
  const { user } = useAuth();
  const isApproved = user?.driver_profile?.onboarding_status === "approved";
  return (
    <Tabs.Navigator
      screenOptions={{
        header: () => <AppHeader />,
        tabBarActiveTintColor: "#FFFFFF",
        tabBarInactiveTintColor: "rgba(255,255,255,0.6)",
        tabBarStyle: {
          backgroundColor: colors.brand700,
          borderTopColor: colors.brand800,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
      }}
    >
      {isApproved && (
        <Tabs.Screen name="Jobs" component={HomeScreen} options={{ tabBarLabel: "Jobs", tabBarIcon: ({ color }) => <TabIcon name="Jobs" color={color} /> }} />
      )}
      {isApproved && (
        <Tabs.Screen name="Shifts" component={ShiftsScreen} options={{ tabBarLabel: "Shifts", tabBarIcon: ({ color }) => <TabIcon name="Shifts" color={color} /> }} />
      )}
      {isApproved && (
        <Tabs.Screen name="Reports" component={ReportsScreen} options={{ tabBarLabel: "Reports", tabBarIcon: ({ color }) => <TabIcon name="Reports" color={color} /> }} />
      )}
      <Tabs.Screen name="Account" component={AccountScreen} options={{ tabBarLabel: "Account", tabBarIcon: ({ color }) => <TabIcon name="Account" color={color} /> }} />
    </Tabs.Navigator>
  );
}

function RootNavigator() {
  const { user, loading, mustChangePassword, safetyStatus } = useAuth();
  if (loading) {
    return <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}><ActivityIndicator /></View>;
  }
  if (!user) {
    return (
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        </Stack.Navigator>
      </NavigationContainer>
    );
  }
  // Agency-created drivers start with a temporary password; the API rejects
  // every other endpoint until it is replaced.
  if (mustChangePassword) {
    return (
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ headerShown: false }} />
        </Stack.Navigator>
      </NavigationContainer>
    );
  }
  // A blocked driver never reaches the dispatch tabs or any ride deep link:
  // the daily pre-trip safety gate owns the entire navigation container.
  if (safetyStatus.blocked) {
    return (
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="SafetyGate" component={SafetyGateScreen} options={{ headerShown: false }} />
        </Stack.Navigator>
      </NavigationContainer>
    );
  }
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen name="RideDetail" component={RideDetailScreen} options={{ title: "Ride" }} />
        <Stack.Screen name="AccountEdit" component={AccountEditScreen} options={{ title: "Edit Account" }} />
        <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ title: "Change password" }} />
        <Stack.Screen name="History" component={HistoryScreen} options={{ title: "Completed rides" }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <OfflineSyncNotice />
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

function OfflineSyncNotice() {
  const [state, setState] = useState<OfflineSyncState>(getOfflineSyncState);
  useEffect(() => {
    const unsubscribe = subscribeOfflineSync(setState);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void flushOfflineQueue();
    });
    const interval = setInterval(() => void flushOfflineQueue(), 30000);
    void flushOfflineQueue();
    return () => { unsubscribe(); subscription.remove(); clearInterval(interval); };
  }, []);

  if (!state.offline && state.pending === 0 && state.failed === 0) return null;
  const label = state.failed > 0
    ? `${state.failed} change${state.failed === 1 ? "" : "s"} need attention`
    : state.pending > 0
      ? `${state.pending} change${state.pending === 1 ? "" : "s"} waiting to sync`
      : "Offline · showing saved app data";
  return (
    <View style={{ backgroundColor: state.failed ? "#9B2C2C" : colors.brand800, paddingHorizontal: 16, paddingVertical: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <Text style={{ color: "white", flex: 1 }}>{label}</Text>
      {state.failed > 0 && <TouchableOpacity onPress={() => void retryFailedOfflineMutations()}><Text style={{ color: "white", fontWeight: "700" }}>Retry</Text></TouchableOpacity>}
    </View>
  );
}
