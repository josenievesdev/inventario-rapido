/* Abre enlaces externos fuera de la vista WebView de Android y Electron. */
(function () {
  "use strict";

  document.addEventListener("click", async (evento) => {
    const enlace = evento.target.closest("a[target='_blank']");
    if (!enlace || !enlace.href) return;
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser) {
      evento.preventDefault();
      await window.Capacitor.Plugins.Browser.open({ url: enlace.href });
    }
  });
})();
