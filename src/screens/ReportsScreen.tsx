import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import * as Print from "expo-print";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { apiFetch } from "../api";
import { parseApiDate } from "../dates";
import { buildRideReportHtml } from "../reportPdf";
import { Card } from "../components/Card";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { colors } from "../theme";

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Completed trips and their own cancellations can be claimed. A cancelled
 * return leg was closed together with its outbound ride and never driven, so
 * it is never attestable. The server sends the answer; older payloads fall
 * back to the same rule on the client.
 */
function isAttestableRide(ride: any): boolean {
  if (typeof ride?.is_attestable === "boolean") return ride.is_attestable;
  if (ride?.status?.code === "completed") return true;
  return ride?.status?.code === "cancelled" && ride?.is_return_leg !== true;
}

function formatMoney(cents?: number | null): string {
  if (cents == null) return "—";
  return `$${(cents / 100).toFixed(2)}`;
}

export default function ReportsScreen() {
  const [month, setMonth] = useState(currentMonthKey());
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attesting, setAttesting] = useState(false);
  const [attestMsg, setAttestMsg] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [agency, setAgency] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const tenant = await apiFetch<{ name?: string }>("/tenant");
        if (tenant?.name) setAgency(tenant.name);
      } catch {}
    })();
  }, []);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`/drivers/report?month=${month}`);
      setReport(res);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load.");
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  const attest = async () => {
    if (!report) return;
    // Support-team submissions are intake records, not completed trips.
    const eligible = (report.rides ?? []).filter((r: any) => r.status?.code !== "submitted_by_support_team" && isAttestableRide(r));
    const pending = eligible.filter((r: any) => !r.attested_at);
    if (pending.length === 0) { setError("No unattested rides left for this month."); return; }
    setAttesting(true);
    setError(null);
    setAttestMsg(null);
    try {
      await apiFetch("/drivers/me/rides/attest", { method: "POST", body: JSON.stringify({ ride_ids: pending.map((r: any) => r.id) }) });
      const ids = new Set(pending.map((r: any) => r.id));
      setReport((prev: any) => {
        if (!prev) return prev;
        const rides = prev.rides.map((ride: any) => ids.has(ride.id) && !ride.attested_at ? { ...ride, attested_at: new Date().toISOString() } : ride);
        return { ...prev, rides, summary: { ...prev.summary, attested: rides.filter((r: any) => r.attested_at && isAttestableRide(r)).length } };
      });
      setAttestMsg(`${pending.length} ride(s) attested.`);
    } catch (e: any) {
      setError(e?.message ?? "Attestation failed.");
    } finally {
      setAttesting(false);
    }
  };

  /** Print the monthly sheet through the system print service, or export it as a PDF. */
  const runReport = async (mode: "print" | "pdf") => {
    if (!report) return;
    setPrinting(true);
    setError(null);
    try {
      const html = buildRideReportHtml({
        report,
        rides: (report.rides ?? []).filter((r: any) => r.status?.code !== "submitted_by_support_team"),
        agency,
        generatedAt: new Date().toISOString(),
      });
      if (mode === "print") {
        // `orientation` is iOS-only; Android derives the page from width/height.
        await Print.printAsync({ html, width: 842, height: 595, orientation: Print.Orientation.landscape });
        return;
      }
      // A4 landscape in points (72 PPI); the @page rule in the HTML matches.
      const { uri } = await Print.printToFileAsync({ html, width: 842, height: 595 });
      if (!(await Sharing.isAvailableAsync())) {
        setError("Sharing is not available on this device. Use Print instead.");
        return;
      }
      // Give the file a name the driver can recognise in an email attachment.
      const slug = String(report.driver?.name ?? "driver")
        .replace(/[^a-zA-Z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase();
      const target = new File(Paths.cache, `civicride-ride-report-${slug}-${report.month}.pdf`);
      let sharedUri = uri;
      try {
        await new File(uri).copy(target);
        sharedUri = target.uri;
      } catch {
        // If the cache copy is refused, share the printer's own file.
      }
      await Sharing.shareAsync(sharedUri, {
        mimeType: "application/pdf",
        UTI: "com.adobe.pdf",
        dialogTitle: "Monthly ride report",
      });
    } catch (e: any) {
      const message = String(e?.message ?? "");
      // Expo Go's sandbox blocks reading the printer's own cache file.
      setError(
        message.includes("Not allowed to read file")
          ? "This device blocked the PDF file. Use Print instead, or open the installed app rather than Expo Go."
          : message || "Could not create the report.",
      );
    } finally {
      setPrinting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: colors.ink900 }}>Reports</Text>
      <Text style={{ fontSize: 13, color: colors.ink500 }}>Review your monthly ride record — trips, mileage, fares, and attestations.</Text>

      <Card>
        <View style={{ gap: 8 }}>
          <Input label="Month (YYYY-MM)" value={month} onChangeText={setMonth} />
          <Button title={loading ? "Loading…" : "Load report"} loading={loading} onPress={load} />
          {report ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                title="Print"
                variant="ghost"
                disabled={printing}
                onPress={() => runReport("print")}
                style={{ flex: 1, borderWidth: 1, borderColor: colors.line }}
              />
              <Button
                title={printing ? "Preparing…" : "Save PDF"}
                variant="accent"
                loading={printing}
                onPress={() => runReport("pdf")}
                style={{ flex: 1 }}
              />
            </View>
          ) : null}
          {error ? <Text style={{ color: colors.badFg, fontSize: 13 }}>{error}</Text> : null}
        </View>
      </Card>

      {report && (() => {
        // Support-team submissions are intake records, not completed trips.
        const rides = (report.rides ?? []).filter((r: any) => r.status?.code !== "submitted_by_support_team");
        const eligible = rides.filter(isAttestableRide);
        const pending = eligible.filter((r: any) => !r.attested_at);
        const attestableCount = report.summary?.attestable ?? eligible.length;
        const allAttested = pending.length === 0;
        return (
        <>
          <Text style={{ fontSize: 16, fontWeight: "600", color: colors.ink900, marginTop: 8 }}>
            {report.driver?.name} — {month}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Stat label="Total rides" value={String(report.summary?.rides ?? rides.length)} />
            <Stat label="Completed" value={String(report.summary?.completed ?? 0)} />
            <Stat label="Mileage claimed" value={`${report.summary?.mileage_claimed_miles ?? report.summary?.mileage_claimed ?? 0} mi`} />
            <Stat label="Completed fares" value={formatMoney(report.summary?.fare_cents ?? 0)} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, marginTop: 4 }}>
            <Text style={styles.metaText}>Cancelled <Text style={styles.metaValue}>{report.summary?.cancelled ?? 0}</Text></Text>
            <Text style={styles.metaText}>
              Attested <Text style={styles.metaValue}>{attestableCount === 0 ? "—" : `${report.summary?.attested ?? 0}/${attestableCount}`}</Text>
            </Text>
            <Text style={styles.metaText}>Distance <Text style={styles.metaValue}>{report.summary?.distance_miles ?? 0} mi</Text></Text>
          </View>

          <Text style={{ fontSize: 14, fontWeight: "600", color: colors.ink900, marginTop: 8 }}>Ride details</Text>
          {rides.length === 0 ? (
            <Text style={styles.empty}>No rides for this month.</Text>
          ) : (
            <View style={{ gap: 8 }}>
              {rides.map((r: any) => (
                <View key={r.id} style={styles.rideRow}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={{ fontWeight: "600", color: colors.ink900 }}>{r.passenger_info?.name}</Text>
                      {r.is_return_leg ? <Text style={styles.returnTag}>Return leg</Text> : null}
                    </View>
                    <Text style={{ fontSize: 12, color: colors.ink500 }}>{parseApiDate(r.scheduled_pickup_at).toLocaleString()}</Text>
                    <Text style={{ fontSize: 12, color: colors.ink500 }}>{r.status?.label ?? r.status?.code}</Text>
                    <Text style={{ fontSize: 12, color: colors.ink600, marginTop: 2 }} numberOfLines={2}>
                      {r.pickup_address} → {r.dropoff_address}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.ink500, marginTop: 4 }}>
                      Mileage <Text style={styles.metaValue}>{r.mileage_claimed != null ? `${r.mileage_claimed} mi` : "—"}</Text>
                      {"   "}Fare <Text style={styles.metaValue}>{formatMoney(r.price_cents)}</Text>
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.ink500 }}>
                      Attested <Text style={styles.metaValue}>{r.attested_at ? parseApiDate(r.attested_at).toLocaleString() : "—"}</Text>
                    </Text>
                    {r.status?.code === "cancelled" && r.is_return_leg ? (
                      <Text style={{ fontSize: 12, color: colors.warnFg }}>Not claimable — cancelled with the outbound ride.</Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}

          {!allAttested ? (
            <View style={styles.disclaimer}>
              <Text style={{ fontSize: 12, color: colors.ink600, lineHeight: 18 }}>
                I declare this account of daily expenses is true and correct. These are actual, reasonable and necessary expenses incurred by me in the performance of my duties...
              </Text>
              <View style={{ marginTop: 12 }}>
                <Button title={attesting ? "Attesting…" : "I attest"} variant="danger" loading={attesting} onPress={attest} />
              </View>
              {attestMsg ? <Text style={{ color: colors.okFg, fontSize: 13, marginTop: 8 }}>{attestMsg}</Text> : null}
            </View>
          ) : attestMsg ? (
            <Text style={{ color: colors.okFg, fontSize: 13, marginTop: 8 }}>{attestMsg}</Text>
          ) : null}
        </>
        );
      })()}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={{ fontSize: 12, color: colors.ink500 }}>{label}</Text>
      <Text style={{ fontSize: 18, fontWeight: "700", color: colors.ink900, marginTop: 2 }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  stat: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, minWidth: 100, flex: 1 },
  rideRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  returnTag: { fontSize: 11, fontWeight: "700", color: colors.brand700, backgroundColor: colors.brand100, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  metaText: { fontSize: 12, color: colors.ink500 },
  metaValue: { fontWeight: "700", color: colors.ink900 },
  empty: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.card, paddingVertical: 24, paddingHorizontal: 16, textAlign: "center", fontSize: 14, color: colors.ink500 },
  disclaimer: { marginTop: 16, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.badFg, backgroundColor: "#FDE8E9" },
});
