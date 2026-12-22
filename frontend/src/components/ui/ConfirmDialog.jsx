import { useState } from 'react';
import Modal from './Modal';

/** Styled replacement for window.confirm. onConfirm may be async: the buttons wait for it. */
const ConfirmDialog = ({ isOpen, onClose, onConfirm, title, children, confirmText = 'Confirm', confirmVariant = 'danger' }) => {
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={busy ? () => {} : onClose}
      title={title}
      size="sm"
      footer={<Modal.Footer onCancel={onClose} onConfirm={confirm} confirmText={confirmText} confirmVariant={confirmVariant} loading={busy} />}
    >
      {children}
    </Modal>
  );
};

export default ConfirmDialog;
