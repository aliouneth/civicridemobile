import { parseApiDate } from "./dates";

/**
 * Print-ready monthly ride report, the mobile twin of the web
 * `DriverRidePrintReport`. The HTML is handed to expo-print, which renders it
 * into an A4 landscape PDF or straight to the system print service.
 */

export const DISCLAIMER_TEXT = `I declare this account of daily expenses is true and correct. These are actual, reasonable and necessary expenses incurred by me in the performance of my duties required by the public service. No part of this account has been previously reimbursed to me. I certify that I have read and understand the Vehicle Usage Policy (Admin Rule AR05-01) and the Travel Regulation Policy (Admin Rule AR04-01) and do adhere to all provisions of them. These Admin Rules can be obtained from the County's intranet site on the County Executives page or contact your department head or supervisor for a copy.`;

export interface DriverReportRide {
  id: number;
  scheduled_pickup_at: string;
  passenger_info?: { name?: string } | null;
  pickup_address?: string;
  dropoff_address?: string;
  status?: { code?: string; label?: string } | null;
  mileage_claimed?: number | null;
  price_cents?: number | null;
  attested_at?: string | null;
  is_attestable?: boolean;
  is_return_leg?: boolean;
}

export interface DriverReportData {
  driver: { id: number; name: string };
  month: string;
  summary: {
    rides?: number;
    completed?: number;
    cancelled?: number;
    attested?: number;
    attestable?: number;
    fare_cents?: number;
    distance_miles?: number;
    mileage_claimed?: number;
    mileage_claimed_miles?: number;
  };
  rides: DriverReportRide[];
}

/** Same rule as the reports list: the server answers, older payloads fall back. */
export function isAttestableRide(ride: DriverReportRide): boolean {
  if (typeof ride.is_attestable === "boolean") return ride.is_attestable;
  const code = ride.status?.code ?? "";
  return code === "completed" || (code === "cancelled" && ride.is_return_leg !== true);
}

export function reportMonthLabel(key: string): string {
  return new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
}

function formatDateTime(iso: string): string {
  return parseApiDate(iso).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function money(cents: number | null | undefined): string {
  if (cents == null) return "—";
  return `$${(cents / 100).toFixed(2)}`;
}

function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[char] ?? char,
  );
}

function statCell(label: string, value: string): string {
  return `<div class="stat"><p class="stat-label">${esc(label)}</p><p class="stat-value">${esc(value)}</p></div>`;
}

export function buildRideReportHtml({
  report,
  rides,
  agency,
  generatedAt,
}: {
  report: DriverReportData;
  rides: DriverReportRide[];
  agency?: string | null;
  generatedAt: string;
}): string {
  const summary = report.summary ?? {};
  const eligible = rides.filter(isAttestableRide);
  const pending = eligible.filter((ride) => !ride.attested_at);
  const attestableCount = summary.attestable ?? eligible.length;
  const miles = rides.reduce((sum, ride) => sum + (ride.mileage_claimed ?? 0), 0);
  const monthLabel = reportMonthLabel(report.month);

  const rows = rides.map((ride, index) => `
    <tr class="${index % 2 === 1 ? "odd" : ""}">
      <td class="nowrap">${esc(formatDateTime(ride.scheduled_pickup_at))}</td>
      <td class="passenger">${esc(ride.passenger_info?.name ?? "—")}</td>
      <td>
        <span class="block">${esc(ride.pickup_address)}</span>
        <span class="block">→ ${esc(ride.dropoff_address)}</span>
      </td>
      <td class="nowrap">${esc(ride.status?.label ?? ride.status?.code ?? "—")}</td>
      <td class="nowrap">${esc(ride.attested_at ? formatDateTime(ride.attested_at) : "—")}</td>
      <td class="num">${ride.mileage_claimed != null ? esc(ride.mileage_claimed.toFixed(1)) : "—"}</td>
      <td class="num">${esc(money(ride.price_cents))}</td>
    </tr>`).join("");

  const certification = attestableCount === 0
    ? ""
    : pending.length > 0
      ? `<div class="cert">
          <p class="cert-title">Certification</p>
          <p class="cert-body">${esc(DISCLAIMER_TEXT)}</p>
          <div class="signatures">
            <div class="signature">Driver signature</div>
            <div class="signature">Date</div>
          </div>
        </div>`
      : `<div class="cert">
          <p><span class="cert-title">Attestation:</span> All eligible rides for this period were attested electronically.</p>
        </div>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
    color: #0F1B2D;
    font-size: 9.5pt;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet { padding: 4px 6px; }
  .header {
    display: flex; align-items: flex-end; justify-content: space-between; gap: 16px;
    border-bottom: 2px solid #023C84; padding-bottom: 10px;
  }
  .eyebrow { margin: 0; font-size: 8pt; font-weight: 700; letter-spacing: 0.22em; text-transform: uppercase; color: #023C84; }
  h1 { margin: 3px 0 0; font-size: 17pt; letter-spacing: -0.01em; }
  .generated { margin: 0; font-size: 8pt; color: #4A5A70; }
  .meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px 24px; margin: 14px 0 0; }
  .meta-label, .stat-label { margin: 0; font-size: 7.5pt; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: #4A5A70; }
  .meta-value { margin: 2px 0 0; font-weight: 600; }
  .stats {
    display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px;
    margin-top: 14px; border: 1px solid #DCE3EC; border-radius: 6px; overflow: hidden; background: #DCE3EC;
  }
  .stat { background: #FFFFFF; padding: 8px 10px; }
  .stat-value { margin: 2px 0 0; font-size: 11pt; font-weight: 700; }
  h2 { margin: 16px 0 6px; font-size: 8pt; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #4A5A70; }
  table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th, td { border: 1px solid #DCE3EC; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #F1F6FC; font-weight: 600; }
  th.num, td.num { text-align: right; }
  tr.odd td { background: #F5F7FA; }
  tfoot td { background: #F1F6FC; font-weight: 700; }
  .nowrap { white-space: nowrap; }
  .passenger { font-weight: 600; }
  .block { display: block; }
  .empty { margin: 6px 0 0; border: 1px solid #DCE3EC; border-radius: 6px; padding: 18px; text-align: center; color: #4A5A70; }
  .note { margin: 4px 0 0; font-size: 7.5pt; color: #4A5A70; }
  .cert { margin-top: 16px; border-top: 1px solid #DCE3EC; padding-top: 10px; font-size: 8.5pt; }
  .cert-title { font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .cert-body { margin: 4px 0 0; line-height: 1.45; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 64px; margin-top: 30px; }
  .signature { border-top: 1px solid #0F1B2D; padding-top: 3px; }
  .footer { margin-top: 18px; border-top: 1px solid #DCE3EC; padding-top: 6px; font-size: 7.5pt; color: #4A5A70; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <p class="eyebrow">CivicRide</p>
        <h1>Monthly driver ride report</h1>
      </div>
      <p class="generated">Generated ${esc(formatDateTime(generatedAt))}</p>
    </div>

    <div class="meta">
      <div><p class="meta-label">Driver</p><p class="meta-value">${esc(report.driver?.name ?? "—")}</p></div>
      <div><p class="meta-label">Reporting period</p><p class="meta-value">${esc(monthLabel)}</p></div>
      <div><p class="meta-label">Agency</p><p class="meta-value">${esc(agency || "—")}</p></div>
      <div><p class="meta-label">Attested</p><p class="meta-value">${attestableCount === 0 ? "—" : esc(`${summary.attested ?? 0} / ${attestableCount}`)}</p></div>
    </div>

    <div class="stats">
      ${statCell("Total rides", String(summary.rides ?? 0))}
      ${statCell("Completed", String(summary.completed ?? 0))}
      ${statCell("Mileage claimed", `${summary.mileage_claimed_miles ?? summary.mileage_claimed ?? 0} mi`)}
      ${statCell("Completed fares", money(summary.fare_cents ?? 0))}
    </div>

    <h2>Ride details</h2>
    ${rides.length === 0
      ? `<p class="empty">No rides were assigned for this period.</p>`
      : `<table>
          <thead>
            <tr>
              <th>Date &amp; time</th>
              <th>Passenger</th>
              <th>Route</th>
              <th>Status</th>
              <th>Attested</th>
              <th class="num">Miles</th>
              <th class="num">Fare</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="5">Total · ${rides.length} ride${rides.length === 1 ? "" : "s"}</td>
              <td class="num">${esc(miles.toFixed(1))}</td>
              <td class="num">${esc(money(summary.fare_cents ?? 0))}</td>
            </tr>
          </tfoot>
        </table>
        <p class="note">Fares are scheduled estimates until a ride is completed; only completed fares are included in the total.</p>`}

    ${certification}

    <p class="footer">CivicRide · Confidential transportation record · ${esc(report.driver?.name ?? "")} · ${esc(monthLabel)}</p>
  </div>
</body>
</html>`;
}
