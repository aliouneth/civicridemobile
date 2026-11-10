import React from "react";
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet, ViewStyle, TextStyle } from "react-native";
import { colors } from "../theme";

type Variant = "primary" | "accent" | "ghost" | "danger";

export function Button({
  title,
  onPress,
  loading,
  disabled,
  variant = "primary",
  style,
  textStyle,
  children,
}: {
  title?: string;
  onPress?: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: Variant;
  style?: ViewStyle;
  textStyle?: TextStyle;
  children?: React.ReactNode;
}) {
  const bg =
    variant === "primary" ? colors.brand600 :
    variant === "accent" ? colors.accent600 :
    variant === "danger" ? "#FDE8E9" :
    "transparent";
  const fg =
    variant === "primary" || variant === "accent" ? "#fff" :
    variant === "danger" ? colors.badFg :
    colors.brand600;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      style={[styles.btn, { backgroundColor: bg, opacity: disabled || loading ? 0.6 : 1 }, style]}
      activeOpacity={0.8}
    >
      {loading ? <ActivityIndicator color={fg} /> : (children ?? <Text style={[styles.text, { color: fg }, textStyle]}>{title}</Text>)}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 10 },
  text: { fontSize: 16, fontWeight: "600" },
});