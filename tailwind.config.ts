import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ross: {
          navy: "var(--color-ross-navy)",
          "navy-deep": "var(--color-ross-navy-deep)",
          "navy-soft": "var(--color-ross-navy-soft)",
          maize: "var(--color-ross-maize)",
          "maize-dark": "var(--color-ross-maize-dark)",
          "maize-tint": "var(--color-ross-maize-tint)",
        },
        surface: {
          DEFAULT: "var(--color-surface)",
          muted: "var(--color-surface-muted)",
          border: "var(--color-border)",
        },
        ink: {
          DEFAULT: "var(--color-ink)",
          muted: "var(--color-ink-muted)",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "var(--font-sans)", "system-ui", "sans-serif"],
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(0, 39, 76, 0.06), 0 4px 16px rgba(0, 39, 76, 0.04)",
      },
    },
  },
  plugins: [],
};

export default config;
