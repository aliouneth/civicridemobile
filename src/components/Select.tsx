import React, { useState } from "react";
import { View, Text, TouchableOpacity, Modal, FlatList, StyleSheet } from "react-native";
import { colors } from "../theme";

export function Select({ label, value, onChange, options = [], required }: any) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o: any) => o.value === value);
  return (
    <View style={{ gap: 4 }}>
      {label ? <Text style={{ fontSize: 13, fontWeight: "600", color: colors.ink500 }}>{label}</Text> : null}
      <TouchableOpacity style={styles.btn} onPress={() => setOpen(true)}>
        <Text style={{ fontSize: 16, color: colors.ink900 }}>{selected?.label ?? "Select..."}</Text>
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={styles.sheet}>
            <FlatList
              data={options}
              keyExtractor={(o: any) => String(o.value)}
              renderItem={({ item }: any) => (
                <TouchableOpacity
                  style={styles.option}
                  onPress={() => { onChange({ target: { value: item.value } }); setOpen(false); }}
                >
                  <Text style={{ fontSize: 16, color: colors.ink900 }}>{item.label}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 12, backgroundColor: colors.card },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 24 },
  sheet: { backgroundColor: colors.card, borderRadius: 12, maxHeight: 320, padding: 8 },
  option: { padding: 12, borderRadius: 8 },
});