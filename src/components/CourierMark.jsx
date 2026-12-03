// The courier's logo next to a booked order: DEX, or for a NeX booking (courier_name "NeX", booked through
// eNeezam's DEX account) NeX × DEX side by side, centred on one line. `height` is the DEX logo's height.
import dexLogo from "../assets/couriers/dex.png";
import { NEX_LOGO } from "../lib/nexApi";

const isNexBooking = (courierName) => String(courierName || "").trim().toLowerCase() === "nex";

export default function CourierMark({ courierName, height = 16, center = false }) {
  if (!isNexBooking(courierName)) {
    return <img src={dexLogo} alt="DEX" style={{ height, width: "auto", display: "block", margin: center ? "0 auto" : undefined }} />;
  }
  return (
    <span title="NeX × DEX" style={{ display: "inline-flex", flexDirection: "row", alignItems: "center", gap: 3, lineHeight: 1, whiteSpace: "nowrap", margin: center ? "0 auto" : undefined, verticalAlign: "middle" }}>
      <img src={NEX_LOGO} alt="NeX" style={{ height: Math.round(height * 1.3), width: "auto", display: "block" }} />
      <span aria-hidden="true" style={{ fontSize: Math.max(9, Math.round(height * 0.7)), color: "var(--ne-muted-2)", lineHeight: 1 }}>×</span>
      <img src={dexLogo} alt="DEX" style={{ height, width: "auto", display: "block" }} />
    </span>
  );
}
