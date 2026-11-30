/**
 * Opens a hidden iframe, loads HTML, triggers the browser print dialog, then removes the iframe.
 */
export const openPrintWindow = (html: string, title = 'Print'): void => {
  if (typeof document === 'undefined') return;

  const trimmed = html.trim();
  if (!trimmed) {
    throw new Error('Nothing to print.');
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('title', title);
  // Printed HTML carries customer/staff data and admin-editable templates, so
  // scripts must never run inside it. No `allow-scripts`: inline <script> and
  // on* handlers are blocked. `allow-same-origin` only lets this parent call
  // contentWindow.print(); `allow-modals` lets the print dialog open.
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = 'none';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  let didPrint = false;

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  const triggerPrint = () => {
    if (didPrint) return;
    didPrint = true;

    try {
      const win = iframe.contentWindow;
      if (!win) return;
      win.focus();
      win.print();
    } finally {
      cleanup();
    }
  };

  iframe.onload = () => {
    // Allow layout/styles to apply before opening the print dialog.
    window.setTimeout(triggerPrint, 150);
  };

  // srcdoc loads content in one pass — avoids the blank about:blank onload that
  // fired print() before doc.write() in the previous implementation.
  iframe.srcdoc = trimmed;
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  if (doc?.readyState === 'complete') {
    window.setTimeout(triggerPrint, 150);
  }
};
