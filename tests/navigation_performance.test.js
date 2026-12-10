const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const html = fs.readFileSync('public/index.html', 'utf8');

test('Hackathons menu opens its view and retains native navigation during incomplete startup', () => {
  const source = html.slice(html.indexOf('function openMenuDestination(event)'), html.indexOf('const mobNavToggle'));
  let prevented = 0, shown = 0, history = 0, assigned;
  const item = { tagName: 'A', dataset: { page: 'hack' }, href: 'https://devharbour.in/hack', pathname: '/hack', search: '', hash: '', closest: () => null };
  const event = { button: 0, target: { closest: () => item }, preventDefault() { prevented++; } };
  let available = true;
  const context = vm.createContext({
    document: { getElementById: id => id === 'v-hack' && available ? {} : null },
    location: { pathname: '/', search: '', hash: '', assign(url) { assigned = url; } },
    history: { pushState() { history++; } },
    window: { show(view, userAction, updateHistory) { assert.equal(view, 'hack'); assert.equal(userAction, true); assert.equal(updateHistory, false); shown++; } },
  });
  vm.runInContext(source, context);
  context.openMenuDestination(event);
  assert.equal(shown, 1);
  assert.equal(history, 1);
  assert.equal(prevented, 1);
  context.window.show = undefined;
  context.openMenuDestination(event);
  assert.equal(prevented, 1, 'Links remain native while the app is not ready');
  context.window.show = () => { throw Error('View initialization failed'); };
  available = false;
  context.openMenuDestination(event);
  assert.equal(prevented, 1, 'A missing view must not swallow the link');
  available = true;
  context.openMenuDestination(event);
  assert.equal(assigned, item.href);
  assert.equal(history, 1, 'Failed view initialization must not push a blank route');
  item.dataset = { menuAction: 'profile-page' };
  context.currentUser = { id: 'qa' };
  context.openMenuDestination(event);
  assert.equal(assigned, '/profile', 'Profile links work before the deferred profile renderer is ready');
});

test('Direct Hackathons entry can display its static content before the main application', () => {
  const script = html.match(/<script>\s*\/\/ Make the public event page readable[\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g, '');
  for (const path of ['/hack', '/hack/', '/']) {
    const document = { documentElement: { dataset: {} } };
    vm.runInNewContext(script, { document, location: { pathname: path } });
    assert.equal(document.documentElement.dataset.entryView, path.startsWith('/hack') ? 'hack' : undefined);
  }
  assert.ok(html.indexOf('dataset.entryView') < html.indexOf('id="site-navbar"'));
  assert.ok(html.includes('html[data-entry-view="hack"] #v-hack{display:block}'));
});

test('Profile asset references match their content and hero artwork stays outside the HTML', () => {
  for (const [file, kind] of [['profile-ecosystem.css', 'style'], ['profile-ecosystem.js', 'script']]) {
    const content = fs.readFileSync('public/assets/' + file, 'utf8').replace(/\r\n/g, '\n');
    const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 12);
    assert.ok(html.includes('/assets/' + file + '?v=' + hash));
    const block = html.match(new RegExp('<!-- profile-bundle-' + kind + ':start -->[\\s\\S]*?<!-- profile-bundle-' + kind + ':end -->'))[0];
    assert.ok(block.length < 220, 'Reusable profile code should not be copied into every page response');
  }
  const artwork = fs.readFileSync('public/assets/devharbour-hero.webp');
  assert.equal(artwork.toString('ascii', 0, 4), 'RIFF');
  assert.equal(artwork.toString('ascii', 8, 12), 'WEBP');
  assert.ok(!html.includes('data:image/webp;base64,'));
});

test('A single live connection handles events once and pauses when the page is hidden', () => {
  const source = fs.readFileSync('public/assets/live-events.js', 'utf8');
  const documentEvents = {}, windowEvents = {}, streams = [], messages = [];
  let paints = 0, refreshed = 0, snapshots = 0;
  class Stream {
    constructor(url) { assert.equal(url, '/api/events'); streams.push(this); }
    close() { this.closed = true; }
  }
  const document = { hidden: false, addEventListener(name, fn) { documentEvents[name] = fn; } };
  const serverVotes = Object.create(null);
  vm.runInNewContext(source, {
    EventSource: Stream, location: { protocol: 'https:' }, document, serverVotes,
    window: { addEventListener(name, fn) { windowEvents[name] = fn; } },
    toast(message) { messages.push(message); }, rp() { paints++; },
    refreshVisibleLeaderboard() { refreshed++; }, projectLikesRefresh: 0,
    refreshFeaturedLikes() { snapshots++; }, loadOrcathonGallery() { snapshots++; },
  });
  assert.equal(streams.length, 1);
  windowEvents.pageshow();
  assert.equal(streams.length, 1);
  streams[0].onmessage({ data: JSON.stringify({ type: 'project_voted', projectTitle: 'Build', votesCount: 9 }) });
  assert.equal(serverVotes.Build, 9);
  assert.equal(paints, 1);
  streams[0].onmessage({ data: JSON.stringify({ type: 'challenge_solved', data: { username: 'QA', title: 'Two Sum' } }) });
  assert.equal(messages.length, 1);
  assert.equal(refreshed, 1);
  document.hidden = true;
  documentEvents.visibilitychange();
  assert.equal(streams[0].closed, true);
  documentEvents.visibilitychange();
  assert.equal(streams.length, 1);
  document.hidden = false;
  documentEvents.visibilitychange();
  assert.equal(streams.length, 2);
  assert.equal(snapshots, 2, 'Catch up votes once after resuming');
  windowEvents.pageshow();
  assert.equal(streams.length, 2);
  windowEvents.pagehide();
  assert.equal(streams[1].closed, true);
  assert.equal((html.match(/new EventSource/g) || []).length, 0);
});

test('Winner orbit stops rendering offscreen, after dismissal, and with reduced motion', () => {
  const start = html.indexOf('/* Winner cards: revolve');
  const source = html.slice(start, html.indexOf('</script>', start));
  for (const reduced of [false, true]) {
    const frames = new Map(), listeners = {}, observers = {};
    let nextFrame = 0, hidden = false, paints = 0;
    const card = { addEventListener() {} };
    const group = { dataset: { th: 0, k: 1 }, classList: { toggle() {} }, style: { setProperty() { paints++; } }, querySelector: () => card };
    const intro = { isConnected: true, classList: { contains: () => hidden } };
    const scene = { clientWidth: 1200, clientHeight: 700, querySelectorAll: () => [group] };
    vm.runInNewContext(source, {
      document: { hidden: false, getElementById: id => ({ dhw: scene, intro, dhwTrack: { style: {} } })[id], addEventListener(name, fn) { listeners[name] = fn; } },
      matchMedia: () => ({ matches: reduced }), performance: { now: () => 0 },
      requestAnimationFrame(fn) { frames.set(++nextFrame, fn); return nextFrame; }, cancelAnimationFrame(id) { frames.delete(id); },
      IntersectionObserver: class { constructor(fn) { observers.intersection = fn; } observe() {} },
      MutationObserver: class { constructor(fn) { observers.mutation = fn; } observe() {} },
      addEventListener() {}, setTimeout, clearTimeout,
    });
    assert.equal(frames.size, 0);
    observers.intersection([{ isIntersecting: true }]);
    assert.equal(frames.size, reduced ? 0 : 1);
    const before = paints;
    if (!reduced) {
      const [id, fn] = frames.entries().next().value;
      frames.delete(id); fn(16);
      assert.equal(paints, before, 'Orbit should not repaint at 60 fps');
    }
    hidden = true;
    observers.mutation();
    assert.equal(frames.size, 0);
    observers.intersection([{ isIntersecting: false }]);
    assert.equal(frames.size, 0);
  }
});

test('Hackathon covers limit particle work and stop drawing when hidden', () => {
  const at = html.indexOf("for (const cover of document.querySelectorAll('.hack-cover'))");
  const start = html.lastIndexOf('<script>', at) + '<script>'.length;
  const source = html.slice(start, html.indexOf('</script>', at));
  const frames = new Map(), observers = {};
  let nextFrame = 0, canvases = 0, paints = 0;
  const context = { clearRect() {}, setTransform() {}, fillRect() { paints++; } };
  const lettering = { fillText() {}, getImageData: () => ({ data: new Uint8Array(600 * 240 * 4).fill(255) }) };
  const cover = { clientWidth: 600, clientHeight: 240, dataset: { name: 'TATVA' }, append() {}, addEventListener() {} };
  const document = { hidden: false, querySelectorAll: () => [cover], addEventListener() {}, createElement() {
    const drawing = canvases++ === 0;
    return { setAttribute() {}, getContext: () => drawing ? context : lettering };
  } };
  vm.runInNewContext(source, {
    document, devicePixelRatio: 3, getComputedStyle: () => ({ getPropertyValue: () => '#333' }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    ResizeObserver: class { constructor(fn) { observers.resize = fn; } observe() {} },
    IntersectionObserver: class { constructor(fn) { observers.intersection = fn; } observe() {} },
    requestAnimationFrame(fn) { frames.set(++nextFrame, fn); return nextFrame; },
  });
  observers.resize();
  assert.ok(paints <= 2000);
  observers.intersection([{ isIntersecting: true }]);
  let [id, fn] = frames.entries().next().value;
  frames.delete(id); const initialPaints = paints; fn(16);
  assert.equal(paints, initialPaints);
  [id, fn] = frames.entries().next().value;
  frames.delete(id); fn(40);
  assert.ok(paints - initialPaints <= 2000);
  document.hidden = true;
  [id, fn] = frames.entries().next().value;
  frames.delete(id); const before = paints; fn(80);
  assert.equal(paints, before);
  assert.equal(frames.size, 0);
});
