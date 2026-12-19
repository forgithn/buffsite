/* Channel page: reads the fixture from ?m=, renders the fixture card and the
 * "Available streams" table, and hands the selected source to the player.
 * Same markup and behaviour as the reference buffstreamsai channel page. */
(function (global, document) {
  "use strict";

  var box = document.getElementById("matchBox");
  var body = document.getElementById("streamBody");
  var PLAYER_PAGE = "../player/";
  var HOME_PAGE = "../";
  var PLAYER_HOSTS = ["aurasportsplayer.cfd", "aurasports.xyz"];

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function isHttps(url) {
    return /^https:\/\//i.test(String(url || "").trim());
  }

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

  function encodeParam(value) {
    return encodeURIComponent(btoa(encodeURIComponent(value)));
  }

  /* A missing or damaged ?m= keeps the page chrome and shows the site's
   * empty state instead of blanking the document. */
  function bail(message) {
    document.title = "Fixture not found | Buffstreams";
    if (box) {
      box.innerHTML = '<div class="fixture-empty"><h1>Fixture not found</h1><p>' +
        esc(message) + '</p><a class="btn btn-primary" href="' + HOME_PAGE + '">Back to the schedule</a></div>';
    }
    var table = document.querySelector(".table-box");
    if (table) table.remove();
  }

  var param = null;
  try { param = new URLSearchParams(global.location.search).get("m"); } catch (e) { param = null; }
  if (!param) {
    bail("This page needs a fixture to show. Pick one from the schedule.");
    return;
  }

  var d = null;
  try { d = JSON.parse(decodeURIComponent(atob(param))); } catch (e) { d = null; }
  if (!d || typeof d !== "object" || !d.team1 || !d.team2) {
    bail("That link is incomplete or has expired. Pick the fixture again from the schedule.");
    return;
  }

  var player = typeof d.player === "string" ? d.player.trim() : "";
  if (!isHttps(player) || !hostAllowed(player)) {
    bail("That link does not point to an approved stream source. Pick the fixture again from the schedule.");
    return;
  }

  var league = String(d.league || "").trim();
  document.title = d.team1 + " vs " + d.team2 + " Live Stream | " + league + " \u2013 Buffstreams";

  box.innerHTML =
    '<article class="fixture-card">' +
      '<div class="fixture-top">' +
        '<span class="fixture-league">' +
          (isHttps(d.leagueLogo) ? '<img src="' + esc(d.leagueLogo) + '" alt="" loading="lazy">' : "") +
          esc(league) +
        '</span>' +
        '<span class="fixture-time">' + esc(d.time2) + ' ET</span>' +
      '</div>' +
      '<div class="fixture-teams">' +
        '<div class="fixture-side">' +
          (isHttps(d.logo1) ? '<img src="' + esc(d.logo1) + '" alt="" loading="lazy">' : "") +
          '<h1>' + esc(d.team1) + '</h1>' +
        '</div>' +
        '<span class="fixture-vs">vs</span>' +
        '<div class="fixture-side">' +
          (isHttps(d.logo2) ? '<img src="' + esc(d.logo2) + '" alt="" loading="lazy">' : "") +
          '<h1>' + esc(d.team2) + '</h1>' +
        '</div>' +
      '</div>' +
    '</article>';

  var sources = [
    { name: "MethStreams", quality: "1080p", rating: "Gold", lang: "ENG", ads: "2" },
    { name: "BuffStreams", quality: "1080p", rating: "Gold", lang: "ENG", ads: "2" },
    { name: "TotalSportek", quality: "720p", rating: "Silver", lang: "ENG", ads: "2" },
    { name: "SportSurge", quality: "720p", rating: "Silver", lang: "ENG", ads: "3" },
    { name: "CrackStreams", quality: "HD", rating: "Bronze", lang: "ENG", ads: "3" }
  ];

  body.innerHTML = sources.map(function (s) {
    return '<tr tabindex="0" role="button" aria-label="Open the ' + esc(s.name) + ' stream">' +
      '<td class="cell-name">' + esc(s.name) + '</td>' +
      '<td><span class="pill">' + esc(s.quality) + '</span></td>' +
      '<td><span class="rating rating-' + s.rating.toLowerCase() + '">' + esc(s.rating) + '</span></td>' +
      '<td class="cell-mute">' + esc(s.lang) + '</td>' +
      '<td class="cell-mute">' + esc(s.ads) + '</td>' +
      '<td class="cell-action"><span class="watch-btn">Watch</span></td>' +
      '</tr>';
  }).join("");

  function goPlay() {
    global.location.href = PLAYER_PAGE + "?url=" + encodeParam(player);
  }

  body.addEventListener("click", function (e) {
    if (e.target.closest("tr")) goPlay();
  });

  body.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
    if (!e.target.closest("tr")) return;
    e.preventDefault();
    goPlay();
  });
})(window, document);
