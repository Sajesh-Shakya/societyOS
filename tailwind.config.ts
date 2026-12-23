import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
      },
      colors: {
        paper: "#f6f2e9",
        card: "#fffdf8",
        ink: "#1a1d1f",
        mute: "#565c63",
        line: "#d9d1c0",
        wash: "#ede7d9",
        accent: { DEFAULT: "#1c4a3f", hover: "#143930", soft: "#e2ece7" },
        stop: { DEFAULT: "#9b2318", soft: "#f9e4e0" },
        warn: { DEFAULT: "#7d4400", soft: "#f8ebd2" },
        go: { DEFAULT: "#1b6240", soft: "#e0efe5" },
      },
      maxWidth: { page: "72rem", prose: "42rem" },
    },
  },
  plugins: [],
};
export default config;
