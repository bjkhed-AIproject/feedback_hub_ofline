import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react';

const FONT_STACK =
  '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif';

const config = defineConfig({
  globalCss: {
    // Keep the page background on html only: a background on body would cover MeshBackground.
    html: { colorPalette: 'brand', bg: 'bg', color: 'fg' },
    body: { minH: '100dvh' },
    '*, *::before, *::after': {
      _motionReduce: {
        animationDuration: '0.01ms !important',
        animationIterationCount: '1 !important',
        transitionDuration: '0.01ms !important',
        scrollBehavior: 'auto !important',
      },
    },
  },
  theme: {
    tokens: {
      fonts: { heading: { value: FONT_STACK }, body: { value: FONT_STACK } },
      colors: {
        brand: {
          50: { value: '#f0fdfa' },
          100: { value: '#ccfbf1' },
          200: { value: '#99f6e4' },
          300: { value: '#5eead4' },
          400: { value: '#2dd4bf' },
          500: { value: '#14b8a6' },
          600: { value: '#0d9488' },
          700: { value: '#0f766e' },
          800: { value: '#115e59' },
          900: { value: '#134e4a' },
          950: { value: '#042f2e' },
        },
      },
    },
    semanticTokens: {
      colors: {
        bg: {
          DEFAULT: { value: { _light: '#f6f9f8', _dark: '#0b1211' } },
          panel: { value: { _light: '#ffffff', _dark: '#131d1b' } },
        },
        brand: {
          solid: { value: '{colors.brand.700}' },
          contrast: { value: '#ffffff' },
          fg: { value: { _light: '{colors.brand.700}', _dark: '{colors.brand.300}' } },
          subtle: { value: { _light: '{colors.brand.50}', _dark: '{colors.brand.950}' } },
          muted: { value: { _light: '{colors.brand.100}', _dark: '{colors.brand.900}' } },
          emphasized: { value: { _light: '{colors.brand.200}', _dark: '{colors.brand.800}' } },
          focusRing: { value: { _light: '{colors.brand.600}', _dark: '{colors.brand.400}' } },
          border: { value: { _light: '{colors.brand.600}', _dark: '{colors.brand.500}' } },
        },
        // Both ends keep white text above 4.5:1 contrast.
        gradient: {
          from: { value: '#0f766e' },
          to: { value: '#155e75' },
        },
        glass: {
          bg: { value: { _light: 'rgba(255, 255, 255, 0.85)', _dark: 'rgba(19, 29, 27, 0.82)' } },
          border: { value: { _light: 'rgba(15, 118, 110, 0.14)', _dark: 'rgba(94, 234, 212, 0.14)' } },
        },
        mesh: {
          one: { value: { _light: '#99f6e4', _dark: '#115e59' } },
          two: { value: { _light: '#fed7aa', _dark: '#7c2d12' } },
          three: { value: { _light: '#bae6fd', _dark: '#164e63' } },
        },
        chart: {
          primary: { value: { _light: '#0f766e', _dark: '#2dd4bf' } },
          secondary: { value: { _light: '#c2570c', _dark: '#fb923c' } },
          positive: { value: { _light: '#2563eb', _dark: '#60a5fa' } },
          neutral: { value: { _light: '#64748b', _dark: '#94a3b8' } },
          negative: { value: { _light: '#e11d48', _dark: '#fb7185' } },
          grid: { value: { _light: '#e2e8e6', _dark: '#26332f' } },
        },
      },
    },
  },
});

export const system = createSystem(defaultConfig, config);
