/**
 * Reads picked images into downscaled JPEG data URLs (max 640px) so they survive reloads in
 * localStorage. With the backend these become uploads to object storage.
 */
export function readImages(files: FileList | null, max: number): Promise<string[]> {
  if (!files) return Promise.resolve([]);
  const imgs = [...files].filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, max));
  return Promise.all(
    imgs.map(
      (f) =>
        new Promise<string>((resolve) => {
          const img = new Image();
          const url = URL.createObjectURL(f);
          img.onload = () => {
            const s = Math.min(1, 640 / Math.max(img.width, img.height));
            const c = document.createElement("canvas");
            c.width = Math.round(img.width * s);
            c.height = Math.round(img.height * s);
            c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
            URL.revokeObjectURL(url);
            resolve(c.toDataURL("image/jpeg", 0.72));
          };
          img.onerror = () => {
            URL.revokeObjectURL(url);
            resolve("");
          };
          img.src = url;
        }),
    ),
  ).then((r) => r.filter(Boolean));
}

/** Callback form used by the screens. */
export function readFiles(files: FileList | null, max: number, cb: (urls: string[]) => void) {
  void readImages(files, max).then(cb);
}
