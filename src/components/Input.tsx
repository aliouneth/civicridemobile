import React from "react";
import { View, Text, TextInput, StyleSheet } from "react-native";
import { colors } from "../theme";

export function Input({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  multiline,
  error,
  hint,
  style,
  ...rest
}: any) {
  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        multiline={multiline}
        style={[styles.input, error ? styles.inputError : null, multiline ? { height: 90, textAlignVertical: "top" } : null]}
        placeholderTextColor="#999"
        {...rest}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {hint && !error ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  label: { fontSize: 13, fontWeight: "600", color: colors.ink500, marginBottom: 2 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 12, fontSize: 16, color: colors.ink900, backgroundColor: colors.card },
  inputError: { borderColor: colors.badFg },
  error: { color: colors.badFg, fontSize: 12, marginTop: 2 },
  hint: { color: colors.ink500, fontSize: 12, marginTop: 2 },
});