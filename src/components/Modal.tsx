import React from "react";
import { View, Text, Modal as RNModal, TouchableOpacity, StyleSheet, ScrollView } from "react-native";
import { colors } from "../theme";
import { Button } from "./Button";

export function Modal({ visible, title, body, confirmLabel, cancelLabel, onConfirm, onClose, confirming, children }: any) {
  return (
    <RNModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <ScrollView>
            <Text style={styles.title}>{title}</Text>
            {body ? <Text style={styles.body}>{body}</Text> : null}
            {children}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
              <View style={{ flex: 1 }}>
                <Button title={cancelLabel ?? "Cancel"} variant="ghost" onPress={onClose} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title={confirmLabel ?? "Confirm"} variant="danger" loading={confirming} onPress={onConfirm} />
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </RNModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 24 },
  sheet: { backgroundColor: colors.card, borderRadius: 12, padding: 16, maxHeight: "80%" },
  title: { fontSize: 18, fontWeight: "700", color: colors.ink900, marginBottom: 8 },
  body: { fontSize: 14, color: colors.ink500, marginBottom: 8 },
});