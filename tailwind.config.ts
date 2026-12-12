import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"] },
      colors: {
        ink: "#0e1116",
        mute: "#69707d",
        line: "#e6e8ec",
        wash: "#f4f5f7",
        accent: "#3347ff",
        stop: "#d92d20",
        warn: "#c4680a",
        go: "#12805c",
      },
    },
  },
  plugins: [],
};
export default config;
