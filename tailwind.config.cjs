/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0B0D12',
        panel: '#141821',
        panel2: '#1A1F2B',
        line: '#232A36',
        ink: '#E6E9EF',
        mute: '#8A93A6',
        program: '#EF4444',
        preview: '#22C55E',
        accent: '#6366F1',
        warn: '#F59E0B'
      },
      fontFamily: { sans: ['"Be Vietnam Pro"', 'system-ui', 'sans-serif'] },
      borderRadius: { DEFAULT: '4px', md: '6px' }
    }
  },
  plugins: []
}
