import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        paper: "#f1f2f6",
        card: "#ffffff",
        ink: "#12131c",
        mute: "#555a6b",
        line: "#e0e2ea",
        wash: "#e9ebf2",
        accent: { DEFAULT: "#2c3fe0", hover: "#2030b5", soft: "#e7e9ff" },
        stop: { DEFAULT: "#b3261e", soft: "#fde8e6" },
        warn: { DEFAULT: "#874a00", soft: "#ffecd6" },
        go: { DEFAULT: "#17663f", soft: "#e0f5e4" },
        // Tile fills. Each means one thing: ready, information, needs action, where to file.
        tile: { lime: "#dcf37a", lilac: "#e6e3ff", peach: "#ffe2cf", sky: "#d7ecff", ink: "#12131c" },
      },
      borderRadius: { tile: "1.25rem" },
      maxWidth: { page: "76rem", prose: "42rem" },
    },
  },
  plugins: [],
};
export default config;
