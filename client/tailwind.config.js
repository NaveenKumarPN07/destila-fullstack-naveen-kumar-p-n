/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: { colors: { navy: { 50: '#eef3fb', 100: '#d9e4f5', 600: '#1f4e9c', 700: '#183f7e', 800: '#12305f', 900: '#0d2347' } } } },
  plugins: [],
};
