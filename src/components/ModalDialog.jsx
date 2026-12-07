import React from 'react';
import { useEffect, useRef } from 'react';

export function ModalDialog({ open, onClose, onCancel, className = 'dialog', labelledBy, describedBy, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} className={className} aria-labelledby={labelledBy} aria-describedby={describedBy} onCancel={onCancel} onClose={onClose}>{children}</dialog>;
}
