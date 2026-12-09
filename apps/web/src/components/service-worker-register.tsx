"use client";

import { useEffect, useState } from "react";

export function ServiceWorkerRegister() {
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").then((value) => {
      if (value.waiting) setUpdateReady(true);
      value.addEventListener("updatefound", () => {
        const worker = value.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) setUpdateReady(true);
        });
      });
    }).catch(() => undefined);
  }, []);

  if (!updateReady) return null;
  return (
    <div className="update-banner" role="status">
      <span>A new APMIS version is ready.</span>
      <button onClick={() => window.location.reload()}>Refresh</button>
    </div>
  );
}
