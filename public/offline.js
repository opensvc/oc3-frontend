// The offline page: in French for a French browser, and reloaded once the
// network is back. A script of its own: the policy of the collector refuses
// inline scripts.
(function () {
  var lang = "";
  try {
    lang = localStorage.getItem("oc3.language") || "";
  } catch (e) {
    // Without the storage, the language of the browser.
  }
  if (lang === "" || lang === "system") lang = navigator.language || "";
  if (lang.slice(0, 2) === "fr") {
    document.documentElement.lang = "fr";
    document.getElementById("title").textContent = "Le collector est injoignable";
    document.getElementById("text").textContent =
      "Le réseau ou le collector est indisponible. La page revient d'elle-même au retour du réseau.";
    document.getElementById("retry").textContent = "Réessayer";
  }
  document.getElementById("retry").addEventListener("click", function () {
    location.reload();
  });
  window.addEventListener("online", function () {
    location.reload();
  });
})();
