import type { Editor } from '../editor';

/** Longest side, in pixels, that an attached picture is stored at. Keeps maps small. */
const MAX_PIXELS = 1000;
/** Width a new picture is shown at in its box, in map units. */
const SHOW_W = 200;

export interface PickedImage { src: string; w: number; h: number }

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('This file is not a picture we can open.'));
    img.src = src;
  });
}

/**
 * Turn a picture file into a data URL small enough to keep inside the map: large photos
 * are scaled down and saved as JPEG; small PNG, GIF and SVG files are kept as they are.
 */
export async function imageFromFile(file: Blob): Promise<PickedImage> {
  const original = await readAsDataUrl(file);
  const img = await load(original);
  const nw = img.naturalWidth || 300, nh = img.naturalHeight || 200;
  let src = original;
  const keep = /^image\/(png|gif|svg\+xml)$/.test(file.type) && file.size < 400_000;
  if (!keep) {
    const k = Math.min(1, MAX_PIXELS / Math.max(nw, nh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(nw * k));
    canvas.height = Math.max(1, Math.round(nh * k));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      src = canvas.toDataURL('image/jpeg', 0.85);
    }
  }
  const w = Math.min(SHOW_W, nw);
  return { src, w, h: Math.round((nh * w) / nw) };
}

/** Open the system file picker for one picture. Resolves null when cancelled. */
export function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    input.onchange = () => { resolve(input.files?.[0] ?? null); input.remove(); };
    input.oncancel = () => { resolve(null); input.remove(); };
    document.body.appendChild(input);
    input.click();
  });
}

/** Let the person pick a picture and attach it to a box. */
export async function attachPicture(editor: Editor, id: string): Promise<void> {
  const file = await pickImageFile();
  if (!file) return;
  try {
    editor.setImage(id, await imageFromFile(file));
  } catch (err) {
    editor.flash(err instanceof Error ? err.message : 'Could not open that picture.', 'error');
  }
}
