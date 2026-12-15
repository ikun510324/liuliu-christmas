(() => {
  const giftDialog = document.getElementById("gift-dialog");
  const finaleDialog = document.getElementById("finale-dialog");
  if (!giftDialog || !finaleDialog) return;

  function addDialogFallback(dialog) {
    if (typeof dialog.showModal === "function" && typeof dialog.close === "function") return;
    dialog.showModal = function showModalFallback() {
      this.__previousFocus = document.activeElement;
      this.setAttribute("open", "");
      this.setAttribute("aria-modal", "true");
      this.classList.add("is-fallback-open");
      const focusTarget = this.querySelector("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
      if (focusTarget) focusTarget.focus();
    };
    dialog.close = function closeFallback() {
      if (!this.open) return;
      this.removeAttribute("open");
      this.removeAttribute("aria-modal");
      this.classList.remove("is-fallback-open");
      this.dispatchEvent(new Event("close"));
      if (this.__previousFocus && typeof this.__previousFocus.focus === "function") this.__previousFocus.focus();
    };
  }

  addDialogFallback(giftDialog);
  addDialogFallback(finaleDialog);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const fallback = document.querySelector("dialog.is-fallback-open");
    if (fallback) fallback.close();
  });

  const giftButtons = Array.from(document.querySelectorAll(".gift-hotspot"));
  const finaleTrigger = document.getElementById("finale-trigger");
  const envelope = document.getElementById("final-envelope");
  const finalMessage = document.getElementById("final-message");
  const finalMessageSlot = document.getElementById("final-message-slot");
  const letterReread = document.getElementById("letter-reread");
  const letterClose = document.getElementById("letter-close");
  let finaleShown = false;
  let finaleTimer = 0;
  let letterRevealTimer = 0;

  function allGiftsOpened() {
    return giftButtons.length === 6 && giftButtons.every((button) => button.classList.contains("is-opened"));
  }

  function openFinale() {
    if (!allGiftsOpened() || finaleDialog.open) return;
    // 如果收礼人正拆看另一份礼物或确认重新开始，就把最后一封信再留一拍。
    if (giftDialog.open || document.querySelector(".reset-dialog[open]")) return;
    window.clearTimeout(finaleTimer);
    finaleShown = true;
    document.body.classList.add("finale-ready");
    finaleDialog.showModal();
    if (envelope) {
      try {
        envelope.focus({ preventScroll: true });
      } catch {
        envelope.focus();
      }
    }
  }

  finaleDialog.addEventListener("close", () => {
    document.dispatchEvent(new CustomEvent("christmas:finale-close"));
  });

  giftButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (!allGiftsOpened()) return;
      if (finaleTrigger) finaleTrigger.hidden = false;
    });
  });

  function offerFinale() {
    if (!allGiftsOpened()) return;
    if (finaleTrigger) finaleTrigger.hidden = false;
    if (finaleShown) return;
    window.clearTimeout(finaleTimer);
    // 留一拍给收礼人看一眼完整点亮的圣诞树，再打开最后的信。
    finaleTimer = window.setTimeout(openFinale, 1800);
  }

  giftDialog.addEventListener("close", offerFinale);
  if (finaleTrigger) finaleTrigger.addEventListener("click", openFinale);

  document.querySelectorAll(".finale-dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  });

  document.querySelectorAll(".finale-close").forEach((button) => {
    button.addEventListener("click", () => finaleDialog.close());
  });

  if (allGiftsOpened() && finaleTrigger) finaleTrigger.hidden = false;

  if (envelope && finalMessage && finalMessageSlot) {
    function animateLetterText() {
      finalMessage.classList.remove("is-visible");
      void finalMessage.offsetHeight;
      window.requestAnimationFrame(() => finalMessage.classList.add("is-visible"));
    }

    function revealLetter() {
      finalMessageSlot.setAttribute("aria-hidden", "false");
      finalMessageSlot.classList.add("is-visible");
      animateLetterText();
    }

    function foldLetter() {
      window.clearTimeout(letterRevealTimer);
      envelope.setAttribute("aria-expanded", "false");
      envelope.classList.remove("is-open");
      finalMessageSlot.setAttribute("aria-hidden", "true");
      finalMessageSlot.classList.remove("is-visible");
      try {
        envelope.focus({ preventScroll: true });
      } catch {
        envelope.focus();
      }
    }

    envelope.addEventListener("click", () => {
      if (envelope.getAttribute("aria-expanded") === "true") return;
      envelope.setAttribute("aria-expanded", "true");
      envelope.classList.add("is-open");
      window.clearTimeout(letterRevealTimer);
      letterRevealTimer = window.setTimeout(revealLetter, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 560);
      document.dispatchEvent(new CustomEvent("christmas:finale-open"));
    });
    if (letterReread) letterReread.addEventListener("click", animateLetterText);
    if (letterClose) letterClose.addEventListener("click", foldLetter);
  }

  document.addEventListener("christmas:replay", () => {
    finaleShown = false;
    window.clearTimeout(finaleTimer);
    window.clearTimeout(letterRevealTimer);
    if (giftDialog.open) giftDialog.close();
    if (finaleDialog.open) finaleDialog.close();
    if (finaleTrigger) finaleTrigger.hidden = true;
    document.body.classList.remove("finale-ready");
    if (envelope) {
      envelope.setAttribute("aria-expanded", "false");
      envelope.classList.remove("is-open");
    }
    if (finalMessageSlot) {
      finalMessageSlot.setAttribute("aria-hidden", "true");
      finalMessageSlot.classList.remove("is-visible");
    }
    if (finalMessage) finalMessage.classList.remove("is-visible");
  });

  const art = document.getElementById("tree-art");
  if (art && window.CSS && CSS.supports("scale", "1")) {
    let zoom = 1;
    function setZoom(next) {
      zoom = Math.max(1, Math.min(1.18, next));
      art.style.scale = String(zoom);
      window.dispatchEvent(new CustomEvent("christmas:user-control"));
    }
    art.addEventListener("wheel", (event) => {
      if (Math.abs(event.deltaY) < 1) return;
      const pageScrollable = document.documentElement.scrollHeight > window.innerHeight + 2;
      if (pageScrollable && !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      setZoom(zoom + (event.deltaY < 0 ? .04 : -.04));
    }, { passive: false });
  }
})();
