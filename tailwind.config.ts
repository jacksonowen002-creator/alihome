import type { Config } from "tailwindcss";

/**
 * Alihome design tokens. Teal, navy, and amber match the Milestone 1 screens.
 * Mirrored in src/app/globals.css @theme so Tailwind v4 emits the utilities.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: "#122033",
          soft: "#3D4D5C",
          faint: "#6B7C8A",
        },
        teal: {
          50: "#E7F7F4",
          100: "#CFF0EA",
          200: "#A4E2D6",
          300: "#5FCFBE",
          400: "#22B6A4",
          500: "#0E9F8E",
          600: "#0C8577",
          700: "#0A6B61",
          800: "#085249",
          900: "#063832",
        },
        navy: {
          700: "#17324C",
          800: "#10263C",
          900: "#0B1C30",
          950: "#071422",
        },
        amber: {
          50: "#FFF8EB",
          100: "#FDECC8",
          300: "#F8D48A",
          400: "#F5B942",
          500: "#E89B12",
          700: "#B54708",
        },
        sand: "#F3F6F8",
        mist: "#F7FAFB",
        line: "#E3EBEE",
        danger: {
          50: "#FEF3F2",
          500: "#F04438",
          700: "#B42318",
        },
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "Plus Jakarta Sans", "ui-sans-serif", "sans-serif"],
      },
      borderRadius: {
        card: "20px",
        control: "14px",
      },
      boxShadow: {
        card: "0 10px 30px rgba(11, 28, 48, 0.06)",
        pop: "0 24px 60px rgba(11, 28, 48, 0.16)",
        header: "0 1px 0 rgba(11, 28, 48, 0.06)",
      },
    },
  },
};

export default config;
