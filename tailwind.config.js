/* ==========================================================================
   WonderWatch — Centralized Tailwind Play CDN Configuration
   Precision Matte (Lime & Obsidian) Default + Theme Variable Binding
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
          canvas: 'rgb(var(--pm-canvas-rgb) / <alpha-value>)',
          surface: {
            1: 'rgb(var(--pm-surface-1-rgb) / <alpha-value>)',
            2: 'rgb(var(--pm-surface-2-rgb) / <alpha-value>)',
            3: 'rgb(var(--pm-surface-3-rgb) / <alpha-value>)',
            canvas: 'rgb(var(--pm-canvas-rgb) / <alpha-value>)',
          },
          hairline: {
            DEFAULT: 'var(--pm-border-default)',
            hover: 'var(--pm-border-hover)',
            strong: 'var(--pm-border-strong)',
          },
          ink: {
            primary: 'rgb(var(--pm-text-primary-rgb) / <alpha-value>)',
            secondary: 'rgb(var(--pm-text-secondary-rgb) / <alpha-value>)',
            muted: 'rgb(var(--pm-text-muted-rgb) / <alpha-value>)',
            inverse: 'rgb(var(--pm-text-on-accent-rgb) / <alpha-value>)',
          },
          accent: {
            DEFAULT: 'rgb(var(--pm-accent-rgb) / <alpha-value>)',
            hover: 'rgb(var(--pm-accent-hover-rgb) / <alpha-value>)',
            tint: 'var(--pm-accent-tint)',
            border: 'var(--pm-accent-border)',
          },
          semantic: {
            success: 'rgb(var(--pm-success-rgb) / <alpha-value>)',
            warning: 'rgb(var(--pm-warning-rgb) / <alpha-value>)',
            danger: 'rgb(var(--pm-danger-rgb) / <alpha-value>)',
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
