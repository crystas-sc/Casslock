/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: "rgb(var(--primary-rgb) / <alpha-value>)",
        "on-primary": "rgb(var(--on-primary-rgb) / <alpha-value>)",
        "primary-container": "rgb(var(--primary-container-rgb) / <alpha-value>)",
        "on-primary-container": "rgb(var(--on-primary-container-rgb) / <alpha-value>)",
        secondary: "rgb(var(--secondary-rgb) / <alpha-value>)",
        "on-secondary": "rgb(var(--on-secondary-rgb) / <alpha-value>)",
        "secondary-container": "rgb(var(--secondary-container-rgb) / <alpha-value>)",
        "on-secondary-container": "rgb(var(--on-secondary-container-rgb) / <alpha-value>)",
        error: "rgb(var(--error-rgb) / <alpha-value>)",
        "on-error": "rgb(var(--on-error-rgb) / <alpha-value>)",
        "error-container": "rgb(var(--error-container-rgb) / <alpha-value>)",
        "on-error-container": "rgb(var(--on-error-container-rgb) / <alpha-value>)",
        background: "rgb(var(--background-rgb) / <alpha-value>)",
        "on-background": "rgb(var(--on-background-rgb) / <alpha-value>)",
        surface: "rgb(var(--surface-rgb) / <alpha-value>)",
        "surface-container-lowest": "rgb(var(--surface-container-lowest-rgb) / <alpha-value>)",
        "surface-container-low": "rgb(var(--surface-container-low-rgb) / <alpha-value>)",
        "surface-container": "rgb(var(--surface-container-rgb) / <alpha-value>)",
        "surface-container-high": "rgb(var(--surface-container-high-rgb) / <alpha-value>)",
        "surface-container-highest": "rgb(var(--surface-container-highest-rgb) / <alpha-value>)",
        "on-surface": "rgb(var(--on-surface-rgb) / <alpha-value>)",
        "on-surface-variant": "rgb(var(--on-surface-variant-rgb) / <alpha-value>)",
        outline: "rgb(var(--outline-rgb) / <alpha-value>)",
        "outline-variant": "rgb(var(--outline-variant-rgb) / <alpha-value>)",
        "inverse-surface": "rgb(var(--inverse-surface-rgb) / <alpha-value>)",
        "inverse-on-surface": "rgb(var(--inverse-on-surface-rgb) / <alpha-value>)"
      },
      fontFamily: {
        headline: ['"Wix Madefor Display"', '"Instrument Sans"', "system-ui", "sans-serif"],
        title: ['"Instrument Sans"', "system-ui", "sans-serif"],
        body: ['"Instrument Sans"', "system-ui", "sans-serif"],
        label: ['"Instrument Sans"', "system-ui", "sans-serif"],
        mono: ['"Red Hat Mono"', "ui-monospace", "SFMono-Regular", "monospace"]
      }
    }
  },
  plugins: []
};
