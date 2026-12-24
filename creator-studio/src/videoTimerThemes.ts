export const VIDEO_TIMER_THEMES = [
  { id: "classic", name: "Classic Countdown", subtitle: "Amber precision dial", color: "#ffb640" },
  { id: "stargate", name: "Stargate Portal", subtitle: "Nine-lock activation portal", color: "#5be8ff" },
  { id: "alien", name: "Alien Transmission", subtitle: "Encrypted deep-space signal", color: "#73ffbd" },
  { id: "haunted", name: "Haunted Clock", subtitle: "Midnight spectral timepiece", color: "#edcaa0" },
  { id: "spirit", name: "Spirit Manifestation", subtitle: "Ethereal apparition field", color: "#c8a8ff" },
  { id: "evp", name: "EVP Signal", subtitle: "Spectral audio analysis", color: "#58f3f4" },
  { id: "itc", name: "ITC Communication", subtitle: "Electronic communication console", color: "#72efcf" },
  { id: "vortex", name: "Paranormal Energy Vortex", subtitle: "Interdimensional energy field", color: "#aa85ff" },
  { id: "ghost", name: "Ghostly Countdown", subtitle: "The haunted veil", color: "#b9f3e6" }
] as const;

export type VideoTimerTheme = (typeof VIDEO_TIMER_THEMES)[number]["id"];

export const VIDEO_TIMER_DURATIONS = [10, 20, 30, 60] as const;

export function isVideoTimerTheme(value: unknown): value is VideoTimerTheme {
  return VIDEO_TIMER_THEMES.some((theme) => theme.id === value);
}

const TAU = Math.PI * 2;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function rgba(hex: string, alpha: number) {
  const value = hex.replace("#", "");
  return `rgba(${parseInt(value.slice(0, 2), 16)},${parseInt(value.slice(2, 4), 16)},${parseInt(value.slice(4, 6), 16)},${alpha})`;
}

function random(seed: number, salt = 0) {
  const value = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function line(context: CanvasRenderingContext2D, x: number, y: number, x2: number, y2: number, color: string, width = 1) {
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(x2, y2);
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, width = 2, start = 0, end = TAU) {
  context.beginPath();
  context.arc(x, y, Math.max(0.01, radius), start, end);
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

function disk(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  context.beginPath();
  context.arc(x, y, Math.max(0.01, radius), 0, TAU);
  context.fillStyle = color;
  context.fill();
}

function glow(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, alpha = 0.4) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, rgba(color, alpha));
  gradient.addColorStop(0.38, rgba(color, alpha * 0.34));
  gradient.addColorStop(1, rgba(color, 0));
  context.fillStyle = gradient;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function label(context: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color = "#e8f5ff", align: CanvasTextAlign = "center", weight = 600) {
  context.fillStyle = color;
  context.font = `${weight} ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  context.textAlign = align;
  context.textBaseline = "middle";
  context.fillText(value, x, y);
}

function background(context: CanvasRenderingContext2D, width: number, height: number, first: string, second: string) {
  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, first);
  gradient.addColorStop(0.5, second);
  gradient.addColorStop(1, first);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
}

function grid(context: CanvasRenderingContext2D, width: number, height: number, color: string, step: number, alpha: number) {
  context.strokeStyle = rgba(color, alpha);
  context.lineWidth = 1;
  context.beginPath();
  for (let x = 0; x < width; x += step) { context.moveTo(x, 0); context.lineTo(x, height); }
  for (let y = 0; y < height; y += step) { context.moveTo(0, y); context.lineTo(width, y); }
  context.stroke();
}

function stars(context: CanvasRenderingContext2D, width: number, height: number, time: number, color: string, count = 130) {
  for (let index = 0; index < count; index += 1) {
    const x = random(index, 1) * width;
    const y = random(index, 2) * height;
    const flicker = 0.22 + 0.65 * (0.5 + 0.5 * Math.sin(time * 1.5 + index * 4.2));
    disk(context, x, y, index % 13 === 0 ? 1.8 : 0.7, rgba(color, flicker));
  }
}

function dust(context: CanvasRenderingContext2D, width: number, height: number, time: number, color: string, count: number, speed: number) {
  for (let index = 0; index < count; index += 1) {
    const x = (random(index, 6) * width + Math.sin(time * 0.12 + index) * 12 + width) % width;
    const y = (random(index, 7) * height - time * speed * (0.4 + random(index, 8)) + height * 10) % height;
    disk(context, x, y, 1.2 + random(index, 3) * 2, rgba(color, 0.08 + random(index, 9) * 0.33));
  }
}

function arcTick(context: CanvasRenderingContext2D, cx: number, cy: number, radius: number, angle: number, color: string, width = 2, length = 10) {
  line(context, cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius, cx + Math.cos(angle) * (radius + length), cy + Math.sin(angle) * (radius + length), color, width);
}

function vignette(context: CanvasRenderingContext2D, width: number, height: number) {
  const gradient = context.createRadialGradient(width / 2, height / 2, height * 0.16, width / 2, height / 2, width * 0.78);
  gradient.addColorStop(0, "#00000000");
  gradient.addColorStop(1, "#000000b8");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
}

function scanlines(context: CanvasRenderingContext2D, width: number, height: number) {
  context.fillStyle = "#00000022";
  for (let y = 0; y < height; y += 4) context.fillRect(0, y, width, 1);
}

function edge(context: CanvasRenderingContext2D, width: number, height: number, color: string) {
  const margin = 24;
  context.strokeStyle = rgba(color, 0.5);
  context.lineWidth = 2;
  for (const [x, y, sx, sy] of [[margin, margin, 1, 1], [width - margin, margin, -1, 1], [margin, height - margin, 1, -1], [width - margin, height - margin, -1, -1]]) {
    context.beginPath();
    context.moveTo(x + sx * 20, y);
    context.lineTo(x, y);
    context.lineTo(x, y + sy * 20);
    context.stroke();
  }
}

function drawClassic(context: CanvasRenderingContext2D, width: number, height: number, progress: number, cx: number, cy: number, radius: number) {
  background(context, width, height, "#030303", "#100b05");
  glow(context, cx, cy, radius * 1.6, "#ffae31", 0.19);
  circle(context, cx, cy, radius * 1.16, "#3e2a13", 5);
  circle(context, cx, cy, radius * 1.05, "#efaa34", 5);
  circle(context, cx, cy, radius * 0.92, "#8d5b1c", 2);
  for (let index = 0; index < 96; index += 1) {
    const angle = TAU * index / 96 - Math.PI / 2;
    arcTick(context, cx, cy, radius * 0.98, angle, index / 96 < 1 - progress ? "#ffbc49" : "#443019", index % 8 === 0 ? 3 : 1.7, index % 8 === 0 ? 19 : 10);
  }
  circle(context, cx, cy, radius * 1.12, "#ffd079", 7, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - progress));
  circle(context, cx, cy, radius * 0.72, "#332516", 1);
  for (let index = 0; index < 12; index += 1) {
    const angle = index * TAU / 12 - Math.PI / 2;
    disk(context, cx + Math.cos(angle) * radius * 0.76, cy + Math.sin(angle) * radius * 0.76, 2, "#b07b34");
  }
  label(context, "PRECISION COUNTDOWN", cx, cy - radius * 0.53, 15, "#f8c779");
  label(context, "TPI  //  TIMER 01", cx, cy + radius * 0.56, 12, "#d99b4e");
}

function drawPortal(context: CanvasRenderingContext2D, width: number, height: number, time: number, progress: number, cx: number, cy: number, radius: number) {
  background(context, width, height, "#010711", "#09233b"); stars(context, width, height, time, "#d5f8ff"); glow(context, cx, cy, radius * 1.6, "#2ab9ff", 0.38);
  for (let ring = 0; ring < 4; ring += 1) { const current = radius * (1.19 - ring * 0.10); circle(context, cx, cy, current, ring === 1 ? "#78d9e8" : "#496b7c", ring === 1 ? 14 : 6); circle(context, cx, cy, current, "#b2f8ff", 1); for (let index = 0; index < 36; index += 1) { const angle = index * TAU / 36 + time * (ring % 2 ? -0.13 : 0.10); arcTick(context, cx, cy, current - 4, angle, index / 36 < progress ? "#1c3b4b" : "#a8f6ff", index % 3 === 0 ? 4 : 2, index % 3 === 0 ? 17 : 9); } }
  for (let index = 0; index < 9; index += 1) { const angle = index * TAU / 9 - Math.PI / 2; const current = radius * 1.18; context.save(); context.translate(cx + Math.cos(angle) * current, cy + Math.sin(angle) * current); context.rotate(angle + Math.PI / 2); context.fillStyle = index / 9 < progress ? "#233f4e" : "#c2faff"; context.fillRect(-9, -6, 18, 12); context.restore(); }
  label(context, `GATE ARRAY // ${String(Math.min(9, Math.floor(progress * 9) + 1)).padStart(2, "0")}/09`, width * 0.12, height * 0.17, 15, "#b0f1ff", "left"); label(context, `EVENT HORIZON: ${(progress * 100) | 0}%`, width * 0.88, height * 0.83, 14, "#87c8e8", "right");
}

function drawAlien(context: CanvasRenderingContext2D, width: number, height: number, time: number, cx: number, cy: number, radius: number) {
  background(context, width, height, "#010e0b", "#06271c"); grid(context, width, height, "#2ef5a5", 34, 0.085); stars(context, width, height, time, "#8affd2", 95);
  for (let index = 0; index < 70; index += 1) label(context, String.fromCharCode(0x16a0 + index % 45), random(index, 21) * width, (random(index, 22) * height + time * (index % 3 + 1) * 4) % height, 12, rgba("#76ffb3", 0.11 + random(index, 3) * 0.17));
  const scanY = (time * 78) % height; context.fillStyle = rgba("#8dffcc", 0.06); context.fillRect(0, scanY - 18, width, 36); line(context, 0, scanY, width, scanY, "#4ef8b588", 2); glow(context, cx, cy, radius * 1.3, "#22e69b", 0.2); circle(context, cx, cy, radius * 0.95, "#3ed49b", 2); circle(context, cx, cy, radius * 0.8, "#227858", 1);
  for (let index = 0; index < 36; index += 1) arcTick(context, cx, cy, radius * 0.83, index * TAU / 36 + time * 0.3, "#6affbc", 1.5, 8);
  label(context, "UNIDENTIFIED TRANSMISSION", cx, height * 0.15, 20, "#8affc9"); label(context, `SIGNAL SOURCE: UNKNOWN  •  ${String(Math.floor(time * 7) % 999).padStart(3, "0")}`, cx, height * 0.87, 13, "#6ddda7"); scanlines(context, width, height);
}

function drawHaunted(context: CanvasRenderingContext2D, width: number, height: number, time: number, cx: number, cy: number, radius: number) {
  background(context, width, height, "#100e14", "#2a1b22"); glow(context, cx, cy, radius * 1.6, "#bb8959", 0.17); dust(context, width, height, time, "#f4e6cf", 90, 7); context.save(); context.translate(cx, cy); context.rotate(Math.sin(time * 0.17) * 0.008); disk(context, 0, 0, radius * 1.24, "#1b1617"); circle(context, 0, 0, radius * 1.22, "#6f5038", 16); circle(context, 0, 0, radius * 1.11, "#c7a47c", 3); circle(context, 0, 0, radius * 1.01, "#4b3930", 2); for (let index = 0; index < 60; index += 1) arcTick(context, 0, 0, radius * 0.94, index * TAU / 60 - Math.PI / 2, "#bda487", index % 5 === 0 ? 3 : 1, index % 5 === 0 ? 13 : 6); context.restore(); label(context, "MIDNIGHT APPROACHES", cx, height * 0.12, 17, "#e4c4a7"); label(context, "THE HOUR BETWEEN WORLDS", cx, height * 0.9, 13, "#b39c91");
}

function drawSpirit(context: CanvasRenderingContext2D, width: number, height: number, time: number, progress: number, cx: number, cy: number, radius: number) {
  background(context, width, height, "#080718", "#201536"); stars(context, width, height, time, "#e3cfff"); dust(context, width, height, time, "#d6b7ff", 85, 11); glow(context, cx, cy, radius * 1.15, "#bb84ff", 0.34); context.save(); context.translate(cx, cy); context.globalCompositeOperation = "screen"; for (let strand = 0; strand < 7; strand += 1) { context.beginPath(); for (let index = 0; index <= 90; index += 1) { const q = index / 90; const angle = q * TAU * 2.2 + time * (strand % 2 ? -0.27 : 0.32) + strand * TAU / 7; const current = radius * (0.1 + 0.9 * q); const x = Math.cos(angle) * current; const y = Math.sin(angle) * current * 0.75; if (!index) context.moveTo(x, y); else context.lineTo(x, y); } context.strokeStyle = rgba(strand % 2 ? "#c9a4ff" : "#91d6ff", 0.15 + 0.12 * Math.sin(time + strand)); context.lineWidth = 7 - strand * 0.7; context.stroke(); } context.restore(); const bob = Math.sin(time * 0.9) * 8; glow(context, cx, cy + bob, radius * 0.55, "#c2a2ff", 0.4); context.fillStyle = rgba("#d7c4ff", 0.08 + 0.09 * progress); context.beginPath(); context.ellipse(cx, cy + radius * 0.16 + bob, radius * 0.36, radius * 0.62, 0, 0, TAU); context.fill(); context.beginPath(); context.arc(cx, cy - radius * 0.37 + bob, radius * 0.22, 0, TAU); context.fill(); label(context, "SPECTRAL COALESCENCE", cx, height * 0.14, 18, "#d9c2ff"); label(context, `MANIFESTATION PHASE ${String(Math.min(5, Math.floor(progress * 5) + 1)).padStart(2, "0")}`, cx, height * 0.88, 13, "#b6a1e3");
}

function drawEvp(context: CanvasRenderingContext2D, width: number, height: number, time: number, cx: number, cy: number) {
  background(context, width, height, "#031019", "#082c37"); grid(context, width, height, "#41d7df", 34, 0.13); glow(context, cx, cy, width * 0.28, "#0b9ca8", 0.13); label(context, "EVP // AUDIO MONITOR", width * 0.085, height * 0.15, 19, "#84eff3", "left"); label(context, "REC ●", width * 0.92, height * 0.15, 17, Math.sin(time * 5) > 0 ? "#ff7b87" : "#853c4a", "right"); line(context, width * 0.07, height * 0.5, width * 0.93, height * 0.5, "#6fc9d777", 1); context.save(); context.beginPath(); context.rect(width * 0.07, height * 0.26, width * 0.86, height * 0.48); context.clip(); for (let layer = 0; layer < 3; layer += 1) { context.beginPath(); for (let index = 0; index <= 650; index += 1) { const x = width * 0.07 + index / 650 * width * 0.86; const envelope = Math.pow(Math.sin(Math.PI * index / 650), 0.8); const wave = (Math.sin(index * 0.13 + time * (4 + layer)) + Math.sin(index * 0.32 - time * 7) * 0.36 + Math.sin(index * 0.045 + time * 2) * 0.55) * envelope * (24 + layer * 12); const y = height * 0.5 + wave; if (!index) context.moveTo(x, y); else context.lineTo(x, y); } context.strokeStyle = rgba(layer === 0 ? "#a5ffff" : "#2bcbd6", layer === 0 ? 0.9 : 0.26); context.lineWidth = layer === 0 ? 3 : 1.5; context.stroke(); } context.restore(); label(context, "SPECTRAL DENSITY  48.2 kHz", width * 0.08, height * 0.91, 13, "#8fc7cf", "left"); label(context, "SIMULATED SIGNAL", width * 0.92, height * 0.91, 13, "#8fc7cf", "right"); scanlines(context, width, height);
}

function drawItc(context: CanvasRenderingContext2D, width: number, height: number, time: number, cx: number, cy: number, radius: number) {
  background(context, width, height, "#041013", "#10272b"); grid(context, width, height, "#67efca", 38, 0.1); edge(context, width, height, "#67efca"); const x = width * 0.27; const y = height * 0.51; const current = Math.min(height * 0.27, width * 0.18); glow(context, x, y, current * 1.6, "#2ad4ba", 0.16); circle(context, x, y, current, "#75d7c6", 3); circle(context, x, y, current * 0.78, "#398d86", 2); circle(context, x, y, current * 0.56, "#68b3a9", 1); for (let index = 0; index < 48; index += 1) arcTick(context, x, y, current * 0.8, index * TAU / 48 + time * 0.45, "#7be6c8", index % 4 === 0 ? 2.5 : 1, 8); line(context, x, y, x + Math.cos(time * 0.8) * current * 0.74, y + Math.sin(time * 0.8) * current * 0.74, "#baffea", 2); label(context, "ITC // EXPERIMENTAL CONSOLE", width * 0.53, height * 0.15, 18, "#a2ffe3"); label(context, `${(88 + (time * 3) % 21).toFixed(2)} MHz`, width * 0.54, height * 0.77, 28, "#baffea", "left"); label(context, "SOURCE: UNVERIFIED", width * 0.54, height * 0.86, 13, "#82b8ad", "left"); scanlines(context, width, height);
}

function drawVortex(context: CanvasRenderingContext2D, width: number, height: number, time: number, progress: number, cx: number, cy: number, radius: number) {
  background(context, width, height, "#08041b", "#241247"); stars(context, width, height, time, "#d3baff", 110); glow(context, cx, cy, radius * 1.8, "#7c4aff", 0.34); context.save(); context.translate(cx, cy); context.rotate(time * 0.06); for (let layer = 0; layer < 12; layer += 1) { context.beginPath(); for (let index = 0; index <= 150; index += 1) { const q = index / 150; const angle = q * TAU * (2.4 + progress * 0.7) + time * (layer % 2 ? -0.65 : 0.73) + layer * TAU / 12; const current = radius * (0.08 + q * 0.99); const x = Math.cos(angle) * current; const y = Math.sin(angle) * current * 0.7; if (!index) context.moveTo(x, y); else context.lineTo(x, y); } context.strokeStyle = rgba(layer % 2 ? "#b883ff" : "#66baff", 0.18 + 0.19 * progress); context.lineWidth = 2 + layer % 3; context.stroke(); } context.restore(); for (let index = 0; index < 100; index += 1) { const angle = index * 2.4 + time * (0.15 + random(index, 1) * 0.25); const current = radius * (0.15 + random(index, 2) * 1.4); disk(context, cx + Math.cos(angle) * current, cy + Math.sin(angle) * current * 0.7, 1 + random(index, 3) * 2, rgba("#e4c9ff", 0.2 + 0.5 * random(index, 4))); } label(context, "DIMENSIONAL INSTABILITY", cx, height * 0.15, 18, "#d6b7ff"); label(context, `ENERGY LEVEL  ${String(Math.floor(30 + progress * 70)).padStart(3, "0")}%`, cx, height * 0.88, 14, "#ba9bde");
}

function drawGhost(context: CanvasRenderingContext2D, width: number, height: number, time: number, cx: number, cy: number, radius: number) {
  background(context, width, height, "#071016", "#182a31"); dust(context, width, height, time, "#c8ffef", 100, 5); context.save(); context.globalCompositeOperation = "screen"; for (let index = 0; index < 5; index += 1) { const x = cx + (index - 2) * radius * 0.42 + Math.sin(time * 0.28 + index * 1.9) * radius * 0.2; const y = cy + Math.cos(time * 0.4 + index) * radius * 0.22; const current = radius * (0.28 + random(index, 4) * 0.17); glow(context, x, y, current * 1.5, "#b9f3e6", 0.11); context.fillStyle = rgba("#d4fff1", 0.035 + 0.02 * Math.sin(time + index)); context.beginPath(); context.ellipse(x, y, current * 0.55, current * 0.95, Math.sin(time * 0.15 + index) * 0.15, 0, TAU); context.fill(); disk(context, x - current * 0.16, y - current * 0.17, current * 0.065, "#05131a"); disk(context, x + current * 0.16, y - current * 0.17, current * 0.065, "#05131a"); } context.restore(); label(context, "BEYOND THE VEIL", cx, height * 0.14, 19, "#d0f6ec"); label(context, "THE UNKNOWN IS WAITING", cx, height * 0.88, 14, "#9bc5bd");
}

export function drawVideoTimerTheme(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: VideoTimerTheme,
  durationSeconds: number,
  endsAt: number,
  dialScale = 1,
  now = Date.now()
) {
  const remaining = Math.max(0, (endsAt - now) / 1000);
  const progress = durationSeconds > 0 ? clamp(1 - remaining / durationSeconds, 0, 1) : 1;
  const fadeStart = 1.6;
  if (remaining <= 0 && now - endsAt > fadeStart * 1000) return;
  const fadeAlpha = remaining <= 0 ? Math.max(0, 1 - (now - endsAt) / (fadeStart * 1000)) : 1;
  const time = now / 1000;
  const cx = width / 2;
  const cy = height * 0.51;
  const radius = Math.min(width * 0.27, height * 0.34) * dialScale;
  const themeIndex = VIDEO_TIMER_THEMES.findIndex((entry) => entry.id === theme);
  context.save();
  context.globalAlpha = fadeAlpha;
  if (themeIndex === 0) drawClassic(context, width, height, progress, cx, cy, radius);
  else if (theme === "stargate") drawPortal(context, width, height, time, progress, cx, cy, radius);
  else if (theme === "alien") drawAlien(context, width, height, time, cx, cy, radius);
  else if (theme === "haunted") drawHaunted(context, width, height, time, cx, cy, radius);
  else if (theme === "spirit") drawSpirit(context, width, height, time, progress, cx, cy, radius);
  else if (theme === "evp") drawEvp(context, width, height, time, cx, cy);
  else if (theme === "itc") drawItc(context, width, height, time, cx, cy, radius);
  else if (theme === "vortex") drawVortex(context, width, height, time, progress, cx, cy, radius);
  else drawGhost(context, width, height, time, cx, cy, radius);
  const color = VIDEO_TIMER_THEMES[themeIndex < 0 ? 0 : themeIndex].color;
  vignette(context, width, height);
  glow(context, cx, cy, radius * 0.72, "#000000", 0.9);
  disk(context, cx, cy, radius * 0.44, rgba("#02060b", 0.55));
  context.shadowColor = color;
  context.shadowBlur = themeIndex === 0 ? 14 : 26;
  label(context, String(Math.ceil(remaining)).padStart(2, "0"), cx, cy, Math.min(height * 0.245, width * 0.18), "#f8fcff", "center", 750);
  context.shadowBlur = 0;
  label(context, "SECONDS", cx, cy + radius * 0.35, Math.max(12, Math.min(18, width * 0.019)), rgba(color, 0.8));
  context.fillStyle = rgba("#ffffff", 0.12); context.fillRect(width * 0.23, height * 0.94, width * 0.54, 3);
  context.fillStyle = color; context.fillRect(width * 0.23, height * 0.94, width * 0.54 * (1 - progress), 3);
  if (remaining <= 0) { glow(context, cx, cy, radius * 1.7, color, 0.5 * fadeAlpha); circle(context, cx, cy, radius * (0.8 + (now - endsAt) / 1000 * 1.0), rgba(color, fadeAlpha * 0.85), 8 * fadeAlpha + 1); label(context, "COUNTDOWN COMPLETE", cx, height * 0.81, Math.max(17, Math.min(width * 0.028, 27)), rgba(color, 0.9 * fadeAlpha)); }
  context.restore();
}
