export type FileExportOutcome = 'shared' | 'downloaded' | 'copied';

function isTouchMobileEnvironment(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/**
 * Exporta um arquivo de texto (.md ou .json).
 * Em dispositivos móveis (Android/iOS), tenta usar a folha de compartilhamento nativa
 * (Web Share API com arquivo) para funcionar perfeitamente dentro de WebViews e PWAs,
 * com fallback para download via Blob e área de transferência.
 */
export async function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): Promise<FileExportOutcome> {
  if (
    isTouchMobileEnvironment() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File === 'function'
  ) {
    try {
      const file = new File([content], filename, { type: `${mimeType};charset=utf-8` });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: filename,
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared';
      }
      // Continua para o fallback de download / cópia
    }
  }

  try {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
    return 'downloaded';
  } catch {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(content);
      return 'copied';
    }
    throw new Error('Não foi possível exportar o arquivo neste dispositivo.');
  }
}
