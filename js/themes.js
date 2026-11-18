/* themes.js — palette presets. Each theme defines the sky and an ordered set of
 * lifeline colors. People keep a `colorIdx` so switching themes recolors them
 * consistently unless they picked a custom color. */
(function () {
  'use strict';
  const FL = (window.FL = window.FL || {});

  FL.themes = {
    neon: {
      label: 'Neon night',
      bgTop: '#0d1428', bgBottom: '#060914',
      nebula: [['#3a2f8f', 0.16], ['#173e8c', 0.14], ['#6a2370', 0.07]],
      star: '#e3e9ff', axis: '#8f9ab8', text: '#eef1ff', accent: '#ffae42', caption: '#e9ecff',
      // Ordered to echo the original: lavender, coral, gold, pink, teal, blue, mint…
      colors: ['#b7a6ff', '#ff5a4e', '#ffc95c', '#ff7eb9', '#45e0c0', '#3f7dff', '#d2f4ea', '#7fd4ff', '#a6f27a', '#ff9d5c', '#e48cff', '#ffe27a'],
    },
    pastel: {
      label: 'Pastel dawn',
      bgTop: '#1c1a34', bgBottom: '#0d0c1c',
      nebula: [['#7a4f9a', 0.14], ['#3f5f9a', 0.12], ['#9a4f6f', 0.08]],
      star: '#fff3f8', axis: '#a8a3c4', text: '#fbf7ff', accent: '#ffc7a1', caption: '#fff4fa',
      colors: ['#c9b6ff', '#ffb3c7', '#ffe3a3', '#ffc9e3', '#b8f2d0', '#b5e1ff', '#f2f2ff', '#ffd2b0', '#d8ffb8', '#e6c2ff'],
    },
    goldblue: {
      label: 'Gold & blue',
      bgTop: '#08122a', bgBottom: '#02060f',
      nebula: [['#1b3c8a', 0.18], ['#0e2a66', 0.14], ['#5a4a1a', 0.06]],
      star: '#fff6dc', axis: '#8e9bb8', text: '#fff8e8', accent: '#ffcf6b', caption: '#fff3d6',
      colors: ['#9cc3ff', '#ffcf6b', '#ffe9b0', '#6fa8ff', '#f5b041', '#3d6bff', '#fff4d6', '#c7dcff', '#e0a83a', '#8fb4ff'],
    },
    mono: {
      label: 'Monochrome',
      bgTop: '#0c0d11', bgBottom: '#030304',
      nebula: [['#3a3d48', 0.12], ['#24262e', 0.12], ['#30323a', 0.06]],
      star: '#ffffff', axis: '#8a8d96', text: '#f4f5f7', accent: '#ffffff', caption: '#f4f5f7',
      colors: ['#ffffff', '#cfd5e0', '#e8e8e8', '#aab2c2', '#dfe3ea', '#bfc5d1', '#f0f0f0', '#9aa3b5'],
    },
  };

  function visible(hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex); if (!m) return hex;
    const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b, MIN = 110;
    if (lum >= MIN) return hex;
    const k = (MIN - lum) / (255 - lum), mix = (c) => Math.round(c + (255 - c) * k);
    return '#' + [mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, '0')).join('');
  }

  FL.colorFor = function (person, theme) {
    if (person.color) return visible(person.color); // near-black picks would vanish in the night sky
    const c = theme.colors;
    return c[((person.colorIdx || 0) % c.length + c.length) % c.length];
  };
})();
