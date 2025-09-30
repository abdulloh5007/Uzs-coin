
import { useState, useEffect } from 'react';

// --- Color Conversion Utilities ---
function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  if (!hex) return null;
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  if (hex.length >= 6) hex = hex.slice(0, 6);
  const num = parseInt(hex, 16);
  if (isNaN(num)) return null;
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHsl({ r, g, b }: { r: number; g: number; b: number }): { h: number; s: number; l: number } {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s, l = (max + min) / 2;
  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h, s, l };
}

function hslToRgb({ h, s, l }: { h: number; s: number; l: number }): { r: number; g: number; b: number } {
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
}

function rgbToHex({ r, g, b }: { r: number; g: number; b: number }): string {
  const to = (n: number) => n.toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`.toUpperCase();
}

function darkenHex(hex: string, amount: number = 0.15): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const hsl = rgbToHsl(rgb);
  hsl.l = Math.max(0, hsl.l - amount);
  return rgbToHex(hslToRgb(hsl));
}

function parseColorToHex(color: string | null): string | null {
  if (!color) return null;
  color = color.trim();
  if (color.startsWith('#')) {
    let hex = color.slice(1);
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    if (hex.length >= 6) hex = hex.slice(0, 6);
    return ('#' + hex).toUpperCase();
  }
  return null;
}

// --- SVG Parsing Utility ---
type SvgInfo = {
    type: 'hex' | 'gradient' | null;
    fill: string | null;
    gradientId?: string | null;
    stops?: (string | null)[];
};

function parseSvgInfo(svgString: string): SvgInfo {
    if (typeof window === 'undefined' || !svgString) return { type: null, fill: null };
    try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(svgString, "image/svg+xml");
        const rect = doc.querySelector('rect');
        if (!rect) return { type: null, fill: null };

        const fill = rect.getAttribute('fill') || '';
        if (fill.startsWith('url(')) {
            const idMatch = fill.match(/url\(#([^)]+)\)/);
            if (idMatch) {
                const id = idMatch[1];
                const grad = doc.getElementById(id);
                if (grad) {
                    const stops = Array.from(grad.querySelectorAll('stop'))
                        .map(s => s.getAttribute('stop-color'))
                        .filter(Boolean);
                    return { type: 'gradient', fill: null, gradientId: id, stops };
                }
            }
            return { type: 'gradient', fill: null, stops: [] };
        }

        const hex = parseColorToHex(fill);
        if (hex) return { type: 'hex', fill: hex };
        
        return { type: null, fill: null };

    } catch (e) {
        console.error("SVG parsing error:", e);
        return { type: null, fill: null };
    }
}


export const useDynamicRibbonColor = (svgCode?: string) => {
    const [ribbonStyle, setRibbonStyle] = useState<React.CSSProperties>({});
    const DARKEN_AMOUNT = 0.16;

    useEffect(() => {
        if (!svgCode) {
            setRibbonStyle({});
            return;
        }

        const info = parseSvgInfo(svgCode);
        let primaryColor: string | null = null;
        
        if (info.type === 'hex' && info.fill) {
            primaryColor = info.fill;
        } else if (info.type === 'gradient' && info.stops && info.stops.length > 0) {
            primaryColor = parseColorToHex(info.stops[0]);
        }

        if (primaryColor) {
            const darkerColor = darkenHex(primaryColor, DARKEN_AMOUNT);
            setRibbonStyle({
                backgroundColor: primaryColor,
                backgroundImage: `linear-gradient(${primaryColor}, ${darkerColor})`,
            });
        } else {
            // Reset to default styles if color can't be extracted
            setRibbonStyle({});
        }

    }, [svgCode]);

    return { ribbonStyle };
};
