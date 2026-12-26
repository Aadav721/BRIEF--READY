import { ImageResponse } from "next/og";

export const alt = "BriefReady — Turn Unclear Requirements Into Brilliant Projects";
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
          padding: "72px 84px",
          background:
            "radial-gradient(circle at 82% 20%, rgba(118,87,255,0.42), transparent 46%), radial-gradient(circle at 18% 82%, rgba(0,214,201,0.28), transparent 42%), #050711",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "14px",
              background: "linear-gradient(135deg, #7657ff 0%, #398bff 65%, #00d6c9 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: 700,
              color: "#ffffff",
            }}
          >
            B
          </div>
          <span style={{ fontSize: "32px", fontWeight: 700, letterSpacing: "-0.02em" }}>
            BriefReady
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "900px" }}>
          <div
            style={{
              fontSize: "18px",
              letterSpacing: "0.16em",
              color: "#6ef5eb",
              textTransform: "uppercase",
            }}
          >
            AI Requirement Intelligence
          </div>
          <div
            style={{
              fontSize: "66px",
              lineHeight: 1.06,
              fontWeight: 700,
              letterSpacing: "-0.03em",
            }}
          >
            Turn Unclear Requirements Into Brilliant Projects.
          </div>
          <div style={{ fontSize: "24px", color: "#a7b2c8", lineHeight: 1.4 }}>
            Structured briefs, verbatim source-excerpt checks, cost planning ranges, and role-isolated freelancer collaboration.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "18px",
            fontSize: "18px",
            letterSpacing: "0.08em",
            color: "#d4dce9",
          }}
        >
          <span style={{ color: "#6ef5eb" }}>CONFIRMED</span>
          <span>·</span>
          <span style={{ color: "#fcd34d" }}>UNCLEAR</span>
          <span>·</span>
          <span style={{ color: "#fda4af" }}>MISSING</span>
          <span style={{ marginLeft: "auto", color: "#a7b2c8" }}>briefready-lime.vercel.app</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
