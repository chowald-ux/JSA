import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#0f1216', soft: '#1a1f26', line: '#272e38' },
        accent: { DEFAULT: '#4f9df7', warm: '#f7a34f', good: '#4fd18b', bad: '#f2617a' },
      },
    },
  },
  plugins: [],
} satisfies Config;
