(function () {
  if (window.__PPFUTURE_DOUBAO_BRIDGE__) return;
  window.__PPFUTURE_DOUBAO_BRIDGE__ = true;

  const EVENT_NAME = 'ppfuture:doubao-api';
  const matchUrl = (url) =>
    typeof url === 'string' &&
    /\/im\/(chain\/recent_conv|conversation\/info|chain\/single)/.test(url);

  const emit = (detail) => {
    try {
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail }));
    } catch {
      // ignore bridge dispatch failures
    }
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__ppfutureMeta = { method, url };
    return originalOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const meta = this.__ppfutureMeta || {};
    if (matchUrl(meta.url)) {
      this.addEventListener('loadend', () => {
        emit({
          url: meta.url,
          method: meta.method || 'GET',
          body: typeof body === 'string' ? body : '',
          status: this.status,
          responseText: typeof this.responseText === 'string' ? this.responseText : '',
        });
      });
    }
    return originalSend.apply(this, arguments);
  };
})();
