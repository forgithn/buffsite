/* ===========================================================================
   Buffstreams â shared interface behaviour

   The Eastern Time clock, today's date, the footer year, the sticky
   header, the question rows and the sticky advert's close button.

   Loaded by every page with `defer`.
   Schedule data, search and league filtering live in app.js.
   =========================================================================== */

(function () {
  "use strict";

  /* -------------------------------------------------------- the ET clock */

  function wireClock() {
    var timeEl = document.getElementById("etTime");
    var dateEl = document.getElementById("etDate");
    if (!timeEl && !dateEl) return;

    function tick() {
      var now = new Date();
      if (timeEl) {
        timeEl.textContent = now.toLocaleString("en-US", {
          timeZone: "America/New_York",
          hour: "2-digit", minute: "2-digit", hour12: true
        });
      }
      if (dateEl) {
        dateEl.textContent = now.toLocaleString("en-US", {
          timeZone: "America/New_York",
          weekday: "long", month: "long", day: "numeric", year: "numeric"
        });
      }
    }

    tick();
    setInterval(tick, 15000);
  }

  /* ------------------------------------------------------- today's date */

  function wireDate() {
    var el = document.getElementById("currentDate");
    if (!el) return;
    el.textContent = new Date().toLocaleDateString("en-US", {
      timeZone: "America/New_York",
      weekday: "long", month: "long", day: "numeric"
    });
  }

  function wireYear() {
    var el = document.getElementById("footerYear");
    if (el) el.textContent = String(new Date().getFullYear());
  }

  /* --------------------------------------------- question rows (details) */

  /* Browsers disagree about which keys open a <summary>: Chromium acts
     on Space but not Enter, others act on both. Handling the two keys
     here and cancelling the default gives exactly one toggle everywhere,
     because every browser derives its own activation from this keydown.
     Cancelling Space also stops it scrolling the page while a question
     has focus, which is what a button-like control should do. */
  function wireFaq() {
    var list = document.querySelector(".faq-list");
    if (!list) return;

    list.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var summary = e.target.closest("summary");
      if (!summary || !list.contains(summary)) return;
      var row = summary.parentElement;
      if (!row || row.tagName !== "DETAILS") return;
      e.preventDefault();
      row.open = !row.open;
    });
  }

  /* ------------------------------------------------- the sticky header */

  /* The header is one row on most pages and two on the schedule, where it
     also carries the sport switches. Anything that has to clear it reads
     --header-stick, so measure the real height and publish it here. The
     shadow only appears once the page has actually scrolled under it. */
  function wireHeader() {
    var header = document.querySelector(".site-header");
    if (!header) return;

    var root = document.documentElement;
    var ticking = false;

    function measure() {
      root.style.setProperty("--header-stick",
        Math.round(header.getBoundingClientRect().height) + "px");
    }

    function check() {
      ticking = false;
      measure();
      header.classList.toggle("is-scrolled", window.scrollY > 4);
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(check);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    /* Web fonts land after first paint and change the header height. */
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(measure, function () { });
    }
    check();
  }

  /* ----------------------------------------------------- sticky advert */

  
  /* --------------------------------------------- copy-to-clipboard field */

  function wireCopy() {
    Array.prototype.forEach.call(document.querySelectorAll(".js-copy"), function (btn) {
      btn.addEventListener("click", function () {
        var target = document.getElementById(btn.getAttribute("data-copy-target"));
        if (!target) return;
        var text = target.value || target.textContent || "";
        var done = function () {
          var old = btn.getAttribute("data-label") || btn.textContent;
          btn.setAttribute("data-label", old);
          btn.textContent = "Copied";
          setTimeout(function () { btn.textContent = old; }, 1600);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, function () { });
        } else if (target.select) {
          target.select();
          try { document.execCommand("copy"); done(); } catch (e) { }
        }
      });
    });
  }

  /* ---------------------------------------------------------------- boot */

  function init() {
    wireClock();
    wireDate();
    wireYear();
    wireFaq();
    wireHeader();
    wireCopy();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

