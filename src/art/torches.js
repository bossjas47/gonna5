// Where torch posts stand around each building, in tile coordinates (fractions place them inside the free
// ring of tiles every building keeps, so they never block a street). Shared by the game and the preview.
export function torchSpots(type, x, y) {
  const key = type.replace(/\d+$/, '');
  if (key === 'hall') return [[x + 1.2, y + 0.3], [x + 0.3, y + 1.2]];
  if (key === 'house') return (x + y) % 2 ? [[x + 1.15, y + 0.6]] : [[x + 0.6, y + 1.15]];
  if (key === 'market') return [[x + 1.15, y + 1.15]];
  if (key === 'storehouse') return [[x + 0.55, y + 1.2]]; // by the doors
  return [];
}
