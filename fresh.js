// ── Keeping an open page current, shared by index, voices, cyber, incidents and lawsuits ──
// An installed app on the iPad stays in memory for days and is never
// reloaded, so each page's data used to stay as it was when the app last
// started. Now the page asks for its data again whenever it comes back
// into view (or the window regains focus) and its copy is older than
// the freshness window.
//
// News that arrives while the reader is scrolled down is not drawn under
// them: a button at the bottom says how many items are new, and a tap
// draws them and goes to the top. Until then the page stays as it was.

const fresh = (() => {
  let button = null;
  let onTap = null;

  function ensureButton() {
    if (button) return button;
    const style = document.createElement('style');
    style.textContent = `
      .fresh-btn {
        position: fixed;
        left: 50%;
        bottom: calc(20px + env(safe-area-inset-bottom, 0px));
        transform: translateX(-50%);
        z-index: 400;
        display: none;
        align-items: center;
        gap: 0.45rem;
        padding: 0.6rem 1.1rem;
        border: 0;
        border-radius: 999px;
        background: var(--navy, #0C1B2A);
        color: #fff;
        font: 600 0.85rem 'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif;
        box-shadow: 0 6px 24px rgba(12, 27, 42, 0.28);
        cursor: pointer;
        animation: fresh-rise 0.25s ease-out;
      }
      .fresh-btn.on { display: inline-flex; }
      .fresh-btn .arrow { color: var(--red, #E63946); font-size: 1rem; line-height: 1; }
      .fresh-btn:focus-visible { outline: 2px solid var(--red, #E63946); outline-offset: 2px; }
      @keyframes fresh-rise {
        from { transform: translate(-50%, 12px); opacity: 0; }
        to { transform: translate(-50%, 0); opacity: 1; }
      }
      @media print { .fresh-btn { display: none !important; } }`;
    document.head.appendChild(style);
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'fresh-btn';
    button.setAttribute('aria-live', 'polite');
    button.addEventListener('click', () => {
      const run = onTap;
      hide();
      if (run) run();
      window.scrollTo({ top: 0 });
    });
    document.body.appendChild(button);
    return button;
  }

  // Shows "↑ 3 new stories"; tapping it calls show().
  function offer(count, singular, plural, show) {
    const b = ensureButton();
    b.innerHTML = '<span class="arrow" aria-hidden="true">&uarr;</span>' +
      count + ' ' + (count === 1 ? singular : plural);
    onTap = show;
    b.classList.add('on');
  }

  function hide() {
    onTap = null;
    if (button) button.classList.remove('on');
  }

  // Calls check() when the page is back in view and lastChecked() is
  // older than maxAge. One check at a time.
  function whenBack(maxAge, lastChecked, check) {
    let busy = false;
    async function maybe() {
      if (busy || document.visibilityState !== 'visible') return;
      if (Date.now() - lastChecked() < maxAge) return;
      busy = true;
      try { await check(); } finally { busy = false; }
    }
    document.addEventListener('visibilitychange', maybe);
    window.addEventListener('focus', maybe);
    window.addEventListener('pageshow', e => { if (e.persisted) maybe(); });
  }

  return { offer, hide, whenBack };
})();
