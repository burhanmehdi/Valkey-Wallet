/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        scandi: {
          50: '#f8fafc',
          100: '#f1f5f9',
          200: '#e2e8f0',
          300: '#cbd5e1',
          400: '#94a3b8',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a', // Slate
          950: '#020617',
        },
        teal: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          500: '#14b8a6',
          600: '#0d9488', // Teal Accent
          700: '#0f766e',
        },
        indigo: {
          500: '#6366f1',
          600: '#4f46e5', // Indigo Secondary
          700: '#4338ca',
        },
        crimson: {
          500: '#ef4444',
          600: '#dc2626',
          700: '#b91c1c',
        },
        brand: {
          black: '#000000',
          card: '#0a0a0a',
          dark: '#050505',
          darker: '#020202',
          purple: '#8b5cf6',
          pink: '#ec4899',
          purpleDark: '#7c3aed',
          pinkDark: '#db2777',
        }
      }
    },
  },
  plugins: [],
}
