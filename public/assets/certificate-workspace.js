(() => {
  const svgNS = 'http://www.w3.org/2000/svg';
  const isJsonType = response => ((response?.headers?.get?.('content-type') || '').toLowerCase().includes('json'));
  async function readJsonSafe(response) {
    if (!isJsonType(response)) return null;
    try { return await response.json(); } catch { return null; }
  }
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  window.DevHarbourCertificateWorkspace = {
    async mount(options) {
      const $ = id => document.getElementById((options.prefix || '') + id);
      const requestedId = !options.prefix && new URLSearchParams(location.search).get('id');
      let certificate, layout, recipient, credential;
      const tatva = options.event === 'tatva';
      const status = message => { $('status').textContent = options.messages?.[message] || message; };
      const headers = () => {
        const token = localStorage.getItem('dh_token') || localStorage.getItem('dh-auth-token');
        return { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) };
      };
      const optionsEndpoint = options.endpoint;

      async function call(path = '', fetchOptions = {}, expectJson = true) {
        const method = String(fetchOptions.method || 'GET').toUpperCase();
        const maxAttempts = method === 'GET' ? 2 : 1;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          let response;
          try {
            response = await fetch(optionsEndpoint + path, {
              ...fetchOptions, headers: headers(), credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(20000),
            });
          } catch {
            throw Error('The certificate service could not be reached. Please wait a moment and try again.');
          }
          const body = await readJsonSafe(response);
          const challenged = response.headers?.get?.('cf-mitigated') === 'challenge' || body?.category === 'upstream_challenge';
          if (challenged) throw Error('The certificate service is temporarily blocked by a verification check. Please wait a few seconds and try again.');
          const expectedType = expectJson ? Boolean(body) : (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() === 'application/pdf';
          const transient = response.status === 429 || response.status >= 502 || (response.ok && !expectedType);
          const retryHeader = response.headers.get('retry-after');
          const retrySeconds = retryHeader && /^\d+(?:\.\d+)?$/.test(retryHeader.trim())
            ? Number(retryHeader) : Math.max(0, (Date.parse(retryHeader) - Date.now()) / 1000) || 0;
          const waking = response.headers.get('x-render-routing') === 'hibernate-rate-limited';
          const retryDelay = Math.max(waking ? 45000 : 1200, retrySeconds * 1000);
          if (transient && attempt < maxAttempts && retryDelay <= 60000) {
            if (waking) status('The certificate service is waking up. Please wait…');
            await wait(retryDelay);
            continue;
          }
          if (!response.ok) {
            if (response.status === 401) {
              throw Error('Sign in with your registered email to manage this certificate.');
            }
            if (body && typeof body.error === 'string' && body.error.trim()) {
              throw Error(body.error);
            }
            if (response.status === 429) {
              throw Error('The certificate service is temporarily busy. Please wait a moment and try again.');
            }
            throw Error('The certificate service is temporarily unavailable. Please wait a moment and try again.');
          }
          if (!expectedType) throw Error('The certificate service returned an unexpected response. Please wait a moment and try again.');
          if (expectJson) return body;
          return response;
        }
      }

      if (options.event === 'tatva') {
        document.fonts?.ready.then(() => {
          if (certificate) render({ ...certificate, name: $('name').value });
        });
      }
      function element(tag, attributes) {
        const node = document.createElementNS(svgNS, tag);
        for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
        $('certificate-preview').appendChild(node);
        return node;
      }
      function field(id, definition) {
        return element('text', {
          id: (options.prefix || '') + id, x: definition.x, y: definition.baseline, fill: definition.color,
          'font-family': definition.font === 'calligraphy' ? '"Certificate Calligraphy", "Certificate Devanagari", cursive' : definition.font === 'script' ? '"Mrs Saint Delafield", "Segoe Script", "Certificate Devanagari", cursive' : definition.font === 'sans' ? 'Arial, Helvetica, sans-serif' : '"Times New Roman", Times, "Certificate Devanagari", serif',
          'font-weight': definition.weight || (definition.font === 'script' ? 400 : 700), 'font-size': definition.size, 'text-anchor': 'middle', 'xml:space': 'preserve',
        });
      }
      function fit(node, text, definition) {
        if (!node || !definition) return;
        node.textContent = text || '';
        node.setAttribute('font-size', definition.size);
        const width = node.getComputedTextLength();
        if (width > definition.maxWidth) node.setAttribute('font-size', definition.size * definition.maxWidth / width);
      }
      function render(value) {
        if (!layout) return;
        const name = value.name || '';
        let displayName = layout.uppercase ? name.toUpperCase() : name;
        if (options.event === 'tatva') displayName = name === name.toUpperCase()
          ? name.toLowerCase().replace(/(^|[\s'’\-])(\p{L})/gu, (_, separator, letter) => separator + letter.toUpperCase())
          : name;
        fit(recipient, displayName, layout.name);
        fit(credential, value.id, layout.credential);
      }
      function display(value, owner = false) {
        certificate = value;
        render(value);
        $('name').value = value.name || '';
        const canEdit = owner && (!tatva || !value.nameLocked);
        const canDownload = owner && (!tatva || value.nameLocked);
        $('name-form').hidden = !canEdit;
        $('download').hidden = !canDownload;
        $('download').disabled = !canDownload;
        $('save').disabled = !canEdit;
        $('share').disabled = !value.id;
        options.onDisplay?.(value, owner);
      }
      let ownerRequest = 0;
      function reset() {
        ownerRequest++;
        display({ name: '', id: '' });
        status(options.initialMessage || 'Enter your registration email to access your certificate.');
      }
      async function loadOwner() {
        const request = ++ownerRequest;
        const own = await call('', {}, true);
        if (!requestedId || own.id === requestedId) {
          if (request !== ownerRequest) return;
          display(own, true);
          status(tatva
            ? own.nameLocked ? 'Your name is locked. Your certificate is ready to download.' : 'Check the spelling. Saving your name locks it permanently.'
            : 'Your certificate is ready. Edit the name below and save to regenerate it.');
        }
      }
      $('name').addEventListener('input', () => {
        if (!certificate || !layout) return;
        render({ ...certificate, name: $('name').value });
        const changed = $('name').value !== certificate.name;
        $('download').disabled = changed || (tatva && !certificate.nameLocked);
        status(changed ? 'Name preview updated. Save the name before downloading.' : 'Your saved certificate is ready to download.');
      });
      $('name-form').addEventListener('submit', async event => {
        event.preventDefault();
        if (tatva && !window.confirm('Save this as the permanent name on your TATVA certificate?')) return;
        $('save').disabled = true;
        try {
          await call('/name', { method: 'PATCH', body: JSON.stringify({ name: $('name').value }) }, true);
          await loadOwner();
          if (!tatva) status('Name saved. Your certificate and PDF have been updated.');
        } catch (error) { status(error.message); }
        finally { $('save').disabled = tatva && Boolean(certificate?.nameLocked); }
      });
      $('download').addEventListener('click', async () => {
        $('download').disabled = true;
        try {
          const response = await call('/pdf', {}, false);
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = options.filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) { status(error.message); }
        finally { $('download').disabled = $('name').value !== certificate?.name; }
      });
      $('share').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(new URL(options.page + '?id=' + encodeURIComponent(certificate.id), location.origin).href);
          status('Verification link copied.');
        } catch { status('Unable to copy the verification link.'); }
      });
      $('name-form').hidden = $('download').hidden = true;

      async function ensureLayout() {
        if (layout) return;
        const response = await fetch('/assets/certificates/layouts.json?v=orcathon-signature-20261130', { signal: AbortSignal.timeout(15000) });
        const allLayouts = response.ok ? await readJsonSafe(response) : null;
        if (!allLayouts?.[options.event]) throw Error('The certificate template could not load. Please refresh.');
        layout = allLayouts[options.event];
        if (document.fonts) {
          await document.fonts.load((layout.name.weight || (layout.name.font === 'script' ? 400 : 700)) + ' 54px "Certificate Devanagari"');
          if (layout.name.font === 'calligraphy') await document.fonts.load('400 54px "Certificate Calligraphy"');
          if (layout.name.font === 'script') await document.fonts.load('400 54px "Mrs Saint Delafield"');
        }
        $('certificate-preview').setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
        element('image', { href: layout.template, x: 0, y: 0, width: layout.width, height: layout.height });
        if (layout.signature) {
          for (const [index, layer] of [layout.signature.cover, layout.signature].filter(Boolean).entries()) {
            element('image', { id: (options.prefix || '') + (index ? 'signature' : 'signature-cover'), href: layer.image, x: layer.x, y: layer.y, width: layer.width, height: layer.height });
          }
        }
        recipient = field('recipient', layout.name);
        credential = field('credential', layout.credential);
      }

      async function refresh() {
        try {
          await ensureLayout();
          if (options.prefix) {
            display({ name: '', id: '' });
            status('Checking your registration…');
          }
          const expected = ownerRequest + 1;
          try { await loadOwner(); }
          catch (error) { if (!requestedId && expected === ownerRequest) status(error.message); }
        } catch (error) {
          status(error.message);
        }
      }

      try {
        await ensureLayout();
        if (requestedId) {
          if (!options.idPattern.test(requestedId)) throw Error('Invalid certificate link.');
          const verified = await fetch(options.verify + encodeURIComponent(requestedId), { cache: 'no-store', signal: AbortSignal.timeout(20000) });
          const result = await readJsonSafe(verified);
          if (!verified.ok || !result?.verified) throw Error(result?.error || 'This certificate is invalid or unavailable.');
          const value = result.credential;
          display({ id: value.credential_id, name: value.recipient_name || '' });
          status('Verified participation certificate.');
        }
        if (options.autoLoad === false) reset();
        else await refresh();
      } catch (error) { status(error.message); }
      return { refresh, reset };
    },
  };
})();
