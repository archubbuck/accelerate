import { seedMedia } from "./fixtures";

export function mediaPath(id: string, width = 1200) {
  return seedMedia.some((item) => item.id === id) ? `/fixtures/${id}.webp` : `/media/${id}?w=${width}`;
}

export function mediaSources(id: string) {
  if (seedMedia.some((item) => item.id === id)) return undefined;
  return [320, 640, 1200].map((width) => `${mediaPath(id, width)} ${width}w`).join(", ");
}
