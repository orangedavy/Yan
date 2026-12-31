import { useRegisterSW } from "virtual:pwa-register/react";

/**
 * Appendix B A2: same-origin update checks only; the user chooses when to reload,
 * so an update never interrupts a lesson or a conversation.
 */
export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW();

  if (needRefresh) {
    return (
      <div className="banner" role="status">
        <span>Update ready.</span>
        <button type="button" className="text-button" onClick={() => updateServiceWorker(true)}>
          Reload
        </button>
        <button type="button" className="text-button" onClick={() => setNeedRefresh(false)}>
          Later
        </button>
      </div>
    );
  }
  if (offlineReady) {
    return (
      <div className="banner" role="status">
        <span>Ready to use offline.</span>
        <button type="button" className="text-button" onClick={() => setOfflineReady(false)}>
          OK
        </button>
      </div>
    );
  }
  return null;
}
