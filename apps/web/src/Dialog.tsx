import { useEffect, useId, useRef, type ReactNode } from 'react';
import { CircleAlert, X } from 'lucide-react';
import { BrandMark } from './Brand';
import { useLocale } from './locale';
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null),
    titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('form input:not([type=checkbox])')?.focus();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="dialog-heading">
        <BrandMark size={34} />
        <h2 id={titleId}>{t(title)}</h2>
        <button className="icon" aria-label={t('Yopish')} onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function ErrorText({ text }: { text: string }) {
  const { t } = useLocale();
  return text ? (
    <p className="error" role="alert">
      <CircleAlert aria-hidden="true" /> <span>{t(text)}</span>
    </p>
  ) : null;
}
