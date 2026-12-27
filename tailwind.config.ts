import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#2563eb',
        export: '#059669',
        terminal: '#0B1220',
      },
    },
  },
} satisfies Config
