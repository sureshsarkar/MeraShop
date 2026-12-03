/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Brand: primary #6F1E51 (brand-600), secondary #8E356E (brand-500)
        brand: { 50: '#fbf3f8', 100: '#f5e4ee', 200: '#ebc9dd', 300: '#dca0c3', 400: '#c46ea1', 500: '#8E356E', 600: '#6F1E51', 700: '#5a1842', 800: '#451333', 900: '#300d24' },
        app: '#F8F6F8',
        ink: '#25212A',
        muted: '#77717A',
        success: { DEFAULT: '#16A36A', soft: '#E6F6EF' },
        warning: { DEFAULT: '#E69A28', soft: '#FDF3E1' },
        danger: { DEFAULT: '#DC3545', soft: '#FCEBED' },
      },
      fontFamily: { sans: ['Inter', '"Noto Sans Devanagari"', '"Nirmala UI"', 'system-ui', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgba(37,33,42,.04), 0 4px 16px rgba(37,33,42,.05)', pop: '0 12px 40px rgba(37,33,42,.18)' },
      keyframes: {
        'fade-in': { from: { opacity: 0 }, to: { opacity: 1 } },
        'pop-in': { from: { opacity: 0, transform: 'translateY(8px) scale(.98)' }, to: { opacity: 1, transform: 'none' } },
        'slide-in': { from: { transform: 'translateX(-100%)' }, to: { transform: 'none' } },
        'pulse-ring': { '0%': { boxShadow: '0 0 0 0 rgba(220,53,69,.5)' }, '100%': { boxShadow: '0 0 0 18px rgba(220,53,69,0)' } },
      },
      animation: { 'fade-in': 'fade-in .15s ease-out', 'pop-in': 'pop-in .18s ease-out', 'slide-in': 'slide-in .2s ease-out', 'pulse-ring': 'pulse-ring 1.4s infinite' },
    },
  },
  plugins: [],
};
