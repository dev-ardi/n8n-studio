'use strict';

/**
 * Module D (Section 7.3) — Cimosphere Design System & Reference-Matched Palettes
 * Defines color palettes, typography, grid textures, and caption styles matching
 * ./video-editor/reference/video-content-reference-1..4.mp4 and Cimosphere brand identity.
 */

const PALETTES = {
  editorial_warm_paper: {
    id: 'editorial_warm_paper',
    isLight: true,
    bgGradient: 'linear-gradient(180deg, #F6F4EC 0%, #EFECE2 100%)',
    gridColor: 'rgba(15, 23, 42, 0.045)',
    gridSize: '48px 48px',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    accentPrimary: '#4F46E5',
    accentSecondary: '#D97706',
    highlightBg: '#FDE047',
    highlightText: '#0F172A',
    cardBg: '#FFFFFF',
    cardBorder: '#1E293B',
    cardShadow: '0 14px 34px rgba(15, 23, 42, 0.09)',
    captionBg: '#FFFFFF',
    captionText: '#0F172A',
    captionBorder: '#0F172A',
    fontHeading: "Georgia, 'Times New Roman', serif",
    fontBody: "'Segoe UI', 'Inter', Arial, sans-serif",
    fontMono: "'Consolas', 'Courier New', monospace",
  },

  system_blueprint_light: {
    id: 'system_blueprint_light',
    isLight: true,
    bgGradient: 'linear-gradient(180deg, #F4F7FB 0%, #EBF0F7 100%)',
    gridColor: 'rgba(59, 130, 246, 0.075)',
    gridSize: '44px 44px',
    textPrimary: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#64748B',
    accentPrimary: '#4F46E5',
    accentSecondary: '#0284C7',
    highlightBg: '#FDE047',
    highlightText: '#0F172A',
    cardBg: '#FFFFFF',
    cardBorder: '#94A3B8',
    cardShadow: '0 12px 30px rgba(15, 23, 42, 0.08)',
    captionBg: '#FFFFFF',
    captionText: '#1E293B',
    captionBorder: '#CBD5E1',
    fontHeading: "'Segoe UI', 'Inter', Arial, sans-serif",
    fontBody: "'Segoe UI', 'Inter', Arial, sans-serif",
    fontMono: "'Consolas', 'Courier New', monospace",
  },

  hyperframes_dark_math: {
    id: 'hyperframes_dark_math',
    isLight: false,
    bgGradient: 'radial-gradient(circle at 50% 18%, #111827 0%, #070A10 78%)',
    gridColor: 'rgba(56, 189, 248, 0.05)',
    gridSize: '56px 56px',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    accentPrimary: '#38BDF8',
    accentSecondary: '#F97316',
    highlightBg: '#FACC15',
    highlightText: '#0F172A',
    cardBg: 'rgba(15, 23, 42, 0.88)',
    cardBorder: 'rgba(56, 189, 248, 0.42)',
    cardShadow: '0 22px 55px rgba(0, 0, 0, 0.65)',
    captionBg: 'rgba(15, 23, 42, 0.95)',
    captionText: '#F8FAFC',
    captionBorder: '#38BDF8',
    fontHeading: "Georgia, 'Times New Roman', serif",
    fontBody: "'Segoe UI', 'Inter', Arial, sans-serif",
    fontMono: "'Consolas', 'Courier New', monospace",
  },

  cosmic_nebula_dark: {
    id: 'cosmic_nebula_dark',
    isLight: false,
    bgGradient: 'radial-gradient(circle at 50% 22%, #1E1B4B 0%, #090D16 65%, #030509 100%)',
    gridColor: 'rgba(168, 85, 247, 0.06)',
    gridSize: '60px 60px',
    textPrimary: '#F8FAFC',
    textSecondary: '#E2E8F0',
    textMuted: '#94A3B8',
    accentPrimary: '#F97316',
    accentSecondary: '#38BDF8',
    highlightBg: '#FBBF24',
    highlightText: '#0F172A',
    cardBg: 'rgba(15, 23, 42, 0.86)',
    cardBorder: 'rgba(249, 115, 22, 0.48)',
    cardShadow: '0 24px 60px rgba(0, 0, 0, 0.72)',
    captionBg: 'rgba(9, 13, 22, 0.94)',
    captionText: '#F8FAFC',
    captionBorder: '#F97316',
    fontHeading: "'Segoe UI', 'Inter', Arial, sans-serif",
    fontBody: "'Segoe UI', 'Inter', Arial, sans-serif",
    fontMono: "'Consolas', 'Courier New', monospace",
  },

  cimosphere_blue: {
    id: 'cimosphere_blue',
    isLight: false,
    bgGradient: 'radial-gradient(circle at 50% 18%, #132A63 0%, #060B19 74%)',
    gridColor: 'rgba(0, 229, 255, 0.06)',
    gridSize: '60px 60px',
    textPrimary: '#F8FAFC',
    textSecondary: '#E2E8F0',
    textMuted: '#94A3B8',
    accentPrimary: '#00E5FF',
    accentSecondary: '#FFD54F',
    highlightBg: '#FFD54F',
    highlightText: '#060B19',
    cardBg: 'rgba(13, 27, 62, 0.88)',
    cardBorder: 'rgba(0, 229, 255, 0.45)',
    cardShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
    captionBg: 'rgba(6, 11, 25, 0.94)',
    captionText: '#F8FAFC',
    captionBorder: '#00E5FF',
    fontHeading: "'Segoe UI', 'Inter', Arial, sans-serif",
    fontBody: "'Segoe UI', 'Inter', Arial, sans-serif",
    fontMono: "'Consolas', 'Courier New', monospace",
  },
};

function getPalette(paletteName = 'cimosphere_blue', sceneIndex = 0) {
  if (PALETTES[paletteName]) return PALETTES[paletteName];
  return PALETTES.cimosphere_blue;
}

module.exports = {
  PALETTES,
  getPalette,
};
