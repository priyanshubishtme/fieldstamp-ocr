import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#1D4ED8',
        export: '#047857',
        terminal: '#0B1220',
      },
    },
  },
} satisfies Config
