import React, { useEffect, useRef } from 'react';
import styles from './Dialog.module.css';
import { Button } from './Button';

interface DialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div className={`${styles.overlay} fixed inset-0 flex items-center justify-center z-50 bg-bg-overlay backdrop-blur-sm animate-fade-in`} onClick={handleOverlayClick}>
      <div className={`${styles.dialog} bg-bg border border-border rounded-sm shadow-lg w-full max-w-md m-4 flex flex-col relative`} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 id="dialog-title" className="m-0 text-xl font-heading -tracking-[0.02em] uppercase">{title}</h2>
          <Button variant="ghost" onClick={onClose} className="text-xl leading-none">
            ✕
          </Button>
        </div>
        <div className="px-6 py-6 font-sans text-text [&_input]:w-full [&_input]:p-3 [&_input]:bg-bg-inset [&_input]:border [&_input]:border-border [&_input]:rounded-sm [&_input]:text-text-h [&_input]:font-mono [&_input]:text-sm [&_input]:transition-colors [&_input]:outline-none [&_input]:focus:border-accent-brand">
          {children}
        </div>
        {footer && (
          <div className="px-6 py-4 border-t border-border flex justify-end gap-3 bg-bg-inset">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
