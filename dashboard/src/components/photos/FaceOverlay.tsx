import type { FaceBox } from "@/types";

/** Map a face box onto a square `object-cover` thumbnail (center crop). */
export function coverBox(imageWidth: number, imageHeight: number, face: FaceBox) {
  const imageAspect = imageWidth / imageHeight;
  if (imageAspect >= 1) {
    const displayedWidth = imageAspect;
    const offsetX = (displayedWidth - 1) / 2;
    return {
      left: `${(face.x * displayedWidth - offsetX) * 100}%`,
      top: `${face.y * 100}%`,
      width: `${face.w * displayedWidth * 100}%`,
      height: `${face.h * 100}%`,
    };
  }
  const displayedHeight = 1 / imageAspect;
  const offsetY = (displayedHeight - 1) / 2;
  return {
    left: `${face.x * 100}%`,
    top: `${(face.y * displayedHeight - offsetY) * 100}%`,
    width: `${face.w * 100}%`,
    height: `${face.h * displayedHeight * 100}%`,
  };
}

export function FaceOverlay({
  faces,
  imageWidth,
  imageHeight,
}: {
  faces: FaceBox[];
  imageWidth: number;
  imageHeight: number;
}) {
  if (!imageWidth || !imageHeight) return null;
  return (
    <>
      {faces.map((face) => (
        <span
          key={face.id}
          className="pointer-events-none absolute rounded-sm border border-accent/80 bg-accent/25 opacity-0 shadow-[0_0_16px_rgb(106_168_208_/_0.45)] transition-opacity duration-200 ease-out group-hover:opacity-100"
          style={coverBox(imageWidth, imageHeight, face)}
        />
      ))}
    </>
  );
}
