export const MAX_COVER_WIDTH = 360;
export const MAX_COVER_HEIGHT = 540;
export const MAX_COVER_DATA_URL_LENGTH = 250_000;
export const MAX_COVER_INPUT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_INPUT_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SAFE_DATA_URL_REGEX = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isExternalHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed.startsWith('https://')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function isValidCoverImageValue(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return false;
  }

  if (SAFE_DATA_URL_REGEX.test(trimmed)) {
    return trimmed.length <= MAX_COVER_DATA_URL_LENGTH;
  }

  return isExternalHttpsUrl(trimmed);
}

function loadImageElement(file: File): Promise<{ image: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    const cleanup = () => URL.revokeObjectURL(objectUrl);

    image.onload = () => resolve({ image, cleanup });
    image.onerror = () => {
      cleanup();
      reject(new Error('Não foi possível decodificar a imagem selecionada.'));
    };
    image.src = objectUrl;
  });
}

function computeTargetDimensions(
  sourceWidth: number,
  sourceHeight: number,
): { width: number; height: number } {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: MAX_COVER_WIDTH, height: MAX_COVER_HEIGHT };
  }

  const ratio = Math.min(MAX_COVER_WIDTH / sourceWidth, MAX_COVER_HEIGHT / sourceHeight, 1);
  return {
    width: Math.max(1, Math.round(sourceWidth * ratio)),
    height: Math.max(1, Math.round(sourceHeight * ratio)),
  };
}

function encodeCanvasToDataUrl(canvas: HTMLCanvasElement, quality: number): string {
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp;base64,')) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Valida, redimensiona (máx. 360x540px) e comprime uma imagem de capa local em Data URL leve.
 */
export async function processCoverImageFile(file: File): Promise<string> {
  if (!ALLOWED_INPUT_MIME_TYPES.has(file.type)) {
    throw new Error('Formato não suportado. Envie uma imagem JPG, PNG ou WebP.');
  }

  if (file.size === 0 || file.size > MAX_COVER_INPUT_FILE_BYTES) {
    throw new Error('A imagem deve ter no máximo 10 MB.');
  }

  const { image, cleanup } = await loadImageElement(file);
  try {
    const { width, height } = computeTargetDimensions(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Não foi possível processar a imagem neste navegador.');
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);

    const qualities = [0.82, 0.7, 0.58];
    for (const quality of qualities) {
      const dataUrl = encodeCanvasToDataUrl(canvas, quality);
      if (isValidCoverImageValue(dataUrl)) {
        return dataUrl;
      }
    }

    throw new Error('A imagem continuou muito grande após compressão. Tente outra foto.');
  } finally {
    cleanup();
  }
}
