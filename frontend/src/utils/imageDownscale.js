/**
 * Shrinks a large photo before upload.
 *
 * The backend caps uploads at 5 MB (`FileStorageService.MAX_BYTES`) and a phone photo of an ID card is
 * routinely 4-8 MB, so without this a good share of resident uploads would fail on a flat
 * "larger than the 5 MB limit" error with nothing the resident can do about it.
 *
 * PDFs and already-small images are returned untouched. Anything that goes wrong - an unreadable file,
 * a browser without canvas - also returns the original, so the upload still happens and the server
 * remains the thing that decides what is acceptable.
 */
const MAX_EDGE = 1600;
const SKIP_UNDER_BYTES = 4 * 1024 * 1024;
const QUALITY = 0.8;

export default function downscaleImage(file) {
  if (!file || !file.type?.startsWith('image/') || file.size <= SKIP_UNDER_BYTES) {
    return Promise.resolve(file);
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    const done = (result) => {
      URL.revokeObjectURL(url);
      resolve(result || file);
    };

    img.onerror = () => done(null);
    img.onload = () => {
      try {
        const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
        if (scale === 1) {
          done(null);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          done(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          // Only take the smaller of the two; re-encoding can occasionally grow a file.
          if (!blob || blob.size >= file.size) {
            done(null);
            return;
          }
          const name = file.name.replace(/\.(png|webp|jpeg|jpg)$/i, '') + '.jpg';
          done(new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() }));
        }, 'image/jpeg', QUALITY);
      } catch {
        done(null);
      }
    };
    img.src = url;
  });
}
