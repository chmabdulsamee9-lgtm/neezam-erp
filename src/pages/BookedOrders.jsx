import { useState, useEffect, useMemo, useId, useRef } from "react";
import PhoneTabs from "../components/PhoneTabs";
import { supabase } from "../supabase";
import { nexApi } from "../lib/nexApi";
import { bucketFinalStatus } from "../bookedOrdersData";
import { getView, setView } from "../viewCache";
import { printEneezamLabel, printEneezamLabelsMerged } from "../components/EneezamLabel";
import { addressChipStyle, addressChipMutedStyle } from "../addressChipStyles";
import CourierMark from "../components/CourierMark";
import Icon from "../components/Icon";
import { BookedSkeleton } from "../components/Skeletons";
import { useLanguage, useTranslation } from "../i18n";
import { AUTO_REMARK_VARIATIONS } from "../shipperRemarksConstants";
import { csvEscapeCell, downloadCsv, sanitizeFilenamePart, buildCsvFromRows } from "../utils/csvExport";

const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";

const PER_PAGE_OPTIONS = [20, 50, 100];

// Booked Orders CSV export — fixed column order (mirrors Dex's own logistics-export header
// vocabulary so the file is directly comparable to Dex's statements).
const BOOKED_EXPORT_HEADERS = [
  "externalOrderId", "omsOrderId", "trackingNo", "Original Tracking No", "Package type", "Delivery Option",
  "platform", "omsOrderStatus", "totalPrice", "paymentMethod", "orderCreatedTime", "productList", "quantity",
  "estimatedShippingFee", "dimWeight", "receiver", "receiverPhone", "receiverAddress", "receiverLevel4Address",
  "receiverLevel3Address", "receiverLevel2Address", "Receiver Original Address", "warehouseName", "warehouseAddress",
  "Warehouse Original Address", "deliveryNote", "firstMileShippingProvider", "lastMileShippingProvider",
  "packageCreatedTime", "logisticsCurrentStatus", "logisticsCurrentStatusTime", "failedPickupReason",
  "pickupSuccessTime", "firstFailDeliveryAttemptTime", "First failed delivery attempt reason",
  "Second failed delivery attempt reason", "Third failed delivery attempt reason", "Fourth failed delivery attempt reason",
  "deliveryAttemptCount", "deliveredTime", "failedReturnTime", "returnSuccessTime",
];
const BOOKED_TERMINAL_STATUSES = new Set(["Delivered", "Returned", "Canceled", "Cancelled"]);

const FAIL_REASON_LABELS = {
  "customer reject at doorstep": "Customer ne delivery lene se inkar kiya",
  "customer not reachable": "Customer se raabta nahi ho saka",
  "others_missing_mapping": "Wrong Address Mapping",
  "customer not at delivery location": "Customer location par mojood nahi tha",
  "customer invalid address": "Address ghalat/na-mukammal hai",
  "customer request cancellation": "Customer ne cancellation ki request ki",
  "customer rescheduled": "Customer ne delivery reschedule ki",
  "Re-inbound": "Package hub ko wapas bheja gaya",
  "Merchant requested cancellation": "Merchant ne order cancel kiya",
  "suspected buyer seller fraud": "Fraud ka shak zahir hua",
  "3pl driver overloaded": "Rider ka load zyada tha",
  "outside 3pl coverage": "Ye area courier coverage se bahar hai",
  "customer had insufficient cash": "Customer ke paas cash kam tha",
  "3pl accident": "Rider ka accident ho gaya",
  "road closure or heavy traffic": "Rasta band ya traffic zyada tha",
  "customer reject at doorstep due to wrong product": "Ghalat product ki wajah se delivery reject hui",
  "3pl breach sla": "Courier time-limit poori nahi kar saka",
  "force majeure": "Na-qabil-e-control halaat",
  "package damaged": "Package damage ho gaya tha",
  "police confiscation": "Police ne parcel zabt kar liya",
};

function friendlyFailReason(raw) {
  if (!raw) return raw;
  return FAIL_REASON_LABELS[raw] || raw;
}

// Courier company brand colors — jaise Dashboard.jsx ke SOURCE_COLORS (Meta/TikTok/etc),
// yeh company-identity colors hain, theme-reactive semantic vars nahi
const COURIER_COLORS = {
  "PK-DEX": "#5C7CFA",
  "PK-LCS": "#34D88E",
  "PK-TCS": "#FB923C",
  "PK-TRAX": "#3B82F6",
  "PK-MNP-API": "#A855F7",
};
const courierColor = (name) => COURIER_COLORS[name] || "#8C93C4";

const STATUS_BUCKET_META = {
  Delivered: { color: "var(--ne-success)", bg: "var(--ne-success-soft)" },
  Returned: { color: "var(--ne-danger)", bg: "var(--ne-danger-soft)" },
  "In Transit": { color: "var(--ne-accent)", bg: "var(--ne-accent-soft)" },
  "Failed Delivery": { color: "var(--ne-orange)", bg: "var(--ne-orange-soft)" },
};

// Daraz ke courier_order_status (omsOrderStatus se aaya) ka exact vocabulary sample data
// dekhe bina pata nahi — isliye keyword-based bucketing, exact-string match nahi. Agar
// real data pe grouping galat lage to yahan rules adjust karne honge.
function bucketCourierStatus(raw) {
  const s = (raw || "").toLowerCase();
  if (!s) return "In Transit";
  if (s.includes("return")) return "Returned";
  if (s.includes("fail")) return "Failed Delivery";
  if (s.includes("deliver")) return "Delivered";
  return "In Transit";
}

// Top filter-tabs ka nested taxonomy (bucketCourierStatus/STATUS_BUCKET_META se ALAG/independent
// hai — woh sirf per-card status-badge color ke liye hai, yeh sirf tab-filtering ke liye).
// "To Ship" aur "Shipped" ke apne sub-buckets hain, baaki standalone final-outcome tabs hain.
// Real dex_status/courier_order_status distinct-values (2026-07-09 query) ke against confirmed:
// har value neeche kisi na kisi bucket mein saaf saaf aata hai, koi unclassified case nahi bacha.
const TAB_KEYS = [
  { key: "All", labelKey: "booked.tab.all" },
  { key: "Ready for Booking", labelKey: "booked.tab.readyForBooking" },
  { key: "Shipper Remarks", labelKey: "booked.tab.shipperRemarks", subs: [
      { key: "Shipper Advice", labelKey: "booked.tab.shipperAdvice" },
      { key: "Delivery Attempt Failed", labelKey: "booked.tab.deliveryAttemptFailed" },
      { key: "Aging Orders", labelKey: "booked.tab.agingOrders" },
    ] },
  { key: "To Ship", labelKey: "booked.tab.toShip", subs: [
      { key: "Booked", labelKey: "booked.tab.booked" },
      { key: "Pickup Failed", labelKey: "booked.tab.pickupFailed" },
    ] },
  { key: "Shipped", labelKey: "booked.tab.shipped", subs: [
      { key: "Pickup Success", labelKey: "booked.tab.pickupSuccess" },
      { key: "Transit to Ship", labelKey: "booked.tab.transitToShip" },
      { key: "Arrived at Destination City", labelKey: "booked.tab.arrivedAtDestination" },
      { key: "Out for Delivery", labelKey: "booked.tab.outForDelivery" },
      { key: "Failed Delivery", labelKey: "booked.tab.failedDelivery" },
    ] },
  { key: "Delivered", labelKey: "booked.tab.delivered" },
  { key: "Pending Return", labelKey: "booked.tab.pendingReturn" },
  { key: "Returned", labelKey: "booked.tab.returned" },
  { key: "Lost & Damage", labelKey: "booked.tab.lostDamage" },
  { key: "Cancel", labelKey: "booked.tab.cancel" },
];

const STATUS_TAB_MAP = {
  "ready to ship": { tab: "To Ship", sub: "Booked" },
  "to pack": { tab: "To Ship", sub: "Booked" },
  "pickup failed": { tab: "To Ship", sub: "Pickup Failed" },
  "pickup success": { tab: "Shipped", sub: "Pickup Success" },
  "transit to ship": { tab: "Shipped", sub: "Transit to Ship" },
  "last mile inbound": { tab: "Shipped", sub: "Arrived at Destination City" },
  "shipping": { tab: "Shipped", sub: "Out for Delivery" },
  "delivery attempt failed": { tab: "Shipped", sub: "Delivery attempt failed" },
  "deliver failed": { tab: "Shipped", sub: "Failed Delivery" },
  "delivered": { tab: "Delivered", sub: null },
  "returned": { tab: "Returned", sub: null },
  "return pending": { tab: "Pending Return", sub: null },
  "canceled": { tab: "Cancel", sub: null },
  // our own "cancel booking" writes "Cancelled" (two l), DEX sends "Canceled": both are the same tab
  "cancelled": { tab: "Cancel", sub: null },
  "lost damaged": { tab: "Lost & Damage", sub: null },
};

function classifyTab(o) {
  const ad = o.agent_data;
  const raw = (ad.courier_order_status || "").trim().toLowerCase();
  const mapped = STATUS_TAB_MAP[raw];
  if (mapped) return mapped;
  if (!raw) return { tab: "To Ship", sub: "Booked" };
  return { tab: `Unmapped: ${ad.courier_order_status.trim()}`, sub: null };
}

const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString("en-PK", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : null);

const trackingUrl = (trackingNo) => `https://www.dex.com.pk/tracking?references=${encodeURIComponent(trackingNo || "")}`;

// Show Tracking modal ke event rows ke liye — module-level function taake Date.now()
// direct render/JSX mein inline call na ho (React purity-lint isay flag karta hai).
function timeAgo(iso) {
  if (!iso) return "—";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "abhi";
  if (mins < 60) return `${mins}m pehle`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h pehle`;
  const days = Math.floor(hrs / 24);
  return `${days}d pehle`;
}

// courier_order_status null ho (dex_status DEX_STATUS_MAP mein na ho) to raw_status ka
// readable fallback — "domestic_multi_leg_waiting_for_handover" -> "Multi Leg Waiting For Handover"
function humanizeRawStatus(raw) {
  if (!raw) return "—";
  return raw
    .replace(/^domestic_|^package_/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// dex_tracking_events.photos/epod jsonb columns — array ya single string, kabhi bhi
// ho sakte hain, isliye dono cases ko ek flat URL array mein normalize karte hain.
function normalizePhotoUrls(...fields) {
  const urls = [];
  for (const f of fields) {
    if (!f) continue;
    if (Array.isArray(f)) urls.push(...f.filter(Boolean));
    else if (typeof f === "string") urls.push(f);
  }
  return urls;
}

// "Day N" = pickup_success_at (ya na ho to package_created_at) se aaj tak guzre din + 1
// (pickup/creation ke din khud "Day 1" hai). Koi bhi final/terminal courier_order_status
// (Delivered/Returned/Delivery Failed/Return Pending/Lost/Pickup Failed/Cancelled) reach ho
// chuka ho to yeh pill irrelevant hai — sirf abhi-tak-pending orders ke liye relevant hai.
// Dex ko reAttemptDateTime kam-se-kam agle calendar din ka chahiye — <input type="date">
// ka "min" attribute isi se set hota hai.
function tomorrowDateString() {
  return new Date(Date.now() + 86400000).toISOString().slice(0, 10);
}

function computeAgingDay(o) {
  const ad = o.agent_data;
  if (bucketFinalStatus(ad.courier_order_status)) return null;
  const refTs = ad.pickup_success_at || ad.package_created_at;
  if (!refTs) return null;
  const days = Math.floor((Date.now() - new Date(refTs).getTime()) / 86400000) + 1;
  return Math.max(1, days);
}

function agingMeta(day) {
  if (day <= 1) return { color: "#22C55E", labelKey: "booked.aging.great" };
  if (day === 2) return { color: "#84CC16", labelKey: "booked.aging.onTrack" };
  if (day === 3) return { color: "#EAB308", labelKey: "booked.aging.normal" };
  if (day === 4) return { color: "#F97316", labelKey: "booked.aging.concerning" };
  if (day === 5) return { color: "#EF4444", labelKey: "booked.aging.alarming" };
  return { color: "#DC2626", labelKey: "booked.aging.urgent", pulse: true };
}

// Final-state color ramp (Aurora Ledger palette, confirmed) — jab order apne final/terminal
// outcome tak pahunch jaye to POORI progress-line isi color mein render hoti hai, sirf last
// dot ka color nahi.
const FINAL_STATE_COLOR = {
  Delivered: "#34D88E",
  "Delivery Failed": "#F2A83E",
  "Return Pending": "#FB923C",
  Returned: "#F26D6D",
  Lost: "#F472B6",
};
const IN_PROGRESS_COLOR = "var(--ne-accent)";

function formatDuration(fromIso, toIso) {
  if (!fromIso) return null;
  const from = new Date(fromIso).getTime();
  const to = toIso ? new Date(toIso).getTime() : Date.now();
  const diffMs = Math.max(0, to - from);
  const totalHours = Math.floor(diffMs / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days === 0 && hours === 0) return "< 1 hr";
  if (days === 0) return `${hours} hr${hours === 1 ? "" : "s"}`;
  if (hours === 0) return `${days} day${days === 1 ? "" : "s"}`;
  return `${days} day${days === 1 ? "" : "s"} ${hours} hr${hours === 1 ? "" : "s"}`;
}

// Booking ke turant baad, bina kisi intermediate status ke, seedha Cancelled/Pickup-Failed ho
// jane wale orders ke liye poora 6-stage timeline misleading hai (jaise "Day 336" dikhana
// jabke woh sirf turant-cancel hua tha, kabhi transit mein gaya hi nahi) — in ke liye sirf
// Booked -> Final ka 2-stage mini-timeline dikhate hain, neutral color mein (koi urgency nahi).
function isBookedToTerminalSpecialCase(finalStatus, ad) {
  return (finalStatus === "Cancelled" || finalStatus === "Pickup Failed") && !ad.pickup_success_at;
}

// Stages: [Created (sirf matched orders ke liye, Shopify raw_data.created_at se) ->] Booked
// [package_created_at] -> In Transit [pickup_success_at] -> Arrived at Destination City
// [arrived_at_destination_at] -> Out for Delivery [out_for_delivery_at] -> Final (courier_order_status
// se decide, color/label badalta hai). Har stage ke upar day-count = us stage aur AGLE known
// checkpoint ke beech ka farq — agla checkpoint maloom ho jaye to yeh count naturally frozen ho
// jata hai (dono timestamps fixed hain), warna aaj tak live badhta rehta hai.
function buildTimeline(o) {
  const ad = o.agent_data;
  const finalStatus = bucketFinalStatus(ad.courier_order_status);

  if (isBookedToTerminalSpecialCase(finalStatus, ad) && ad.package_created_at) {
    const finalAt = ad.logistics_status_at || null;
    return {
      special: true,
      color: "var(--ne-muted-2)",
      currentIdx: -1,
      isReached: true,
      stages: [
        { label: "Booked", at: ad.package_created_at, done: true, duration: formatDuration(ad.package_created_at, finalAt) },
        { label: finalStatus, at: finalAt, done: true, duration: null, isFinal: true },
      ],
    };
  }

  const finalAt = finalStatus === "Delivered" ? (ad.delivered_at || ad.logistics_status_at)
    : finalStatus === "Returned" ? (ad.return_success_at || ad.logistics_status_at)
    : ad.logistics_status_at;
  const ON_TRACK_STATUSES = [
    "ready to ship", "transit to ship", "pickup success",
    "last mile inbound", "shipping"
  ];
  const isOnTrack = ON_TRACK_STATUSES.includes(
    (ad.courier_order_status || "").toLowerCase()
  );
  const finalMeta = finalStatus && FINAL_STATE_COLOR[finalStatus]
    ? { label: finalStatus, at: finalAt, color: FINAL_STATE_COLOR[finalStatus] }
    : isOnTrack
      ? { label: "Delivered", at: null, color: null }
      : { label: ad.courier_order_status || "Processing", at: ad.logistics_status_at, color: "#F2A83E", pending: true };
  // finalMeta.pending waale case mein color set hone ke bawajood "reached" nahi maana
  // jaata — warna poori timeline (dots/line/done) galat tarah se "complete" dikhne
  // lagti, jabke order genuinely unresolved hai (koi on-track ya terminal status nahi).
  const isReached = !!finalMeta.color && !finalMeta.pending;

  const rawStages = [];
  if (!o.isManual) rawStages.push({ label: "Created", at: o.created_at });
  rawStages.push({ label: "Booked", at: ad.package_created_at });
  rawStages.push({ label: "In Transit", at: ad.pickup_success_at });
  rawStages.push({ label: "Arrived at Destination City", at: ad.arrived_at_destination_at });
  rawStages.push({ label: "Out for Delivery", at: ad.out_for_delivery_at });

  const createdAt = rawStages.find((s) => s.label === "Created")?.at || null;
  const stages = rawStages.map((s) => {
    const isCreated = s.label === "Created";
    const duration = (!isCreated && s.at && createdAt)
      ? formatDuration(createdAt, s.at)
      : null;
    return { ...s, done: isReached || !!s.at, duration };
  });

  let currentIdx = -1;
  for (let i = stages.length - 1; i >= 0; i--) {
    if (stages[i].at) { currentIdx = i; break; }
  }

  return {
    special: false,
    color: isReached ? finalMeta.color : IN_PROGRESS_COLOR,
    isReached,
    currentIdx: isReached ? -1 : currentIdx,
    stages: [...stages, {
      label: finalMeta.label,
      at: finalMeta.at,
      done: isReached,
      duration: (createdAt && finalMeta.at) ? formatDuration(createdAt, finalMeta.at) : null,
      isFinal: true,
      pending: !!finalMeta.pending,
    }],
  };
}

function Timeline({ order }) {
  const tl = buildTimeline(order);
  const loopArrowUid = useId();
  const hasRetries = (order.agent_data?.delivery_attempt_count || 0) > 1;
  return (
    <div style={{ display: "flex" }}>
      {tl.stages.map((s, i) => {
        const isCurrent = i === tl.currentIdx;
        const dotColor = tl.isReached || tl.special ? tl.color : (s.pending ? "#F2A83E" : (s.done ? IN_PROGRESS_COLOR : "var(--ne-border)"));
        const lineColor = tl.isReached || tl.special ? tl.color : (i > 0 && tl.stages[i - 1].done ? IN_PROGRESS_COLOR : "var(--ne-border)");
        const showRetryLoop = i > 0 && tl.stages[i - 1].label === "Out for Delivery" && hasRetries;
        // Gap segment — stage khud confirm nahi hui (koi "at" nahi), lekin order koi
        // BAAD wale stage tak pahunch chuka hai (skip ho gaya, kabhi is stage ka apna
        // webhook event nahi mila) — connecting-line ko poori nahi, sirf aadhi (unconfirmed
        // signal) dikhate hain, muted color + arrowhead ke sath.
        const isGapSegment = i > 0 && !s.at && tl.stages.slice(i + 1).some((later) => !!later.at);
        return (
          <div key={s.label} style={{ flex: 1, textAlign: "center", position: "relative", minWidth: 72 }}>
            <div style={{ fontSize: 9, fontWeight: 700, color: dotColor, marginBottom: 3, minHeight: 12 }}>
              {s.duration || " "}
            </div>
            {i > 0 && (
              isGapSegment ? (
                <>
                  <div style={{ position: "absolute", top: 20, left: "-50%", width: "50%", height: 2, background: "var(--ne-muted-2)" }} />
                  <div style={{
                    position: "absolute", top: 17, left: "0%",
                    width: 0, height: 0,
                    borderTop: "4px solid transparent",
                    borderBottom: "4px solid transparent",
                    borderLeft: "6px solid var(--ne-muted-2)",
                  }} />
                </>
              ) : (
                <div style={{ position: "absolute", top: 20, left: "-50%", width: "100%", height: 2, background: lineColor }} />
              )
            )}
            {showRetryLoop && (
              <>
                {Array.from({ length: (order.agent_data?.delivery_attempt_count || 0) - 1 }).map((_, idx) => (
                  <svg
                    key={idx}
                    viewBox="0 0 100 24"
                    style={{
                      position: "absolute",
                      top: `${1 - idx * 14}px`,
                      left: "-50%",
                      width: "100%",
                      height: "24px",
                      overflow: "visible",
                      pointerEvents: "none",
                    }}
                  >
                    <path
                      d="M5,20 C5,2 95,2 95,20"
                      fill="none"
                      stroke="var(--ne-warning)"
                      strokeWidth="1.5"
                      vectorEffect="non-scaling-stroke"
                      markerEnd={`url(#loopArrow-${loopArrowUid}-${idx})`}
                    />
                    <defs>
                      <marker id={`loopArrow-${loopArrowUid}-${idx}`} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                        <path d="M0,0 L6,3 L0,6" fill="var(--ne-warning)" />
                      </marker>
                    </defs>
                  </svg>
                ))}
              </>
            )}
            <div style={{
              width: 11, height: 11, borderRadius: "50%", margin: "0 auto", position: "relative", zIndex: 1,
              background: dotColor,
              boxShadow: isCurrent ? `0 0 0 4px ${dotColor}33` : "none",
            }} />
            <div style={{ fontSize: 9.5, marginTop: 6, fontWeight: s.done ? 700 : 500, color: s.pending ? "#F2A83E" : (s.done ? "var(--ne-text)" : "var(--ne-muted-2)") }}>{s.label}</div>
            <div style={{ fontSize: 8.5, color: "var(--ne-muted-2)", marginTop: 2 }}>{fmtDateTime(s.at) || "—"}</div>
          </div>
        );
      })}
    </div>
  );
}

// Phones: the parcel's way as one line of dots with the stage it is at; a tap opens every stage with its time, from top to bottom
function PhoneTimeline({ order }) {
  const [open, setOpen] = useState(false);
  const tl = buildTimeline(order);
  const colorOf = (s) => (tl.isReached || tl.special ? tl.color : s.pending ? "#F2A83E" : s.done ? IN_PROGRESS_COLOR : "var(--ne-border)");
  const at = tl.isReached ? tl.stages.length - 1 : Math.max(0, tl.currentIdx), now = tl.stages[at], next = tl.stages[at + 1];
  return (
    <button type="button" className="ne-way" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="ne-way-line">{tl.stages.map((s, i) => <i key={s.label} className={i === at ? "now" : ""} style={{ background: colorOf(s), color: colorOf(s) }} />)}</span>
      {open
        ? <span className="ne-way-all">{tl.stages.map((s) => <span key={s.label} className={s.done ? "done" : ""}><i style={{ background: colorOf(s) }} /><b>{s.label}</b><em>{[fmtDateTime(s.at), s.duration].filter(Boolean).join(" · ") || "—"}</em></span>)}</span>
        : <span className="ne-way-now"><b>{now?.label}</b><em>{fmtDateTime(now?.at)}</em>{next && <small>{next.label} ›</small>}</span>}
    </button>
  );
}

// Read-only province›city›area›subarea chip row for "Ready for Booking" cards — reuses
// Orders.jsx's AddressMatchBlock chip styling (addressChipStyle/addressChipMutedStyle) for
// visual consistency, but with no click/edit behavior at all (pure display).
function ReadOnlyAddressChips({ matched }) {
  if (!matched?.province) return null;
  const levels = [matched.province, matched.city, matched.area, matched.subarea];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 2, marginBottom: 2, overflow: "hidden", flexWrap: "nowrap" }}>
      {levels.map((value, i) => (
        <span key={i} style={{ display: "flex", alignItems: "center", gap: 2, minWidth: 0 }}>
          {i > 0 && <span style={{ color: "var(--ne-muted-2)", fontSize: 8, flexShrink: 0 }}>›</span>}
          <span style={{ ...(value ? addressChipStyle : addressChipMutedStyle), padding: "1px 5px", fontSize: 8.5, overflow: "hidden", textOverflow: "ellipsis" }}>
            {value || "—"}
          </span>
        </span>
      ))}
    </div>
  );
}

// Order-number ke numeric-sequence se descending sort (LATEST se OLDEST) — "#DWK8390" se 8390
// nikal ke number compare karte hain, manual orders ke liye manual_order_number use karte hain.
function extractOrderNum(o) {
  const raw = (o.name && o.name !== "—" ? o.name : o.agent_data.manual_order_number) || "";
  const digits = raw.replace(/\D/g, "");
  return digits ? parseInt(digits, 10) : -1;
}

// Orders.jsx ke computeOverrideTotal jaisa hi — line_items_override edit hone par
// BookedOrders "Ready for Booking" card ka total bhi updated price reflect kare,
// raw Shopify total_price pe stuck na rahe.
function computeOverrideTotal(items) {
  return (items || []).reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 0) - (Number(it.discount) || 0), 0);
}

// Excel-based courier (Dex) feedback import — parseDexExcelFile (CourierConnect.jsx)
// jaisa hi pattern (exceljs, dynamic import), sirf columns/mapping alag hain. Pure
// parsing function, koi component-scope dependency nahi (t/logActivity/storeId
// waghera), isliye top-level.
// `orders` (component-scoped state, passed in by the sole caller handleCourierFeedbackImport)
// — sirf fallback tracking-number-match ke liye, taake ye function khud top-level/pure rahe
// (parseDexExcelFile ke jaisa), component ke andar move na karna pade.
async function parseCourierFeedbackFile(file, orders) {
  const { default: ExcelJS } = await import("exceljs");
  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headerToCol = {};
  sheet.getRow(1).eachCell((cell, colNumber) => {
    headerToCol[String(cell.value || "").trim()] = colNumber;
  });

  const rows = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const get = (header) => {
      const col = headerToCol[header];
      if (!col) return null;
      const cell = row.getCell(col);
      return cell.value != null ? String(cell.value).trim() : "";
    };
    let internalOrderId = get("internal_order_id");
    const trackingNumber = get("Tracking Number");
    const courierStatus = get("Courier Status");
    const courierReason = get("Courier Remarks");
    if (!internalOrderId && trackingNumber) {
      const matched = (orders || []).find((o) => o.agent_data?.dex_tracking_number === trackingNumber);
      if (matched) internalOrderId = String(matched.id);
    }
    if (!internalOrderId) return;
    if (!courierStatus && !courierReason) return;
    rows.push({
      order_id: Number(internalOrderId),
      tracking_number: trackingNumber || null,
      courier_status: courierStatus || null,
      courier_reason: courierReason || null,
    });
  });
  return rows;
}

// Standalone component (Timeline/ReadOnlyAddressChips jaisa) — apna khud ka t()
// leta hai (useLanguage/useTranslation), kyunki ye BookedOrders() ke render-scope
// se bahar, alag function component hai. Styling remarks_log accordion box
// (line ~1613) se exact match karta hai.
function CourierFeedbackHistory({ orderId }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const [expanded, setExpanded] = useState(false);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(false);

  const toggle = async () => {
    if (!expanded && history === null) {
      setLoading(true);
      const { data, error } = await supabase
        .from("courier_feedback_log")
        .select("*")
        .eq("order_id", orderId)
        .order("imported_at", { ascending: false });
      setHistory(error ? [] : data);
      setLoading(false);
    }
    setExpanded(!expanded);
  };

  if (history !== null && history.length === 0 && !expanded) return null;

  return (
    <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 12, padding: "14px 16px", boxShadow: "var(--ne-shadow-card, 0 2px 8px rgba(0,0,0,.18))" }}>
      <button type="button" onClick={toggle}
        style={{ background: "none", border: "none", color: "var(--ne-text)", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 8, padding: 0 }}>
        <Icon name="truck" size={14} /> {t("booked.courierFeedbackHistory")} {history && <span style={{ fontSize: 10.5, background: "var(--ne-accent)", color: "#fff", padding: "1px 8px", borderRadius: 10 }}>{history.length}</span>}
      </button>
      {expanded && (
        loading ? (
          <div style={{ marginTop: 12, fontSize: 12, color: "var(--ne-muted-2)" }}>...</div>
        ) : (
          <div style={{ marginTop: 12 }}>
            {(history || []).map((h) => (
              <div key={h.id} style={{ background: "var(--ne-surface)", borderRadius: 8, padding: "10px 12px", marginBottom: 8, fontSize: 12 }}>
                <div style={{ color: "var(--ne-text)" }}><strong>{h.courier_status || "-"}</strong> — {h.courier_reason || "-"}</div>
                <div style={{ fontSize: 10, color: "var(--ne-muted-2)", marginTop: 4 }}>{new Date(h.imported_at).toLocaleDateString()}</div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

export default function BookedOrders({ storeId, ordersStore, fetcher, liveVersion, only, onShowAll }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [orders, setOrders] = useState([]);
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" && window.innerWidth <= 760);
  const [search, setSearch] = useState("");
  // Home ke to-do se aane par sahi tab/sub-tab par khulna: sessionStorage se padhte hain (mount effect mein hata diya jata hai).
  const [__deepLink] = useState(() => {
    try {
      const raw = sessionStorage.getItem("neezam_booked_open");
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  });
  useEffect(() => {
    try { sessionStorage.removeItem("neezam_booked_open"); } catch (e) { /* ignore */ }
  }, []);
  const [activeTab, setActiveTab] = useState(__deepLink?.tab || "All");
  const [activeSubTab, setActiveSubTab] = useState(__deepLink?.sub || null);
  const [courierFilter, setCourierFilter] = useState("All"); // "All" or several couriers, comma separated
  const pickedCouriers = courierFilter === "All" ? [] : courierFilter.split(",").filter(Boolean);
  const toggleCourier = (c) => {
    const next = pickedCouriers.includes(c) ? pickedCouriers.filter((x) => x !== c) : [...pickedCouriers, c];
    setCourierFilter(next.length ? next.join(",") : "All");
  };
  const [bookedFilterOpen, setBookedFilterOpen] = useState(false);
  // the filter popover closes on a click outside it
  useEffect(() => {
    if (!bookedFilterOpen) return undefined;
    const onDown = (e) => { if (!e.target.closest?.("[data-filter-panel]")) setBookedFilterOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [bookedFilterOpen]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [currentProfile, setCurrentProfile] = useState(null);
  const [expandedRemarksIds, setExpandedRemarksIds] = useState(new Set());
  const [remarkDrafts, setRemarkDrafts] = useState({});
  const [remarkSubmitting, setRemarkSubmitting] = useState(null);
  const [loadingCount, setLoadingCount] = useState(0);
  const [readyOrders, setReadyOrders] = useState([]);
  const [variantSkuRows, setVariantSkuRows] = useState([]); // lightweight products_cache projection (raw_data->variants only) for the live-SKU lookup
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [copyToastVisible, setCopyToastVisible] = useState(false);
  const [exportHistoryOpen, setExportHistoryOpen] = useState(false);
  const [exportHistoryRows, setExportHistoryRows] = useState([]);
  const [exportHistoryLoading, setExportHistoryLoading] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [showBookModal, setShowBookModal] = useState(false);
  const [bookCourier, setBookCourier] = useState("dex");
  const [bookAddressId, setBookAddressId] = useState("");
  // couriers this store can book with now (worker /nex/state): [{ id, name }]
  const [readyCouriers, setReadyCouriers] = useState(null);
  const [pickupAddresses, setPickupAddresses] = useState([]);
  const [booking, setBooking] = useState(false);
  const [bookError, setBookError] = useState("");
  const [cancellingId, setCancellingId] = useState(null);
  const [showCancelResultModal, setShowCancelResultModal] = useState(false);
  const [cancelResult, setCancelResult] = useState(null);
  const [bookResults, setBookResults] = useState([]);
  const [showBookResultModal, setShowBookResultModal] = useState(false);
  const [awbResults, setAwbResults] = useState([]);
  const [showAwbResultModal, setShowAwbResultModal] = useState(false);
  const [mergingPdf, setMergingPdf] = useState(false);
  const [mergedPdfUrl, setMergedPdfUrl] = useState(null);
  const [bulkCancelling, setBulkCancelling] = useState(false);
  const [bulkCancelResults, setBulkCancelResults] = useState([]);
  const [showBulkCancelResultModal, setShowBulkCancelResultModal] = useState(false);
  const [printingAwb, setPrintingAwb] = useState(false);
  const [printingLabel, setPrintingLabel] = useState(false);
  const [shipperAdviceModal, setShipperAdviceModal] = useState(null);
  const [adviceFeedbackType, setAdviceFeedbackType] = useState("REATTEMPT");
  const [adviceReattemptDate, setAdviceReattemptDate] = useState("");
  const [adviceSellerNote, setAdviceSellerNote] = useState("");
  const [submittingAdvice, setSubmittingAdvice] = useState(false);
  const [adviceError, setAdviceError] = useState("");
  const [showAdviceSuccessModal, setShowAdviceSuccessModal] = useState(false);
  const [showTrackingModal, setShowTrackingModal] = useState(null);
  const [trackingEvents, setTrackingEvents] = useState([]);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState("");
  const [expandedReasonsOrderId, setExpandedReasonsOrderId] = useState(null);
  const [reasonHistory, setReasonHistory] = useState([]);
  const [reasonHistoryLoading, setReasonHistoryLoading] = useState(false);

  // DEX-serviceable cities — 152 rows, fetch once (not per-row) aur ek lowercased
  // Set mein cache karo, taake har order ke liye sirf ek O(1) lookup lage.
  const [dexServiceableCitySet, setDexServiceableCitySet] = useState(() => new Set());
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("dex_serviceable_cities").select("city");
      setDexServiceableCitySet(new Set((data || []).map((r) => (r.city || "").trim().toLowerCase()).filter(Boolean)));
    })();
  }, []);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 760);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // ---------- SERVER-SIDE PAGE FETCH (persistent cache + revalidate) ----------
  const [serverTotal, setServerTotal] = useState(0);
  const [serverCounts, setServerCounts] = useState({ tabs: {}, subs: {}, couriers: [] });
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const bookedLoadedRef = useRef(false);
  const selectedRowsRef = useRef(new Map());

  useEffect(() => {
    const h = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(h);
  }, [search]);

  const dateFromIso = dateFrom ? new Date(dateFrom + "T00:00:00").toISOString() : null;
  const dateToIso = dateTo ? new Date(new Date(dateTo + "T00:00:00").getTime() + 86400000).toISOString() : null;

  const callBookedApi = async (body) => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetcher(`${CF_URL}/booked-page`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok || json.error) throw new Error(json.error || "Booked orders load nahi ho sakay");
    return json;
  };

  const bookedBody = (pg, pp) => ({
    storeId,
    tab: activeTab === "Ready for Booking" ? "All" : activeTab,
    sub: activeTab === "Ready for Booking" ? "" : (activeSubTab || ""),
    search: debouncedSearch, courier: courierFilter,
    from: dateFromIso, to: dateToIso, page: pg, perPage: pp, ...(only ? { ids: only } : {}),
  });
  // opened from a notification: only its parcels, from a clean list
  const onlyKey = only ? only.join(",") : "";
  useEffect(() => {
    if (!onlyKey) return;
    setActiveTab("All"); setActiveSubTab(null); setSearch(""); setCourierFilter("All"); setDateFrom(""); setDateTo(""); setPage(1);
  }, [onlyKey]);

  const applyBooked = (json) => {
    // Quota-hidden orders staff/owner view se chhup jaayen — defensive client-side filter,
    // ideal fix /booked-page RPC mein hona chahiye (yahan edit nahi ho sakta is session mein).
    setOrders((json.rows || []).filter((o) => !(o.agent_data?.quota_hidden || o.quota_hidden)));
    setServerTotal(json.total || 0);
    setServerCounts(json.counts || { tabs: {}, subs: {}, couriers: [] });
    setError("");
    bookedLoadedRef.current = true;
  };

  // ---------- CSV Export ("Export All" / "Export Current Filter") ----------
  const [bookingExporting, setBookingExporting] = useState(false);
  const bookingFilterActive = activeTab !== "All" || !!activeSubTab || !!debouncedSearch || courierFilter !== "All" || !!dateFrom || !!dateTo;

  const exportBookedOrders = async () => {
    setBookingExporting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const qs = new URLSearchParams({
        store: storeId,
        tab: activeTab === "Ready for Booking" ? "All" : activeTab,
        sub: activeTab === "Ready for Booking" ? "" : (activeSubTab || ""),
        search: debouncedSearch,
        courier: courierFilter,
        from: dateFromIso || "",
        to: dateToIso || "",
      });
      const res = await fetcher(`${CF_URL}/booked-page-export?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || "Export fail hui");

      const rows = Array.isArray(json.rows) ? json.rows : [];
      const warehouse = json.warehouse || {};
      const dimDefaults = json.dimDefaults || {};
      const dimWeightStr = `${dimDefaults.length}x${dimDefaults.width}x${dimDefaults.height} - ${dimDefaults.weight}`;

      let totalReceived = 0;
      let totalExpected = 0;
      let totalShippingFee = 0;

      const csvRows = rows.map((o) => {
        const ad = o.agent_data || {};
        const status = ad.courier_order_status || "";
        const totalPrice = Number(o.total_price) || 0;
        const shippingFee = Number(o.estimated_shipping_fee) || 0;
        totalShippingFee += shippingFee;
        if (status === "Delivered") totalReceived += totalPrice;
        else if (!BOOKED_TERMINAL_STATUSES.has(status)) totalExpected += totalPrice;

        const lineItems = o.line_items || [];
        const productList = lineItems.map((li) => `${li.quantity || 1} x ${li.title || li.name || "Item"}`).join("; ");
        const quantity = lineItems.reduce((sum, li) => sum + (Number(li.quantity) || 0), 0);

        const address1 = o.shipping_address?.address1 || "";
        const address2 = o.shipping_address?.address2 || "";
        const receiverAddress = [address1, address2].filter(Boolean).join(", ");
        const receiverOriginalAddress = [address1, address2, o.shipping_address?.city, o.shipping_address?.province].filter(Boolean).join(", ");

        const attemptCount = Number(ad.delivery_attempt_count) || 0;
        const attemptReasons = ["", "", "", ""];
        if (attemptCount >= 1 && ad.latest_fail_reason) {
          attemptReasons[Math.min(attemptCount, 4) - 1] = ad.latest_fail_reason;
        }

        return [
          o.id, o.name || ad.manual_order_number || "", ad.dex_tracking_number || "", "", "Sales order", "Standard",
          "eNeezam", status, totalPrice, "COD", o.created_at || "", productList, quantity,
          shippingFee, dimWeightStr,
          `${o.customer?.first_name || ""} ${o.customer?.last_name || ""}`.trim(),
          o.customer?.phone || o.shipping_address?.phone || "",
          receiverAddress, ad.matched_subarea || "", ad.matched_area || "", ad.matched_city || "", receiverOriginalAddress,
          warehouse.name || "", warehouse.address || "", warehouse.address || "",
          "", "", ad.courier_name || "",
          ad.package_created_at || "", ad.dex_status || "", ad.logistics_status_at || "",
          "", ad.pickup_success_at || "", "",
          attemptReasons[0], attemptReasons[1], attemptReasons[2], attemptReasons[3],
          ad.delivery_attempt_count || 0, ad.delivered_at || "", "", ad.return_success_at || "",
        ];
      });

      const summaryRows = [
        ["Total Amount Received", totalReceived],
        ["Total Amount Expected (Pending Orders)", totalExpected],
        ["Total Estimated Shipping Fee", totalShippingFee],
      ];
      const csv = [
        summaryRows.map((row) => row.map(csvEscapeCell).join(",")).join("\r\n"),
        "",
        buildCsvFromRows(BOOKED_EXPORT_HEADERS, csvRows),
      ].join("\r\n");

      const dateStr = new Date().toISOString().slice(0, 10);
      const storeName = sanitizeFilenamePart(ordersStore?.store_name);
      const filename = bookingFilterActive
        ? `BookedOrders_${storeName}_Filtered_${dateStr}.csv`
        : `BookedOrders_${storeName}_${dateStr}.csv`;
      downloadCsv(filename, csv);
    } catch (err) {
      alert(`${t("booked.exportFailed")}: ${err.message}`);
    } finally {
      setBookingExporting(false);
    }
  };

  useEffect(() => {
    if (!storeId) return;
    let cancelled = false;
    const body = bookedBody(page, perPage);
    const cacheKey = `booked|${JSON.stringify(body)}`;
    (async () => {
      const netP = callBookedApi(body);
      netP.catch(() => {});
      let shown = null;
      try {
        const hit = await getView(cacheKey);
        if (hit && !cancelled) { shown = hit.json; applyBooked(hit.json); setLoading(false); }
      } catch (e) { /* ignore */ }
      try {
        const json = await netP;
        if (cancelled) return;
        setView(cacheKey, json).catch(() => {});
        if (!shown || JSON.stringify(shown) !== JSON.stringify(json)) applyBooked(json);
      } catch (err) {
        if (cancelled) return;
        if (bookedLoadedRef.current) console.log("Booked refetch error:", err.message);
        else setError(err.message);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [storeId, activeTab, activeSubTab, debouncedSearch, courierFilter, dateFromIso, dateToIso, page, perPage, liveVersion, refreshTick, onlyKey]);

  // Realtime: order_statuses par live changes — orders[] items ka top-level identifying
  // field `.id` hai (`.order_id` nahi, mergeStatusesWithCache ka convention), aur order_statuses
  // ka data `.agent_data` ke andar nested hota hai (top-level spread nahi) — poori file mein
  // rendering (bucketCourierStatus, Timeline, etc.) isi shape se `.agent_data.*` padhti hai.
  useEffect(() => {
    if (!storeId) return;

    const channel = supabase
      .channel(`booked-orders-${storeId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'order_statuses',
        filter: `store_id=eq.${storeId}`
      }, (payload) => {
        const updated = payload.new;
        if (!updated?.order_id) return;

        setOrders(prev => {
          const idx = prev.findIndex(o => String(o.id) === String(updated.order_id));
          if (idx === -1) return prev;
          const next = [...prev];
          next[idx] = { ...next[idx], agent_data: { ...next[idx].agent_data, ...updated } };
          return next;
        });

        setReadyOrders(prev => {
          const idx = prev.findIndex(o => String(o.id) === String(updated.order_id));
          if (idx === -1) return prev;
          if (updated.status !== 'Approved' || updated.dex_tracking_number) {
            return prev.filter((_, i) => i !== idx);
          }
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            _line_items_override: updated.line_items_override || next[idx]._line_items_override,
            _sku_override: updated.sku || next[idx]._sku_override,
            _customer_name_override: updated.customer_name || next[idx]._customer_name_override,
            _matched_city: updated.matched_city || next[idx]._matched_city,
            _matched_address: {
              province: updated.matched_province || null,
              city: updated.matched_city || null,
              area: updated.matched_area || null,
              subarea: updated.matched_subarea || null,
            },
          };
          return next;
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [storeId]);

  const pickupLoadedRef = useRef(false);
  // "Ready for Booking" = order_statuses.status "Approved" hai (agent_status, Orders.jsx wala
  // exact value) lekin abhi tak dex_tracking_number set nahi hua (kabhi booked hi nahi hua).
  // shopify_orders_cache mein flat columns nahi hote — asal order raw_data JSONB mein hai
  // (bookedOrdersData.js/App.jsx ka established pattern), isliye targeted order_statuses lookup
  // pehle karte hain phir sirf un-hi order_ids ka shopify_orders_cache .in() fetch — poori table
  // scan karne ke bajaye.
  useEffect(() => {
    if (!storeId) return;
    (async () => {
      const { data: statusRows } = await supabase
        .from("order_statuses")
        .select("order_id, line_items_override, sku, matched_province, matched_city, matched_area, matched_subarea, customer_name")
        .eq("store_id", storeId)
        .eq("status", "Approved")
        .is("dex_tracking_number", null);
      const overrideMap = {};
      const skuOverrideMap = {};
      const matchedAddressMap = {};
      const nameOverrideMap = {};
      (statusRows || []).forEach((s) => {
        if (s.line_items_override) overrideMap[s.order_id] = s.line_items_override;
        if (s.sku) skuOverrideMap[s.order_id] = s.sku;
        if (s.customer_name) nameOverrideMap[s.order_id] = s.customer_name;
        matchedAddressMap[s.order_id] = {
          province: s.matched_province || null,
          city: s.matched_city || null,
          area: s.matched_area || null,
          subarea: s.matched_subarea || null,
        };
      });
      const orderIds = (statusRows || []).map((s) => s.order_id).filter(Boolean);
      if (orderIds.length === 0) {
        setReadyOrders([]);
      } else {
        const { data: cachedRows } = await supabase
          .from("shopify_orders_cache")
          .select("id, raw_data")
          .in("id", orderIds);
        const mapped = (cachedRows || []).map((r) => ({
          id: r.id, ...r.raw_data,
          _line_items_override: overrideMap[r.id] || null,
          _sku_override: skuOverrideMap[r.id] || null,
          _matched_city: matchedAddressMap[r.id]?.city || null,
          _matched_address: matchedAddressMap[r.id] || null,
          _customer_name_override: nameOverrideMap[r.id] || null,
        }));
        mapped.sort((a, b) => {
          const numA = parseInt((a.name || "").replace(/\D/g, ""), 10) || 0;
          const numB = parseInt((b.name || "").replace(/\D/g, ""), 10) || 0;
          return numB - numA;
        });
        setReadyOrders(mapped);
      }
      if (!pickupLoadedRef.current) {
        pickupLoadedRef.current = true;
        const { data: addrs } = await supabase.from("pickup_addresses").select("*").eq("store_id", storeId).order("created_at");
        setPickupAddresses(addrs || []);
        if (addrs && addrs.length > 0) setBookAddressId((addrs.find((a) => a.is_default) || addrs[0]).id);
      }
    })();
  }, [storeId, liveVersion, refreshTick]);

  // Live SKU lookup (Orders.jsx jaisa hi) — "raw_data->variants" sirf, poora raw_data(*)
  // nahi, taake page-load payload halka rahe (images/body_html/tags/options waghera
  // drop ho jate hain).
  useEffect(() => {
    if (!storeId) return;
    supabase.from("products_cache").select("shopify_product_id, raw_data->variants").eq("store_id", storeId)
      .then(({ data, error }) => { if (!error) setVariantSkuRows(data || []); });
  }, [storeId, liveVersion]);

  const variantSkuMap = useMemo(() => {
    const map = new Map();
    variantSkuRows.forEach((row) => {
      (row.variants || []).forEach((v) => {
        if (v?.id != null) map.set(String(v.id), v.sku || "");
      });
    });
    return map;
  }, [variantSkuRows]);

  // Override items "Default Title" ke liye "" store karte hain, raw Shopify line_items
  // literal "Default Title" — dono ko ek hi canonical form pe laate hain taake
  // product_id::variant_title key dono taraf match kare.
  const normVariantTitle = (vt) => (vt && vt !== "Default Title" ? vt : "Default Title");

  // Fallback map jab variant_id se lookup fail ho jaye (variant delete karke usi naam
  // se dobara banaya gaya — naya variant_id, lekin product_id + title same rehte hain).
  const productVariantSkuMap = useMemo(() => {
    const map = new Map();
    variantSkuRows.forEach((row) => {
      if (row.shopify_product_id == null) return;
      (row.variants || []).forEach((v) => {
        map.set(`${row.shopify_product_id}::${normVariantTitle(v?.title)}`, v?.sku || "");
      });
    });
    return map;
  }, [variantSkuRows]);

  // Priority: line item ka apna stored sku (order ke purchase-time ka frozen record —
  // Shopify variant_id ko baad mein kisi bilkul different variant ke liye REUSE kar
  // sakta hai, is liye "live" lookup order ke asal SKU se unrelated cheez wapas de
  // sakta hai; raw sku hamesha sahi hota hai jab tak khaali na ho) -> variant_id se
  // fresh products_cache lookup (sirf jab raw sku khaali ho) -> product_id +
  // variant_title se lookup.
  const liveSkuForLineItem = (li) => {
    const rawSku = (li?.sku || "").trim();
    if (rawSku) return rawSku;
    const key = li?.variant_id != null ? String(li.variant_id) : null;
    if (key && variantSkuMap.has(key)) return variantSkuMap.get(key);
    const productId = li?.product_id ?? li?.shopify_product_id;
    if (productId != null) {
      const pvKey = `${productId}::${normVariantTitle(li?.variant_title)}`;
      if (productVariantSkuMap.has(pvKey)) return productVariantSkuMap.get(pvKey);
    }
    return "";
  };

  // Koi bhi lookup SKU resolve na kar paye to blank/dash ke bajaye product ka apna
  // title + variant dikhao.
  const displaySkuForLineItem = (li) => {
    const sku = liveSkuForLineItem(li);
    if (sku) return sku;
    const variantTitle = li?.variant_title && li.variant_title !== "Default Title" ? li.variant_title : "";
    return [li?.title || "", variantTitle].filter(Boolean).join(" - ");
  };

  // Remarks ke "author" field ke liye current user ka naam (Orders.jsx ke currentProfile
  // fetch jaisa hi pattern)
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from("profiles").select("id, full_name, email").eq("id", user.id).single();
      setCurrentProfile(data || null);
    })();
  }, []);

  const logActivity = async (actionType, orderId, details) => {
    if (!currentProfile || !ordersStore) return;
    try {
      await supabase.from("activity_log").insert({
        store_id: ordersStore.id,
        user_id: currentProfile.id,
        user_name: currentProfile.full_name || currentProfile.email,
        action_type: actionType,
        order_id: orderId ? String(orderId) : null,
        details: details || null,
      });
    } catch (err) {
      console.log("logActivity error:", err.message);
    }
  };

  // Server-side pagination: ab sirf refetch trigger hota hai (actions ke baad purane call sites chalte rahen)
  const loadBooked = () => setRefreshTick((x) => x + 1);

  // per-order "copy remarks": copies this one order the same way as "Copy for WhatsApp"; with no remark yet it opens the
  // remark box first and copies right after the remark is added
  const [copyAfterAddIds, setCopyAfterAddIds] = useState(() => new Set());
  const [copiedOrderId, setCopiedOrderId] = useState(null);
  const copyOneOrderRemarks = async (order) => {
    if (!(order.agent_data?.remarks_log || []).length) {
      setExpandedRemarksIds((prev) => new Set(prev).add(order.id));
      setCopyAfterAddIds((prev) => new Set(prev).add(order.id));
      return;
    }
    await copyShipperRemarksForWhatsApp([order], { quiet: true });
    setCopiedOrderId(order.id);
    setTimeout(() => setCopiedOrderId((cur) => (cur === order.id ? null : cur)), 2000);
  };

  const toggleRemarks = (id) => {
    setExpandedRemarksIds((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  // Selected rows alag-alag pages se aa sakti hain — unhe yaad rakho
  const findOrderById = (id) => selectedRowsRef.current.get(id) || orders.find((o) => o.id === id);
  const getSelectedOrders = () => {
    const m = new Map(selectedRowsRef.current);
    orders.forEach((o) => m.set(o.id, o));
    return [...selectedIds].map((id) => m.get(id)).filter(Boolean);
  };
  // Poore active tab/filters ke matching rows (max 500) server se laa kar select karo
  const selectAllMatching = async () => {
    try {
      const json = await callBookedApi(bookedBody(1, 500));
      const rows = json.rows || [];
      rows.forEach((o) => selectedRowsRef.current.set(o.id, o));
      setSelectedIds(new Set(rows.map((o) => o.id)));
    } catch (err) {
      console.log("Select all error:", err.message);
    }
  };
  // Courier feedback Excel import: tracking number -> order_id lookup poore store ka (sirf 2 columns)
  const fetchTrackingLookup = async () => {
    let all = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase.from("order_statuses").select("order_id, dex_tracking_number")
        .eq("store_id", storeId).not("dex_tracking_number", "is", null).range(from, from + 999);
      if (error || !data) break;
      all = all.concat(data);
      if (data.length < 1000) break;
      from += 1000;
    }
    return all.map((r) => ({ id: r.order_id, agent_data: { dex_tracking_number: r.dex_tracking_number } }));
  };

  // select / unselect every order on this page (any tab, desktop and phone)
  const pageAllSelected = orders.length > 0 && orders.every((o) => selectedIds.has(o.id));
  const togglePageSelect = () => {
    if (pageAllSelected) {
      setSelectedIds((prev) => { const n = new Set(prev); orders.forEach((o) => n.delete(o.id)); return n; });
    } else {
      orders.forEach((o) => selectedRowsRef.current.set(o.id, o));
      setSelectedIds((prev) => { const n = new Set(prev); orders.forEach((o) => n.add(o.id)); return n; });
    }
  };

  const toggleSelect = (id) => {
    const __row = orders.find((o) => o.id === id);
    if (__row) selectedRowsRef.current.set(id, __row);
    setSelectedIds((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  // on opening the booking dialog: which couriers are on and connected (NeX first)
  useEffect(() => {
    if (!showBookModal || !storeId) return undefined;
    let alive = true;
    setReadyCouriers(null);
    nexApi("state", { store_id: storeId }).then((d) => {
      if (!alive) return;
      const order = d.default_courier === "dex" ? [["dex", "DEX (Daraz Express)"], ["nex", "NeX (Neezam Express)"]] : [["nex", "NeX (Neezam Express)"], ["dex", "DEX (Daraz Express)"]];
      const list = d.couriers ? order.filter(([id]) => d.couriers[id]?.ready).map(([id, name]) => ({ id, name })) : [{ id: "dex", name: "DEX (Daraz Express)" }];
      setReadyCouriers(list);
      setBookCourier(list[0]?.id || "");
    });
    return () => { alive = false; };
  }, [showBookModal, storeId]);

  const handleBookSingle = async (orderId) => {
    setSelectedIds(new Set([orderId]));
    setShowBookModal(true);
  };

  const handleBookConfirm = async () => {
    setBooking(true);
    setBookError("");
    const { data: { session } } = await supabase.auth.getSession();
    const results = [];
    for (const orderId of selectedIds) {
      const orderName = readyOrders.find((o) => o.id === orderId)?.name || orderId;
      try {
        const res = await fetch(`${CF_URL}/dex-book-order`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
          body: JSON.stringify({ store_id: storeId, order_id: orderId, pickup_address_id: bookAddressId, courier: bookCourier }),
        });
        const data = await res.json();
        if (data.error) {
          results.push({ orderId, orderName, success: false, error: data.error });
          logActivity("booking_failed", orderId, { orderName, error: data.error });
        } else {
          results.push({ orderId, orderName, success: true, trackingNumber: data.trackingNumber });
          logActivity("booking_success", orderId, { orderName, trackingNumber: data.trackingNumber });
        }
      } catch (err) {
        results.push({ orderId, orderName, success: false, error: err.message });
        logActivity("booking_failed", orderId, { orderName, error: err.message });
      }
    }
    setBooking(false);
    setShowBookModal(false);
    setBookResults(results);
    setShowBookResultModal(true);
    setSelectedIds(new Set());
    loadBooked();
    setReadyOrders((prev) => prev.filter((o) => {
      const r = results.find((res) => res.orderId === o.id);
      return r ? !r.success : true;
    }));
  };

  const handleCancelBooking = async (orderId) => {
    setCancellingId(orderId);
    const { data: { session } } = await supabase.auth.getSession();
    try {
      const res = await fetch(`${CF_URL}/dex-cancel-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ store_id: storeId, order_id: orderId }),
      });
      const data = await res.json();
      if (data.error) {
        setCancelResult({ success: false, error: data.error });
        logActivity("cancel_failed", orderId, { error: data.error });
      } else {
        setCancelResult({ success: true });
        logActivity("cancel_success", orderId, {});
      }
    } catch (err) {
      setCancelResult({ success: false, error: err.message });
      logActivity("cancel_failed", orderId, { error: err.message });
    }
    setCancellingId(null);
    setShowCancelResultModal(true);
    loadBooked();
  };

  const openShipperAdviceModal = (order) => {
    setShipperAdviceModal(order);
    setAdviceFeedbackType("REATTEMPT");
    setAdviceReattemptDate("");
    setAdviceSellerNote("");
    setAdviceError("");
  };

  const openTrackingModal = async (order) => {
    setShowTrackingModal(order);
    setTrackingEvents([]);
    setTrackingError("");
    setTrackingLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/order-tracking-history?order_id=${order.id}`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const data = await res.json();
      if (data.error) setTrackingError(data.error);
      else setTrackingEvents(data.events || []);
    } catch (err) {
      setTrackingError(err.message);
    }
    setTrackingLoading(false);
  };

  const toggleReasonHistory = async (order) => {
    if (expandedReasonsOrderId === order.id) {
      setExpandedReasonsOrderId(null);
      return;
    }
    setExpandedReasonsOrderId(order.id);
    setReasonHistoryLoading(true);
    setReasonHistory([]);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/order-tracking-history?order_id=${order.id}`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const data = await res.json();
      const withReasons = (data.events || [])
        .filter((e) => e.fail_reason)
        .sort((a, b) => new Date(b.event_time) - new Date(a.event_time));
      setReasonHistory(withReasons);
    } catch (err) {
      setReasonHistory([]);
    }
    setReasonHistoryLoading(false);
  };

  const handleSubmitShipperAdvice = async () => {
    const order = shipperAdviceModal;
    if (!order) return;
    setSubmittingAdvice(true);
    setAdviceError("");
    const { data: { session } } = await supabase.auth.getSession();
    try {
      const body = { store_id: storeId, order_id: order.id, feedbackType: adviceFeedbackType };
      // Dex ka EpisPackageReAttempt API reAttemptDateTime epoch-milliseconds (13-digit,
      // string form — unke Java SDK sample jaisa) maangta hai, "YYYY-MM-DD" nahi.
      if (adviceFeedbackType === "REATTEMPT" && adviceReattemptDate) {
        const epochMs = new Date(adviceReattemptDate + "T00:00:00").getTime();
        body.reAttemptDateTime = String(epochMs);
      }
      if (adviceSellerNote.trim()) body.sellerNote = adviceSellerNote.trim();

      const res = await fetch(`${CF_URL}/dex-shipper-advice`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.error) {
        setAdviceError(data.error);
        logActivity("shipper_advice_failed", order.id, { error: data.error, feedbackType: adviceFeedbackType });
      } else {
        setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, agent_data: { ...o.agent_data, awaiting_shipper_advice: false } } : o)));
        logActivity("shipper_advice_success", order.id, { feedbackType: adviceFeedbackType });
        setShipperAdviceModal(null);
        setShowAdviceSuccessModal(true);
      }
    } catch (err) {
      setAdviceError(err.message);
      logActivity("shipper_advice_failed", order.id, { error: err.message, feedbackType: adviceFeedbackType });
    }
    setSubmittingAdvice(false);
  };

  const handleBulkPrintAwb = async () => {
    setPrintingAwb(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const results = [];
      for (const orderId of selectedIds) {
        const order = findOrderById(orderId);
        const packageCode = order?.agent_data?.dex_package_code;
        const orderName = order?.name || orderId;
        if (!packageCode) {
          results.push({ orderId, orderName, error: t("booked.packageCodeMissing") });
          logActivity("awb_print_failed", orderId, { orderName, error: t("booked.packageCodeMissing") });
          continue;
        }
        try {
          const res = await fetch(`${CF_URL}/dex-print-awb?store_id=${storeId}&package_code=${packageCode}`, {
            headers: { Authorization: `Bearer ${session?.access_token}` },
          });
          const data = await res.json();
          const pdfUrl = data.data?.url || data.url;
          if (pdfUrl) {
            results.push({ orderId, orderName, pdfUrl });
            logActivity("awb_print_success", orderId, { orderName });
          } else {
            const errMsg = data.error || t("booked.awbUrlMissing");
            results.push({ orderId, orderName, error: errMsg });
            logActivity("awb_print_failed", orderId, { orderName, error: errMsg });
          }
        } catch (err) {
          results.push({ orderId, orderName, error: err.message });
          logActivity("awb_print_failed", orderId, { orderName, error: err.message });
        }
      }
      setAwbResults(results);
      setShowAwbResultModal(true);

      // Dex ke paas batch-print endpoint nahi hai (per-order pdfUrl milta hai) — isliye
      // client-side pdf-lib se sab successful AWBs ko ek hi PDF mein merge karte hain.
      setMergedPdfUrl(null);
      const successUrls = results.filter((r) => r.pdfUrl).map((r) => r.pdfUrl);
      if (successUrls.length > 0) {
        setMergingPdf(true);
        try {
          // pdf-lib (~400 KB) sirf bulk print par load hota hai, Booked Orders page khulne par nahi
          const { PDFDocument } = await import("pdf-lib");
          const merged = await PDFDocument.create();
          for (const url of successUrls) {
            const bytes = await fetch(`${CF_URL}/proxy-pdf?url=${encodeURIComponent(url)}`, {
              headers: { Authorization: `Bearer ${session?.access_token}` },
            }).then((r) => r.arrayBuffer());
            const src = await PDFDocument.load(bytes);
            const pages = await merged.copyPages(src, src.getPageIndices());
            pages.forEach((p) => merged.addPage(p));
          }
          const mergedBytes = await merged.save();
          const blob = new Blob([mergedBytes], { type: "application/pdf" });
          setMergedPdfUrl(URL.createObjectURL(blob));
        } catch (err) {
          console.log("PDF merge error:", err.message);
          setMergedPdfUrl(null);
        }
        setMergingPdf(false);
      }
    } finally {
      setPrintingAwb(false);
    }
  };

  const handleBulkCancelBooking = async () => {
    setBulkCancelling(true);
    const { data: { session } } = await supabase.auth.getSession();
    const results = [];
    for (const orderId of selectedIds) {
      const order = findOrderById(orderId);
      const orderName = order?.name || orderId;
      try {
        const res = await fetch(`${CF_URL}/dex-cancel-order`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
          body: JSON.stringify({ store_id: storeId, order_id: orderId }),
        });
        const data = await res.json();
        if (data.error) {
          results.push({ orderId, orderName, success: false, error: data.error });
          logActivity("cancel_failed", orderId, { orderName, error: data.error });
        } else {
          results.push({ orderId, orderName, success: true });
          logActivity("cancel_success", orderId, { orderName });
        }
      } catch (err) {
        results.push({ orderId, orderName, success: false, error: err.message });
        logActivity("cancel_failed", orderId, { orderName, error: err.message });
      }
    }
    setBulkCancelling(false);
    setBulkCancelResults(results);
    setShowBulkCancelResultModal(true);
    setSelectedIds(new Set());
    loadBooked();
  };

  const handleBulkPrintEneezamLabel = async () => {
    setPrintingLabel(true);
    try {
      const selectedOrders = getSelectedOrders();
      await printEneezamLabelsMerged({ orders: selectedOrders, storeId });
    } finally {
      setPrintingLabel(false);
    }
  };

  const submitRemark = async (order) => {
    const text = (remarkDrafts[order.id] || "").trim();
    if (!text) return;
    const author = currentProfile?.full_name || currentProfile?.email || "—";
    const optimisticEntry = { text, author, created_at: new Date().toISOString() };

    setRemarkSubmitting(order.id);
    // Optimistic update — turant dikhao, DB confirm hone ka wait nahi
    setOrders((prev) => prev.map((o) => o.id === order.id
      ? { ...o, agent_data: { ...o.agent_data, remarks_log: [...(o.agent_data.remarks_log || []), optimisticEntry] } }
      : o
    ));
    setRemarkDrafts((prev) => ({ ...prev, [order.id]: "" }));

    try {
      const { data, error: rpcError } = await supabase.rpc("append_order_remark", {
        p_order_id: order.agent_data.order_id || null,
        p_manual_order_number: order.agent_data.manual_order_number || null,
        p_text: text,
        p_author: author,
      });
      if (rpcError) throw rpcError;
      // Server ka authoritative array (asal timestamp ke sath) se optimistic entry replace karo
      setOrders((prev) => prev.map((o) => o.id === order.id
        ? { ...o, agent_data: { ...o.agent_data, remarks_log: data || o.agent_data.remarks_log } }
        : o
      ));
      if (copyAfterAddIds.has(order.id)) {
        setCopyAfterAddIds((prev) => { const n = new Set(prev); n.delete(order.id); return n; });
        const log = data || [...(order.agent_data.remarks_log || []), optimisticEntry];
        await copyShipperRemarksForWhatsApp([{ ...order, agent_data: { ...order.agent_data, remarks_log: log } }], { quiet: true });
        setCopiedOrderId(order.id);
        setTimeout(() => setCopiedOrderId((cur) => (cur === order.id ? null : cur)), 2000);
      }
    } catch (err) {
      console.log("Remark save error:", err.message);
    }
    setRemarkSubmitting(null);
  };

  const fmtDateTime = (iso) => {
    if (!iso) return "";
    return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  };

  const buildShipperRemarksRowData = async (ordersToExport) => {
    // 1. Auto-fill empty remarks + persist to real system — submitRemark() ka EXACT
    // RPC-call convention (p_order_id/p_manual_order_number agent_data se aate hain,
    // order.id/order.manual_order_number top-level se NAHI — jaisa submitRemark()
    // line ~1146-1147 mein hai).
    for (const o of ordersToExport) {
      const ad = o.agent_data || {};
      if (!ad.remarks_log || ad.remarks_log.length === 0) {
        const text = AUTO_REMARK_VARIATIONS[Math.floor(Math.random() * AUTO_REMARK_VARIATIONS.length)];
        try {
          await supabase.rpc("append_order_remark", {
            p_order_id: ad.order_id || null,
            p_manual_order_number: ad.manual_order_number || null,
            p_text: text,
            p_author: "System",
          });
          ad.remarks_log = [...(ad.remarks_log || []), { text, author: "System", created_at: new Date().toISOString() }];
          o.agent_data = ad;
        } catch (err) {
          console.error("auto-remark failed for order", o.id, err);
        }
      }
    }

    // dex_tracking_events.order_id worker se order_statuses.order_id (= agent_data.order_id)
    // ke saath likha jata hai (processUpdate()'s matchedRow.order_id) — isi liye agent_data.order_id
    // use karte hain, o.id (shopify_orders_cache id, jo courier_feedback_log ke liye alag
    // convention hai) nahi.
    const orderIds = ordersToExport
      .map((o) => o.agent_data?.order_id)
      .filter(Boolean)
      .map(String);

    // 2. Reason history from dex_tracking_events
    const { data: reasonEvents } = await supabase
      .from("dex_tracking_events")
      .select("order_id, fail_reason, event_time")
      .in("order_id", orderIds)
      .not("fail_reason", "is", null)
      .order("event_time", { ascending: true });
    const reasonHistoryByOrder = {};
    (reasonEvents || []).forEach((e) => {
      if (!reasonHistoryByOrder[e.order_id]) reasonHistoryByOrder[e.order_id] = [];
      reasonHistoryByOrder[e.order_id].push(e);
    });

    // 3. Courier feedback history (already-imported courier remarks) — courier_feedback_log.order_id
    // apna alag convention use karta hai: o.id (shopify_orders_cache id, jaisa
    // parseCourierFeedbackFile()/CourierFeedbackHistory mein already established hai).
    const { data: feedbackRows } = await supabase
      .from("courier_feedback_log")
      .select("order_id, courier_status, courier_reason, imported_at")
      .in("order_id", ordersToExport.map((o) => o.id))
      .order("imported_at", { ascending: false });
    const feedbackByOrder = {};
    (feedbackRows || []).forEach((f) => {
      if (!feedbackByOrder[f.order_id]) feedbackByOrder[f.order_id] = [];
      feedbackByOrder[f.order_id].push(f);
    });

    return ordersToExport.map((o) => {
      const ad = o.agent_data || {};
      const remarksLog = ad.remarks_log || [];
      const currentSellerRemarks = remarksLog.length ? remarksLog[remarksLog.length - 1].text : "";
      const previousSellerRemarks = remarksLog.slice(0, -1).map((r) => r.text).join(" | ");

      const reasonHistory = reasonHistoryByOrder[String(ad.order_id)] || [];
      let currentReportedReason = "";
      let previousReportedReason = "";
      if (reasonHistory.length > 0) {
        const latest = reasonHistory[reasonHistory.length - 1];
        currentReportedReason = `${latest.fail_reason} (${fmtDateTime(latest.event_time)})`;
        previousReportedReason = reasonHistory.slice(0, -1)
          .map((e) => `${e.fail_reason} (${fmtDateTime(e.event_time)})`)
          .join(" | ");
      } else if (ad.latest_fail_reason) {
        currentReportedReason = ad.latest_fail_reason;
      }

      const feedbackHistory = feedbackByOrder[o.id] || [];
      const courierRemarksHistory = feedbackHistory
        .map((f) => `${f.courier_status || ""} - ${f.courier_reason || ""} (${fmtDateTime(f.imported_at)})`.trim())
        .join(" | ");

      return {
        order_number: o.name || "",
        tracking_number: ad.dex_tracking_number || "",
        current_status: ad.courier_order_status || "",
        aging_days: computeAgingDay(o) ?? "",
        delivery_attempts: ad.delivery_attempt_count || 0,
        current_seller_remarks: currentSellerRemarks,
        previous_seller_remarks: previousSellerRemarks,
        current_reported_reason: currentReportedReason,
        previous_reported_reason: previousReportedReason,
        courier_remarks_history: courierRemarksHistory,
        internal_order_id: o.id,
      };
    });
  };

  const loadExportHistory = async () => {
    setExportHistoryLoading(true);
    const { data } = await supabase
      .from("export_history")
      .select("*")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(20);
    const rowsWithUrls = await Promise.all((data || []).map(async (row) => {
      const { data: signed } = await supabase.storage.from("courier-exports").createSignedUrl(row.file_path, 3600);
      return { ...row, downloadUrl: signed?.signedUrl || null };
    }));
    setExportHistoryRows(rowsWithUrls);
    setExportHistoryLoading(false);
  };

  // logActivity/t/storeId component-scope ki cheezein hain — is liye ye 3 handlers
  // (parseCourierFeedbackFile ke ulat) yahan component ke andar define hain, top-level
  // nahi (computeAgingDay jaisa top-level rakhne se logActivity/t/storeId scope mein
  // available na hote — ReferenceError deta).
  const exportShipperRemarksExcel = async (ordersToExport) => {
    const rows = await buildShipperRemarksRowData(ordersToExport);
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();

    const sheet1 = workbook.addWorksheet("Orders");
    sheet1.columns = [
      { header: "Tracking Number", key: "tracking_number", width: 20 },
      { header: "Current Status", key: "current_status", width: 22 },
      { header: "Current Seller Remarks", key: "current_seller_remarks", width: 35 },
      { header: "Courier Remarks", key: "courier_remarks", width: 30 },
      { header: "Courier Remarks History", key: "courier_remarks_history", width: 40 },
      { header: "Previous Seller Remarks", key: "previous_seller_remarks", width: 40 },
      { header: "Current Reported Reason", key: "current_reported_reason", width: 30 },
      { header: "Previous Reported Reason", key: "previous_reported_reason", width: 40 },
      { header: "Aging (Days)", key: "aging_days", width: 12 },
      { header: "Delivery Attempts", key: "delivery_attempts", width: 14 },
      { header: "Order Number", key: "order_number", width: 18 },
      { header: "internal_order_id", key: "internal_order_id", width: 14 },
    ];
    sheet1.getColumn("internal_order_id").hidden = true;
    sheet1.getColumn("internal_order_id").width = 0;

    rows.forEach((r) => {
      sheet1.addRow({ ...r, courier_remarks: "" });
    });

    const styleHeaderRow = (row) => {
      row.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF6C5CE7" } };
        cell.alignment = { vertical: "middle" };
      });
    };

    const sheet2 = workbook.addWorksheet("Dashboard");
    sheet2.columns = [{ width: 30 }, { width: 16 }, { width: 20 }];
    let r = 1;

    sheet2.getCell(`A${r}`).value = "Breakdown by Status";
    sheet2.getCell(`A${r}`).font = { bold: true, size: 13 };
    r += 1;
    const statusHeaderRow = sheet2.getRow(r);
    statusHeaderRow.values = ["Status", "Order Count", "Revenue at Risk (Rs.)"];
    styleHeaderRow(statusHeaderRow);
    r += 1;
    const statusMap = {};
    let statusTotalCount = 0, statusTotalRevenue = 0;
    ordersToExport.forEach((o) => {
      const status = o.agent_data?.courier_order_status || "Unknown";
      if (!statusMap[status]) statusMap[status] = { count: 0, revenue: 0 };
      statusMap[status].count += 1;
      statusMap[status].revenue += Number(o.total_price) || 0;
    });
    Object.entries(statusMap).forEach(([status, data]) => {
      const row = sheet2.getRow(r);
      row.values = [status, data.count, data.revenue];
      row.getCell(3).numFmt = '"Rs. "#,##0';
      statusTotalCount += data.count;
      statusTotalRevenue += data.revenue;
      r += 1;
    });
    const statusTotalRow = sheet2.getRow(r);
    statusTotalRow.values = ["Total", statusTotalCount, statusTotalRevenue];
    statusTotalRow.font = { bold: true };
    statusTotalRow.getCell(3).numFmt = '"Rs. "#,##0';
    r += 3;

    sheet2.getCell(`A${r}`).value = "Breakdown by Reported Reason";
    sheet2.getCell(`A${r}`).font = { bold: true, size: 13 };
    r += 1;
    const reasonHeaderRow = sheet2.getRow(r);
    reasonHeaderRow.values = ["Reported Reason", "Order Count", "Revenue at Risk (Rs.)"];
    styleHeaderRow(reasonHeaderRow);
    r += 1;
    const reasonMap = {};
    let reasonTotalCount = 0, reasonTotalRevenue = 0;
    ordersToExport.forEach((o) => {
      const reason = o.agent_data?.latest_fail_reason || "Unknown";
      if (!reasonMap[reason]) reasonMap[reason] = { count: 0, revenue: 0 };
      reasonMap[reason].count += 1;
      reasonMap[reason].revenue += Number(o.total_price) || 0;
    });
    Object.entries(reasonMap).forEach(([reason, data]) => {
      const row = sheet2.getRow(r);
      row.values = [reason, data.count, data.revenue];
      row.getCell(3).numFmt = '"Rs. "#,##0';
      reasonTotalCount += data.count;
      reasonTotalRevenue += data.revenue;
      r += 1;
    });
    const reasonTotalRow = sheet2.getRow(r);
    reasonTotalRow.values = ["Total", reasonTotalCount, reasonTotalRevenue];
    reasonTotalRow.font = { bold: true };
    reasonTotalRow.getCell(3).numFmt = '"Rs. "#,##0';

    const buffer = await workbook.xlsx.writeBuffer();
    const fileName = `shipper-remarks-${new Date().toISOString().replace(/[:.]/g, "-")}.xlsx`;
    const filePath = `${storeId}/${fileName}`;

    const { error: uploadError } = await supabase.storage.from("courier-exports").upload(filePath, buffer, {
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    if (uploadError) {
      console.error("courier-exports upload failed:", uploadError.message);
      alert(`${t("booked.exportUploadFailed")}: ${uploadError.message}`);
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    const { error: historyError } = await supabase.from("export_history").insert({
      store_id: storeId,
      created_by: user?.email || null,
      file_path: filePath,
      row_count: rows.length,
    });
    if (historyError) {
      console.error("export_history insert failed:", historyError.message);
    }

    logActivity("export_shipper_remarks_excel", null, { count: rows.length });
    await loadExportHistory();
    setExportHistoryOpen(true);
  };

  const copyShipperRemarksForWhatsApp = async (ordersToExport, { quiet = false } = {}) => {
    const rows = await buildShipperRemarksRowData(ordersToExport);
    const lines = rows.map((r, idx) => {
      let text = `${idx + 1}. Tracking: ${r.tracking_number || "-"} | Status: ${r.current_status || "-"}`;
      if (r.courier_remarks_history) text += ` | Courier Remarks History: ${r.courier_remarks_history}`;
      if (r.previous_seller_remarks) text += ` | Previous Seller Remarks: ${r.previous_seller_remarks}`;
      if (r.current_reported_reason) text += ` | Current Reported Reason: ${r.current_reported_reason}`;
      if (r.previous_reported_reason) text += ` | Previous Reported Reason: ${r.previous_reported_reason}`;
      text += ` | Aging: ${r.aging_days} days | Attempts: ${r.delivery_attempts} | Order#: ${r.order_number}`;
      text += `\nCurrent Seller Remarks: ${r.current_seller_remarks || "-"}`;
      return text;
    });
    navigator.clipboard.writeText(lines.join("\n\n"));
    logActivity("copy_shipper_remarks_whatsapp", null, { count: rows.length });
    if (quiet) return;
    setCopyToastVisible(true);
    setTimeout(() => setCopyToastVisible(false), 2000);
  };

  const handleCourierFeedbackImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      const rows = await parseCourierFeedbackFile(file, await fetchTrackingLookup());
      if (rows.length === 0) {
        alert(t("booked.noCourierFeedbackRows"));
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/courier-feedback-import`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ storeId, rows }),
      });
      const data = await res.json();
      if (data.error) {
        alert(data.error);
        return;
      }
      alert(`${data.imported || rows.length} feedback entries imported.`);
      logActivity("import_courier_feedback", null, { count: data.imported || rows.length });
    } catch (err) {
      console.error(err);
      alert(t("booked.courierFeedbackImportFailed"));
    }
  };

  const availableCouriers = ["All", ...(serverCounts.couriers || [])];

  // package_created_at (booking date) order.agent_data ke andar hota hai (order_statuses row),
  // top-level nahi — mergeStatusesWithCache (bookedOrdersData.js) ka convention, poori file
  // isi shape se ad.package_created_at padhti hai (jaise computeAgingDay/buildTimeline).
  const matchDate = (order) => {
    if (!dateFrom && !dateTo) return true
    const created = order.agent_data?.package_created_at
    if (!created) return false
    const createdDate = new Date(created)
    if (dateFrom && createdDate < new Date(dateFrom))
      return false
    if (dateTo) {
      const toEnd = new Date(dateTo)
      toEnd.setHours(23, 59, 59, 999)
      if (createdDate > toEnd) return false
    }
    return true
  }

  // Tabs/counts/classification ab server (booked_page SQL) karta hai — yahan sirf labels jodte hain
  const { TAB_STRUCTURE, tabCounts, subTabCounts } = useMemo(() => {
    const tabsObj = serverCounts.tabs || {};
    const unmappedTabKeys = Object.keys(tabsObj).filter((k) => k.startsWith("Unmapped: "));
    const structure = [
      ...TAB_KEYS.map((td) => ({
        ...td,
        label: t(td.labelKey),
        subs: td.subs?.map((s) => ({ ...s, label: t(s.labelKey) })),
      })),
      ...unmappedTabKeys.map((key) => ({ key, label: key })),
    ];
    const counts = Object.fromEntries(
      structure.map((td) => [td.key, td.key === "All" ? (tabsObj.All || 0) : td.key === "Ready for Booking" ? readyOrders.length : (tabsObj[td.key] || 0)])
    );
    const subs = Object.fromEntries(
      structure.filter((td) => td.subs).flatMap((td) =>
        td.subs.map((s) => [`${td.key}::${s.key}`, serverCounts.subs?.[`${td.key}::${s.key}`] || 0])
      )
    );
    return { TAB_STRUCTURE: structure, tabCounts: counts, subTabCounts: subs };
  }, [serverCounts, readyOrders, t]);
  const filtered = orders; // current page rows

  const activeTabDef = TAB_STRUCTURE.find((td) => td.key === activeTab);

  const totalPages = Math.max(1, Math.ceil(serverTotal / perPage));
  const pagedFiltered = orders;
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [totalPages]);

  const allMatchingSelected = serverTotal > 0 && orders.length > 0 && orders.every((o) => selectedIds.has(o.id)) && selectedIds.size >= Math.min(serverTotal, 500);
  const toggleSelectAllToShip = () => { if (allMatchingSelected) setSelectedIds(new Set()); else selectAllMatching(); };

  // "Ready for Booking" tab ke liye select-all — same pattern jaisa "To Ship" tab ke liye
  // upar hai (koi search/filter is tab pe readyOrders par apply nahi hoti, isliye poora
  // readyOrders hi "currently visible" hai).
  const allReadySelected = readyOrders.length > 0 && readyOrders.every((o) => selectedIds.has(o.id));
  const toggleSelectAllReady = () => {
    setSelectedIds((prev) => {
      const n = new Set(prev);
      if (allReadySelected) readyOrders.forEach((o) => n.delete(o.id));
      else readyOrders.forEach((o) => n.add(o.id));
      return n;
    });
  };

  const cardStyle = { background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, padding: "18px 20px", marginBottom: 16 };

  const perPageSelect = (
    <select className="ne-filter" value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}
      style={{ padding: "5px 8px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "var(--ne-surface-2)", color: "var(--ne-text)", fontSize: 11 }}>
      {PER_PAGE_OPTIONS.map((n) => <option key={n} value={n}>{n} / page</option>)}
    </select>
  );

  if (error) return <div style={{ padding: "2rem", color: "var(--ne-danger)", display: "flex", alignItems: "center", gap: 8 }}><Icon name="error" size={16} /> {error}</div>;

  return (
    <div style={{ padding: isMobile ? "1rem" : "1.5rem", color: "var(--ne-text)" }}>
      <style>{"@keyframes ne-aging-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } } @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }"}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap", gap: 8 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}><Icon name="truck" size={17} /> {t("booked.title")}</h1>
          <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "var(--ne-muted)" }}>{ordersStore?.store_name} — {serverTotal} {t("booked.shipments")}</p>
        </div>
        {!isMobile && perPageSelect}
      </div>

      {/* One "Search and filter" bar (same as Orders): courier and date range live in the Filters panel */}
      <div className="ne-searchfilter" data-filter-panel>
        <div className="ne-searchfilter-field">
          <Icon name="search" size={13} />
          <input type="text" placeholder={t("booked.searchPlaceholder")} value={search} onChange={(e) => { onShowAll?.(); setSearch(e.target.value); setPage(1); }} />
          {search && <button type="button" className="ne-searchfilter-clear" onClick={() => { setSearch(""); setPage(1); }} aria-label={t("booked.clear")}><Icon name="close" size={10} /></button>}
        </div>
        <button type="button" className={`ne-searchfilter-btn${bookedFilterOpen ? " open" : ""}`} onClick={() => setBookedFilterOpen((v) => !v)} aria-expanded={bookedFilterOpen}>
          <Icon name="filter" size={13} /> {t("mobile.filters")}
          {(pickedCouriers.length + (dateFrom || dateTo ? 1 : 0)) > 0 && <span className="ne-mfilter-count">{pickedCouriers.length + (dateFrom || dateTo ? 1 : 0)}</span>}
        </button>
        {bookedFilterOpen && (
          <div className="ne-filterpanel">
            <div className="ne-filterpanel-row">
              <label>{t("orders.dateRange")}</label>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
                <span style={{ color: "var(--ne-muted)", fontSize: 11 }}>{t("booked.dateRangeTo")}</span>
                <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
              </div>
            </div>
            <div className="ne-filterpanel-fields">
              {/* several couriers can be picked; none picked = all couriers */}
              <div style={{ display: "grid", gap: 2, maxHeight: 220, overflowY: "auto", border: "1px solid var(--ne-border)", borderRadius: 9, padding: "6px 8px", background: "var(--ne-surface-2)", minWidth: 200 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ne-text)", cursor: "pointer", padding: "3px 0", fontWeight: pickedCouriers.length === 0 ? 700 : 400 }}>
                  <input type="checkbox" checked={pickedCouriers.length === 0} onChange={() => { setCourierFilter("All"); setPage(1); }} />
                  {t("booked.allCouriers")}
                </label>
                {availableCouriers.filter((c) => c !== "All").map((c) => (
                  <label key={c} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ne-text)", cursor: "pointer", padding: "3px 0" }}>
                    <input type="checkbox" checked={pickedCouriers.includes(c)} onChange={() => { toggleCourier(c); setPage(1); }} />
                    {c}
                  </label>
                ))}
              </div>
            </div>
            <div className="ne-filterpanel-foot">
              <button type="button" onClick={() => { setCourierFilter("All"); setDateFrom(""); setDateTo(""); setPage(1); }}>{t("booked.clear")}</button>
              <button type="button" className="primary" onClick={() => setBookedFilterOpen(false)}>{t("mobile.apply")}</button>
            </div>
          </div>
        )}
      </div>
      {(only || courierFilter !== "All" || dateFrom || dateTo) && (
        <div className="ne-filterchips">
          {only && <span className="ne-filterchip ne-onlychip">{t("orders.onlyThese").replace("{n}", only.length)}<button type="button" onClick={() => { onShowAll(); setPage(1); }} aria-label={t("orders.showAll")}><Icon name="close" size={9} /></button></span>}
          {(dateFrom || dateTo) && <span className="ne-filterchip">{dateFrom || "…"} → {dateTo || "…"}<button type="button" onClick={() => { setDateFrom(""); setDateTo(""); setPage(1); }}><Icon name="close" size={9} /></button></span>}
          {pickedCouriers.map((c) => <span key={c} className="ne-filterchip">{c}<button type="button" onClick={() => { toggleCourier(c); setPage(1); }}><Icon name="close" size={9} /></button></span>)}
        </div>
      )}
      <div className="ne-even2" style={{ display: "flex", gap: 6, marginBottom: "0.6rem", flexWrap: "wrap", justifyContent: "flex-end" }}>
        {isMobile && perPageSelect}
        <button onClick={exportBookedOrders} disabled={bookingExporting}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 9,
            border: "1px solid var(--ne-border)", background: "var(--ne-surface-2)", color: "var(--ne-text)",
            fontSize: 11.5, fontWeight: 700, cursor: bookingExporting ? "default" : "pointer", opacity: bookingExporting ? 0.6 : 1,
          }}>
          <Icon name="download" size={13} />
          {bookingExporting ? t("booked.exporting") : (bookingFilterActive ? t("booked.exportFiltered") : t("booked.exportAll"))}
        </button>
      </div>

      {/* Top-level Tabs — "To Ship"/"Shipped" ke apne nested sub-buckets hain, baaki
          (Delivered/Pending Return/Returned/Lost & Damage/Cancel) standalone hain */}
      {isMobile ? <PhoneTabs first={2} tabs={TAB_STRUCTURE.map((x) => ({ id: x.key, label: x.label, count: tabCounts[x.key] || 0 }))} value={activeTab} onChange={(id) => { setActiveTab(id); setActiveSubTab(null); setPage(1); }} /> : <div style={{ display: "flex", gap: 7, marginBottom: activeTabDef?.subs ? 6 : "0.75rem", flexWrap: "wrap" }}>
        {TAB_STRUCTURE.map((tab) => (
          <button key={tab.key} onClick={() => { setActiveTab(tab.key); setActiveSubTab(null); setPage(1); }}
            style={{ padding: "7px 14px", borderRadius: 20, fontSize: 11.5, cursor: "pointer", fontWeight: 700, border: "1px solid",
              borderColor: activeTab === tab.key ? "transparent" : "var(--ne-border)",
              background: activeTab === tab.key ? "var(--ne-grad)" : "var(--ne-surface-2)",
              color: activeTab === tab.key ? "#fff" : "var(--ne-muted)" }}>
            {tab.label}
            <span style={{ marginLeft: 6, padding: "1px 7px", borderRadius: 10, fontSize: 10,
              background: activeTab === tab.key ? "rgba(255,255,255,0.22)" : "var(--ne-bg)",
              color: activeTab === tab.key ? "#fff" : "var(--ne-muted-2)" }}>
              {tabCounts[tab.key] || 0}
            </span>
          </button>
        ))}
      </div>}

      {/* Nested sub-tabs — sirf jab active top-level tab ("To Ship"/"Shipped") ke subs hon */}
      {activeTabDef?.subs && (
        <div style={{ display: "flex", gap: 6, marginBottom: "0.75rem", flexWrap: "wrap", paddingLeft: 10, borderLeft: "2px solid var(--ne-border)" }}>
          <button onClick={() => { setActiveSubTab(null); setPage(1); }}
            style={{ padding: "5px 12px", borderRadius: 16, fontSize: 10.5, cursor: "pointer", fontWeight: 700, border: "1px solid",
              borderColor: !activeSubTab ? "transparent" : "var(--ne-border)",
              background: !activeSubTab ? "var(--ne-accent-soft)" : "var(--ne-surface)",
              color: !activeSubTab ? "var(--ne-accent)" : "var(--ne-muted)" }}>
            {t("booked.allPrefix")} {activeTabDef.label}
            <span style={{ marginLeft: 5, opacity: 0.75 }}>{tabCounts[activeTabDef.key] || 0}</span>
          </button>
          {activeTabDef.subs.map((s) => (
            <button key={s.key} onClick={() => { setActiveSubTab(s.key); setPage(1); }}
              style={{ padding: "5px 12px", borderRadius: 16, fontSize: 10.5, cursor: "pointer", fontWeight: 700, border: "1px solid",
                borderColor: activeSubTab === s.key ? "transparent" : "var(--ne-border)",
                background: activeSubTab === s.key ? "var(--ne-accent-soft)" : "var(--ne-surface)",
                color: activeSubTab === s.key ? "var(--ne-accent)" : "var(--ne-muted)" }}>
              {s.label}
              <span style={{ marginLeft: 5, opacity: 0.75 }}>{subTabCounts[`${activeTabDef.key}::${s.key}`] || 0}</span>
            </button>
          ))}
        </div>
      )}

      {activeTab === "Ready for Booking" ? (
        <div>
          {readyOrders.length > 0 && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, fontSize: 11.5, color: "var(--ne-muted)", cursor: "pointer", width: "fit-content" }}>
              <input type="checkbox" checked={allReadySelected} onChange={toggleSelectAllReady} style={{ cursor: "pointer" }} />
              {t("booked.selectAll")}
            </label>
          )}
          {selectedIds.size > 0 && (
            <div style={{ display: "flex", gap: 8, marginBottom: 12, padding: "10px 14px", background: "var(--ne-accent-soft)", borderRadius: 10, alignItems: "center" }}>
              <span style={{ fontSize: 12, color: "var(--ne-text)", fontWeight: 600 }}>{selectedIds.size} {t("booked.selected")}</span>
              <button onClick={() => setShowBookModal(true)} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 16px", borderRadius: 8, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                <Icon name="package" size={13} /> {t("booked.bookSelected")}
              </button>
            </div>
          )}
          {readyOrders.length === 0 ? (
            <div style={{ ...cardStyle, textAlign: "center", color: "var(--ne-muted-2)", fontSize: 12 }}>{t("booked.noReadyOrders")}</div>
          ) : (
            readyOrders.map((o) => {
              const customerName = o._customer_name_override || `${o.customer?.first_name || ""} ${o.customer?.last_name || ""}`.trim() || "—";
              const displayTotal = (o._line_items_override && o._line_items_override.length > 0) ? computeOverrideTotal(o._line_items_override) : (Number(o.total_price) || 0);
              const phone = o.customer?.phone || o.shipping_address?.phone || "";
              const address = o.shipping_address ? `${o.shipping_address.address1 || ""}, ${o.shipping_address.city || ""}` : "—";
              const products = (o._line_items_override || o.line_items || []).map((li) => `${li.quantity > 1 ? li.quantity + "x " : ""}${li.title}`).join(" + ") || "—";
              // Staff ka manual SKU override (order_statuses.sku, Orders.jsx ki EditableCell
              // se editable) ko priority — Orders.jsx ka agent_data?.sku || line_items ka
              // exact wahi fallback pattern, yahan _sku_override ke naam se. Har line item
              // apna live SKU (variant_id se products_cache lookup) ke through dikhata hai,
              // stored sku sirf tab jab variant ab products_cache mein hi nahi (deleted/archived).
              const skus = o._sku_override || (o._line_items_override || o.line_items || []).map((li) => `${li.quantity > 1 ? li.quantity : ""}${displaySkuForLineItem(li)}`).join(" + ") || "—";
              const variantNote = (o._line_items_override || o.line_items || [])
                .map((li) => (li.variant_title && li.variant_title !== "Default Title" ? li.variant_title : null))
                .filter(Boolean).join(" + ");
              const dexCheckCity = (o._matched_city || o.shipping_address?.city || o.billing_address?.city || "").trim().toLowerCase();
              const isDexServiceable = !!dexCheckCity && dexServiceableCitySet.has(dexCheckCity);
              const cityLabel = o.shipping_address?.city || o.billing_address?.city || "";
              const createdDate = o.created_at ? new Date(o.created_at).toLocaleDateString("en-GB") : "";
              return (
                <div key={o.id} style={{ display: "flex", alignItems: "stretch", gap: 0, background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 12, marginBottom: 6, boxShadow: "var(--ne-shadow-card, 0 2px 8px rgba(0,0,0,.18))", overflow: "hidden" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 6, padding: "8px 6px 8px 10px", flexShrink: 0, width: 116, boxSizing: "border-box" }}>
                    <input type="checkbox" checked={selectedIds.has(o.id)} onChange={() => toggleSelect(o.id)} style={{ cursor: "pointer", flexShrink: 0, marginTop: 2 }} />
                    <div style={{ width: 84, minWidth: 84 }}>
                      <span style={{ color: "var(--ne-accent)", fontWeight: 700, fontSize: 11.5 }}>{o.name}</span>
                      <div style={{ fontSize: 10.5, color: "var(--ne-muted)", marginTop: 2 }}>{createdDate}</div>
                    </div>
                  </div>

                  <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", overflow: "hidden" }}>
                    <div style={{ width: 118, minWidth: 118 }}>
                      <div style={{ fontSize: 12, color: "var(--ne-text)", fontWeight: 600 }}>{customerName}</div>
                      <div style={{ fontSize: 11, color: phone ? "var(--ne-muted)" : "var(--ne-danger)", fontWeight: phone ? 400 : 700, display: "flex", alignItems: "center", gap: 4 }}>
                        {phone || (<><Icon name="warning" size={11} /> {t("booked.phoneMissing")}</>)}
                      </div>
                      {cityLabel && <div style={{ fontSize: 10.5, color: "var(--ne-muted-2)", marginTop: 1 }}>{cityLabel}</div>}
                    </div>
                    <div style={{ width: 190, minWidth: 190 }}>
                      <ReadOnlyAddressChips matched={o._matched_address} />
                      <div style={{ fontSize: 11.5, color: "var(--ne-muted)" }}>{address}</div>
                    </div>
                    <div style={{ width: 142, minWidth: 142 }}>
                      <div style={{ fontSize: 11.5, color: "var(--ne-text)" }}>{products}</div>
                      {variantNote && <div style={{ fontSize: 10, color: "var(--ne-muted-2)", marginTop: 1 }}>{variantNote}</div>}
                      <div style={{ fontSize: 10.5, color: "var(--ne-muted-2)", marginTop: 2 }}>SKU: {skus}</div>
                    </div>
                    <div style={{ flex: 1, textAlign: "right", fontSize: 13, fontWeight: 700, color: "var(--ne-text)" }}>
                      Rs. {displayTotal.toLocaleString()}
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, padding: "0 10px", flexShrink: 0 }}>
                    <button onClick={() => handleBookSingle(o.id)}
                      style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
                      <Icon name="package" size={14} />
                      {t("booked.book")}
                    </button>
                    {isDexServiceable && (
                      <span title={t("orders.dexRecommendTooltip")}
                        style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "3px 7px", borderRadius: 7, fontSize: 9, fontWeight: 700, background: "var(--ne-accent-soft)", color: "var(--ne-accent)", whiteSpace: "nowrap" }}>
                        📦 {t("orders.dexRecommend")}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : loading ? (
        <div><BookedSkeleton /><div style={{ textAlign: "center", fontSize: 11.5, color: "var(--ne-muted)", marginTop: 8 }}>{t("booked.loading")}{loadingCount > 0 ? ` (${loadingCount} ${t("booked.loaded")})` : "..."}</div></div>
      ) : serverTotal === 0 ? (
        <div style={{ ...cardStyle, textAlign: "center", color: "var(--ne-muted-2)", fontSize: 12 }}>{t("booked.noBookedInFilter")}</div>
      ) : (
        <div>
          {exportHistoryOpen && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000000 }}>
              <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 600, maxWidth: "92vw", maxHeight: "80vh", overflowY: "auto", padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <h3 style={{ margin: 0, fontSize: 15, color: "var(--ne-text)" }}>{t("booked.exportHistoryTitle")}</h3>
                  <button onClick={() => setExportHistoryOpen(false)} style={{ background: "transparent", border: "none", color: "var(--ne-muted)", cursor: "pointer", fontSize: 18 }}>×</button>
                </div>
                {exportHistoryLoading ? (
                  <div style={{ color: "var(--ne-muted)", fontSize: 13 }}>...</div>
                ) : (
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--ne-border)" }}>
                        <th style={{ textAlign: "left", padding: "8px 6px", color: "var(--ne-muted)" }}>{t("booked.exportCreated")}</th>
                        <th style={{ textAlign: "left", padding: "8px 6px", color: "var(--ne-muted)" }}>{t("booked.exportRows")}</th>
                        <th style={{ textAlign: "left", padding: "8px 6px", color: "var(--ne-muted)" }}>{t("booked.exportDownload")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exportHistoryRows.map((row) => (
                        <tr key={row.id} style={{ borderBottom: "1px solid var(--ne-border)" }}>
                          <td style={{ padding: "8px 6px", color: "var(--ne-text)" }}>
                            {new Date(row.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                          </td>
                          <td style={{ padding: "8px 6px", color: "var(--ne-text)" }}>{row.row_count}</td>
                          <td style={{ padding: "8px 6px" }}>
                            {row.downloadUrl ? (
                              <a href={row.downloadUrl} target="_blank" rel="noreferrer">{t("booked.downloadResultFile")}</a>
                            ) : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {importModalOpen && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000000 }}>
              <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 420, maxWidth: "92vw", padding: 20 }}>
                <h3 style={{ margin: "0 0 14px", fontSize: 15, color: "var(--ne-text)" }}>{t("booked.importCourierFeedback")}</h3>
                <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: 44, borderRadius: 8, border: "1px dashed var(--ne-border)", cursor: "pointer", color: "var(--ne-text)", fontSize: 13, fontWeight: 600 }}>
                  <Icon name="upload" size={14} /> {t("booked.chooseFile")}
                  <input type="file" accept=".xlsx" onChange={async (e) => { await handleCourierFeedbackImport(e); setImportModalOpen(false); }} style={{ display: "none" }} />
                </label>
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
                  <button onClick={() => setImportModalOpen(false)} style={{ padding: "7px 16px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", cursor: "pointer", fontSize: 12, fontWeight: 700 }}>
                    {t("action.cancel")}
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* ONE select-all bar for every tab: the checkbox selects (To Ship / Shipper Remarks: every matching order,
              other tabs: this page) and every action for the selection sits right next to it */}
          {pagedFiltered.length > 0 && (() => {
            const matchingTab = activeTab === "To Ship" || activeTab === "Shipper Remarks";
            const allSel = matchingTab ? allMatchingSelected : pageAllSelected;
            const toggleAll = matchingTab ? toggleSelectAllToShip : togglePageSelect;
            const none = selectedIds.size === 0;
            const idle = isMobile && none; // phones: the buttons come up once something is ticked
            const btn = (primary, busy = false) => ({ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 8, border: primary ? "none" : "1px solid var(--ne-border)", background: primary ? "var(--ne-grad)" : "transparent", color: primary ? "#fff" : "var(--ne-text)", fontSize: 12, fontWeight: 700, cursor: none || busy ? "not-allowed" : "pointer", opacity: none || busy ? 0.5 : 1 });
            return (
              <div className="ne-bulkbar ne-even2" style={{ position: "relative", display: "flex", gap: 8, marginBottom: 12, padding: "10px 14px", boxSizing: "border-box", background: "var(--ne-accent-soft)", borderRadius: 10, alignItems: "center", flexWrap: "wrap" }}>
                <label className="all" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--ne-text)", cursor: "pointer", marginRight: 4 }}>
                  <input type="checkbox" checked={allSel} onChange={toggleAll} style={{ cursor: "pointer" }} />
                  {none ? t("booked.selectAll") : `${selectedIds.size} ${t("booked.selected")}`}
                </label>
                {!idle && <>
                <button onClick={handleBulkPrintAwb} disabled={none || printingAwb} style={btn(true, printingAwb)}>
                  <Icon name="printer" size={13} /> {printingAwb ? t("booked.printing") : t("booked.printAwb")}
                </button>
                <button onClick={handleBulkPrintEneezamLabel} disabled={none || printingLabel} style={btn(false, printingLabel)}>
                  <Icon name="printer" size={13} /> {printingLabel ? t("booked.printing") : t("booked.printEneezamLabel")}
                </button>
                </>}
                {activeTab === "Shipper Remarks" && (
                  <>
                    {!idle && <>
                    <button onClick={() => exportShipperRemarksExcel(getSelectedOrders())} disabled={none} style={btn(false)}>
                      <Icon name="download" size={13} /> {t("booked.exportShipperRemarks")}
                    </button>
                    <span style={{ position: "relative", display: "inline-block" }}>
                      {copyToastVisible && (
                        <span style={{ position: "absolute", bottom: "calc(100% + 8px)", left: "50%", transform: "translateX(-50%)", background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 600, color: "var(--ne-text)", whiteSpace: "nowrap", boxShadow: "0 4px 12px rgba(0,0,0,0.2)", zIndex: 10 }}>
                          {t("booked.copiedForWhatsapp")}
                        </span>
                      )}
                      <button onClick={() => copyShipperRemarksForWhatsApp(getSelectedOrders())} disabled={none} style={btn(false)}>
                        <Icon name="comment" size={13} /> {t("booked.copyForWhatsapp")}
                      </button>
                    </span>
                    </>}
                    <button onClick={() => setImportModalOpen(true)} style={{ ...btn(false), cursor: "pointer", opacity: 1 }}>
                      <Icon name="upload" size={13} /> {t("booked.importCourierFeedback")}
                    </button>
                  </>
                )}
                {!idle && activeTab === "To Ship" && (
                  <button onClick={handleBulkCancelBooking} disabled={none || bulkCancelling}
                    style={{ ...btn(false, bulkCancelling), border: "1px solid var(--ne-danger)", color: "var(--ne-danger)" }}>
                    <Icon name="close" size={13} /> {bulkCancelling ? t("booked.cancelling") : t("booked.cancelSelected")}
                  </button>
                )}
                {!none && (
                  <button onClick={() => setSelectedIds(new Set())} style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", fontSize: 12, cursor: "pointer" }}>
                    {t("booked.clear")}
                  </button>
                )}
              </div>
            );
          })()}
          {pagedFiltered.map((o) => {
            const ad = o.agent_data;
            const bucket = bucketCourierStatus(ad.courier_order_status);
            const finalStatus = bucketFinalStatus(ad.courier_order_status);
            const isSpecialTerminal = finalStatus === "Cancelled" || finalStatus === "Pickup Failed";
            const meta = isSpecialTerminal
              ? { color: "var(--ne-muted)", bg: "var(--ne-muted-soft)" }
              : STATUS_BUCKET_META[bucket] || { color: "var(--ne-muted-2)", bg: "var(--ne-surface)" };
            const fullName = `${o.customer?.first_name || ""} ${o.customer?.last_name || ""}`.trim();
            const phone = o.customer?.phone || o.shipping_address?.phone || "";
            const city = o.shipping_address?.city || "";
            const isRemarksOpen = expandedRemarksIds.has(o.id);
            const remarksLog = ad.remarks_log || [];
            const agingDay = computeAgingDay(o);
            const aging = agingDay ? agingMeta(agingDay) : null;
            const cls = classifyTab(o);
            return (
              <div key={o.id} style={{ ...cardStyle, display: "flex", alignItems: "flex-start", gap: 10 }}>
                <input type="checkbox" checked={selectedIds.has(o.id)} onChange={() => toggleSelect(o.id)} style={{ accentColor: "#5C7CFA", marginTop: 4 }} />
                {/* minWidth 0: without it the wide timeline pushed the whole card past the right edge on phones */}
                <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <a href={trackingUrl(ad.dex_tracking_number)} target="_blank" rel="noreferrer"
                        style={{ color: "var(--ne-accent)", fontWeight: 700, textDecoration: "none", fontSize: 14 }}>
                        {o.name}
                      </a>
                      {/* Is page pe har row hi Dex-booked hai (fetchBookedStatuses sirf
                          dex_tracking_number IS NOT NULL rows leta hai) — courier_name to
                          sirf Dex ka last-mile sub-carrier (PK-TRAX/PK-LCS/waghera) batata
                          hai, booking-platform nahi, isliye logo har card pe unconditional */}
                      <CourierMark courierName={ad.courier_name} height={16} />
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ne-muted-2)", marginTop: 3 }}>
                      {fullName || "—"} · {phone || "—"} · {city || "—"}
                      {ad.logistics_status_at ? ` · ${fmtDateTime(ad.logistics_status_at)}` : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {ad.awaiting_shipper_advice && (
                      <button onClick={() => openShipperAdviceModal(o)}
                        style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 12px", borderRadius: 8, border: "none", background: "var(--ne-danger)", color: "#fff", fontSize: 10.5, fontWeight: 700, cursor: "pointer", animation: "ne-aging-pulse 1.4s ease-in-out infinite" }}>
                        <Icon name="warning" size={11} /> {t("booked.awaitingShipperAdvice")} · {t("booked.adviceDo")}
                      </button>
                    )}
                    {o.isManual && (
                      <span title={t("booked.unmatchedTooltip")} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 10px", borderRadius: 8, fontSize: 10.5, fontWeight: 700, background: "var(--ne-warning-soft)", color: "var(--ne-warning)" }}>
                        <Icon name="warning" size={10} /> {t("booked.unmatchedManual")}
                      </span>
                    )}
                    {ad.courier_name && (
                      <span style={{ padding: "4px 10px", borderRadius: 8, fontSize: 10.5, fontWeight: 700, background: `${courierColor(ad.courier_name)}26`, color: courierColor(ad.courier_name) }}>
                        {ad.courier_name}
                      </span>
                    )}
                    <span style={{ padding: "4px 10px", borderRadius: 8, fontSize: 10.5, fontWeight: 700, background: meta.bg, color: meta.color }}>
                      {ad.courier_order_status || bucket}
                    </span>
                    {ad.delivery_attempt_count > 1 && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 10px", borderRadius: 8, fontSize: 10.5, fontWeight: 700, background: "var(--ne-warning-soft)", color: "var(--ne-warning)" }}>
                        <Icon name="warning" size={10} /> {ad.delivery_attempt_count} {t("booked.attempts")}
                      </span>
                    )}
                    {aging && (
                      <span style={{
                        display: "flex", alignItems: "center", gap: 5, padding: "5px 12px", borderRadius: 20, fontSize: 11, fontWeight: 700,
                        background: `${aging.color}22`, color: aging.color,
                      }}>
                        <span style={{ width: 7, height: 7, borderRadius: "50%", background: aging.color, animation: aging.pulse ? "ne-aging-pulse 1.4s ease-in-out infinite" : "none" }} />
                        {t("booked.day")} {agingDay} — {t(aging.labelKey)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Details Grid — hamesha visible, koi toggle/wrapper nahi */}
                <div style={{
                  display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(4, 1fr)", gap: 14,
                  padding: "14px 0", borderTop: "1px solid var(--ne-border)", borderBottom: "1px solid var(--ne-border)", marginTop: 12, marginBottom: 14,
                }}>
                  <div>
                    <div style={{ fontSize: 10.5, color: "var(--ne-muted)", textTransform: "uppercase", letterSpacing: ".3px", marginBottom: 4 }}>{t("booked.trackingNo")}</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ne-text)", fontFamily: "monospace" }}>{ad.dex_tracking_number || "—"}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: "var(--ne-muted)", textTransform: "uppercase", letterSpacing: ".3px", marginBottom: 4 }}>{t("booked.status")}</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: meta.color }}>{ad.courier_order_status || bucket}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: "var(--ne-muted)", textTransform: "uppercase", letterSpacing: ".3px", marginBottom: 4 }}>{t("booked.amountCod")}</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ne-text)" }}>{o.total_price ? `Rs. ${Number(o.total_price).toLocaleString()}` : "—"}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: "var(--ne-muted)", textTransform: "uppercase", letterSpacing: ".3px", marginBottom: 4 }}>{t("booked.deliveryAttempts")}</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: ad.delivery_attempt_count > 0 ? "var(--ne-warning)" : "var(--ne-text)" }}>{ad.delivery_attempt_count || 0}</div>
                  </div>
                </div>

                {/* Timeline — hamesha visible, koi toggle/wrapper nahi. overflowY explicitly
                    "visible" — warna overflowX:auto (koi overflowY specify na hone par) browsers
                    isay bhi auto compute kar dete hain, jo retry-curve stack (negative top
                    offsets, node ke apne box se upar) ko clip kar deta. */}
                {isMobile ? <PhoneTimeline order={o} /> : <div style={{ marginBottom: 16, overflowX: "auto", overflowY: "visible" }}>
                  <Timeline order={o} />
                </div>}

                {ad.latest_fail_reason && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ padding: "5px 9px", borderRadius: 8, background: "var(--ne-danger-soft)", color: "var(--ne-danger)", fontWeight: 600, display: "flex", alignItems: "center", gap: 6, width: "fit-content" }}>
                        <Icon name="warning" size={12} /> {friendlyFailReason(ad.latest_fail_reason)}
                      </div>
                      {ad.delivery_attempt_count > 1 && (
                        <button
                          aria-label="Purani history dekhein"
                          onClick={() => toggleReasonHistory(o)}
                          style={{
                            position: "relative",
                            background: "transparent",
                            border: "1px solid var(--ne-border)",
                            borderRadius: 8,
                            width: 28,
                            height: 28,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            color: "var(--ne-muted)",
                            flexShrink: 0,
                          }}
                        >
                          <Icon name="clock" size={14} />
                          <span style={{
                            position: "absolute",
                            top: -6,
                            right: -6,
                            background: "var(--ne-danger)",
                            color: "#fff",
                            fontSize: 10,
                            fontWeight: 700,
                            borderRadius: "50%",
                            width: 16,
                            height: 16,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            lineHeight: 1,
                          }}>
                            {ad.delivery_attempt_count}
                          </span>
                        </button>
                      )}
                    </div>
                    {expandedReasonsOrderId === o.id && (
                      <div style={{ marginTop: 8 }}>
                        <div style={{ background: "var(--ne-surface-2)", borderRadius: 8, border: "1px solid var(--ne-border)" }}>
                          {reasonHistoryLoading ? (
                            <div style={{ padding: "8px 10px", fontSize: 12, color: "var(--ne-muted)" }}>Loading...</div>
                          ) : reasonHistory.length === 0 ? (
                            <div style={{ padding: "8px 10px", fontSize: 12, color: "var(--ne-muted)" }}>Koi purana reason nahi mila</div>
                          ) : (
                            reasonHistory.map((ev, idx) => (
                              <div
                                key={idx}
                                style={{
                                  padding: "8px 10px",
                                  fontSize: 13,
                                  borderBottom: idx < reasonHistory.length - 1 ? "1px solid var(--ne-border)" : "none",
                                }}
                              >
                                <div style={{ color: "var(--ne-muted-2)", fontSize: 11 }}>
                                  {new Date(ev.event_time).toLocaleString("en-US", {
                                    day: "numeric",
                                    month: "short",
                                    hour: "numeric",
                                    minute: "2-digit",
                                    hour12: true,
                                  })}
                                </div>
                                <div>{friendlyFailReason(ev.fail_reason)}</div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Remarks box — YEH pura block hamesha visible hai, sirf iske andar ki
                    .remarks-list collapse/expand hoti hai jab header-button click ho.
                    Background/shadow Orders.jsx ke card-style se exact match (dono modes mein). */}
                <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 12, padding: "14px 16px", boxShadow: "var(--ne-shadow-card, 0 2px 8px rgba(0,0,0,.18))" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <button onClick={() => toggleRemarks(o.id)}
                      style={{ background: "none", border: "none", color: "var(--ne-text)", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 8, padding: 0, whiteSpace: "nowrap" }}>
                      <Icon name="comment" size={14} /> {t("booked.remarks")} <span style={{ fontSize: 10.5, background: "var(--ne-accent)", color: "#fff", padding: "1px 8px", borderRadius: 10 }}>{remarksLog.length}</span>
                    </button>
                    <button onClick={() => copyOneOrderRemarks(o)}
                      title={remarksLog.length ? "Is order ke remarks WhatsApp ke liye copy karein" : "Pehle remark likhein: add hote hi copy ho jayega"}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 12px", borderRadius: 8, border: "1px solid var(--ne-border)", background: copiedOrderId === o.id ? "var(--ne-success-soft, var(--ne-accent-soft))" : "transparent", color: copiedOrderId === o.id ? "var(--ne-success, var(--ne-accent))" : "var(--ne-text)", fontSize: 11.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
                      <Icon name={copiedOrderId === o.id ? "check" : "copy"} size={12} />
                      {copiedOrderId === o.id ? "Copied" : copyAfterAddIds.has(o.id) ? "Remark add karein" : "Copy remarks"}
                    </button>
                  </div>

                  {isRemarksOpen && (
                    <div style={{ marginTop: 12 }}>
                      {remarksLog.map((r, i) => (
                        <div key={i} style={{ background: "var(--ne-surface)", borderRadius: 8, padding: "10px 12px", marginBottom: 8, fontSize: 12 }}>
                          <div style={{ color: "var(--ne-text)" }}>{r.text}</div>
                          <div style={{ fontSize: 10, color: "var(--ne-muted-2)", marginTop: 4 }}>
                            {r.author} · {new Date(r.created_at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })}
                          </div>
                        </div>
                      ))}
                      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                        <input type="text" placeholder={t("booked.remarkPlaceholder")}
                          value={remarkDrafts[o.id] || ""}
                          onChange={(e) => setRemarkDrafts((prev) => ({ ...prev, [o.id]: e.target.value }))}
                          onKeyDown={(e) => { if (e.key === "Enter") submitRemark(o); }}
                          style={{ flex: 1, minWidth: 0, background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 8, padding: "9px 12px", color: "var(--ne-text)", fontSize: 12, outline: "none" }} />
                        <button onClick={() => submitRemark(o)} disabled={remarkSubmitting === o.id || !(remarkDrafts[o.id] || "").trim()}
                          style={{ background: "var(--ne-grad)", border: "none", color: "#fff", padding: "9px 18px", flexShrink: 0, borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: remarkSubmitting === o.id ? "default" : "pointer", whiteSpace: "nowrap" }}>
                          {remarkSubmitting === o.id ? "..." : t("booked.add")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                {activeTab === "Shipper Remarks" && (
                  <div style={{ marginTop: 12 }}>
                    <CourierFeedbackHistory orderId={o.id} />
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                  <button onClick={() => openTrackingModal(o)}
                    style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                    <Icon name="clock" size={12} />
                    {t("booked.showTracking")}
                  </button>
                  <button onClick={() => printEneezamLabel({ order: o, storeId })}
                    style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                    <Icon name="printer" size={12} />
                    🏷 {t("booked.printEneezamLabel")}
                  </button>
                  {(cls.tab === "To Ship") && (
                  <button onClick={() => handleCancelBooking(o.id)} disabled={cancellingId === o.id}
                    style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, border: "1px solid var(--ne-danger)", background: "transparent", color: "var(--ne-danger)", fontSize: 11, fontWeight: 700, cursor: cancellingId === o.id ? "default" : "pointer", opacity: cancellingId === o.id ? 0.7 : 1 }}>
                    {cancellingId === o.id ? (
                      <>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ animation: "spin 0.8s linear infinite" }}>
                          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                        </svg>
                        {t("booked.cancelling")}
                      </>
                    ) : (
                      <>
                        <Icon name="close" size={12} />
                        {t("booked.cancelBooking")}
                      </>
                    )}
                  </button>
                  )}
                </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination — Orders.jsx wala exact pattern */}
      {!loading && serverTotal > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.6rem", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 11, color: "var(--ne-muted-2)" }}>
            {t("booked.showing")} {((page - 1) * perPage) + 1}–{Math.min(page * perPage, serverTotal)} {t("booked.of")} {serverTotal}
          </span>
          <div style={{ display: "flex", gap: 4 }}>
            <button onClick={() => setPage(1)} disabled={page === 1} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === 1 ? "transparent" : "var(--ne-surface-2)", color: page === 1 ? "var(--ne-muted-2)" : "var(--ne-muted)", fontSize: 11, cursor: page === 1 ? "default" : "pointer" }}>«</button>
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === 1 ? "transparent" : "var(--ne-surface-2)", color: page === 1 ? "var(--ne-muted-2)" : "var(--ne-muted)", fontSize: 11, cursor: page === 1 ? "default" : "pointer" }}>‹</button>
            {[...Array(Math.min(5, totalPages))].map((_, idx) => {
              const p = Math.max(1, Math.min(page - 2, totalPages - 4)) + idx;
              return <button key={p} onClick={() => setPage(p)} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === p ? "var(--ne-grad)" : "var(--ne-surface-2)", color: page === p ? "#fff" : "var(--ne-muted)", fontSize: 11, cursor: "pointer", fontWeight: page === p ? 700 : 400 }}>{p}</button>;
            })}
            <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === totalPages ? "transparent" : "var(--ne-surface-2)", color: page === totalPages ? "var(--ne-muted-2)" : "var(--ne-muted)", fontSize: 11, cursor: page === totalPages ? "default" : "pointer" }}>›</button>
            <button onClick={() => setPage(totalPages)} disabled={page === totalPages} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === totalPages ? "transparent" : "var(--ne-surface-2)", color: page === totalPages ? "var(--ne-muted-2)" : "var(--ne-muted)", fontSize: 11, cursor: page === totalPages ? "default" : "pointer" }}>»</button>
          </div>
        </div>
      )}

      {showBookModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000000 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 380, maxWidth: "92vw", padding: "20px" }}>
            <h3 style={{ margin: "0 0 14px", fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}><Icon name="package" size={14} /> {t("booked.bookShipment")} ({selectedIds.size} {selectedIds.size > 1 ? t("booked.orders") : t("booked.order")})</h3>

            <label style={{ fontSize: 12, color: "var(--ne-muted)", display: "block", marginBottom: 4 }}>{t("booked.courier")}</label>
            {readyCouriers === null ? <p style={{ fontSize: 12, color: "var(--ne-muted)", margin: "0 0 12px" }}>{t("courier.loading")}</p>
              : readyCouriers.length === 0 ? <p style={{ fontSize: 12, color: "var(--ne-warning)", margin: "0 0 12px" }}>Koi courier ON aur connected nahi. Settings › Courier Connect mein NeX ya DEX on karein.</p>
              : readyCouriers.length === 1 ? <p style={{ fontSize: 13, fontWeight: 700, color: "var(--ne-text)", margin: "0 0 12px" }}>{readyCouriers[0].name}</p>
              : (
                <select value={bookCourier} onChange={(e) => setBookCourier(e.target.value)}
                  style={{ width: "100%", padding: "9px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 13, marginBottom: 12 }}>
                  {readyCouriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}

            {pickupAddresses.length > 1 && (
              <>
                <label style={{ fontSize: 12, color: "var(--ne-muted)", display: "block", marginBottom: 4 }}>{t("booked.pickupAddress")}</label>
                <select value={bookAddressId} onChange={(e) => setBookAddressId(e.target.value)}
                  style={{ width: "100%", padding: "9px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 13, marginBottom: 12 }}>
                  {pickupAddresses.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              </>
            )}

            {bookError && <p style={{ color: "var(--ne-danger)", fontSize: 11, whiteSpace: "pre-wrap", marginBottom: 10 }}>{bookError}</p>}

            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setShowBookModal(false); setSelectedIds(new Set()); }}
                style={{ flex: 1, padding: "10px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", fontSize: 13, cursor: "pointer" }}>
                {t("action.cancel")}
              </button>
              <button onClick={handleBookConfirm} disabled={booking || !readyCouriers?.length}
                style={{ flex: 1, padding: "10px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                {booking ? t("booked.bookingDots") : t("booked.bookNow")}
              </button>
            </div>
          </div>
        </div>
      )}

      {showBookResultModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000001 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 420, maxWidth: "92vw", maxHeight: "80vh", overflowY: "auto", padding: "20px" }}>
            <h3 style={{ margin: "0 0 14px", fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="package" size={14} /> {t("booked.bookingResult")} ({bookResults.filter((r) => r.success).length}/{bookResults.length} {t("booked.successfulSuffix")})
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
              {bookResults.map((r) => (
                <div key={r.orderId} style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${r.success ? "var(--ne-success)" : "var(--ne-danger)"}`, background: r.success ? "rgba(34,197,94,0.08)" : "rgba(239,68,68,0.08)" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ne-text)" }}>{r.orderName}</div>
                  {r.success ? (
                    <div style={{ fontSize: 12, color: "var(--ne-success)", display: "flex", alignItems: "center", gap: 5 }}><Icon name="check" size={11} /> {t("booked.bookedTrackingPrefix")} {r.trackingNumber}</div>
                  ) : (
                    <div style={{ fontSize: 12, color: "var(--ne-danger)", display: "flex", alignItems: "center", gap: 5 }}><Icon name="close" size={11} /> {r.error}</div>
                  )}
                </div>
              ))}
            </div>
            <button onClick={() => setShowBookResultModal(false)}
              style={{ width: "100%", padding: "10px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {t("booked.close")}
            </button>
          </div>
        </div>
      )}

      {showAwbResultModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000001 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 420, maxWidth: "92vw", maxHeight: "80vh", overflowY: "auto", padding: "20px" }}>
            <h3 style={{ margin: "0 0 14px", fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="printer" size={14} /> {t("booked.awbPrint")} ({awbResults.filter((r) => r.pdfUrl).length}/{awbResults.length} {t("booked.readySuffix")})
            </h3>

            {mergingPdf && (
              <p style={{ fontSize: 12, color: "var(--ne-muted)", marginBottom: 14 }}>{t("booked.mergingPdf")}</p>
            )}
            {!mergingPdf && mergedPdfUrl && (
              <button onClick={() => window.open(mergedPdfUrl, "_blank")}
                style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 13.5, fontWeight: 700, cursor: "pointer", marginBottom: 14 }}>
                <Icon name="printer" size={14} /> {t("booked.downloadMergedPdf")} ({awbResults.filter((r) => r.pdfUrl).length} {t("booked.orders")})
              </button>
            )}
            {!mergingPdf && !mergedPdfUrl && awbResults.some((r) => r.pdfUrl) && (
              <p style={{ fontSize: 11.5, color: "var(--ne-warning)", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
                <Icon name="warning" size={11} /> {t("booked.mergeFailedFallback")}
              </p>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
              {awbResults.map((r) => (
                <div key={r.orderId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", borderRadius: 8, border: `1px solid ${r.pdfUrl ? "var(--ne-border)" : "var(--ne-danger)"}` }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ne-text)" }}>{r.orderName}</div>
                    {!r.pdfUrl && <div style={{ fontSize: 12, color: "var(--ne-danger)", display: "flex", alignItems: "center", gap: 5 }}><Icon name="close" size={11} /> {r.error}</div>}
                  </div>
                  {r.pdfUrl && !mergedPdfUrl && (
                    <button onClick={() => window.open(r.pdfUrl, "_blank")}
                      style={{ padding: "6px 14px", borderRadius: 8, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
                      {t("booked.openAwb")}
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button onClick={() => { setShowAwbResultModal(false); setMergedPdfUrl(null); }}
              style={{ width: "100%", padding: "10px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", fontSize: 13, cursor: "pointer" }}>
              {t("booked.close")}
            </button>
          </div>
        </div>
      )}

      {showBulkCancelResultModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000001 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 420, maxWidth: "92vw", maxHeight: "80vh", overflowY: "auto", padding: "20px" }}>
            <h3 style={{ margin: "0 0 14px", fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="close" size={14} /> {t("booked.bulkCancelResult")} ({bulkCancelResults.filter((r) => r.success).length}/{bulkCancelResults.length} {t("booked.successfulSuffix")})
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
              {bulkCancelResults.map((r) => (
                <div key={r.orderId} style={{ padding: "10px 12px", borderRadius: 8, border: `1px solid ${r.success ? "var(--ne-success)" : "var(--ne-danger)"}`, background: r.success ? "rgba(34,197,94,0.08)" : "rgba(239,68,68,0.08)" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ne-text)" }}>{r.orderName}</div>
                  {r.success ? (
                    <div style={{ fontSize: 12, color: "var(--ne-success)", display: "flex", alignItems: "center", gap: 5 }}><Icon name="check" size={11} /> {t("booked.cancelSuccessful")}</div>
                  ) : (
                    <div style={{ fontSize: 12, color: "var(--ne-danger)", display: "flex", alignItems: "center", gap: 5 }}><Icon name="close" size={11} /> {r.error}</div>
                  )}
                </div>
              ))}
            </div>
            <button onClick={() => setShowBulkCancelResultModal(false)}
              style={{ width: "100%", padding: "10px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {t("booked.close")}
            </button>
          </div>
        </div>
      )}

      {showCancelResultModal && cancelResult && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000001 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 360, maxWidth: "92vw", padding: "20px" }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}>
              {cancelResult.success ? (<><Icon name="check" size={14} /> {t("booked.cancelSuccessful")}</>) : (<><Icon name="close" size={14} /> {t("booked.cancelFailed")}</>)}
            </h3>
            <p style={{ fontSize: 12.5, color: cancelResult.success ? "var(--ne-success)" : "var(--ne-danger)", marginBottom: 16 }}>
              {cancelResult.success ? t("booked.cancelledMessage") : cancelResult.error}
            </p>
            <button onClick={() => setShowCancelResultModal(false)}
              style={{ width: "100%", padding: "10px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {t("booked.close")}
            </button>
          </div>
        </div>
      )}

      {shipperAdviceModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000000 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 400, maxWidth: "92vw", padding: "20px" }}>
            <h3 style={{ margin: "0 0 14px", fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="warning" size={14} /> {shipperAdviceModal.name} — {t("booked.shipperAdviceModalTitle")}
            </h3>

            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              <label style={{
                flex: 1, display: "flex", alignItems: "center", gap: 6, padding: "10px 12px", borderRadius: 9, cursor: "pointer",
                border: `1px solid ${adviceFeedbackType === "REATTEMPT" ? "var(--ne-accent)" : "var(--ne-border)"}`,
                background: adviceFeedbackType === "REATTEMPT" ? "var(--ne-accent-soft)" : "transparent",
              }}>
                <input type="radio" name="adviceFeedbackType" checked={adviceFeedbackType === "REATTEMPT"} onChange={() => setAdviceFeedbackType("REATTEMPT")} />
                <span style={{ fontSize: 12.5, color: "var(--ne-text)", fontWeight: 600 }}>{t("booked.reattemptDelivery")}</span>
              </label>
              <label style={{
                flex: 1, display: "flex", alignItems: "center", gap: 6, padding: "10px 12px", borderRadius: 9, cursor: "pointer",
                border: `1px solid ${adviceFeedbackType === "RETURN" ? "var(--ne-accent)" : "var(--ne-border)"}`,
                background: adviceFeedbackType === "RETURN" ? "var(--ne-accent-soft)" : "transparent",
              }}>
                <input type="radio" name="adviceFeedbackType" checked={adviceFeedbackType === "RETURN"} onChange={() => setAdviceFeedbackType("RETURN")} />
                <span style={{ fontSize: 12.5, color: "var(--ne-text)", fontWeight: 600 }}>{t("booked.returnPackage")}</span>
              </label>
            </div>

            {adviceFeedbackType === "REATTEMPT" && (
              <>
                <label style={{ fontSize: 12, color: "var(--ne-muted)", display: "block", marginBottom: 4 }}>{t("booked.reattemptDateLabel")}</label>
                <input type="date" value={adviceReattemptDate} min={tomorrowDateString()}
                  onChange={(e) => setAdviceReattemptDate(e.target.value)}
                  style={{ width: "100%", padding: "9px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 13, marginBottom: 12 }} />
              </>
            )}

            <label style={{ fontSize: 12, color: "var(--ne-muted)", display: "block", marginBottom: 4 }}>{t("booked.sellerNoteLabel")}</label>
            <textarea value={adviceSellerNote} onChange={(e) => setAdviceSellerNote(e.target.value)} placeholder={t("booked.sellerNotePlaceholder")} rows={3}
              style={{ width: "100%", padding: "9px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 13, marginBottom: 12, resize: "vertical", fontFamily: "inherit" }} />

            {adviceError && <p style={{ color: "var(--ne-danger)", fontSize: 11, whiteSpace: "pre-wrap", marginBottom: 10 }}>{adviceError}</p>}

            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setShipperAdviceModal(null)} disabled={submittingAdvice}
                style={{ flex: 1, padding: "10px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", fontSize: 13, cursor: "pointer" }}>
                {t("action.cancel")}
              </button>
              <button onClick={handleSubmitShipperAdvice} disabled={submittingAdvice}
                style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: submittingAdvice ? "default" : "pointer", opacity: submittingAdvice ? 0.7 : 1 }}>
                {submittingAdvice ? (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ animation: "spin 0.8s linear infinite" }}>
                      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                    </svg>
                    {t("booked.submittingAdvice")}
                  </>
                ) : t("booked.submitAdvice")}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAdviceSuccessModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000001 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 360, maxWidth: "92vw", padding: "20px" }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="check" size={14} /> {t("booked.adviceSuccessTitle")}
            </h3>
            <p style={{ fontSize: 12.5, color: "var(--ne-success)", marginBottom: 16 }}>
              {t("booked.adviceSuccessMessage")}
            </p>
            <button onClick={() => setShowAdviceSuccessModal(false)}
              style={{ width: "100%", padding: "10px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {t("booked.close")}
            </button>
          </div>
        </div>
      )}

      {showTrackingModal && (
        <div onClick={() => setShowTrackingModal(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000002 }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: "90vw", height: "85vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: "1px solid var(--ne-border)", flexShrink: 0 }}>
              <h3 style={{ margin: 0, fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}>
                <Icon name="clock" size={14} /> {showTrackingModal.name} — {t("booked.trackingModalTitle")}
              </h3>
              <button onClick={() => setShowTrackingModal(null)}
                style={{ background: "none", border: "none", color: "var(--ne-muted)", cursor: "pointer", padding: 4, display: "flex" }}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "8px 20px" }}>
              {trackingLoading ? (
                <div style={{ textAlign: "center", padding: "3rem", color: "var(--ne-muted)" }}>{t("booked.loading")}</div>
              ) : trackingError ? (
                <p style={{ color: "var(--ne-danger)", fontSize: 12.5, padding: "1rem 0" }}>{trackingError}</p>
              ) : trackingEvents.length === 0 ? (
                <div style={{ textAlign: "center", padding: "3rem", color: "var(--ne-muted-2)", fontSize: 12.5 }}>{t("booked.trackingEmpty")}</div>
              ) : (
                [...trackingEvents].reverse().map((ev, i, arr) => {
                  const bucket = bucketCourierStatus(ev.courier_order_status);
                  const meta = STATUS_BUCKET_META[bucket] || { color: "var(--ne-muted-2)", bg: "var(--ne-surface)" };
                  const photoUrls = normalizePhotoUrls(ev.photos, ev.epod);
                  return (
                    <div key={ev.id || i} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "7px 0", borderBottom: i < arr.length - 1 ? "1px solid var(--ne-border)" : "none" }}>
                      <div style={{ width: 108, minWidth: 108 }} title={fmtDateTime(ev.event_time)}>
                        <div style={{ fontSize: 11, color: "var(--ne-text)", fontWeight: 600 }}>{timeAgo(ev.event_time)}</div>
                        <div style={{ fontSize: 9.5, color: "var(--ne-muted-2)" }}>{fmtDateTime(ev.event_time)}</div>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ padding: "2px 8px", borderRadius: 6, fontSize: 10.5, fontWeight: 700, background: meta.bg, color: meta.color }}>
                            {ev.courier_order_status || humanizeRawStatus(ev.raw_status)}
                          </span>
                          {ev.location && (
                            <span style={{ fontSize: 11, color: "var(--ne-muted)", display: "flex", alignItems: "center", gap: 3 }}>
                              <Icon name="pin" size={10} /> {ev.location}
                            </span>
                          )}
                        </div>
                        {ev.driver_name && (
                          <div style={{ fontSize: 11, color: "var(--ne-muted)", marginTop: 3, display: "flex", alignItems: "center", gap: 5 }}>
                            <Icon name="truck" size={10} /> {ev.driver_name}
                            {ev.driver_phone && (
                              <a href={`tel:${ev.driver_phone}`} style={{ color: "var(--ne-accent)", textDecoration: "none" }}>{ev.driver_phone}</a>
                            )}
                          </div>
                        )}
                        {photoUrls.length > 0 && (
                          <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                            {photoUrls.map((url, pi) => (
                              <img key={pi} src={url} alt="" onClick={() => window.open(url, "_blank")}
                                style={{ width: 40, height: 40, borderRadius: 6, objectFit: "cover", cursor: "pointer", border: "1px solid var(--ne-border)" }} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
