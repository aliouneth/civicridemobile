import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { ActivityIndicator, View, Text } from "react-native";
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
import { colors } from "./src/theme";

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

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
        <Tabs.Screen name="Jobs" component={HomeScreen} options={{ tabBarLabel: "Jobs", tabBarIcon: () => <Text style={{ fontSize: 20 }}>{"\u{1F4CB}"}</Text> }} />
      )}
      {isApproved && (
        <Tabs.Screen name="Shifts" component={ShiftsScreen} options={{ tabBarLabel: "Shifts", tabBarIcon: () => <Text style={{ fontSize: 20 }}>{"\u{1F4C5}"}</Text> }} />
      )}
      {isApproved && (
        <Tabs.Screen name="Reports" component={ReportsScreen} options={{ tabBarLabel: "Reports", tabBarIcon: () => <Text style={{ fontSize: 20 }}>{"\u{1F4CA}"}</Text> }} />
      )}
      <Tabs.Screen name="Account" component={AccountScreen} options={{ tabBarLabel: "Account", tabBarIcon: () => <Text style={{ fontSize: 20 }}>{"\u{1F464}"}</Text> }} />
    </Tabs.Navigator>
  );
}

function RootNavigator() {
  const { user, loading } = useAuth();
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
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen name="RideDetail" component={RideDetailScreen} options={{ title: "Ride" }} />
        <Stack.Screen name="AccountEdit" component={AccountEditScreen} options={{ title: "Edit Account" }} />
        <Stack.Screen name="History" component={HistoryScreen} options={{ title: "Completed rides" }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
