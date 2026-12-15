(() => {
  const giftDialog = document.getElementById("gift-dialog");
  const finaleDialog = document.getElementById("finale-dialog");
  if (!giftDialog || !finaleDialog) return;
  const finaleCard = finaleDialog.querySelector(".finale-card");

  const giftButtons = Array.from(document.querySelectorAll(".gift-hotspot"));
  const finaleTrigger = document.getElementById("finale-trigger");
  const envelope = document.getElementById("final-envelope");
  const finalMessage = document.getElementById("final-message");
  const finalMessageSlot = document.getElementById("final-message-slot");
  const letterReread = document.getElementById("letter-reread");
  const letterClose = document.getElementById("letter-close");
  let finaleShown = false;
  let finaleTimer = 0;
  let finaleOpenedAt = 0;
  let letterRevealTimer = 0;
  let letterFlapTimer = 0;
  let letterCloseTimer = 0;
  let letterClosing = false;
  // 第七星在第六份拆完后约 1.4s 点亮、约 2.5s 完全亮起；3.6s 后再送来信封。
  // 若星星已经亮着（刷新 6/6 或刚关闭星愿弹窗），只留约 1.1s 的短呼吸。
  const FINALE_SEQUENCE_DELAY = 3600;
  const FINALE_RESUME_DELAY = 1100;
  const FINALE_REDUCED_DELAY = 500;

  function allGiftsOpened() {
    return giftButtons.length === 6 && giftButtons.every((button) => button.classList.contains("is-opened"));
  }

  function openFinale() {
    if (!allGiftsOpened() || finaleDialog.open) return;
    // 如果收礼人正拆看另一份礼物或确认重新开始，就先不打开最终信封。
    if (giftDialog.open || document.documentElement.classList.contains("gift-opening") ||
        document.querySelector(".reset-dialog[open], .star-dialog[open]")) return;
    window.clearTimeout(finaleTimer);
    finaleTimer = 0;
    finaleShown = true;
    document.body.classList.add("finale-ready");
    finaleDialog.showModal();
    finaleOpenedAt = performance.now();
    if (envelope) {
      try {
        envelope.focus({ preventScroll: true });
      } catch {
        envelope.focus();
      }
    }
  }

  finaleDialog.addEventListener("close", () => {
    window.clearTimeout(letterRevealTimer);
    window.clearTimeout(letterFlapTimer);
    window.clearTimeout(letterCloseTimer);
    letterClosing = false;
    if (finaleCard) finaleCard.classList.remove("is-letter-closing");
    if (envelope && finalMessageSlot && !finalMessageSlot.classList.contains("is-visible")) {
      envelope.setAttribute("aria-expanded", "false");
      envelope.classList.remove("is-open");
    }
    document.dispatchEvent(new CustomEvent("christmas:finale-close"));
  });

  function offerFinale() {
    if (!allGiftsOpened()) return;
    if (finaleTrigger) finaleTrigger.hidden = false;
    document.body.classList.add("finale-ready");
    if (finaleShown || !finaleIsReady()) return;
    window.clearTimeout(finaleTimer);
    const starAlreadyVisible = Boolean(document.getElementById("seventh-star") && !document.getElementById("seventh-star").hidden);
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? FINALE_REDUCED_DELAY
      : starAlreadyVisible ? FINALE_RESUME_DELAY : FINALE_SEQUENCE_DELAY;
    finaleTimer = window.setTimeout(openFinale, delay);
  }

  function finaleIsReady() {
    const treeStage = document.querySelector(".tree-stage");
    return Boolean(treeStage && treeStage.classList.contains("tree-complete"));
  }

  // 刷新后已经保存 6/6 时，等这次的开场结束、树完成后再开始自动开启的倒计时。
  document.addEventListener("christmas:all-gifts-ready", () => {
    if (allGiftsOpened()) offerFinale();
  });

  giftDialog.addEventListener("close", offerFinale);
  document.addEventListener("christmas:star-close", () => {
    if (allGiftsOpened() && !finaleDialog.open) offerFinale();
  });
  if (finaleTrigger) finaleTrigger.addEventListener("click", openFinale);

  document.querySelectorAll(".finale-dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog && performance.now() - finaleOpenedAt > 280) dialog.close();
    });
  });

  document.querySelectorAll(".finale-close").forEach((button) => {
    button.addEventListener("click", () => finaleDialog.close());
  });

  if (allGiftsOpened()) offerFinale();

  if (envelope && finalMessage && finalMessageSlot) {
    function focusEnvelope() {
      try {
        envelope.focus({ preventScroll: true });
      } catch {
        envelope.focus();
      }
    }

    function animateLetterText() {
      finalMessage.classList.remove("is-visible");
      void finalMessage.offsetHeight;
      window.requestAnimationFrame(() => finalMessage.classList.add("is-visible"));
    }

    function revealLetter() {
      finalMessageSlot.setAttribute("aria-hidden", "false");
      finalMessageSlot.removeAttribute("inert");
      finalMessageSlot.classList.add("is-visible");
      animateLetterText();
    }

    function foldLetter() {
      if (letterClosing) return;
      if (!finalMessageSlot.classList.contains("is-visible")) {
        envelope.setAttribute("aria-expanded", "false");
        envelope.classList.remove("is-open");
        focusEnvelope();
        return;
      }
      letterClosing = true;
      window.clearTimeout(letterRevealTimer);
      window.clearTimeout(letterFlapTimer);
      window.clearTimeout(letterCloseTimer);
      envelope.setAttribute("aria-expanded", "false");
      finalMessageSlot.setAttribute("aria-hidden", "true");
      finalMessageSlot.setAttribute("inert", "");
      finalMessageSlot.classList.remove("is-visible");
      finalMessage.classList.remove("is-visible");
      if (finaleCard) finaleCard.classList.add("is-letter-closing");
      focusEnvelope();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        envelope.classList.remove("is-open");
        if (finaleCard) finaleCard.classList.remove("is-letter-closing");
        letterClosing = false;
        return;
      }
      // 先让信纸向下收，再把信封翻盖合上；保持一次连贯的动作。
      letterFlapTimer = window.setTimeout(() => {
        letterFlapTimer = 0;
        envelope.classList.remove("is-open");
      }, 150);
      letterCloseTimer = window.setTimeout(() => {
        letterCloseTimer = 0;
        letterClosing = false;
        if (finaleCard) finaleCard.classList.remove("is-letter-closing");
      }, 760);
    }

    envelope.addEventListener("click", () => {
      if (envelope.getAttribute("aria-expanded") === "true" || letterClosing) return;
      window.clearTimeout(letterRevealTimer);
      window.clearTimeout(letterFlapTimer);
      window.clearTimeout(letterCloseTimer);
      if (finaleCard) finaleCard.classList.remove("is-letter-closing");
      letterClosing = false;
      envelope.setAttribute("aria-expanded", "true");
      envelope.classList.add("is-open");
      letterRevealTimer = window.setTimeout(revealLetter, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 480);
      document.dispatchEvent(new CustomEvent("christmas:finale-open"));
    });
    if (letterReread) letterReread.addEventListener("click", () => {
      if (letterClosing) return;
      animateLetterText();
    });
    if (letterClose) letterClose.addEventListener("click", foldLetter);
  }

  document.addEventListener("christmas:replay", () => {
    finaleShown = false;
    window.clearTimeout(finaleTimer);
    finaleTimer = 0;
    window.clearTimeout(letterRevealTimer);
    window.clearTimeout(letterFlapTimer);
    window.clearTimeout(letterCloseTimer);
    letterClosing = false;
    if (giftDialog.open) giftDialog.close();
    if (finaleDialog.open) finaleDialog.close();
    if (finaleTrigger) finaleTrigger.hidden = true;
    document.body.classList.remove("finale-ready");
    if (finaleCard) finaleCard.classList.remove("is-letter-closing");
    if (envelope) {
      envelope.setAttribute("aria-expanded", "false");
      envelope.classList.remove("is-open");
    }
    if (finalMessageSlot) {
      finalMessageSlot.setAttribute("aria-hidden", "true");
      finalMessageSlot.setAttribute("inert", "");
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
