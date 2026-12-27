/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          DEFAULT: '#FF5C24',
          dark: '#C83D0B',
          soft: '#FFF3EE',
          muted: '#FFE4D9',
        },
        surface: '#FFFFFF',
        canvas: '#FAFAF8',
        ink: '#161616',
        muted: '#71717A',
        line: '#EAEAEA',
        safe: '#15803D',
      },
      borderRadius: {
        card: '18px',
        hero: '24px',
      },
      boxShadow: {
        card: '0 1px 3px rgba(16, 16, 16, 0.04), 0 4px 16px rgba(16, 16, 16, 0.04)',
        'card-hover': '0 4px 12px rgba(16, 16, 16, 0.06), 0 12px 28px rgba(16, 16, 16, 0.07)',
        composer: '0 2px 6px rgba(16, 16, 16, 0.03), 0 12px 32px rgba(16, 16, 16, 0.06)',
      },
    },
  },
  plugins: [],
};
