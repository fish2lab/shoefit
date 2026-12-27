import { ramp } from './motion.js';
const SANS = '"PingFang SC", system-ui', SERIF = '"Songti SC", serif', LATIN = '"Cormorant", "Songti SC", serif', MONO = '"Plex Mono", ui-monospace';
await Promise.all([['Cormorant', 'CormorantGaramond-600.ttf'], ['Plex Mono', 'IBMPlexMono-400.ttf']].map(async ([n, f]) => document.fonts.add(await new FontFace(n, `url(/src/film/fonts/${f})`).load())));
/** Captions, set over the developed frame. Sizes and positions are fractions of the picture height and size. */
export class Type {
  constructor(canvas, w, h) { this.canvas = canvas; canvas.width = w; canvas.height = h; this.g = canvas.getContext('2d'); this.w = w; this.h = h; }
  put(text, x, y, size, font, alpha, { align = 'left', space = 0, color = '236,239,240' } = {}) {
    const { g, h } = this; if (alpha <= 0) return;
    g.save();
    g.font = `${size * h}px ${font}`; g.letterSpacing = `${space * size * h}px`; g.textAlign = align;
    g.shadowColor = `rgba(6,8,12,${(alpha * 0.58).toFixed(3)})`;
    g.shadowBlur = Math.max(4, 0.014 * h);
    g.shadowOffsetX = 0; g.shadowOffsetY = Math.max(1, 0.002 * h);
    g.fillStyle = `rgba(${color},${alpha})`;
    g.fillText(text, x + (align === 'center' ? space * size * h / 2 : 0), y);
    g.restore();
  }
  draw(picture, s, t, HEAT) {
    const { g, w, h } = this; g.globalAlpha = 1; g.drawImage(picture, 0, 0, w, h); if (!s.type) return; if (s.type === 'end') return this.end(t, s.endMeta);
    for (const c of s.type) {
      const a = ramp(t, c.in, c.in + 0.35) * (c.out ? 1 - ramp(t, c.out, c.out + 0.35) : 1) * 0.86, x = c.x * w, y = c.y * h; this.put(c.text, x, y, c.size, SANS, a, { space: 0.06 });
      if (c.ramp && a > 0) { const x0 = x, y0 = y + 0.018 * h, W = 0.19 * h, k = g.createLinearGradient(x0, 0, x0 + W, 0), st = HEAT[c.ramp].stops; st.forEach((q, i) => k.addColorStop(i / (st.length - 1), q)); g.globalAlpha = a; g.fillStyle = k; g.fillRect(x0, y0, W, 0.006 * h); g.globalAlpha = 1; this.put(c.from, x0, y0 + 0.027 * h, 0.0155, MONO, a * 0.8); this.put(c.to, x0 + W, y0 + 0.027 * h, 0.0155, MONO, a * 0.8, { align: 'right' }); }
    }
  }
  end(t, meta = {}) {
    const { w, h } = this, x = w / 2, t0 = meta.in ?? 3.15;
    this.put(meta.title || 'shoefit', x, 0.475 * h, 0.125, LATIN, ramp(t, t0, t0 + 0.85), { align: 'center', space: 0.01 });
    this.put(meta.sub || '脚、袜、鞋，一步一步算出来', x, 0.560 * h, 0.030, SERIF, ramp(t, t0 + 0.45, t0 + 1.25) * 0.92, { align: 'center', space: 0.16 });
    this.put(meta.credit || 'three.js　WebGL2　Gait: 100STYLE, Mason et al., CC BY 4.0　Piano: Salamander Grand, Alexander Holm, CC BY 3.0', x, 0.935 * h, 0.0150, MONO, ramp(t, t0 + 0.95, t0 + 1.75) * 0.55, { align: 'center' });
  }
}
