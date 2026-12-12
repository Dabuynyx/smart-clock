// Web browser fallback for the Media tab when running outside the native macOS/Electron app.
(function () {
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) return;

  function toYouTubeEmbed(url) {
    try {
      const u = new URL(url);
      if (u.hostname.includes('youtu.be')) {
        const id = u.pathname.slice(1).split('/')[0];
        return id ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1` : null;
      }
      if (u.hostname.includes('youtube.com')) {
        const v = u.searchParams.get('v');
        if (v) return `https://www.youtube-nocookie.com/embed/${v}?autoplay=1`;
        const list = u.searchParams.get('list');
        if (list) return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(list)}&autoplay=1`;
        const m = u.pathname.match(/^\/(embed|shorts|live)\/([^/?]+)/);
        if (m) return `https://www.youtube-nocookie.com/embed/${m[2]}?autoplay=1`;
      }
    } catch {}
    return null;
  }

  let currentUrl = 'https://www.youtube.com';

  function renderWebMedia(url) {
    const anchor = document.getElementById('media-viewport-anchor');
    if (!anchor) return;
    currentUrl = url || currentUrl;
    const embed = toYouTubeEmbed(currentUrl);
    if (embed) {
      anchor.innerHTML = `<iframe src="${embed}" style="width:100%;height:100%;border:0;border-radius:12px;" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
      return;
    }
    const safeUrl = currentUrl.replace(/"/g, '&quot;');
    anchor.innerHTML = `
      <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center;color:#e5e7eb;font-family:system-ui,-apple-system,sans-serif;">
        <div style="font-size:18px;font-weight:600;">Play a YouTube video right here</div>
        <div style="font-size:13px;color:#9ca3af;max-width:460px;">Browsers block embedding full YouTube/Google homepages inside a web page, but any YouTube video or playlist link plays directly here.</div>
        <div style="display:flex;gap:8px;width:100%;max-width:480px;">
          <input id="web-yt-input" type="text" placeholder="Paste a YouTube video or playlist link..." style="flex:1;padding:10px 14px;border-radius:10px;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.06);color:#fff;font-size:14px;outline:none;">
          <button id="web-yt-play" style="padding:10px 18px;border-radius:10px;border:0;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;">Play</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:4px;">
          <a href="${safeUrl}" target="_blank" rel="noopener" style="padding:8px 14px;border-radius:8px;background:rgba(255,255,255,0.1);color:#fff;text-decoration:none;font-size:13px;">Open in new tab ↗</a>
          <a href="https://github.com/Dabuynyx/smart-clock/releases/latest" target="_blank" rel="noopener" style="padding:8px 14px;border-radius:8px;background:rgba(255,255,255,0.06);color:#93c5fd;text-decoration:none;font-size:13px;">Download Desktop App (full browser)</a>
        </div>
      </div>`;
    const input = anchor.querySelector('#web-yt-input');
    const play = () => {
      const val = input.value.trim();
      if (!val) return;
      const full = val.startsWith('http') ? val : 'https://' + val;
      if (toYouTubeEmbed(full)) renderWebMedia(full);
      else window.open(full, '_blank', 'noopener');
    };
    anchor.querySelector('#web-yt-play').addEventListener('click', play);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') play(); });
  }

  window.webkit = window.webkit || {};
  window.webkit.messageHandlers = window.webkit.messageHandlers || {};
  window.webkit.messageHandlers.mediaNav = {
    postMessage(msg) {
      if (!msg || !msg.action) return;
      if (msg.action === 'load' && msg.url) {
        renderWebMedia(msg.url);
      } else if (msg.action === 'updateFrame' && msg.visible) {
        const anchor = document.getElementById('media-viewport-anchor');
        if (anchor && !anchor.hasChildNodes()) renderWebMedia(currentUrl);
      } else if (msg.action === 'reload') {
        renderWebMedia(currentUrl);
      } else if (msg.action === 'closeMedia') {
        const anchor = document.getElementById('media-viewport-anchor');
        if (anchor) anchor.innerHTML = '';
      }
    },
  };

  renderWebMedia(currentUrl);
})();
