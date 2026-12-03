// The courier's logo next to a booked order: DEX, or for a NeX booking (courier_name "NeX", booked through
// eNeezam's DEX account) NeX on top, a small "×" and DEX below. `height` is the DEX logo's height.
import dexLogo from "../assets/couriers/dex.png";
import { NEX_LOGO } from "../lib/nexApi";

const isNexBooking = (courierName) => String(courierName || "").trim().toLowerCase() === "nex";

export default function CourierMark({ courierName, height = 16, center = false }) {
  if (!isNexBooking(courierName)) {
    return <img src={dexLogo} alt="DEX" style={{ height, width: "auto", display: "block", margin: center ? "0 auto" : undefined }} />;
  }
  const dexH = Math.round(height * 0.72);
  return (
    <span title="NeX × DEX" style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 1, lineHeight: 1, margin: center ? "0 auto" : undefined, verticalAlign: "middle" }}>
      <img src={NEX_LOGO} alt="NeX" style={{ height: Math.round(height * 1.15), width: "auto", display: "block" }} />
      <span aria-hidden="true" style={{ fontSize: Math.max(8, Math.round(height * 0.55)), color: "var(--ne-muted-2)", lineHeight: 0.8 }}>×</span>
      <img src={dexLogo} alt="DEX" style={{ height: dexH, width: "auto", display: "block" }} />
    </span>
  );
}
