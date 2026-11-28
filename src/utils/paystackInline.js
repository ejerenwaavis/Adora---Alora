import PaystackPop from '@paystack/inline-js';

/**
 * Opens Paystack Inline popup using an initialized transaction accessCode.
 * Relies on native onSuccess and onCancel/onClose callbacks (zero background polling while popup is open).
 */
export function openPaystackInline({
  accessCode,
  authorizationUrl,
  onSuccess,
  onClose
}) {
  if (accessCode) {
    try {
      const popup = new PaystackPop();
      popup.resumeTransaction(accessCode, {
        onSuccess: (transaction) => {
          if (onSuccess) onSuccess(transaction);
        },
        onCancel: () => {
          if (onClose) onClose();
        },
        onClose: () => {
          if (onClose) onClose();
        },
        onError: (err) => {
          console.warn('[Paystack Inline Error]:', err);
          if (onClose) onClose(err);
        }
      });
      return popup;
    } catch (err) {
      console.warn('[Paystack Inline Fallback to Redirect]:', err);
    }
  }

  if (authorizationUrl) {
    window.location.href = authorizationUrl;
  }
  return null;
}
