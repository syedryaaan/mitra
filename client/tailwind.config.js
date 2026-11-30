/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: '#14532D',
          50: '#F0FDF4',
          100: '#DCFCE7',
          600: '#16A34A',
          700: '#15803D',
          800: '#166534',
          900: '#14532D',
        },
        agri: {
          DEFAULT: '#22C55E',
          light: '#4ADE80',
          dark: '#16A34A',
        },
        cream: '#F8FAF5',
        harvest: '#FACC15',
        charcoal: '#1F2937',
      },
      fontFamily: {
        sans: [
          'Plus Jakarta Sans',
          'Noto Sans',
          'Noto Sans Devanagari',
          'Noto Sans Telugu',
          'system-ui',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 2px 12px -2px rgba(20, 83, 45, 0.08), 0 1px 4px -1px rgba(0, 0, 0, 0.04)',
        'mic-glow': '0 10px 30px -5px rgba(34, 197, 94, 0.45)',
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
      },
    },
  },
  plugins: [],
};
