const CANCELLED_POPUP_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request'
]);

export function createGoogleSignInFlow({
  signIn,
  onSuccess,
  onError,
  onPendingChange = () => {},
  onPopupPendingChange = () => {}
}) {
  let isPending = false;
  let isPopupPending = false;

  return {
    get isPending() {
      return isPending;
    },

    get isPopupPending() {
      return isPopupPending;
    },

    async start() {
      if (isPending) return;
      isPending = true;
      isPopupPending = true;
      onPendingChange(true);
      onPopupPendingChange(true);
      try {
        let result;
        try {
          result = await signIn();
        } catch (error) {
          if (!CANCELLED_POPUP_CODES.has(error?.code)) onError(error);
          return;
        }

        isPopupPending = false;
        onPopupPendingChange(false);
        try {
          await onSuccess(result);
        } catch (error) {
          onError(error);
        }
        return result;
      } finally {
        if (isPopupPending) {
          isPopupPending = false;
          onPopupPendingChange(false);
        }
        isPending = false;
        onPendingChange(false);
      }
    }
  };
}
