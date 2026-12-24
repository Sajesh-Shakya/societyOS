import { ImageResponse } from "next/og";

export const alt = "Society OS: know every approval deadline before you book anything";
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
          fontFamily: "Georgia, serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, fontWeight: 600 }}>Society OS</div>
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
