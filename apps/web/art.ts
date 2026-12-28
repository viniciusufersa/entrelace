export function draw(dark: boolean) {
  const canvas = document.querySelector("canvas");
  const ctx = canvas?.getContext("2d");
  if (!ctx || !canvas) return;
  ctx.clearRect(0, 0, 1320, 1320);
  ctx.lineWidth = 2;
  const segments = [];
  for (let strand = 0; strand < 2; strand++) {
    for (let j = 0; j < 55; j++) {
      const phi = (j / 54) * Math.PI * 1.55;
      for (let i = 0; i < 240; i++) {
        const point = (t: number) => {
          const u = t * Math.PI * 2;
          const angle = u * 1.5 + strand * Math.PI;
          const radius = 380 + 146 * Math.cos(angle) + 78 * Math.cos(angle + phi);
          const z = 150 * Math.sin(angle) + 82 * Math.sin(angle + phi);
          const x = radius * Math.cos(u);
          const y = radius * Math.sin(u) * 0.77 + z * 0.63;
          return {
            x: 660 + 0.89 * x + 0.45 * y,
            y: 685 - 0.45 * x + 0.89 * y,
            z: z * 0.77 - radius * Math.sin(u) * 0.63,
          };
        };
        const a = point(i / 240),
          b = point((i + 1.05) / 240);
        segments.push({ a, b, strand });
      }
    }
  }
  for (const { a, b, strand } of segments.sort((a, b) => a.a.z - b.a.z)) {
    ctx.strokeStyle = strand ? (dark ? "#afaaff" : "#5146da") : dark ? "#70d7cd" : "#087f87";
    ctx.globalAlpha = 0.59 + a.z / 1350;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
