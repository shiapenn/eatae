import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: { "2xl": "1400px" },
    },
    screens: {
      xs: "375px",
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1536px",
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        overlay: "hsl(var(--overlay))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
          subtle: "hsl(var(--success-subtle))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
          subtle: "hsl(var(--warning-subtle))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        ivory: "hsl(var(--ivory))",
        stone: {
          DEFAULT: "hsl(var(--stone))",
          light: "hsl(var(--stone-light))",
        },
        charcoal: "hsl(var(--charcoal))",
        gold: {
          DEFAULT: "hsl(var(--gold))",
          text: "hsl(var(--gold-text))",
        },
        caption: "hsl(var(--caption))",
        hero: {
          DEFAULT: "hsl(var(--hero))",
          foreground: "hsl(var(--hero-foreground))",
        },
        tier: {
          free: "hsl(var(--tier-free))",
          "home-chef": "hsl(var(--tier-home-chef))",
          "pro-host": "hsl(var(--tier-pro-host))",
        },
      },
      fontFamily: {
        serif: [
          "'Cormorant Garamond'",
          "'Noto Serif SC'",
          "'Source Han Serif SC'",
          "'Songti SC'",
          "Georgia",
          "SimSun",
          "serif",
        ],
        sans: ["'DM Sans'", "system-ui", "sans-serif"],
      },
      textColor: {
        "primary-foreground": "hsl(var(--primary-foreground))",
        "accent-foreground": "hsl(var(--accent-foreground))",
        "success-foreground": "hsl(var(--success-foreground))",
        "destructive-foreground": "hsl(var(--destructive-foreground))",
        "warning-foreground": "hsl(var(--warning-foreground))",
        gold: "hsl(var(--gold-text))",
        primary: "hsl(var(--gold-text))",
        accent: "hsl(var(--gold-text))",
        success: "hsl(var(--success-text))",
        destructive: "hsl(var(--destructive-text))",
        warning: "hsl(var(--warning-text))",
        "success-text": "hsl(var(--success-text))",
        "destructive-text": "hsl(var(--destructive-text))",
        "warning-text": "hsl(var(--warning-text))",
      },
      width: { "dialog-viewport": "var(--size-dialog-viewport)" },
      maxHeight: {
        "content-viewport": "var(--size-content-viewport)",
        "picker-viewport": "var(--size-picker-viewport)",
      },
      minWidth: { menu: "var(--size-menu-min)" },
      scale: { press: "var(--scale-press)", lift: "var(--scale-lift)" },
      fontSize: {
        xs: ["var(--font-size-xs)", { lineHeight: "1rem" }],
        sm: ["var(--font-size-sm)", { lineHeight: "1.25rem" }],
        base: ["var(--font-size-base)", { lineHeight: "1.5rem" }],
        lg: ["var(--font-size-lg)", { lineHeight: "1.75rem" }],
        xl: ["var(--font-size-xl)", { lineHeight: "1.75rem" }],
        "2xl": ["var(--font-size-2xl)", { lineHeight: "2rem" }],
        "3xl": ["var(--font-size-3xl)", { lineHeight: "2.25rem" }],
        "4xl": ["var(--font-size-4xl)", { lineHeight: "2.5rem" }],
        display: ["var(--font-size-display)", { lineHeight: "1.1", letterSpacing: "0" }],
      },
      letterSpacing: {
        "eatae-tight": "0.2em",
        "eatae-wide": "0.3em",
      },
      boxShadow: {
        sm: "var(--shadow-sm)",
        DEFAULT: "var(--shadow-md)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
      },
      zIndex: {
        ambient: "var(--z-ambient)",
        base: "var(--z-base)",
        raised: "var(--z-raised)",
        dropdown: "var(--z-dropdown)",
        sticky: "var(--z-sticky)",
        overlay: "var(--z-overlay)",
        modal: "var(--z-modal)",
        toast: "var(--z-toast)",
        tooltip: "var(--z-tooltip)",
      },
      minHeight: {
        "screen-dvh": "100dvh",
      },
      transitionProperty: {
        control: "background-color, color, opacity, transform",
      },
      transitionDuration: {
        fast: "var(--duration-fast)",
        DEFAULT: "var(--duration-base)",
        base: "var(--duration-base)",
        slow: "var(--duration-slow)",
        "book-flip": "var(--duration-book-flip)",
      },
      transitionTimingFunction: {
        standard: "var(--ease-standard)",
        decelerate: "var(--ease-decelerate)",
        accelerate: "var(--ease-accelerate)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-up": "fade-up 0.6s ease-out forwards",
        "fade-in": "fade-in 0.4s ease-out forwards",
      },
    },
  },
  plugins: [tailwindcssAnimate],
} satisfies Config;
