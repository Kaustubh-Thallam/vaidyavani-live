/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Light theme
        cream: '#FFFCE8',
        ink: '#17201D',
        primary: {
          DEFAULT: '#0B4F44',
          50: '#E6F5F2',
          100: '#C0E8E0',
          200: '#8DD4C7',
          300: '#5ABFAE',
          400: '#33AC99',
          500: '#0B4F44',
          600: '#09453C',
          700: '#073B33',
          800: '#05312A',
          900: '#032721',
        },
        lilac: '#E9D5FF',
        coral: '#FF6B4A',
        amber: {
          DEFAULT: '#FFB547',
          100: '#FEF3C7',
          300: '#FCD34D',
          600: '#D97706',
          700: '#B45309',
          800: '#92400E',
          900: '#78350F',
        },
        border: '#E8E2C4',

        // Semantic
        success: { DEFAULT: '#16A34A', light: '#DCFCE7', dark: '#14532D' },
        warning: { DEFAULT: '#D97706', light: '#FEF3C7', dark: '#78350F' },
        danger: { DEFAULT: '#DC2626', light: '#FEE2E2', dark: '#7F1D1D' },
        info: { DEFAULT: '#2563EB', light: '#DBEAFE', dark: '#1E3A5F' },

        // Dark theme
        dark: {
          bg: '#0F1A17',
          card: '#1A2A25',
          ink: '#E8E2C4',
          border: '#2A3A35',
          primary: '#5FD4C0',
        },
      },
      fontFamily: {
        display: ['Fraunces', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        xs: ['12px', { lineHeight: '16px' }],
        sm: ['14px', { lineHeight: '20px' }],
        base: ['16px', { lineHeight: '24px' }],
        lg: ['20px', { lineHeight: '28px' }],
        xl: ['28px', { lineHeight: '36px' }],
        '2xl': ['44px', { lineHeight: '52px' }],
        '3xl': ['72px', { lineHeight: '80px' }],
      },
      borderRadius: {
        card: '18px',
        pill: '26px',
      },
      boxShadow: {
        card: '0 2px 12px rgba(11, 79, 68, 0.06)',
        'card-hover': '0 8px 24px rgba(11, 79, 68, 0.12)',
        glass: '0 4px 30px rgba(0, 0, 0, 0.05)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'ai-sweep': {
          '0%': { backgroundPosition: '-100% 0', opacity: '0.9' },
          '100%': { backgroundPosition: '200% 0', opacity: '0' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.6s linear infinite',
        'ai-sweep': 'ai-sweep 1.3s ease-out 1',
      },
    },
  },
  plugins: [],
};

