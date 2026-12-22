if (
  location.origin === "http://127.0.0.1:3377" &&
  location.pathname.startsWith("/room/")
) {
  document.documentElement.dataset.waystoneBeyond =
    chrome.runtime.getManifest?.().version || "1";
  window.addEventListener("message", async (e) => {
    if (
      e.source !== window ||
      e.origin !== location.origin ||
      e.data?.type !== "waystone-connect"
    )
      return;
    const { campaign, code } = e.data;
    const reply = await chrome.runtime
      .sendMessage({ type: "pair", campaign, code })
      .catch(() => null);
    window.postMessage(
      { type: "waystone-result", ok: reply?.ok },
      location.origin,
    );
  });
}
