const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const rootDir = path.resolve(__dirname, '..');
const smoothScrollSource = fs.readFileSync(path.join(rootDir, 'public', 'assets', 'smooth-scroll.js'), 'utf8');
const lenisSource = fs.readFileSync(path.join(rootDir, 'public', 'assets', 'vendor', 'lenis', 'lenis.min.js'), 'utf8');
const publicHtml = fs.readFileSync(path.join(rootDir, 'public', 'index.html'), 'utf8');
const rootHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

test('index.html and public/index.html include Lenis smooth scroll assets and safe Back to Top markup', () => {
  assert.equal(rootHtml, publicHtml, 'Root index.html must stay synchronized with public/index.html');
  for (const tag of [
    '<script src="/assets/vendor/lenis/lenis.min.js" defer></script>',
    '<script src="/assets/smooth-scroll.js" defer></script>',
    'id="landing-back-to-top"',
    '.lenis.lenis-smooth{scroll-behavior:auto!important}',
  ]) {
    assert.ok(publicHtml.includes(tag), `Expected ${tag} in public/index.html`);
  }
  assert.ok(!publicHtml.includes('if (fromUserAction && window.history'), 'Broken inline Back to Top handler must stay removed');
  assert.ok(lenisSource.includes('globalThis.Lenis='), 'Bundled Lenis vendor library must define global Lenis');
});

test('smooth-scroll.js toggles wrapper between landing and window, handles reduced motion, and prevents modal capture', () => {
  function runScenario({ reducedMotion = false, hasLenis = true } = {}) {
    const classSet = new Set();
    let observerCallback = null;
    const mediaListeners = [];
    const clickListeners = [];
    const scrollCalls = [];
    const instances = [];

    const landing = {
      classList: {
        contains: name => classSet.has(name),
        add: name => classSet.add(name),
        remove: name => classSet.delete(name),
      },
      scrollTo: opts => scrollCalls.push({ target: 'landing', opts }),
    };
    const backToTop = {
      addEventListener: (type, fn) => { if (type === 'click') clickListeners.push(fn); },
    };

    const windowObj = {
      matchMedia: () => ({
        get matches() { return !reducedMotion; },
        addEventListener: (_type, fn) => mediaListeners.push(fn),
      }),
    };
    if (hasLenis) {
      windowObj.Lenis = function LenisMock(options) {
        this.options = options;
        this.destroyed = false;
        this.scrolledTo = [];
        this.scrollTo = pos => this.scrolledTo.push(pos);
        this.destroy = () => { this.destroyed = true; };
        instances.push(this);
      };
    }

    const context = {
      window: windowObj,
      document: {
        getElementById: id => {
          if (id === 'intro') return landing;
          if (id === 'landing-back-to-top') return backToTop;
          return null;
        },
      },
      MutationObserver: class {
        constructor(cb) { observerCallback = cb; }
        observe() {}
      },
    };
    vm.runInNewContext(smoothScrollSource, context);
    return {
      classSet,
      landing,
      instances,
      scrollCalls,
      triggerClassChange: () => observerCallback?.(),
      toggleMedia: () => { reducedMotion = !reducedMotion; mediaListeners.forEach(fn => fn()); },
      clickBackToTop: () => {
        let prevented = false;
        clickListeners.forEach(fn => fn({ preventDefault: () => { prevented = true; } }));
        return prevented;
      },
    };
  }

  const active = runScenario({ reducedMotion: false, hasLenis: true });
  assert.equal(active.instances.length, 1);
  assert.equal(active.instances[0].options.wrapper, active.landing);
  assert.equal(active.clickBackToTop(), true);
  assert.deepEqual(active.instances[0].scrolledTo, [0]);

  // Modal wrappers and search overlay must be excluded from Lenis wheel capture
  for (const selector of ['textarea', '.dh-modal-wrap', '.px-modal-dialog', '#sr', '[role="dialog"]', 'dialog']) {
    const allowed = active.instances[0].options.prevent({ matches: s => s.split(',').map(x => x.trim()).includes(selector) });
    assert.equal(allowed, true, `Expected prevent() to return true for ${selector}`);
  }
  assert.equal(active.instances[0].options.prevent({ matches: () => false }), false);

  // Dismissing #intro moves Lenis to window and destroys landing controller
  active.classSet.add('out');
  active.triggerClassChange();
  assert.equal(active.instances[0].destroyed, true);
  assert.equal(active.instances.length, 2);
  assert.equal(active.instances[1].options.wrapper.matchMedia !== undefined, true);

  // Reduced-motion or missing Lenis uses native landing.scrollTo fallback cleanly
  const reduced = runScenario({ reducedMotion: true, hasLenis: true });
  assert.equal(reduced.instances.length, 0);
  assert.equal(reduced.clickBackToTop(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(reduced.scrollCalls)), [{ target: 'landing', opts: { top: 0 } }]);

  // Toggling reduced-motion preference off initializes Lenis cleanly, and toggling back on destroys it
  reduced.toggleMedia();
  assert.equal(reduced.instances.length, 1);
  assert.equal(reduced.instances[0].destroyed, false);
  reduced.toggleMedia();
  assert.equal(reduced.instances[0].destroyed, true);

  const missing = runScenario({ reducedMotion: false, hasLenis: false });
  assert.equal(missing.clickBackToTop(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(missing.scrollCalls)), [{ target: 'landing', opts: { top: 0 } }]);
});
