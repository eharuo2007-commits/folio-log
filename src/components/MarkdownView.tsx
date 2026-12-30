import type { ReactNode } from 'react';
import styles from './MarkdownView.module.css';

interface MarkdownViewProps {
  content: string;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={index} className={styles.inlineCode}>
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function MarkdownView({ content }: MarkdownViewProps) {
  const trimmed = content.trim();
  if (trimmed.length === 0) {
    return <p className={styles.empty}>Nenhuma resenha escrita ainda.</p>;
  }

  const lines = trimmed.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keySuffix: number) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`list-${keySuffix}`} className={styles.list}>
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>,
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (line.length === 0) {
      flushList(index);
      return;
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      listItems.push(line.slice(2));
      return;
    }

    flushList(index);

    if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={index} className={styles.h4}>
          {renderInlineMarkdown(line.slice(4))}
        </h4>,
      );
      return;
    }

    if (line.startsWith('## ')) {
      blocks.push(
        <h3 key={index} className={styles.h3}>
          {renderInlineMarkdown(line.slice(3))}
        </h3>,
      );
      return;
    }

    if (line.startsWith('# ')) {
      blocks.push(
        <h2 key={index} className={styles.h2}>
          {renderInlineMarkdown(line.slice(2))}
        </h2>,
      );
      return;
    }

    if (line.startsWith('> ')) {
      blocks.push(
        <blockquote key={index} className={styles.quote}>
          {renderInlineMarkdown(line.slice(2))}
        </blockquote>,
      );
      return;
    }

    blocks.push(
      <p key={index} className={styles.paragraph}>
        {renderInlineMarkdown(line)}
      </p>,
    );
  });

  flushList(lines.length);

  return <div className={styles.markdown}>{blocks}</div>;
}
