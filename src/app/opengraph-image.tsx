import { ImageResponse } from "next/og";

export const alt = "SocOS: know every approval deadline before you book anything";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#f1f2f6",
          color: "#12131c",
          padding: 72,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, fontWeight: 700 }}>
          <svg width="56" height="56" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="9" fill="#2c3fe0" />
            <rect x="6" y="6" width="12" height="9" rx="3" fill="#fff" />
            <rect x="20" y="6" width="6" height="9" rx="3" fill="#fff" fillOpacity=".45" />
            <rect x="6" y="17" width="6" height="9" rx="3" fill="#fff" fillOpacity=".45" />
            <rect x="14" y="17" width="12" height="9" rx="3" fill="#dcf37a" />
          </svg>
          SocOS
        </div>
        <div style={{ display: "flex", fontSize: 76, lineHeight: 1.05, maxWidth: 980 }}>
          Know every approval deadline before you book anything.
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: "#2c3fe0", borderTop: "3px solid #12131c", paddingTop: 24 }}>
          <span>Imperial College Union</span>
          <span>Exeter Students&apos; Guild and Athletic Union</span>
        </div>
      </div>
    ),
    size,
  );
}
