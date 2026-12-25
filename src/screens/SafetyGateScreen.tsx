import React, { useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { ApiError, apiFetch, apiUpload } from "../api";
import { useAuth } from "../auth";
import { ALL_SAFETY_QUESTIONS, SAFETY_CATEGORIES } from "../safetyChecklist";
import {
  captureSafetyCoordinates,
  formatDefectTimestamp,
  pickSafetyProof,
  type ProofImage,
  type SafetyDefect,
  type SafetyStatus,
} from "../safety";
import { colors } from "../theme";

type Mode = "loading" | "resolve" | "checklist" | "lockout";
interface LockoutMessage { title: string; sub: string }

interface Draft {
  note: string;
  photo: ProofImage | null;
}

const DEFAULT_DRAFT: Draft = { note: "", photo: null };

export default function SafetyGateScreen() {
  const { user, safetyStatus, safetyLoading, refreshSafetyStatus, logout } = useAuth();
  const [lockout, setLockout] = useState<LockoutMessage | null>(null);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(ALL_SAFETY_QUESTIONS.map((q) => [q.id, true])),
  );
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [acknowledged, setAcknowledged] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Derive the visible screen from the live safety status so a 403 gate
  // refresh switches phases without a second source of truth.
  const mode: Mode = lockout
    ? "lockout"
    : safetyStatus.requiresResolution
      ? "resolve"
      : safetyStatus.blocked
        ? "checklist"
        : "loading";
  const lockoutSub = "One or more safety requirements were not met. Fleet dispatch has been notified, and photo proof of resolution will be required at your next login.";

  function setDraft(id: string, patch: Partial<Draft>) {
    setDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? DEFAULT_DRAFT), ...patch } }));
  }

  async function chooseProof(defectId: string, source: "camera" | "library") {
    setError(null);
    const photo = await pickSafetyProof(source);
    if (!photo) {
      setError("Camera or photo library permission is required to upload proof of resolution.");
      return;
    }
    setDraft(defectId, { photo });
  }

  async function submitResolutions(defects: SafetyDefect[]) {
    const missing = defects.filter((d) => !drafts[d.id]?.photo || !drafts[d.id]?.note.trim());
    if (missing.length > 0) {
      setError("Attach a photo and a resolution note for every listed issue.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const form = new FormData();
      form.append(
        "resolutions",
        JSON.stringify(defects.map((d) => ({ defect_id: d.id, resolution_note: (drafts[d.id]?.note ?? "").trim() }))),
      );
      for (const defect of defects) {
        const photo = drafts[defect.id]?.photo;
        if (photo) form.append(`photos[${defect.id}]`, photo as any);
      }
      const result = await apiUpload<{ safety_status: SafetyStatus }>("/driver/resolve-defects", form);
      const next = await refreshSafetyStatus();
      if (next?.requiresResolution || result.safety_status?.requiresResolution) {
        setError("Some issues still need proof of resolution.");
      } else {
        setStep(0);
        setDrafts({});
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not upload resolution proof.");
    } finally {
      setSaving(false);
    }
  }

  async function submitInspection() {
    setSaving(true);
    setError(null);
    const coordinates = await captureSafetyCoordinates();
    try {
      const result = await apiFetch<{
        status: "PASSED" | "FAILED";
        lockout?: boolean;
        message?: string;
        sub_message?: string;
      }>("/driver/safety-inspection", {
        method: "POST",
        body: JSON.stringify({
          responses: ALL_SAFETY_QUESTIONS.map((q) => ({
            question_id: q.id,
            answer: answers[q.id] !== false,
            note: answers[q.id] === false ? (notes[q.id]?.trim() || null) : null,
          })),
          ...(user?.driver_profile?.default_vehicle?.id ? { vehicle_id: user.driver_profile.default_vehicle.id } : {}),
          ...(coordinates ?? {}),
        }),
      });
      if (result.lockout || result.status === "FAILED") {
        setLockout({
          title: result.message ?? "Cannot login at this time.",
          sub: result.sub_message ?? lockoutSub,
        });
        return;
      }
      await refreshSafetyStatus();
    } catch (e) {
      if (e instanceof ApiError && e.status === 423) {
        setLockout({
          title: e.body?.message ?? "Cannot login at this time.",
          sub: e.body?.sub_message ?? lockoutSub,
        });
        return;
      }
      setError(e instanceof Error ? e.message : "Could not save your safety check. Please retry.");
    } finally {
      setSaving(false);
    }
  }

  const category = SAFETY_CATEGORIES[step];
  const isLastStep = step === SAFETY_CATEGORIES.length - 1;
  const failedCount = ALL_SAFETY_QUESTIONS.filter((q) => answers[q.id] === false).length;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text style={styles.eyebrow}>CivicRide</Text>
        <Text style={styles.title}>Daily Driver Safety Check</Text>
        {mode !== "lockout" && (
          <TouchableOpacity onPress={() => void logout()} style={styles.logout}>
            <Text style={styles.logoutText}>Log Out</Text>
          </TouchableOpacity>
        )}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {(mode === "loading" || (safetyLoading && mode !== "lockout")) ? (
        <View style={styles.loading}><ActivityIndicator color={colors.brand600} /><Text style={styles.muted}>Checking safety status…</Text></View>
      ) : null}

      {mode === "lockout" && (
        <View style={styles.lockout}>
          <View style={styles.lockoutIcon}><Text style={styles.lockoutIconText}>!</Text></View>
          <Text style={styles.lockoutTitle}>{lockout?.title}</Text>
          <Text style={styles.lockoutSub}>{lockout?.sub}</Text>
          <Button title="Log Out / Exit" variant="accent" onPress={() => void logout()} />
        </View>
      )}

      {mode === "resolve" && (
        <View style={styles.section}>
          <Text style={styles.heading}>Resolve Previous Safety Issues</Text>
          <Text style={styles.muted}>
            Your previous safety check did not pass. Take or choose a photo proving each issue has been fixed and add a brief resolution note before continuing to today&apos;s checklist.
          </Text>
          {safetyStatus.openDefects.length === 0 ? (
            <Text style={styles.muted}>No unresolved issues listed. Pull to refresh or log out and back in.</Text>
          ) : (
            safetyStatus.openDefects.map((defect) => {
              const draft = drafts[defect.id] ?? DEFAULT_DRAFT;
              return (
                <View key={defect.id} style={styles.defectCard}>
                  <Text style={styles.defectTime}>Reported {formatDefectTimestamp(defect.created_at)}</Text>
                  <Text style={styles.question}>{defect.question_text}</Text>
                  {defect.failure_note ? <Text style={styles.noteLabel}>Original note: {defect.failure_note}</Text> : null}
                  <View style={styles.row}>
                    <Button title="Take Photo" onPress={() => void chooseProof(defect.id, "camera")} style={styles.halfBtn} />
                    <Button title="Choose Image" variant="ghost" onPress={() => void chooseProof(defect.id, "library")} style={styles.halfBtn} />
                  </View>
                  {draft.photo ? (
                    <Image source={{ uri: draft.photo.uri }} style={styles.preview} resizeMode="cover" />
                  ) : null}
                  <Input
                    label="Resolution note"
                    value={draft.note}
                    onChangeText={(text: string) => setDraft(defect.id, { note: text })}
                    placeholder="e.g. Replaced headlight bulb, inflated tire to 35 PSI"
                    multiline
                  />
                </View>
              );
            })
          )}
          <Button
            title="Submit Resolution Proof"
            loading={saving}
            disabled={safetyStatus.openDefects.length === 0}
            onPress={() => void submitResolutions(safetyStatus.openDefects)}
            style={styles.submit}
          />
        </View>
      )}

      {mode === "checklist" && category && (
        <View style={styles.section}>
          <View style={styles.rowBetween}>
            <Text style={styles.step}>
              Step {step + 1} of {SAFETY_CATEGORIES.length}: {category.title}
            </Text>
            <Text style={styles.muted}>{failedCount === 0 ? "All clear" : `${failedCount} issue${failedCount === 1 ? "" : "s"}`}</Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${((step + 1) / SAFETY_CATEGORIES.length) * 100}%` }]} />
          </View>
          <Text style={styles.muted}>All items default to Yes. Switch any item to No and describe the issue.</Text>

          {category.questions.map((question, idx) => {
            const isYes = answers[question.id] !== false;
            return (
              <View key={question.id} style={[styles.questionCard, !isYes && styles.questionCardBad]}>
                <Text style={styles.question}>{idx + 1}. {question.question_text}</Text>
                <View style={styles.row}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityState={{ selected: isYes }}
                    onPress={() => setAnswers((a) => ({ ...a, [question.id]: true }))}
                    style={[styles.choice, isYes ? styles.choiceYes : styles.choiceNeutral]}
                  >
                    <Text style={[styles.choiceText, isYes && styles.choiceTextOn]}>Yes</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityState={{ selected: !isYes }}
                    onPress={() => setAnswers((a) => ({ ...a, [question.id]: false }))}
                    style={[styles.choice, !isYes ? styles.choiceNo : styles.choiceNeutral]}
                  >
                    <Text style={[styles.choiceText, !isYes && styles.choiceTextOn]}>No</Text>
                  </TouchableOpacity>
                </View>
                {!isYes && (
                  <Input
                    label="Describe the issue"
                    value={notes[question.id] ?? ""}
                    onChangeText={(text: string) => setNotes((n) => ({ ...n, [question.id]: text }))}
                    placeholder="What needs attention?"
                    multiline
                  />
                )}
              </View>
            );
          })}

          {isLastStep && (
            <TouchableOpacity
              accessibilityRole="checkbox"
              accessibilityState={{ checked: acknowledged }}
              onPress={() => setAcknowledged((v) => !v)}
              style={styles.ackRow}
            >
              <View style={[styles.ackBox, acknowledged && styles.ackBoxOn]}>
                {acknowledged && <Text style={styles.ackCheck}>✓</Text>}
              </View>
              <Text style={styles.ackText}>
                I acknowledge that I have completed this pre-trip safety inspection and that all answers are accurate.
              </Text>
            </TouchableOpacity>
          )}

          <View style={styles.row}>
            <Button
              title="Back"
              variant="ghost"
              disabled={step === 0 || saving}
              onPress={() => setStep((s) => Math.max(0, s - 1))}
              style={styles.halfBtn}
            />
            {isLastStep ? (
              <Button
                title="Complete & Start Shift"
                variant="accent"
                loading={saving}
                disabled={!acknowledged}
                onPress={() => void submitInspection()}
                style={styles.halfBtn}
              />
            ) : (
              <Button
                title="Next"
                onPress={() => setStep((s) => Math.min(SAFETY_CATEGORIES.length - 1, s + 1))}
                style={styles.halfBtn}
              />
            )}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { paddingBottom: 32 },
  header: { backgroundColor: colors.brand800, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 18, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  eyebrow: { color: "#BFD5EC", fontSize: 11, fontWeight: "700", letterSpacing: 1.5, width: "100%" },
  title: { color: "#fff", fontSize: 21, fontWeight: "700", flex: 1 },
  logout: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.15)" },
  logoutText: { color: "#fff", fontWeight: "600", fontSize: 13 },
  section: { padding: 16, gap: 12 },
  heading: { fontSize: 20, fontWeight: "700", color: colors.ink900 },
  muted: { fontSize: 13, color: colors.ink500, lineHeight: 18 },
  error: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 8, backgroundColor: "#FDE8E9", color: colors.badFg, fontSize: 14 },
  loading: { padding: 32, alignItems: "center", gap: 12 },
  row: { flexDirection: "row", gap: 10 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  halfBtn: { flex: 1 },
  submit: { marginTop: 8 },
  defectCard: { backgroundColor: "#FFFBF0", borderWidth: 1, borderColor: "#E6C77A", borderRadius: 12, padding: 14, gap: 10 },
  defectTime: { fontSize: 11, fontWeight: "700", color: colors.warnFg, textTransform: "uppercase" },
  question: { fontSize: 15, fontWeight: "600", color: colors.ink900, lineHeight: 21 },
  noteLabel: { fontSize: 13, color: colors.ink600 },
  preview: { width: 120, height: 120, borderRadius: 8, borderWidth: 1, borderColor: colors.line },
  step: { fontSize: 15, fontWeight: "700", color: colors.brand600, flex: 1 },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: "hidden" },
  progressFill: { height: 8, backgroundColor: colors.brand600 },
  questionCard: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, gap: 10 },
  questionCardBad: { borderColor: colors.badFg, backgroundColor: "#FFF7F7" },
  choice: { flex: 1, minHeight: 44, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  choiceYes: { backgroundColor: colors.okFg, borderColor: colors.okFg },
  choiceNo: { backgroundColor: colors.badFg, borderColor: colors.badFg },
  choiceNeutral: { backgroundColor: colors.card, borderColor: colors.line },
  choiceText: { fontSize: 15, fontWeight: "700", color: colors.ink900 },
  choiceTextOn: { color: "#fff" },
  ackRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14 },
  ackBox: { width: 22, height: 22, borderRadius: 4, borderWidth: 1, borderColor: colors.ink500, alignItems: "center", justifyContent: "center" },
  ackBoxOn: { backgroundColor: colors.brand600, borderColor: colors.brand600 },
  ackCheck: { color: "#fff", fontWeight: "700", fontSize: 14 },
  ackText: { flex: 1, fontSize: 13, color: colors.ink900, lineHeight: 18 },
  lockout: { padding: 24, alignItems: "center", gap: 16 },
  lockoutIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#FDE8E9", alignItems: "center", justifyContent: "center" },
  lockoutIconText: { fontSize: 32, fontWeight: "800", color: colors.badFg },
  lockoutTitle: { fontSize: 24, fontWeight: "800", color: colors.badFg, textAlign: "center" },
  lockoutSub: { fontSize: 15, color: colors.ink600, textAlign: "center", lineHeight: 22 },
});
