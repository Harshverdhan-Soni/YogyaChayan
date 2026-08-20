/** @type {import('tailwindcss').Config} */
// The whole UI is written against Tailwind's `indigo` scale. Rather than rewrite
// ~160 class names, we redefine that scale as the YogyaChayan blue sampled from
// the logo — so every existing `indigo-600` renders on-brand.
const brand = {
  50:  "#f2f8fc",
  100: "#e1eef8",
  200: "#c3ddf0",
  300: "#98c5e5",
  400: "#67a8d6",
  500: "#4189c4",
  600: "#2a78b4",   // primary — the logo's mid blue
  700: "#1f5f92",
  800: "#1b5288",   // the "Yogya" wordmark blue
  900: "#163c5e",
  950: "#0e2942",
};

export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: { indigo: brand, brand },
    },
  },
  plugins: [],
};
