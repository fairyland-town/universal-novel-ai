/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      animation: {
        fadeIn: 'fadeIn 0.25s ease-out',
        diceRoll: 'diceRoll 0.6s ease-in-out',
        spinLoading: 'spinLoading 1s linear infinite',
        /* ⌛ 沙漏/漏斗复合动画 */
        hourglassFlow: 'hourglassFlow 2s ease-in-out infinite',
        hourglassPulse: 'hourglassPulse 2s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        diceRoll: {
          '0%': { transform: 'rotate(0deg) scale(1)' },
          '25%': { transform: 'rotate(90deg) scale(1.2)' },
          '50%': { transform: 'rotate(180deg) scale(1)' },
          '75%': { transform: 'rotate(270deg) scale(1.2)' },
          '100%': { transform: 'rotate(360deg) scale(1)' },
        },
        spinLoading: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        /* ⌛ 沙漏沙流动画 */
        hourglassFlow: {
          '0%, 100%': { opacity: '0.3' },
          '50%': { opacity: '1' },
        },
        /* ⌛ 堆沙脉动 */
        hourglassPulse: {
          '0%, 100%': { transform: 'scaleY(1)', opacity: '0.4' },
          '50%': { transform: 'scaleY(1.15)', opacity: '0.8' },
        },
      },


    },
  },
  plugins: [],
}
