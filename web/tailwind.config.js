/** @type {import('tailwindcss').Config} */
// FinNews dizajn sistem: neutralne podloge visokog kontrasta (svetla i tamna tema),
// burgundy sa loga kao jedini akcenat, zelena i crvena samo za promene cena.
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "rgb(var(--c-bg) / <alpha-value>)",
          900: "rgb(var(--c-bg-nav) / <alpha-value>)",
          850: "rgb(var(--c-surface) / <alpha-value>)",
          800: "rgb(var(--c-surface-2) / <alpha-value>)",
          750: "rgb(var(--c-surface-2) / <alpha-value>)",
          700: "rgb(var(--c-surface-3) / <alpha-value>)",
          600: "rgb(var(--c-border) / <alpha-value>)",
          500: "rgb(var(--c-border-strong) / <alpha-value>)",
        },
        wine: {
          950: "rgb(var(--c-accent-bg) / <alpha-value>)",
          900: "rgb(var(--c-accent-bg) / <alpha-value>)",
          800: "rgb(var(--c-accent-deep) / <alpha-value>)",
          700: "rgb(var(--c-accent) / <alpha-value>)",
          600: "rgb(var(--c-accent) / <alpha-value>)",
          500: "rgb(var(--c-accent-hover) / <alpha-value>)",
          400: "rgb(var(--c-accent-text) / <alpha-value>)",
          300: "rgb(var(--c-accent-text) / <alpha-value>)",
          200: "rgb(var(--c-accent-text) / <alpha-value>)",
        },
        // Akcenat u celoj aplikaciji je isključivo burgundy sa loga.
        gold: {
          500: "rgb(var(--c-accent-text) / <alpha-value>)",
          400: "rgb(var(--c-accent-text) / <alpha-value>)",
          300: "rgb(var(--c-accent-text) / <alpha-value>)",
          200: "rgb(var(--c-accent-text) / <alpha-value>)",
          100: "rgb(var(--c-accent-bg) / <alpha-value>)",
        },
        sand: {
          400: "rgb(var(--c-accent-text) / <alpha-value>)",
          500: "rgb(var(--c-accent) / <alpha-value>)",
        },
        orange: {
          300: "rgb(var(--c-accent-text) / <alpha-value>)",
          400: "rgb(var(--c-accent-text) / <alpha-value>)",
          500: "rgb(var(--c-accent) / <alpha-value>)",
        },
        mint: {
          300: "rgb(var(--c-up) / <alpha-value>)",
          400: "rgb(var(--c-up) / <alpha-value>)",
          500: "rgb(var(--c-up) / <alpha-value>)",
          600: "rgb(var(--c-up) / <alpha-value>)",
        },
        cream: {
          50: "rgb(var(--c-text-strong) / <alpha-value>)",
          100: "rgb(var(--c-text) / <alpha-value>)",
          200: "rgb(var(--c-text-2) / <alpha-value>)",
          300: "rgb(var(--c-text-2) / <alpha-value>)",
          400: "rgb(var(--c-muted) / <alpha-value>)",
          500: "rgb(var(--c-muted-2) / <alpha-value>)",
        },
        up: "rgb(var(--c-up) / <alpha-value>)",
        down: "rgb(var(--c-down) / <alpha-value>)",
        copper: "rgb(var(--c-accent-text) / <alpha-value>)",
      },
      fontFamily: {
        display: ["'Inter Tight'", "Inter", "system-ui", "sans-serif"],
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        lift: "none",
        glow: "none",
        wine: "none",
        gold: "none",
        mint: "none",
        card: "none",
      },
      keyframes: {
        marquee: { "0%": { transform: "translateX(0)" }, "100%": { transform: "translateX(-50%)" } },
      },
      animation: {
        marquee: "marquee 60s linear infinite",
      },
    },
  },
  plugins: [],
};
