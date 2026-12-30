/**
 * Fast seeded 2D Poisson-disc sampling (Section 6.7) in [-1, 1] x [-1, 1].
 */
export function samplePoissonDisc(
  minDist: number,
  rand: () => number,
  maxPoints = 600,
  k = 18
): Array<{ x: number; y: number }> {
  const cellSize = minDist / Math.SQRT2;
  const gridSize = Math.ceil(2 / cellSize);
  const grid = new Int32Array(gridSize * gridSize).fill(-1);
  const points: Array<{ x: number; y: number }> = [];
  const active: number[] = [];

  const insert = (x: number, y: number): boolean => {
    const gx = Math.floor((x + 1) / cellSize);
    const gy = Math.floor((y + 1) / cellSize);
    if (gx < 0 || gy < 0 || gx >= gridSize || gy >= gridSize) return false;
    const minD2 = minDist * minDist;

    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 0 || ny < 0 || nx >= gridSize || ny >= gridSize) continue;
        const idx = grid[ny * gridSize + nx];
        if (idx < 0) continue;
        const px = points[idx].x - x;
        const py = points[idx].y - y;
        if (px * px + py * py < minD2) return false;
      }
    }

    const newIdx = points.length;
    points.push({ x, y });
    active.push(newIdx);
    grid[gy * gridSize + gx] = newIdx;
    return true;
  };

  insert((rand() * 2 - 1) * 0.85, (rand() * 2 - 1) * 0.85);

  while (active.length > 0 && points.length < maxPoints) {
    const pickIdx = Math.floor(rand() * active.length);
    const base = points[active[pickIdx]];
    let found = false;

    for (let i = 0; i < k; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = minDist * (1 + rand());
      const nx = base.x + Math.cos(ang) * rad;
      const ny = base.y + Math.sin(ang) * rad;
      if (nx < -0.94 || nx > 0.94 || ny < -0.94 || ny > 0.94) continue;
      if (insert(nx, ny)) {
        found = true;
        break;
      }
    }

    if (!found) {
      active[pickIdx] = active[active.length - 1];
      active.pop();
    }
  }

  return points;
}
