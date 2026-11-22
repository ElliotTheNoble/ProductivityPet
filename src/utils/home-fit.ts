// Home scales the pet group (the pet, the need bars and Feed / Play / Rest) down when it is taller than the room it has, so nothing is cut off. On a large desktop window the group is also
// magnified by CSS `zoom` (see LARGE_ZOOM.home in @/hooks/use-landscape-layout.ts), but the height Home measures for it is its layout height, WITHOUT that zoom; so the group has to be
// compared with the room at its zoomed height, or on a window that is wide but not very tall (1440 x 900, 1536 x 730) the care buttons end up below the bottom edge.
// `zoom` is 1 for every window that is not magnified. The result is never below 0.45 (the smallest the group is shrunk to) and is 1 when the group already fits.
export const MIN_PET_FIT_SCALE = 0.45;

export function petFitScaleFor(roomHeight: number, groupLayoutHeight: number, zoom = 1): number {
  const shown = groupLayoutHeight * (zoom > 0 ? zoom : 1);
  if (!(roomHeight > 0) || !(shown > roomHeight)) return 1;
  return Math.max(MIN_PET_FIT_SCALE, roomHeight / shown);
}
