/** Units of the Office formats. One slide pixel is 1/96 of an inch. */
export const inches = (px: number): number => px / 96;
export const points = (px: number): number => px * 0.75;
/** English Metric Units, the integers used inside the file. */
export const emu = (px: number): number => Math.round(px * 9525);
export const hex = (color: string): string => color.slice(1).toUpperCase();
