/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        base: {
          900: "rgb(var(--c-base-900) / <alpha-value>)",
          800: "rgb(var(--c-base-800) / <alpha-value>)",
          700: "rgb(var(--c-base-700) / <alpha-value>)",
        },
        accent: {
          50: "rgb(var(--c-accent-50) / <alpha-value>)",
          100: "rgb(var(--c-accent-100) / <alpha-value>)",
          200: "rgb(var(--c-accent-200) / <alpha-value>)",
          300: "rgb(var(--c-accent-300) / <alpha-value>)",
          400: "rgb(var(--c-accent-400) / <alpha-value>)",
          500: "rgb(var(--c-accent-500) / <alpha-value>)",
          600: "rgb(var(--c-accent-600) / <alpha-value>)",
        },
        blue: {
          300: "rgb(var(--c-blue-300) / <alpha-value>)",
          400: "rgb(var(--c-blue-400) / <alpha-value>)",
          500: "rgb(var(--c-blue-500) / <alpha-value>)",
        },
        success: {
          400: "rgb(var(--c-success-400) / <alpha-value>)",
          500: "rgb(var(--c-success-500) / <alpha-value>)",
        },
        warning: {
          400: "rgb(var(--c-warning-400) / <alpha-value>)",
          500: "rgb(var(--c-warning-500) / <alpha-value>)",
        },
        danger: {
          400: "rgb(var(--c-danger-400) / <alpha-value>)",
          500: "rgb(var(--c-danger-500) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ['"Inter"', "system-ui", "sans-serif"],
        serif: ['"Lora"', "Georgia", "serif"],
        display: ['"Sora"', '"Inter"', "sans-serif"],
      },
      backdropBlur: {
        glass: "16px",
        "glass-lg": "24px",
      },
      boxShadow: {
        glass: "0 8px 32px 0 rgb(0 0 0 / 0.37)",
        "glass-sm": "0 4px 16px 0 rgb(0 0 0 / 0.3)",
        glow: "0 0 24px rgb(var(--c-accent-400) / 0.25)",
      },
      borderRadius: {
        "2xl": "1rem",
        "3xl": "1.5rem",
      },
      animation: {
        "fade-in": "fadeIn 0.4s ease forwards",
        "slide-up": "slideUp 0.4s ease forwards",
        "scale-in": "scaleIn 0.2s ease forwards",
        "float-orb": "floatOrb 18s ease-in-out infinite",
        shimmer: "shimmer 1.6s linear infinite",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        slideUp: {
          "0%": { opacity: "0", transform: "translateY(12px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        scaleIn: {
          "0%": { opacity: "0", transform: "scale(0.96)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        floatOrb: {
          "0%, 100%": { transform: "translate(0, 0) scale(1)" },
          "50%": { transform: "translate(30px, -20px) scale(1.06)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
    },
  },
  plugins: [],
};
