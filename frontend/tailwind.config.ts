import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Pretendard",
          "-apple-system",
          "BlinkMacSystemFont",
          "system-ui",
          "Roboto",
          "sans-serif",
        ],
        pretendard: ["Pretendard", "sans-serif"],
      },
      colors: {
        haru: {
          green: {
            DEFAULT: "#156D56",
            dark: "#173B35",
            light: "#2E9E6B",
            bg: "#EAF5EF",
          },
          bg: {
            page: "#F2F4F6",
            card: "#FFFFFF",
            subtle: "#F4F6F5",
          },
          text: {
            primary: "#1A1A1A",
            secondary: "#5B6360",
            muted: "#8C9691",
          },
          caution: {
            red: "#B8402C",
            redBg: "#FCEBE8",
            amber: "#D98A0B",
            amberBg: "#FCF1DF",
          },
          border: {
            DEFAULT: "#D7D7D7",
            light: "#E9EEEB",
          },
        },
      },
      borderRadius: {
        card: "15px",
        pill: "9999px",
      },
    },
  },
  plugins: [],
};
export default config;
