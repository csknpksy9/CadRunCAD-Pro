// The part of the Canvas 2D interface our renderers use, written as vector PDF operators through jsPDF (units: mm).
import { FONT, FONTS } from "./font";

const PT = 72 / 25.4;
export class PdfContext {
  constructor(pdf) {
    this.pdf = pdf; this.stack = []; this.path = []; this.m = [1, 0, 0, 1, 0, 0];
    Object.assign(this, { strokeStyle: "#000000", fillStyle: "#000000", lineWidth: 0.25, lineCap: "butt", dash: [], font: `3px ${FONT}`, textAlign: "left", alpha: 1 });
  }
  save() { const { m, strokeStyle, fillStyle, lineWidth, lineCap, dash, font, textAlign, alpha } = this; this.stack.push({ m, strokeStyle, fillStyle, lineWidth, lineCap, dash, font, textAlign, alpha }); this.pdf.saveGraphicsState(); }
  restore() { Object.assign(this, this.stack.pop()); this.pdf.restoreGraphicsState(); }
  mul(n) { const m = this.m; this.m = [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]; }
  translate(x, y) { this.mul([1, 0, 0, 1, x, y]); }
  rotate(a) { this.mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }
  transform(...n) { this.mul(n); }
  set globalAlpha(a) { this.alpha *= a; this.pdf.setGState(new this.pdf.GState({ opacity: this.alpha, "stroke-opacity": this.alpha })); }
  // Places a picture whose pixel space is mapped to the page by the current transformation
  drawImage(img) {
    const { pdf } = this, h = pdf.internal.pageSize.getHeight() * PT, W = img.naturalWidth, H = img.naturalHeight, o = this.pt(0, H), r = this.pt(W, H), u = this.pt(0, 0), n = (v) => v.toFixed(6);
    // unit square (PDF image space, y up) -> page
    pdf.saveGraphicsState();
    pdf.internal.write([(r[0] - o[0]) * PT, -(r[1] - o[1]) * PT, (u[0] - o[0]) * PT, -(u[1] - o[1]) * PT, o[0] * PT, h - o[1] * PT].map(n).join(" "), "cm");
    pdf.addImage(img, /^data:image\/jpe?g/.test(img.src) ? "JPEG" : "PNG", 0, h / PT - 1 / PT, 1 / PT, 1 / PT, undefined, "FAST");
    pdf.restoreGraphicsState();
  }
  pt(x, y) { const m = this.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  setLineDash(d) { this.dash = d; }
  beginPath() { this.path = []; }
  moveTo(x, y) { this.path.push(["moveTo", ...this.pt(x, y)]); }
  lineTo(x, y) { this.path.push([this.path.length ? "lineTo" : "moveTo", ...this.pt(x, y)]); }
  closePath() { if (this.path.length) this.path.push(["close"]); }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  arc(x, y, r, a0, a1, ccw = false) {
    const T = Math.PI * 2;
    let s = a1 - a0;
    if (Math.abs(s) >= T - 1e-9) s = ccw ? -T : T;
    else if (ccw) s = -((((-s) % T) + T) % T);
    else s = ((s % T) + T) % T;
    const n = Math.max(1, Math.ceil(Math.abs(s) / (Math.PI / 4) - 1e-9)), d = s / n, k = (4 / 3) * Math.tan(d / 4) * r;
    const P = (a) => [x + r * Math.cos(a), y + r * Math.sin(a)];
    this.lineTo(...P(a0));
    for (let i = 0; i < n; i++) {
      const u = a0 + i * d, v = u + d, p = P(u), q = P(v);
      this.path.push(["curveTo", ...this.pt(p[0] - k * Math.sin(u), p[1] + k * Math.cos(u)), ...this.pt(q[0] + k * Math.sin(v), q[1] - k * Math.cos(v)), ...this.pt(...q)]);
    }
  }
  emit() { for (const [op, ...a] of this.path) this.pdf[op](...a); }
  stroke() {
    if (!this.path.length) return;
    this.pdf.setDrawColor(this.strokeStyle); this.pdf.setLineWidth(this.lineWidth); this.pdf.setLineCap(this.lineCap); this.pdf.setLineJoin("round"); this.pdf.setLineDashPattern(this.dash, 0);
    this.emit(); this.pdf.stroke();
  }
  fill(rule) {
    if (!this.path.length) return;
    this.pdf.setFillColor(this.fillStyle); this.emit(); rule === "evenodd" ? this.pdf.fillEvenOdd() : this.pdf.fill();
  }
  clip(rule) { this.emit(); this.pdf.clip(rule); this.pdf.discardPath(); }
  strokeRect(...a) { const p = this.path; this.beginPath(); this.rect(...a); this.stroke(); this.path = p; }
  fillRect(...a) { const p = this.path; this.beginPath(); this.rect(...a); this.fill(); this.path = p; }
  fillText(s, x, y) {
    const { pdf, m } = this;
    const font = Object.keys(FONTS).find((f) => this.font.includes(`"${f}"`)) || FONT, size = parseFloat(this.font);
    pdf.setFont(font, "normal"); pdf.setFontSize(size * PT); pdf.setTextColor(this.fillStyle);
    const w = pdf.getTextWidth(s), dx = { center: -w / 2, right: -w }[this.textAlign] || 0, k = Math.hypot(m[0], m[1]), a = Math.atan2(m[1], m[0]);
    const plain = Math.abs(m[2] + m[1]) < 1e-9 && Math.abs(m[3] - m[0]) < 1e-9 && Math.abs(k - 1) < 1e-9;
    let [X, Y] = this.pt(x + dx, y), angle = (-a * 180) / Math.PI;
    if (!plain) { // jsPDF measures the place of the text in the slanted or narrowed system of the matrix itself
      const M = [m[0], -m[1], -m[2], m[3]], D = M[0] * M[3] - M[1] * M[2], H = pdf.internal.pageSize.getHeight(), up = H - Y;
      angle = pdf.Matrix(...M, 0, 0);
      [X, Y] = [(X * M[3] - up * M[2]) / D, H - (up * M[0] - X * M[1]) / D];
    }
    pdf.text(s, X, Y, { angle });
  }
}
