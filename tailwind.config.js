/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: { 900: '#090A0F', 800: '#11131A', 700: '#1A1D27', 600: '#232733' },
        alabaster: { 50: '#FAF8F5', 100: '#F5F2ED', 200: '#EFEAE3', 300: '#E7E5E4', 400: '#D6D3D1' },
        stone: { ink: '#18181B', muted: '#57534E', soft: '#78716C' },
        emerald2: { 400: '#34D399', 500: '#10B981', 600: '#059669', 700: '#047857' },
        aurora: { purple: '#6D28D9', green: '#10B981', amber: '#F59E0B' },
        navy: '#233039',
        gold: '#D2AC68',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        body: ['"Inter"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        'panel': '0 24px 64px -20px rgba(0,0,0,0.55), 0 8px 24px -12px rgba(0,0,0,0.35)',
        'card-light': '0 1px 3px rgba(24,24,27,0.06), 0 1px 2px rgba(24,24,27,0.04)',
        'float': '0 12px 32px -8px rgba(0,0,0,0.18)',
      },
    },
  },
  plugins: [],
};
