/**
 * Opens a hidden iframe, writes HTML, triggers the browser print dialog, then removes the iframe.
 */
export const openPrintWindow = (html: string, title = "Print"): void => {
  if (typeof document === "undefined") return;

  const trimmed = html.trim();
  if (!trimmed) {
    throw new Error("Nothing to print.");
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("title", title);
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "none";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (!win) return;
      win.focus();
      win.print();
    } finally {
      cleanup();
    }
  };

  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    throw new Error("Print iframe is not available.");
  }

  doc.open();
  doc.write(trimmed);
  doc.close();
};
