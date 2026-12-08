// Notebook page turns for book/index.html, driven by scroll.
// The pages live in <main id="book"> as a plain document. This script wraps them in
// leaves (front and back faces) and rotates each leaf around the spine as the visitor scrolls.
// Wide screens show two-page spreads; narrow ones turn one page at a time.
// When a page's content does not fit (browser zoom, very small windows) the
// script falls back to the plain document, which reflows at any size, and
// comes back to the book when the content fits again.
// Skipped for reduced motion, which keeps the plain document.
(function () {
  "use strict";

  var root = document.documentElement;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!window.CSS || !CSS.supports || !CSS.supports("transform-style", "preserve-3d")) return;
  // Page text is sized with container query units; without them the pages overflow.
  if (!CSS.supports("container-type", "size")) return;

  var src = document.getElementById("book");
  if (!src) return;
  var cover = src.querySelector(".cover");
  var pages = Array.prototype.slice.call(src.querySelectorAll(".page"));
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".bar-nav a"));
  var hint = document.querySelector(".hint");
  var bar = document.querySelector(".progress span");

  var HOLD = 0.5; // screens of scroll that rest on each spread
  var FLIP = 1; // screens of scroll for one page turn
  var STEP = HOLD + FLIP;

  var book, boardL, track, leaves = [], base, steps = 0, single = null, unit = 1, ticking = false;
  var active = false; // true while the book layout is on

  function isSingle() {
    return innerWidth < 900 || innerWidth < innerHeight * 1.15;
  }

  function el(cls) {
    var d = document.createElement("div");
    d.className = cls;
    return d;
  }

  function blank() {
    var b = el("face page blank");
    b.setAttribute("aria-hidden", "true");
    return b;
  }

  // Snap index where a page is fully in view.
  function snapOfPage(j) {
    return single ? j + 1 : Math.floor(j / 2) + 1;
  }
  // Snap index for a chapter (0 cover, 1..4 spreads A..D, 5 the contact page,
  // which is the second page of D and needs its own turn on narrow screens).
  function snapOfChapter(n) {
    if (n <= 0) return 0;
    if (n >= 5) return snapOfPage(pages.length - 1);
    return snapOfPage((n - 1) * 2);
  }
  function chapterOfSnap(k) {
    if (k <= 0) return 0;
    return single ? Math.floor((k - 1) / 2) + 1 : k;
  }
  function snapTop(k) {
    return Math.round((k === 0 ? 0 : k * STEP + HOLD / 2) * unit);
  }
  function currentSnap() {
    var s = scrollY / unit;
    var k = Math.round((s - HOLD / 2) / STEP);
    return Math.max(0, Math.min(steps, k));
  }

  function build() {
    var oldChapterPage = null;
    if (single !== null) {
      // Keep the visitor on the same page across a layout switch.
      var k = currentSnap();
      oldChapterPage = k === 0 ? -1 : single ? k - 1 : (k - 1) * 2;
    }
    single = isSingle();
    root.classList.toggle("single", single);

    var faces = [cover].concat(pages);
    faces.forEach(function (f) {
      f.classList.remove("front", "back", "base", "l", "r", "s");
      f.style.pointerEvents = "";
    });

    var frag = document.createDocumentFragment();
    var b = el("book");
    var boardR = el("board");
    boardL = el("board board-l");
    b.appendChild(boardL);
    b.appendChild(boardR);

    var pairs = [];
    if (single) {
      pairs.push([cover, blank()]);
      for (var i = 0; i < pages.length - 1; i++) pairs.push([pages[i], blank()]);
    } else {
      pairs.push([cover, pages[0]]);
      for (var j = 1; j < pages.length - 1; j += 2) pairs.push([pages[j], pages[j + 1]]);
    }
    base = pages[pages.length - 1];

    leaves = pairs.map(function (pair, i) {
      var leaf = el("leaf");
      pair[0].classList.add("front", single ? "s" : "r");
      pair[1].classList.add("back", single ? "s" : "l");
      leaf.appendChild(pair[0]);
      leaf.appendChild(pair[1]);
      b.appendChild(leaf);
      return { node: leaf, front: pair[0], back: pair[1], i: i, e: -1 };
    });
    base.classList.add("base", single ? "s" : "r");
    b.appendChild(base);
    steps = leaves.length;

    frag.appendChild(b);
    src.textContent = "";
    src.appendChild(frag);
    book = b;

    // Tall scroll track with one snap point per resting spread.
    if (!track) {
      track = el("track");
      track.setAttribute("aria-hidden", "true");
      document.body.appendChild(track);
    }
    layout();

    if (oldChapterPage !== null) {
      var target = oldChapterPage < 0 ? 0 : snapOfPage(oldChapterPage);
      scrollTo(0, snapTop(target));
    }
  }

  function snapOfFace(f) {
    return f === cover || pages.indexOf(f) < 0 ? 0 : snapOfPage(pages.indexOf(f));
  }

  // The page the visitor is looking at, in either layout.
  function currentFace() {
    if (active) {
      var k = currentSnap();
      return k === 0 ? cover : pages[single ? k - 1 : (k - 1) * 2];
    }
    var faces = [cover].concat(pages);
    for (var i = 0; i < faces.length; i++) {
      if (faces[i].getBoundingClientRect().bottom > 80) return faces[i];
    }
    return cover;
  }

  // Every page's content must fit inside its page, or the book is not readable.
  function fits() {
    var faces = [cover].concat(pages);
    for (var i = 0; i < faces.length; i++) {
      var inner = faces[i].firstElementChild;
      if (!inner) continue;
      // Content may run into part of the bottom padding; past that it is cut off.
      var slack = 2 + 0.6 * (parseFloat(getComputedStyle(inner).paddingBottom) || 0);
      if (inner.scrollHeight > inner.clientHeight + slack) return false;
    }
    return true;
  }

  function enable(face) {
    root.classList.add("is-book");
    single = null;
    build();
    active = true;
    goSnap(snapOfFace(face), true);
    shown = null;
    update();
  }

  function disable(face) {
    active = false;
    root.classList.remove("is-book", "single");
    src.textContent = "";
    [cover].concat(pages).forEach(function (f) {
      f.classList.remove("front", "back", "base", "l", "r", "s");
      f.style.pointerEvents = "";
      src.appendChild(f);
    });
    if (track) {
      track.parentNode.removeChild(track);
      track = null;
    }
    leaves = [];
    book = null;
    single = null;
    shown = null;
    navLinks.forEach(function (a) { a.removeAttribute("aria-current"); });
    if (face && face !== cover) face.scrollIntoView();
    else scrollTo(0, 0);
  }

  // Use the book only when everything fits at this window size and zoom.
  function fit(face) {
    if (!active) enable(face);
    if (!fits()) disable(face);
  }

  function layout() {
    unit = innerHeight;
    track.textContent = "";
    track.style.height = Math.round((steps * STEP + HOLD) * unit + unit) + "px";
    for (var k = 0; k <= steps; k++) {
      var s = el("snap");
      s.style.top = snapTop(k) + "px";
      track.appendChild(s);
    }
  }

  function clamp(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }
  function ease(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  // The book trails the scroll position at a capped speed, so a page turn takes
  // about TURN_SECONDS however fast the scroll or snap moves. The rests between
  // turns are crossed quickly so the turn starts without a pause.
  var TURN_SECONDS = 1.6;
  var REST_SPEED = 5; // screens per second while no page is moving
  var shown = null, lastT = 0, animating = false;

  function inTurn(x) {
    if (x <= HOLD || x >= steps * STEP) return false;
    return (x - HOLD) % STEP < FLIP;
  }

  function advance(now) {
    var target = scrollY / unit;
    // Clamp so a dropped frame or a background tab cannot jump the book.
    var dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (shown === null) shown = target;
    var diff = target - shown;
    if (!isFinite(diff) || Math.abs(diff) < 0.0005) {
      shown = target;
      return false;
    }
    // Long jumps (chapter links) speed up so they do not crawl through every page.
    var boost = Math.max(1, Math.abs(diff) / STEP);
    var speed = (inTurn(shown) ? FLIP / TURN_SECONDS : REST_SPEED) * boost;
    var move = Math.min(Math.abs(diff), speed * dt);
    shown += diff > 0 ? move : -move;
    return true;
  }

  function update(now) {
    ticking = false;
    if (!active) return;
    var moving = advance(now || performance.now());
    animating = moving;
    if (moving) requestUpdate();
    var s = shown;
    var done = 0;

    leaves.forEach(function (L) {
      var t = clamp((s - (HOLD + L.i * STEP)) / FLIP);
      var e = ease(t);
      if (e === 1) done++;
      if (e !== L.e) {
        L.e = e;
        L.node.style.transform = "rotateY(" + (-180 * e).toFixed(2) + "deg)";
        L.node.style.zIndex = e > 0.5 ? 10 + L.i : 10 + steps - L.i;
        L.node.style.setProperty("--shade", Math.sin(e * Math.PI).toFixed(3));
      }
    });

    // Only the two faces in view take clicks; hidden ones would swallow them.
    leaves.forEach(function (L) {
      var flipped = L.e === 1;
      L.node.style.visibility = (single && flipped) || (flipped && L.i < done - 1) ? "hidden" : "";
      L.front.style.pointerEvents = L.e === 0 && L.i === done ? "auto" : "none";
      L.back.style.pointerEvents = flipped && L.i === done - 1 ? "auto" : "none";
    });
    base.style.pointerEvents = done === steps ? "auto" : "none";

    // Closed book sits centred on its cover, then slides over as it opens.
    var open = leaves[0].e;
    if (single) {
      book.style.transform = "scale(" + (0.94 + 0.06 * open).toFixed(4) + ")";
    } else {
      book.style.transform = "translateX(" + (-25 * (1 - open)).toFixed(3) + "%) scale(" + (0.92 + 0.08 * open).toFixed(4) + ")";
      // The left back cover unfolds from the spine under the cover, at the cover's
      // projected width, so it never shows before the cover lands on it.
      var unfold = Math.max(0, -Math.cos(Math.PI * open));
      boardL.style.opacity = unfold > 0 ? 1 : 0;
      boardL.style.transform = "scaleX(" + unfold.toFixed(4) + ")";
    }

    var k = currentSnap();
    var chapter = chapterOfSnap(k);
    navLinks.forEach(function (a) {
      if (chapterOfSnap(snapOfChapter(+a.getAttribute("data-go"))) === chapter) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });

    var max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    if (bar) bar.style.transform = "scaleX(" + Math.min(1, scrollY / max).toFixed(4) + ")";
    if (hint) {
      hint.textContent = s < HOLD ? "Scroll to open" : "Scroll to turn the page";
      hint.style.opacity = done === steps ? 0 : 1;
    }
  }

  function requestUpdate() {
    if (!ticking) {
      ticking = true;
      // A new motion after a rest starts its clock now, not at the last frame.
      if (!animating) lastT = performance.now();
      requestAnimationFrame(update);
    }
  }

  function goSnap(k, instant) {
    k = Math.max(0, Math.min(steps, k));
    scrollTo({ top: snapTop(k), behavior: instant ? "auto" : "smooth" });
  }

  // Chapter links in the bar and the contents page.
  document.addEventListener("click", function (ev) {
    if (!active) return; // plain layout: links scroll to their anchors
    var a = ev.target.closest && ev.target.closest("[data-go]");
    if (a) {
      ev.preventDefault();
      goSnap(snapOfChapter(+a.getAttribute("data-go")));
      return;
    }
    if (ev.target.closest && ev.target.closest(".cover") && currentSnap() === 0) {
      goSnap(snapOfChapter(1));
    }
  });

  // Left and right arrows turn one page.
  document.addEventListener("keydown", function (ev) {
    if (!active || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === "ArrowRight") { ev.preventDefault(); goSnap(currentSnap() + 1); }
    else if (ev.key === "ArrowLeft") { ev.preventDefault(); goSnap(currentSnap() - 1); }
  });

  // Tabbing into a page that is not open turns the book to it.
  src.addEventListener("focusin", function (ev) {
    if (!active) return;
    var face = ev.target.closest(".face");
    if (!face) return;
    var k = face === cover ? 0 : snapOfPage(pages.indexOf(face));
    if (k !== currentSnap()) {
      goSnap(k, true);
      shown = null; // show the focused page at once rather than turning to it
      update();
    }
  });

  var lastW = innerWidth, lastH = innerHeight;
  addEventListener("resize", function () {
    // Mobile URL bars change the height a little while scrolling; ignore that.
    if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 120) return;
    lastW = innerWidth;
    lastH = innerHeight;
    var face = currentFace();
    if (!active) {
      fit(face); // zoomed back out: the book may fit again
      return;
    }
    var k = currentSnap();
    if (isSingle() !== single) {
      build();
    } else {
      layout();
      scrollTo(0, snapTop(k));
    }
    if (!fits()) {
      disable(face); // zoomed in: pages no longer hold their content
      return;
    }
    leaves.forEach(function (L) { L.e = -1; });
    shown = null; // jump to the new layout instead of animating to it
    update();
  });
  addEventListener("scroll", requestUpdate, { passive: true });

  var HASH = { "#cover": 0, "#a": 1, "#b": 2, "#c": 3, "#d": 4, "#contact": 5 };
  addEventListener("hashchange", function () {
    if (active && location.hash in HASH) goSnap(snapOfChapter(HASH[location.hash]));
  });

  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  var startChapter = HASH[location.hash] || 0;
  var startFace = startChapter === 0 ? cover : startChapter >= 5 ? pages[pages.length - 1] : pages[(startChapter - 1) * 2];
  fit(startFace);
  // The handwriting font loads after first paint and changes text size; check again.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      var face = currentFace();
      if (active && !fits()) disable(face);
      else if (!active) fit(face);
    });
  }
})();
