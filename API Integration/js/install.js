/* Installing the site as an app, with written steps where the browser has no prompt. */
(function () {
  const buttons = document.querySelectorAll(".install"), section = document.getElementById("get-app"), help = document.getElementById("install-help");
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  let prompt = null;

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  const offer = (show) => { document.getElementById("install").hidden = section.hidden = !show; };
  offer(!standalone && location.protocol.startsWith("http"));

  addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); prompt = event; });
  addEventListener("appinstalled", () => offer(false));

  function steps() {
    const agent = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) {
      return ["Open this page in Safari.", "Tap the Share button.", "Choose Add to Home Screen, then Add."];
    }
    if (/Android/.test(agent)) return ["Open this page in Chrome.", "Open the browser menu (three dots).", "Choose Install app or Add to Home screen."];
    return ["Open this page in Chrome or Edge.", "Select the install icon in the address bar, or look for Install in the browser menu.", "On a phone, open this same address and choose Install app there."];
  }

  buttons.forEach((button) => button.addEventListener("click", async () => {
    if (prompt) {
      const event = prompt;
      prompt = null; // each prompt can be used once
      event.prompt();
      await event.userChoice;
      return;
    }
    help.querySelector("ol").replaceChildren(...steps().map((text) => Object.assign(document.createElement("li"), { textContent: text })));
    help.showModal();
  }));
})();
