import type { Config } from "tailwindcss";
// Values live in src/app/globals.css (:root).
export default {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: { extend: { colors: {
    background: "var(--page)", foreground: "var(--text)", border: "var(--line)", muted: "var(--page)", card: "var(--surface)",
    primary: { DEFAULT: "var(--accent)", strong: "var(--accent-strong)", soft: "var(--accent-soft)" },
  } } },
  plugins: [],
} satisfies Config;
