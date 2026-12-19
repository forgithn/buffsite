/* Buffstreams - match loader (app.js)
 * Fetches the daily schedule from the AuraSports API and renders the
 * same .match-card markup the page used to ship hardcoded.
 *
 * The feed groups fixtures by category and stamps each one with a real
 * instant - date in epoch milliseconds, date_iso beside it - so unlike the
 * previous API there is no local clock to undo. The only conversion left is
 * the display one into Eastern Time.
 */
(function () {
  "use strict";

  var API_URL = "https://aurasports.xyz/api/schedule";
  var REFRESH_MS = 5 * 60 * 1000;    // re-pull every 5 minutes

  /* Local backup badges, used only when a remote logo fails to load.
     Several ESPN league logos currently 404, and the API host can change
     at any time, so every <img> carries a data-fallback path. */
  var FALLBACK_DIR = "assets/leagues/";
  var FALLBACK_SLUGS = {
    "nfl": 1, "nba": 1, "nhl": 1, "mlb": 1, "mls": 1, "ufc": 1, "cfb": 1,
    "serie a": "serie-a", "laliga": 1, "ligue 1": "ligue-1", "bundesliga": 1,
    "premier league": "premier-league", "efl championship": "efl-championship",
    "liga mx": "liga-mx", "formula 1": "formula-1",
    "champions league": "champions-league"
  };

  /* Roughly how long a fixture stays on air, per league. Used only to decide
     how long the LIVE badge shows after kickoff - the API gives no end time. */
  var LIVE_TICK_MS = 30 * 1000;
  var DEFAULT_RUNTIME = 3 * 60 * 60 * 1000;
  var RUNTIME = {
    "nfl": 3.5, "cfb": 3.5, "mlb": 3.5, "ufc": 4,
    "nba": 2.5, "nhl": 2.5, "formula 1": 2.5,
    "serie a": 2, "laliga": 2, "ligue 1": 2, "bundesliga": 2,
    "premier league": 2, "efl championship": 2, "liga mx": 2,
    "mls": 2, "champions league": 2, "europa league": 2, "conference league": 2
  };

  function runtimeFor(slug) {
    var h = RUNTIME[slug];
    return h ? h * 60 * 60 * 1000 : DEFAULT_RUNTIME;
  }

  // League slug -> local SVG that stands in for any logo of that league.
  function fallbackFor(slug) {
    var hit = FALLBACK_SLUGS[slug];
    if (!hit) return FALLBACK_DIR + "default.svg";
    return FALLBACK_DIR + (hit === 1 ? slug : hit) + ".svg";
  }

  /* API league name -> filter slug + badge label.
     Slugs match the data-league values the search/nav filter expects. */
  var LEAGUES = {
    "nfl": ["nfl", "NFL"],
    "nba": ["nba", "NBA"],
    "nhl": ["nhl", "NHL"],
    "mls": ["mls", "MLS"],
    "ufc": ["ufc", "UFC"],
    "cfb": ["cfb", "CFB"],
    "mlb": ["mlb", "MLB"],
    "serie a": ["serie a", "SERIE A"],
    "laliga": ["laliga", "LALIGA"],
    "la liga": ["laliga", "LALIGA"],
    "ligue 1": ["ligue 1", "LIGUE 1"],
    "bundesliga": ["bundesliga", "BUNDESLIGA"],
    "english premier league": ["premier league", "PREMIER LEAGUE"],
    "premier league": ["premier league", "PREMIER LEAGUE"],
    "efl championship": ["efl championship", "EFL CHAMPIONSHIP"],
    "liga mx": ["liga mx", "LIGA MX"],
    "formula 1": ["formula 1", "FORMULA 1"],
    "champions league": ["champions league", "CHAMPIONS LEAGUE"],
    "uefa champions league": ["champions league", "CHAMPIONS LEAGUE"],
    "uefa europa league": ["europa league", "EUROPA LEAGUE"],
    "uefa conference league": ["conference league", "CONFERENCE LEAGUE"],
    "uefa europa conference league": ["conference league", "CONFERENCE LEAGUE"]
  };

  /* A nav link such as "Soccer Streams" has to match more than one league,
     so every card also carries the sport it belongs to. The map covers the
     competitions seen so far; anything new is still caught by the league
     badge, whose path carries /soccer/ for every football competition. */
  var SPORTS = {
    "europa league": "soccer", "conference league": "soccer",
    "champions league": "soccer", "premier league": "soccer",
    "efl championship": "soccer", "laliga": "soccer", "serie a": "soccer",
    "bundesliga": "soccer", "ligue 1": "soccer", "liga mx": "soccer",
    "mls": "soccer", "ufc": "ufc", "mma": "ufc"
  };

  function sportFor(slug, leagueIcon) {
    var hit = SPORTS[slug];
    if (hit) return hit;
    if (String(leagueIcon || "").toLowerCase().indexOf("/soccer/") !== -1) return "soccer";
    return slug;
  }

  function leagueMeta(name) {
    var key = String(name || "").trim().toLowerCase();
    var hit = LEAGUES[key];
    return hit
      ? { slug: hit[0], label: hit[1] }
      : { slug: key, label: key.toUpperCase() };
  }

  /* ---------- helpers ---------- */

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Only let http(s) URLs reach src/href attributes.
  function safeUrl(url, fallback) {
    var s = String(url || "").trim();
    return /^https?:\/\//i.test(s) ? s : (fallback || "");
  }

  /* date is epoch milliseconds, date_iso the same moment spelled out. Both
     are absolute, so either can be used straight. */
  function kickoffDate(m) {
    var ms = Number(m && m.date);
    if (isFinite(ms) && ms > 0) {
      var fromMs = new Date(ms);
      if (!isNaN(fromMs.getTime())) return fromMs;
    }
    var iso = String((m && m.date_iso) || "").trim();
    if (iso) {
      var fromIso = new Date(iso);
      if (!isNaN(fromIso.getTime())) return fromIso;
    }
    return null;
  }

  function etTimeLabel(dt) {
    return "ET " + dt.toLocaleString("en-US", {
      timeZone: "America/New_York",
      hour: "numeric", minute: "2-digit", hour12: true
    });
  }

  function etDateLabel(dt) {
    return dt.toLocaleString("en-US", {
      timeZone: "America/New_York",
      month: "long", day: "numeric", year: "numeric"
    });
  }

  /* ---------- normalise ---------- */

  /* The feed arrives grouped: [{ category_name, schedule: [...] }]. Flatten
     it, but still accept a bare array or a { matches: [] } envelope, so a
     change of shape upstream does not blank the page. Returns null - not an
     empty array - when the body is not something we recognise, so "nothing
     on today" stays distinguishable from "the API moved". */
  function flatten(body) {
    if (!body) return null;
    if (Array.isArray(body.matches)) return body.matches;
    if (!Array.isArray(body)) return null;
    var grouped = body.some(function (g) { return g && Array.isArray(g.schedule); });
    if (!grouped) return body;
    var out = [];
    body.forEach(function (g) {
      if (g && Array.isArray(g.schedule)) out.push.apply(out, g.schedule);
    });
    return out;
  }

  function normalise(raw) {
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var m = raw[i] || {};
      var teams = m.teams || {};
      var home = teams.home || {};
      var away = teams.away || {};

      /* iframeUrl is what the player page embeds. watchUrl and the first
         entry of sources[] point at the same stream, kept as a fallback in
         case one of the three is dropped upstream. */
      var firstSource = (Array.isArray(m.sources) && m.sources.length) ? m.sources[0] : null;
      var player = safeUrl(m.iframeUrl, "") ||
                   safeUrl(m.watchUrl, "") ||
                   safeUrl(firstSource && firstSource.url, "");

      var when = kickoffDate(m);
      // A card with no stream or no usable time is not worth showing.
      if (!player || !when) continue;

      var meta = leagueMeta(m.league_name || m.category);
      var backup = fallbackFor(meta.slug);
      out.push({
        leagueSlug: meta.slug,
        sport: sportFor(meta.slug, m.league_icon),
        leagueLabel: meta.label,
        backup: backup,
        leagueLogo: safeUrl(m.league_icon, backup),
        // Fixtures are titled "away at home", so the away side leads.
        team1: String(away.name || "").trim() || "TBD",
        team2: String(home.name || "").trim() || "TBD",
        logo1: safeUrl(away.badge, backup),
        logo2: safeUrl(home.badge, backup),
        timeLabel: etTimeLabel(when),
        dateLabel: etDateLabel(when),
        player: player,
        ts: when.getTime(),
        endsAt: when.getTime() + runtimeFor(meta.slug),
        /* The feed says outright what is on air. Trust it, and keep the
           clock-based window as cover between pulls. */
        apiLive: String(m.status || "").toLowerCase() === "live"
      });
    }
    out.sort(function (a, b) { return a.ts - b.ts; });
    return out;
  }

  /* ---------- render ---------- */

  /* LIVE when the feed reports it, or from kickoff until the fixture's
     rough end time; empty otherwise. */
  /* Kick-off inside this window is close enough to call out in amber. */
  var SOON_MS = 60 * 60 * 1000;

  /* "2d 4h", "3h 12m", "47m", "<1m" â always the two largest useful
     units, so the label never grows wider than the column. */
  function waitLabel(ms) {
    var mins = Math.floor(ms / 60000);
    if (mins < 1) return "<1m";
    var days = Math.floor(mins / 1440);
    var hours = Math.floor((mins % 1440) / 60);
    var rest = mins % 60;
    if (days) return days + "d" + (hours ? " " + hours + "h" : "");
    if (hours) return hours + "h" + (rest ? " " + rest + "m" : "");
    return rest + "m";
  }

  /* Every card says where it stands: on air, how long until kick-off, or
     finished. The feed is trusted for LIVE, with the clock-based window
     as cover between pulls. */
  function liveHtml(ts, endsAt, apiLive) {
    var now = Date.now();
    if (apiLive || (now >= ts && now < endsAt)) {
      return '<span class="live-badge"><span class="live-dot"></span>LIVE</span>';
    }
    var wait = ts - now;
    if (wait <= 0) return '<span class="ended-note">Ended</span>';
    if (wait <= SOON_MS) {
      return '<span class="soon-badge">Starts in ' + waitLabel(wait) + '</span>';
    }
    return '<span class="starts-in">in ' + waitLabel(wait) + '</span>';
  }

  /* Re-evaluate every card so a match flips to LIVE on its own, without
     waiting for the next API pull or a page reload. */
  function refreshLiveStates() {
    if (!host) return;
    var all = host.querySelectorAll(".match-card");
    for (var i = 0; i < all.length; i++) {
      var card = all[i];
      var slot = card.querySelector(".countdown");
      if (!slot) continue;
      var ts = Number(card.getAttribute("data-ts"));
      var ends = Number(card.getAttribute("data-ends"));
      if (!ts || !ends) continue;
      var apiLive = card.getAttribute("data-api-live") === "1";
      var next = liveHtml(ts, ends, apiLive);
      if (slot.innerHTML !== next) slot.innerHTML = next;
    }
    updateSummary();
  }

  function cardHtml(m) {
    return '' +
      '<div class="match-card" role="link" tabindex="0"' +
      ' aria-label="' + esc(m.team1 + " versus " + m.team2 + ", " +
        m.leagueLabel + ", " + m.timeLabel + " Eastern Time") + '"' +
      ' data-league="' + esc(m.leagueSlug) + '"' +
      ' data-sport="' + esc(m.sport) + '"' +
      ' data-team1="' + esc(m.team1) + '"' +
      ' data-team2="' + esc(m.team2) + '"' +
      ' data-logo1="' + esc(m.logo1) + '"' +
      ' data-logo2="' + esc(m.logo2) + '"' +
      ' data-time2="' + esc(m.timeLabel) + '"' +
      ' data-ts="' + m.ts + '"' +
      ' data-ends="' + m.endsAt + '"' +
      ' data-api-live="' + (m.apiLive ? "1" : "0") + '"' +
      ' data-player="' + esc(m.player) + '">' +
        '<div class="match-head">' +
          '<div class="league-badge"> <img src="' + esc(m.leagueLogo) + '" alt="' +
            esc(m.leagueLabel) + ' logo" class="league-logo" loading="lazy"' +
            ' data-fallback="' + esc(m.backup) + '"> ' +
            esc(m.leagueLabel) + ' </div>' +
          '<div class="match-date">' + esc(m.dateLabel) + '</div>' +
        '</div>' +
        '<div class="match-row">' +
          '<div class="team"> <img src="' + esc(m.logo1) + '" alt="' + esc(m.team1) +
            '" loading="lazy" data-fallback="' + esc(m.backup) + '"> ' + esc(m.team1) + ' </div>' +
          '<div class="vs">VS</div>' +
          '<div class="team"> <img src="' + esc(m.logo2) + '" alt="' + esc(m.team2) +
            '" loading="lazy" data-fallback="' + esc(m.backup) + '"> ' + esc(m.team2) + ' </div>' +
          '<div class="match-info">' +
            '<div class="match-time">' + esc(m.timeLabel) + '</div>' +
            '<div class="countdown">' + liveHtml(m.ts, m.endsAt, m.apiLive) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* Swap in the local badge for any logo the remote host fails to serve.
     Runs right after innerHTML so it catches errors fired asynchronously,
     and also rescues images that already failed before it attached. */
  function wireImageFallbacks(scope) {
    var imgs = scope.querySelectorAll("img[data-fallback]");
    for (var i = 0; i < imgs.length; i++) {
      (function (img) {
        var backup = img.getAttribute("data-fallback");
        if (!backup) return;

        function useBackup() {
          img.removeEventListener("error", useBackup);
          // Guard against a loop if the local file is missing too.
          if (img.getAttribute("src") !== backup) img.setAttribute("src", backup);
        }

        img.addEventListener("error", useBackup);
        // Already finished loading and came back empty -> it failed.
        if (img.complete && img.naturalWidth === 0) useBackup();
      })(imgs[i]);
    }
  }

  /* Placeholder rows sized like real cards, so the list does not jump
     when the schedule lands. */
  function skeletonHtml(rows) {
    var out = "";
    for (var i = 0; i < rows; i++) {
      out += '<div class="match-skeleton" aria-hidden="true"></div>';
    }
    return out;
  }

  function statusHtml(title, detail, withRetry) {
    return '<div class="match-status">' +
      '<h3>' + esc(title) + '</h3>' +
      '<p>' + esc(detail) + '</p>' +
      (withRetry ? '<button type="button" class="match-retry">Try again</button>' : '') +
      '</div>';
  }

  /* ---------- search / filter wiring ---------- */

  var host, searchInput, noMatchesDiv, noLeagueDiv;

  function cards() {
    return Array.prototype.slice.call(host.querySelectorAll(".match-card"));
  }

  function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  /* The hero counters describe the whole day. The line above the list
     describes what the current search or league filter has left of it. */
  function updateSummary() {
    if (!host) return;
    var all = cards();
    var shown = 0, live = 0, leagues = {};

    all.forEach(function (c) {
      if (c.style.display !== "none") shown++;
      if (c.querySelector(".live-badge")) live++;
      var slug = (c.dataset.league || "").trim();
      if (slug) leagues[slug] = true;
    });

    setText("statTotal", all.length ? String(all.length) : "\u2013");
    setText("statLive", all.length ? String(live) : "\u2013");
    setText("statLeagues", all.length ? String(Object.keys(leagues).length) : "\u2013");

    var tally = document.getElementById("liveTally");
    if (tally) {
      tally.setAttribute("data-count", String(live));
      setText("liveTallyText", live === 1 ? "1 live" : live + " live");
    }

    var count = document.getElementById("boardCount");
    if (count) {
      count.textContent = !all.length ? ""
        : shown === all.length
          ? all.length + (all.length === 1 ? " fixture" : " fixtures") + " listed"
          : "Showing " + shown + " of " + all.length;
    }
  }

  /* Mirror the box state so the clear button can appear and disappear. */
  function syncSearchBox() {
    if (!searchInput) return;
    var box = searchInput.parentNode;
    if (box && box.classList) {
      box.classList.toggle("has-value", searchInput.value.trim() !== "");
    }
  }

  function resetChips() {
    Array.prototype.forEach.call(
      document.querySelectorAll(".js-league-filter .filter-chip"),
      function (c) {
        c.setAttribute("aria-pressed", "false");
      }
    );
  }

  function hideEmptyStates() {
    if (noMatchesDiv) noMatchesDiv.style.display = "none";
    if (noLeagueDiv) noLeagueDiv.style.display = "none";
  }

  function showAll() {
    cards().forEach(function (c) { c.style.display = "block"; });
    hideEmptyStates();
    updateSummary();
  }

  function applySearch(rawQuery) {
    var query = String(rawQuery || "").toLowerCase().trim();
    hideEmptyStates();
    if (query === "") { showAll(); return; }

    var visible = 0;
    cards().forEach(function (card) {
      var t1 = (card.dataset.team1 || "").toLowerCase();
      var t2 = (card.dataset.team2 || "").toLowerCase();
      var hit = t1.indexOf(query) !== -1 || t2.indexOf(query) !== -1;
      card.style.display = hit ? "block" : "none";
      if (hit) visible++;
    });

    if (!visible && noMatchesDiv) {
      var span = noMatchesDiv.querySelector(".query-text");
      if (span) span.textContent = rawQuery;
      noMatchesDiv.style.display = "flex";
    }
    updateSummary();
  }

  function applyLeague(slug, label) {
    var query = String(slug || "").toLowerCase().replace(" streams", "").trim();
    hideEmptyStates();

    var visible = 0;
    cards().forEach(function (card) {
      var hit = (card.dataset.league || "").toLowerCase() === query ||
                (card.dataset.sport || "").toLowerCase() === query;
      card.style.display = hit ? "block" : "none";
      if (hit) visible++;
    });

    if (!visible && noLeagueDiv) {
      var span = noLeagueDiv.querySelector(".query-text");
      if (span) span.textContent = label || slug;
      noLeagueDiv.style.display = "flex";
    }
    updateSummary();
  }

  function filterIsActive() {
    if (searchInput && searchInput.value.trim() !== "") return true;
    if (noLeagueDiv && noLeagueDiv.style.display === "flex") return true;
    return cards().some(function (c) { return c.style.display === "none"; });
  }

  /* ---------- ?q= in the address bar ---------- */

  // Reading the box from the URL makes a search shareable and bookmarkable,
  // and lets the JSON-LD SearchAction on the page point at something real.
  function queryFromUrl() {
    try {
      return new URLSearchParams(window.location.search).get("q") || "";
    } catch (e) {
      return "";
    }
  }

  function syncQueryParam(value) {
    if (!window.history || !window.history.replaceState) return;
    try {
      var url = new URL(window.location.href);
      if (String(value || "").trim() === "") url.searchParams.delete("q");
      else url.searchParams.set("q", value);
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch (e) {
      /* a browser without URL/URLSearchParams just keeps the plain address */
    }
  }

  /* Hand a fixture over to the channel page. */
  function openCard(card) {
    var badge = card.querySelector(".league-badge img");
    var data = {
      league: card.dataset.league,
      team1: card.dataset.team1,
      team2: card.dataset.team2,
      logo1: card.dataset.logo1,
      logo2: card.dataset.logo2,
      time2: card.dataset.time2,
      player: card.dataset.player,
      leagueLogo: badge ? badge.src : ""
    };
    if (!data.team1 || !data.team2 || !data.player) return;
    window.location.href = "channel/?m=" +
      encodeURIComponent(btoa(encodeURIComponent(JSON.stringify(data))));
  }

  function wireUi() {
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        /* Searching spans the whole day, so any league filter steps aside. */
        resetChips();
        syncSearchBox();
        applySearch(this.value);
        syncQueryParam(this.value);
      });

      var clear = document.querySelector(".search-clear");
      if (clear) {
        clear.addEventListener("click", function () {
          searchInput.value = "";
          syncSearchBox();
          syncQueryParam("");
          showAll();
          searchInput.focus();
        });
      }
    }

    /* League chips. These used to be navigation links in the header, where
       they read as pages rather than as filters. */
    var chips = document.querySelectorAll(".js-league-filter .filter-chip");
    Array.prototype.forEach.call(chips, function (chip) {
      chip.addEventListener("click", function () {
        /* No "all" switch is on screen any more, so the active sport is
           what clears the board: pressing it a second time shows the full
           day again. */
        var off = chip.getAttribute("aria-pressed") === "true";
        Array.prototype.forEach.call(chips, function (c) {
          c.setAttribute("aria-pressed", !off && c === chip ? "true" : "false");
        });
        if (searchInput) {
          searchInput.value = "";
          syncSearchBox();
        }
        syncQueryParam("");
        var slug = chip.getAttribute("data-filter") || "all";
        if (off || slug === "all") showAll();
        else applyLeague(slug, (chip.getAttribute("data-label") || chip.textContent).trim());
      });
    });

    // Card click -> /channel (event delegation, survives re-render)
    document.addEventListener("click", function (e) {
      if (e.target.closest(".match-retry")) { load(); return; }
      var card = e.target.closest(".match-card");
      if (card && host.contains(card)) openCard(card);
    });

    /* The cards carry role="link" and a tab stop, so they have to answer
       Enter and Space the way a real link and button do. */
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
      var card = e.target.closest && e.target.closest(".match-card");
      if (!card || !host.contains(card)) return;
      e.preventDefault();
      openCard(card);
    });
  }

  /* ---------- load ---------- */

  var loading = false;

  function load() {
    if (loading) return;
    loading = true;

    if (!host.querySelector(".match-card")) {
      host.setAttribute("aria-busy", "true");
      host.innerHTML = skeletonHtml(6);
    }

    fetch(API_URL, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (body) {
        var raw = flatten(body);
        if (!raw) throw new Error("Unexpected API shape");

        var list = normalise(raw);
        if (!list.length) {
          host.innerHTML = statusHtml("No matches scheduled",
            "Nothing is listed right now. Please check back later.", true);
          return;
        }

        host.innerHTML = list.map(cardHtml).join("");
        wireImageFallbacks(host);
        hideEmptyStates();
        if (searchInput && searchInput.value.trim() !== "") applySearch(searchInput.value);
        else updateSummary();
      })
      .catch(function (err) {
        if (!host.querySelector(".match-card")) {
          host.innerHTML = statusHtml("Could not load the schedule",
            "Please check your connection and try again.", true);
        }
        if (window.console) console.error("[matches]", err);
      })
      .then(function () {
        loading = false;
        host.setAttribute("aria-busy", "false");
      });
  }

  /* ---------- boot ---------- */

  function init() {
    host = document.getElementById("matchList");
    if (!host) return;

    searchInput = document.querySelector(".search-box input");
    noMatchesDiv = document.querySelector(".no-matches");
    noLeagueDiv = document.querySelector(".no-league");
    hideEmptyStates();

    // Seed the box from ?q= before the first load, so the fetch handler
    // applies the filter as soon as the cards are rendered.
    var startQuery = queryFromUrl();
    if (startQuery && searchInput) searchInput.value = startQuery;
    syncSearchBox();

    wireUi();
    load();

    setInterval(refreshLiveStates, LIVE_TICK_MS);

    setInterval(function () {
      if (!filterIsActive()) load();
    }, REFRESH_MS);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

