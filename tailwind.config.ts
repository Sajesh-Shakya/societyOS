import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        paper: "#F9FAFB",
        card: "#FFFFFF",
        ink: "#111827",
        mute: "#4B5563",
        faint: "#6B7280",
        line: "#E5E7EB",
        wash: "#F3F4F6",
        // Slate by default; navy inside an Imperial view, forest green inside an Exeter one (see globals.css).
        accent: {
          DEFAULT: "rgb(var(--accent) / <alpha-value>)",
          hover: "rgb(var(--accent-hover) / <alpha-value>)",
          soft: "rgb(var(--accent-soft) / <alpha-value>)",
        },
        // Compliance state only: never decoration.
        go: { DEFAULT: "#065F46", soft: "#ECFDF5", line: "#A7F3D0" },
        warn: { DEFAULT: "#92400E", soft: "#FFFBEB", line: "#FDE68A" },
        stop: { DEFAULT: "#991B1B", soft: "#FEF2F2", line: "#FECACA" },
      },
      borderRadius: { DEFAULT: "8px", sheet: "10px" },
      boxShadow: { xs: "0 1px 2px 0 rgb(17 24 39 / 0.06)" },
      maxWidth: { page: "72rem", task: "46rem", prose: "42rem" },
      letterSpacing: { heading: "-0.02em" },
    },
  },
  plugins: [],
};
export default config;
