/* Player page: decodes ?url= and embeds the stream in the iframe.
 * Only https URLs on the approved AuraSports player hosts are accepted. */
(function (global, document) {
  "use strict";

  var HOME_PAGE = "../";
  var PLAYER_HOSTS = ["aurasportsplayer.cfd", "aurasports.xyz"];
  var frame = document.getElementById("playerFrame");

  function hostAllowed(url) {
    var parsed;
    try { parsed = new URL(url); } catch (e) { return false; }
    if (parsed.protocol !== "https:") return false;
    var host = parsed.hostname.toLowerCase();
    for (var i = 0; i < PLAYER_HOSTS.length; i++) {
      var domain = PLAYER_HOSTS[i];
      if (host === domain) return true;
      if (host.length > domain.length + 1 && host.slice(-(domain.length + 1)) === "." + domain) return true;
    }
    return false;
  }

  /* A missing or bad ?url= keeps the page chrome and shows the site's
   * empty state (.player-empty) inside the player column. */
  function fail(heading, message) {
    document.title = heading + " | Buffstreams";
    var host = document.querySelector(".player-main") || document.querySelector("main");
    if (host) {
      host.innerHTML = '<div class="player-empty"><h1>' + heading + '</h1><p>' + message +
        '</p><a class="btn btn-primary" href="' + HOME_PAGE + '">Back to the schedule</a></div>';
    }
  }

  var encoded = null;
  try { encoded = new URLSearchParams(global.location.search).get("url"); } catch (e) { encoded = null; }
  if (!encoded) {
    fail("No stream selected",
      "This page plays a stream chosen from the schedule. Go back and pick a fixture, then choose one of the listed sources.");
    return;
  }

  var url = null;
  try { url = decodeURIComponent(atob(encoded)); } catch (e) { url = null; }
  if (!url || !hostAllowed(url)) {
    fail("Invalid stream link",
      "That stream link is damaged or does not point to an approved stream source. Go back and pick the source again.");
    return;
  }

  frame.src = url;
})(window, document);
