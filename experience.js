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

  const title = document.getElementById("gift-dialog-title");
  const kicker = document.getElementById("gift-dialog-kicker");
  const message = document.getElementById("gift-dialog-message");
  const progress = document.getElementById("gift-dialog-progress");
  const icon = document.querySelector(".gift-dialog-icon");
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

  const wishes = [
    { title: "愿你常有欢喜", text: "愿平凡的日子里，也常有值得期待的小小欢喜。" },
    { title: "愿你心有方向", text: "愿每一次勇敢出发，都带你更靠近喜欢的生活。" },
    { title: "愿你被温柔照亮", text: "愿你遇见善意，也记得把温柔留给自己。" },
    { title: "愿你所愿皆有回响", text: "愿认真许下的心愿，在恰好的时刻开出花来。" },
    { title: "愿你永远闪光", text: "愿你眼里有光，心中有暖，走自己的路也自在明亮。" }
  ];

  function showWish(wish, index) {
    giftDialog.classList.add("is-wish");
    kicker.textContent = "一颗星星的祝愿";
    title.textContent = wish.title;
    message.textContent = wish.text;
    progress.textContent = "星愿 " + String(index + 1).padStart(2, "0") + " / " + wishes.length;
    if (icon) icon.textContent = "✧";
    if (!giftDialog.open) giftDialog.showModal();
  }

  document.querySelectorAll(".wish-star").forEach((button) => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.wish);
      const wish = wishes[index];
      if (!wish) return;
      button.classList.remove("is-active");
      void button.offsetWidth;
      button.classList.add("is-active");
      showWish(wish, index);
    });
  });

  function allGiftsOpened() {
    return giftButtons.length === 6 && giftButtons.every((button) => button.classList.contains("is-opened"));
  }

  function openFinale() {
    if (!allGiftsOpened() || finaleDialog.open) return;
    finaleShown = true;
    document.body.classList.add("finale-ready");
    finaleDialog.showModal();
  }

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
    finaleTimer = window.setTimeout(openFinale, 420);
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

  const art = document.getElementById("tree-art");
  const zoomControls = document.querySelector(".tree-controls");
  const zoomValue = document.getElementById("tree-zoom-value");
  if (art && zoomControls && zoomValue) {
    if (!window.CSS || !CSS.supports("scale", "1")) {
      zoomControls.hidden = true;
    } else {
      let zoom = 1;
      function setZoom(next) {
        zoom = Math.max(1, Math.min(1.18, next));
        art.style.scale = String(zoom);
        zoomValue.textContent = Math.round(zoom * 100) + "%";
        window.dispatchEvent(new CustomEvent("christmas:user-control"));
      }
      zoomControls.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-zoom]");
        if (!button) return;
        setZoom(zoom + (button.dataset.zoom === "in" ? .06 : -.06));
      });
      art.addEventListener("wheel", (event) => {
        if (Math.abs(event.deltaY) < 1) return;
        event.preventDefault();
        setZoom(zoom + (event.deltaY < 0 ? .04 : -.04));
      }, { passive: false });
    }
  }
})();
