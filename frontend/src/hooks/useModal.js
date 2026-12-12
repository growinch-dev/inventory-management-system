import { useEffect, useCallback } from 'react';

/**
 * Hook to handle modal keyboard and backdrop interactions consistently
 * @param {boolean} isOpen - Whether the modal is open
 * @param {function} onClose - Function to call when modal should close
 * @param {Object} options - Configuration options
 * @param {boolean} options.closeOnEscape - Close modal on Escape key (default: true)
 * @param {boolean} options.closeOnBackdrop - Close modal on backdrop click (default: true)
 * @param {boolean} options.preventBodyScroll - Prevent body scroll when open (default: true)
 */
export const useModal = (isOpen, onClose, options = {}) => {
  const {
    closeOnEscape = true,
    closeOnBackdrop = true,
    preventBodyScroll = true,
  } = options;

  // Handle escape key
  useEffect(() => {
    if (!isOpen || !closeOnEscape) return;

    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose, closeOnEscape]);

  // Prevent body scroll
  useEffect(() => {
    if (!preventBodyScroll) return;

    if (isOpen) {
      const scrollY = window.scrollY;
      document.body.style.position = 'fixed';
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = '100%';
      document.body.style.overflow = 'hidden';

      return () => {
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
        document.body.style.overflow = '';
        window.scrollTo(0, scrollY);
      };
    }
  }, [isOpen, preventBodyScroll]);

  // Handler for backdrop click
  const handleBackdropClick = useCallback(
    (e) => {
      // Only close if the click is directly on the backdrop, not a child
      if (closeOnBackdrop && e.target === e.currentTarget) {
        onClose();
      }
    },
    [onClose, closeOnBackdrop]
  );

  return {
    handleBackdropClick,
  };
};

export default useModal;
