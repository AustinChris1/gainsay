import { ImageResponse } from "next/og";

export const alt = "Gainsay: when the market gainsays the oracle, borrowing stops";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0E1116", color: "#F4F1EA", padding: 72 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="72" height="72" viewBox="0 0 64 64">
            <path d="M8 32 H22 L54 14" fill="none" stroke="#F4F1EA" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M22 32 L54 50" fill="none" stroke="#FF6B42" strokeWidth="6" strokeLinecap="round" />
            <line x1="40" y1="8" x2="40" y2="56" stroke="#F4F1EA" strokeWidth="6" strokeLinecap="round" />
          </svg>
          <span style={{ fontSize: 52, fontWeight: 800, letterSpacing: -2 }}>gainsay</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 84, fontWeight: 800, lineHeight: 1, letterSpacing: -3 }}>
          <span>When the market gainsays</span>
          <span style={{ display: "flex", gap: 22 }}>
            the oracle, <span style={{ color: "#FF6B42" }}>borrowing stops.</span>
          </span>
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#A3AAB4" }}>
          One Reactive Network reaction pauses Base and Unichain lending markets in about a second.
        </div>
      </div>
    ),
    size,
  );
}
