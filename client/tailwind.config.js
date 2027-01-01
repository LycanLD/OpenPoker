/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      keyframes: {
        dealIn: {
          '0%': { opacity: '0', transform: 'translateY(-10px) scale(0.9)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        timerUrgent: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.45' },
        },
      },
      animation: {
        dealIn: 'dealIn 0.25s ease-out forwards',
        timerUrgent: 'timerUrgent 0.7s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
