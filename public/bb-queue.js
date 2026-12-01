/* Bass Booster — pre-hydration queue capture.
 *
 * The real-use pass (and any fast visitor) clicks a ready-input example the
 * instant the anchor exists — often before the app bundle has parsed. A
 * fragment navigation issued while the document is still provisional makes
 * the browser restart the load, and the restart loses the fragment: the
 * click dies silently. This script is served as a plain static file and
 * loads before the example anchors parse, so the very first click is ours:
 * it is queued in sessionStorage (which survives even a restarted load),
 * the browser's navigation is cancelled, and the queued card is shown
 * immediately. The tool's mount effect reads the stash and starts the run.
 */
(function () {
  if (window.__bbQueueCapture) return;
  window.__bbQueueCapture = true;
  document.addEventListener(
    "click",
    function (e) {
      var el = e.target;
      var a = el && el.closest ? el.closest("a[data-example-action]") : null;
      if (!a) return;
      var key = a.getAttribute("data-example-action") || "";
      if (!key) return;
      try {
        sessionStorage.setItem(
          "bass-booster/pending-example",
          JSON.stringify({ token: key, at: Date.now() })
        );
      } catch (err) {
        /* private mode: the stash is best-effort */
      }
      e.preventDefault();
      var cards = document.querySelectorAll(".queued-card.is-queued");
      for (var i = 0; i < cards.length; i++) {
        if (cards[i].id !== "bb-run-" + key) cards[i].classList.remove("is-queued");
      }
      var card = document.getElementById("bb-run-" + key);
      if (card) card.classList.add("is-queued");
    },
    true
  );
})();
