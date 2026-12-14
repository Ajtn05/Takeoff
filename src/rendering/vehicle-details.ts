import * as THREE from 'three';

// The left half holds the boards and fictional plates, with room for a
// fluted headlight under the long route names. The wheel fills the right.
// The same print is visible from either camera and in the exported photo.
const boards = [
  'KATIPUNAN',
  'U.P. CAMPUS',
  'KATIPUNAN   •   U.P. CAMPUS',
  'U.P. CAMPUS   •   KATIPUNAN',
];
const plates = ['LLU 1207', 'KKH 5482', 'HBF 3375', 'QZA 294'];
let markings: THREE.CanvasTexture | undefined;
export function vehicleMarkings() {
  if (markings) return markings;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '900 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [...boards, ...plates].forEach((label, i) => {
    const y = i * 64;
    const width = i < 4 ? 512 : 210;
    ctx.fillStyle = i < 4 || i === 7 ? '#ffca26' : '#e5e7e0';
    ctx.fillRect(0, y, 512, 64);
    ctx.fillStyle = ctx.strokeStyle = '#182225';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, y + 4, width - 8, 56);
    ctx.fillText(label, width / 2, y + 35, width - 22);
  });
  drawLens(ctx);
  drawWheel(ctx);
  markings = new THREE.CanvasTexture(canvas);
  markings.colorSpace = THREE.SRGBColorSpace;
  markings.anisotropy = 4;
  return markings;
}

// Paint the reflector and moulded cover separately from the metal bezel.
function drawLens(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(368, 384);
  const lens = ctx.createRadialGradient(0, 0, 5, 0, 0, 128);
  for (const [r, color] of [
    [0, '#fffbe8'],
    [0.15, '#fffedf'],
    [0.27, '#8c9699'],
    [0.45, '#dee1df'],
    [0.66, '#faf9f1'],
    [0.88, '#9babb6'],
    [0.94, '#ecf8ff'],
    [1, '#263543'],
  ] as const)
    lens.addColorStop(r, color);
  ctx.fillStyle = lens;
  ctx.fillRect(-128, -128, 256, 256);
  for (let i = -120; i <= 120; i += 12) {
    ctx.fillStyle = '#172c422f';
    ctx.fillRect(i, -128, 3, 256);
    ctx.fillStyle = '#ffffff5e';
    ctx.fillRect(i + 4, -128, 3, 256);
    ctx.fillRect(-128, i, 256, 2);
  }
  ctx.restore();
}

// Only the outer rubber profile needs geometry. The rim, sidewall, rotor
// and wheel nuts rotate together in texture space about each actual axle.
function drawWheel(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(768, 256);
  const tau = Math.PI * 2;
  const disc = (r: number, color: string | CanvasGradient, x = 0) => {
    ctx.beginPath();
    ctx.arc(x, 0, r, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  };
  const alloy = ctx.createLinearGradient(-80, -165, 80, 165);
  for (const [t, c] of [
    [0, '#aebbc3'],
    [0.24, '#fafafa'],
    [0.46, '#7f8b92'],
    [0.66, '#dde1e3'],
    [1, '#899798'],
  ] as const)
    alloy.addColorStop(t, c);
  ctx.fillStyle = '#14161a';
  ctx.fillRect(-256, -256, 512, 512);
  for (const [r, c] of [
    [252, '#222427'],
    [242, '#36393c'],
    [232, '#171a1d'],
    [227, '#292b2e'],
    [194, '#1a1e22'],
    [189, '#34363a'],
    [184, '#191b1f'],
    [176, '#0d1015'],
    [167, alloy],
    [160, '#6c7477'],
    [154, '#16191e'],
    [126, '#53585b'],
    [116, '#4a4e51'],
    [111, '#62666b'],
    [107, '#464c52'],
    [86, '#181c22'],
  ] as const)
    disc(r, c);
  for (let i = 0; i < 72; i++) {
    ctx.rotate(tau / 72);
    ctx.fillStyle = '#181a1d';
    ctx.fillRect(237, -3, 19, 5);
    if (i % 12 < 7) {
      ctx.fillStyle = '#43464a';
      ctx.fillRect(202, -5, 16, 6);
      ctx.fillRect(202, 4, 16, 3);
    }
    if (i % 2) disc(3, '#282f36', 100);
  }
  for (let i = 0; i < 5; i++) {
    ctx.rotate(tau / 5);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(1, side);
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.lineTo(79, 3);
      ctx.lineTo(154, 35);
      ctx.lineTo(149, 58);
      ctx.lineTo(76, 28);
      ctx.lineTo(28, 25);
      ctx.closePath();
      ctx.strokeStyle = '#535861';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = alloy;
      ctx.fill();
      ctx.restore();
    }
  }
  disc(45, alloy);
  for (let i = 0; i < 5; i++) {
    ctx.rotate(tau / 5);
    disc(8, '#242831', 34);
    disc(5, '#c1c6cb', 34);
  }
  disc(21, '#2a333e');
  disc(11, '#afbbc2');
  ctx.restore();
}
