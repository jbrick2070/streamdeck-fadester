/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Fadester Help: one step per screen. Without this script every step shows, one under the other. */
(function () {
  "use strict";
  var root = document.documentElement;
  var tutorial = document.querySelector(".tutorial");
  if (!tutorial) return;
  var steps = Array.prototype.slice.call(tutorial.querySelectorAll(".step"));
  var links = Array.prototype.slice.call(tutorial.querySelectorAll(".step-list a"));
  var nav = tutorial.querySelector(".step-nav");
  // #all shows every step at once (for printing and for checking the pictures).
  if (!steps.length || !nav || location.hash === "#all") return;
  root.className += " js";
  var back = nav.querySelector(".btn-back");
  var next = nav.querySelector(".btn-next");
  var fill = nav.querySelector(".progress-fill");
  var current = 0;

  // A step's address: #step-N, or its own id (#hotkeys, an <a class="anchor"> in that step), which stays the same when
  // steps are added. -1 for anything else (a note after the steps: the browser scrolls to it as usual).
  function stepFromHash(hash) {
    var numbered = /^#step-(\d+)$/.exec(hash || "");
    if (numbered) return Number(numbered[1]) - 1;
    if (!/^#[A-Za-z][A-Za-z0-9_-]*$/.test(hash || "")) return -1;
    for (var i = 0; i < steps.length; i++) {
      var anchor = steps[i].querySelector("a.anchor");
      if (anchor && anchor.id === hash.slice(1)) return i;
    }
    return -1;
  }

  function show(index, focus, keepHash) {
    current = Math.max(0, Math.min(steps.length - 1, index));
    steps.forEach(function (step, i) { step.classList.toggle("current", i === current); });
    links.forEach(function (link, i) {
      link.classList.toggle("current", i === current);
      link.classList.toggle("done", i < current);
      if (i === current) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    });
    back.disabled = current === 0;
    next.disabled = current === steps.length - 1;
    fill.style.width = ((current + 1) / steps.length) * 100 + "%";
    // Safari refuses replaceState on file:// pages (the Mac's offline help): the step still changes.
    try {
      if (!keepHash && history.replaceState) history.replaceState(null, "", "#step-" + (current + 1));
    } catch (error) {
      /* the address keeps its old step; nothing else depends on it */
    }
    if (focus) {
      var title = steps[current].querySelector(".step-title");
      if (title) { title.setAttribute("tabindex", "-1"); title.focus({ preventScroll: true }); }
    }
  }

  links.forEach(function (link, i) {
    link.addEventListener("click", function (event) { event.preventDefault(); show(i, true); });
  });
  nav.addEventListener("click", function (event) {
    var go = event.target && event.target.getAttribute && event.target.getAttribute("data-go");
    if (go) show(current + Number(go), true);
  });
  // The arrow keys move between steps while the steps have the focus (a step's title, link or button) or nothing has it
  // (a fresh page), so they still work as usual in the language list, on its links, in any field and in anything
  // in the steps that scrolls sideways.
  document.addEventListener("keydown", function (event) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    var at = document.activeElement;
    var free = !at || at === document.body || at === root;
    var inSteps = at && tutorial.contains(at) && !/^(INPUT|SELECT|TEXTAREA)$/.test(at.tagName) && !at.isContentEditable;
    if (!free && !inSteps) return;
    // Something focusable in the steps that scrolls sideways (not a step's title): the browser scrolls it.
    if (inSteps && !at.classList.contains("step-title") && at.scrollWidth > at.clientWidth &&
      /^(auto|scroll)$/.test(getComputedStyle(at).overflowX)) return;
    event.preventDefault();
    show(current + (event.key === "ArrowRight" ? 1 : -1), true);
  });
  // A link to another step of this page (#playlist) shows that step.
  if (window.addEventListener) {
    window.addEventListener("hashchange", function () {
      var at = stepFromHash(location.hash);
      if (at >= 0) show(at, true, true);
    });
  }
  var start = stepFromHash(location.hash);
  // #<stepId> and a note's address stay in the address bar; no address (or #step-N) gets #step-N.
  var own = location.hash && !/^#step-\d+$/.test(location.hash);
  show(start >= 0 ? start : 0, false, own);
  if (start < 0 && own && document.getElementById) {
    // A note after the steps (vjster.html#not-connected): hiding the other steps moved it, so it is scrolled to again.
    var target = document.getElementById(location.hash.slice(1));
    if (target && target.scrollIntoView) target.scrollIntoView();
  }
})();
