import { useLayoutEffect, useRef, useState } from 'react';
import { Captions } from 'lucide-react';
import type { Message } from '@muloqot/contracts';
import { useLocale } from './locale';

export function CaptionBand({ message }: { message?: Message }) {
  const { t } = useLocale();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false),
    [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => {
    const node = paragraph.current;
    if (!node) return;
    const measure = () =>
      setLong(node.scrollHeight > parseFloat(getComputedStyle(node).lineHeight) * 2 + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [message]);
  return (
    <section className="caption-band" aria-label={t('Subtitr')}>
      <div>
        <Captions aria-hidden="true" />
        {t('Subtitr')}
      </div>
      {message ? (
        <>
          <p
            id="current-caption"
            ref={paragraph}
            className={expanded ? 'caption-full' : 'caption-short'}
          >
            {message.body}
          </p>
          <small>{message.authorName}</small>
          {long && (
            <button
              className="plain"
              aria-controls="current-caption"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {t(expanded ? 'Qisqartirish' : 'To‘liq matn')}
            </button>
          )}
        </>
      ) : (
        <p className="caption-empty">{t('Birinchi xabar shu yerda ko‘rinadi.')}</p>
      )}
    </section>
  );
}
