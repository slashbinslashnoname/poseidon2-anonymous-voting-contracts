/** @type {import('tailwindcss').Config} */
function withAlpha(variable) {
  return `rgb(var(${variable}) / <alpha-value>)`
}

module.exports = {
  darkMode: 'class',
  content: [
    './pages/**/*.{js,ts,jsx,tsx}',
    './components/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        background: withAlpha('--background'),
        surface: {
          DEFAULT: withAlpha('--surface'),
          2: withAlpha('--surface-2'),
        },
        foreground: withAlpha('--foreground'),
        muted: withAlpha('--muted'),
        border: withAlpha('--border'),
        primary: {
          DEFAULT: withAlpha('--primary'),
          hover: withAlpha('--primary-hover'),
          fg: withAlpha('--primary-fg'),
        },
      },
      borderColor: {
        DEFAULT: withAlpha('--border'),
      },
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
}
