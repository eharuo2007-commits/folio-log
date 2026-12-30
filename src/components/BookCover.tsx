import { useState } from 'react';
import { isValidCoverImageValue } from '../services/coverImageService';
import styles from './BookCover.module.css';

export interface BookCoverProps {
  src?: string;
  title: string;
  variant?: 'shelf' | 'preview';
}

function getInitials(title: string): string {
  const words = title
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) {
    return 'FL';
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
}

export function BookCover({ src, title, variant = 'shelf' }: BookCoverProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const trimmed = src?.trim() ?? '';
  const showImage =
    trimmed.length > 0 && failedSrc !== trimmed && isValidCoverImageValue(trimmed);
  const frameClass = variant === 'preview' ? styles.previewFrame : styles.shelfFrame;

  if (showImage) {
    return (
      <div className={frameClass}>
        <img
          src={trimmed}
          alt={title.trim().length > 0 ? `Capa de ${title}` : 'Capa do livro'}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className={styles.coverImage}
          onError={() => setFailedSrc(trimmed)}
        />
      </div>
    );
  }

  return (
    <div
      className={`${frameClass} ${styles.placeholder}`}
      aria-hidden="true"
      title={failedSrc === trimmed && trimmed.length > 0 ? 'Capa indisponível offline' : undefined}
    >
      <span className={styles.spine} />
      <span className={styles.initials}>{getInitials(title)}</span>
      {variant === 'preview' && <span className={styles.placeholderLabel}>Sem capa</span>}
    </div>
  );
}
