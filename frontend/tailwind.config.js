/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        brand: {
          red: '#c62828',
          dark: '#8e1b1b',
          rose: '#e5004f',
          orange: '#ff6a00',
          cream: '#f7f3ec',
          paper: '#fbf9f5',
          ink: '#251b17',
          muted: '#7a6d64',
        },
      },
      fontFamily: {
        sans: [
          '"Yu Gothic"',
          '"Hiragino Kaku Gothic ProN"',
          '"Noto Sans JP"',
          '"Microsoft YaHei"',
          'sans-serif',
        ],
        display: [
          '"Yu Mincho"',
          '"Hiragino Mincho ProN"',
          '"Noto Serif JP"',
          'serif',
        ],
      },
      boxShadow: {
        card: '0 8px 30px rgba(49, 31, 22, 0.07)',
        float: '0 18px 50px rgba(80, 25, 15, 0.16)',
      },
      animation: {
        'pulse-soft': 'pulseSoft 2.2s ease-in-out infinite',
        float: 'float 5s ease-in-out infinite',
      },
      keyframes: {
        pulseSoft: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '.55', transform: 'scale(.88)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
      },
    },
  },
  plugins: [],
};
