/** @type {import('tailwindcss').Config} */
// Colour is CSS-variable driven so the whole app can swap between the
// light "warm paper" theme and a dark "night ops" theme. Each token holds
// space-separated RGB channels (see src/index.css) consumed through
// rgb(var(--x) / <alpha-value>) so Tailwind's /opacity syntax keeps working.
const withVar = (name) => `rgb(var(${name}) / <alpha-value>)`

export default {
  darkMode: ['selector', ':root[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Structure / brand ink — a cool civic-drawing navy
        navy: {
          DEFAULT: withVar('--c-navy'),
          50: withVar('--c-navy-50'),
          100: withVar('--c-navy-100'),
          600: withVar('--c-navy-600'),
          700: withVar('--c-navy'),
          // media bezels / overlays — kept dark in BOTH themes on purpose
          800: '#0F211A',
          900: '#08140F',
        },
        // Single accent — deep "signal" petrol teal (wayfinding / utilities, not SaaS blue)
        civic: {
          DEFAULT: withVar('--c-civic'),
          50: withVar('--c-civic-50'),
          100: withVar('--c-civic-100'),
          500: withVar('--c-civic'),
          600: withVar('--c-civic-600'),
          bright: withVar('--c-civic-bright'),
        on: withVar('--c-on-civic'),
        },
        // Semantic states — institutional, slightly muted. `ink` = readable text tint.
        emerald: { DEFAULT: withVar('--c-emerald'), soft: withVar('--c-emerald-soft'), ink: withVar('--c-emerald-ink') },
        amber: { DEFAULT: withVar('--c-amber'), soft: withVar('--c-amber-soft'), ink: withVar('--c-amber-ink') },
        danger: { DEFAULT: withVar('--c-danger'), soft: withVar('--c-danger-soft'), ink: withVar('--c-danger-ink') },
        // Surfaces — warm paper, hairline
        canvas: withVar('--c-canvas'),
        paper: withVar('--c-paper'),
        ink: {
          DEFAULT: withVar('--c-ink'),
          soft: withVar('--c-ink-soft'),
          faint: withVar('--c-ink-faint'),
        },
        line: withVar('--c-line'),
        // a quiet second accent for gradients and glows
        accent: withVar('--c-violet'),
        grid: 'rgb(var(--c-grid) / 0.06)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        // numbers and IDs use Inter's tabular figures, not a typewriter face
        mono: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      letterSpacing: {
        eyebrow: '0.02em',
      },
      borderRadius: {
        // soft, friendly corners: easy on the eye and clear to tap
        lg: '10px',
        xl: '14px',
        '2xl': '18px',
        card: '16px',
        panel: '16px',
        pill: '999px',
      },
      boxShadow: {
        // soft and low: a hint of lift, never a heavy drop
        card: '0 1px 2px rgb(var(--c-shadow) / 0.05), 0 8px 24px -12px rgb(var(--c-shadow) / 0.12)',
        panel: '0 2px 4px rgb(var(--c-shadow) / 0.05), 0 18px 40px -18px rgb(var(--c-shadow) / 0.2)',
        float: '0 14px 40px -12px rgb(var(--c-shadow) / 0.26)',
        // the round buttons floating on the map
        fab: '0 1px 2px rgb(var(--c-shadow) / 0.12), 0 6px 18px -4px rgb(var(--c-shadow) / 0.22)',
        'fab-hover': '0 2px 4px rgb(var(--c-shadow) / 0.14), 0 12px 28px -6px rgb(var(--c-shadow) / 0.3)',
        hair: 'inset 0 0 0 1px rgb(var(--c-shadow) / 0.08)',
        inset: 'inset 0 0 0 1px rgb(var(--c-shadow) / 0.06)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'scan-y': {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(400%)' },
        },
        // signature aperture / radar pulse
        'ring-out': {
          '0%': { transform: 'scale(0.7)', opacity: '0.6' },
          '75%, 100%': { transform: 'scale(2.4)', opacity: '0' },
        },
        // flowing data line
        'flow-x': {
          '0%': { backgroundPosition: '0 0' },
          '100%': { backgroundPosition: '18px 0' },
        },
        // slow aperture spin for loaders
        aperture: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        // live status blip
        blip: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.4s ease-out both',
        shimmer: 'shimmer 1.6s infinite',
        'scan-y': 'scan-y 1.8s ease-in-out infinite',
        'ring-out': 'ring-out 2.2s cubic-bezier(0.2, 0.6, 0.3, 1) infinite',
        'flow-x': 'flow-x 0.9s linear infinite',
        aperture: 'aperture 3.4s linear infinite',
        blip: 'blip 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
