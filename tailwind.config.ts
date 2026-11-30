import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#f0f4fa',
          100: '#dce6f5',
          200: '#b9ceeb',
          300: '#88addc',
          400: '#5384c9',
          500: '#2f62ae',
          600: '#1f4b91',
          700: '#193b75',
          800: '#152e5c',
          900: '#0f2142',
          950: '#09152b',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(15, 33, 66, 0.06), 0 1px 2px rgba(15, 33, 66, 0.04)',
        'card-hover': '0 10px 25px -5px rgba(15, 33, 66, 0.08), 0 4px 10px -6px rgba(15, 33, 66, 0.05)',
      },
    },
  },
  plugins: [],
};

export default config;
