/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#f0f4ff',
          100: '#e0eaff',
          500: '#4f6ef7',
          600: '#3d5ce8',
          700: '#2e4bd4',
          900: '#1a2f8f',
        },
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
  ],
};
