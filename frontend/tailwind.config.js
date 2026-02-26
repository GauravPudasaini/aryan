/** @type {import('tailwindcss').Config} */
export default {
    content: ["./index.html", "./src/**/*.{js,jsx}"],
    theme: {
      extend: {
        fontFamily: {
          sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica', 'Arial'],
        },
        colors: {
          brand: {
            50: "#f4f2ff",
            100: "#e9e4ff",
            200: "#d6ccff",
            300: "#bca6ff",
            400: "#9b79ff",
            500: "#7c5cff",
            600: "#6a3cff",
            700: "#5b2de8",
            800: "#4a25c1",
            900: "#3d1f9c"
          }
        },
        boxShadow: {
          soft: "0 18px 55px rgba(0,0,0,0.18)",
          glow: "0 0 0 1px rgba(255,255,255,0.06), 0 18px 60px rgba(0,0,0,0.35)"
        },
        borderRadius: {
          xl2: "1.25rem"
        }
      }
    },
    plugins: []
  };