import type { JimpInstance } from 'jimp';

type ImageFilter = (image: JimpInstance) => void;

export const imageFilters = {
  blur: image => image.blur(3),
  grayscale: image => image.greyscale(),
  invert: image => image.invert(),
  contrast: image => image.contrast(0.4),
  sepia: image => image.sepia(),
  // Jimp v1+ multiplies channels: 0.4 matches the old `brightness(-0.6)`
  brightness: image => image.brightness(0.4),
  turn: image => image.flip({ horizontal: true, vertical: false })
} satisfies Record<string, ImageFilter>;

export type ImageFilterName = keyof typeof imageFilters;

export function isImageFilterName(name: unknown): name is ImageFilterName {
  return typeof name === 'string' && Object.hasOwn(imageFilters, name);
}
