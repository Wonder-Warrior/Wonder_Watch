/* ==========================================================================
   WonderWatch — Centralized Tailwind Play CDN Configuration
   Precision Matte (Lime & Obsidian) Design System
   Load immediately after <script src="https://cdn.tailwindcss.com"></script>
   ========================================================================== */
(function (global) {
  'use strict';

  var config = {
    darkMode: 'class',
    theme: {
      extend: {
        fontFamily: {
          sans: ['"Instrument Sans"', '"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
          display: ['"Instrument Sans"', '"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
          heading: ['"Instrument Sans"', '"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
          mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
        },
        colors: {
          canvas: '#0C0D0C',
          surface: {
            1: '#131513',
            2: '#1B1E1B',
            3: '#222622',
            canvas: '#0C0D0C',
          },
          hairline: {
            DEFAULT: 'rgba(240, 245, 235, 0.08)',
            hover: 'rgba(240, 245, 235, 0.18)',
            strong: 'rgba(240, 245, 235, 0.28)',
          },
          ink: {
            primary: '#F2F4F0',
            secondary: '#9BA097',
            muted: '#5F645C',
            inverse: '#0C0D0C',
          },
          accent: {
            DEFAULT: '#B4F030',
            hover: '#A0D924',
            tint: 'rgba(180, 240, 48, 0.10)',
            border: 'rgba(180, 240, 48, 0.30)',
          },
          semantic: {
            success: '#4CB86A',
            warning: '#D9A126',
            danger: '#D94B4B',
          },
        },
        borderRadius: {
          none: '0px',
          tag: '2px',
          control: '4px',
          card: '6px',
          sm: '2px',
          DEFAULT: '4px',
          md: '4px',
          lg: '6px',
        },
        boxShadow: {
          none: 'none',
          overlay: '0 12px 32px rgba(0, 0, 0, 0.55)',
        },
        letterSpacing: {
          display: '-0.025em',
          section: '-0.015em',
          micro: '0.08em',
        },
        lineHeight: {
          display: '1.15',
          section: '1.25',
          body: '1.55',
        },
        transitionDuration: {
          DEFAULT: '150ms',
          mechanical: '150ms',
        },
        transitionTimingFunction: {
          DEFAULT: 'cubic-bezier(0.2, 0, 0, 1)',
          mechanical: 'cubic-bezier(0.2, 0, 0, 1)',
        },
      },
    },
  };

  global.WW_TAILWIND_CONFIG = config;
  if (global.tailwind) {
    global.tailwind.config = config;
  }
})(typeof window !== 'undefined' ? window : globalThis);
