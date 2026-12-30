import test from 'node:test';
import assert from 'node:assert/strict';
import { createRenderScheduler, settingsChanges, settingsRegions } from '../render-scheduler.js';
import { textInputVisible } from '../text-stats.js';
import { measureRender, renderPerformance } from '../render-performance.js';
import { syncControlColors } from '../ui.js';

function fixture(render = async () => {}) {
    let open = false, page = 'current';
    const frames = [], calls = [], errors = [];
    const queue = createRenderScheduler({
        visible: region => open && (region === 'view' || region === page),
        schedule: callback => frames.push(callback),
        render: async (regions, reason) => { calls.push({ regions: [...regions], reason }); await render(); },
        onError: error => errors.push(error),
    });
    return { queue, frames, calls, errors, open(value = true) { open = value; }, page(value) { page = value; }, async frame() { frames.shift()?.(); await new Promise(resolve => setImmediate(resolve)); } };
}
test('hidden requests do no DOM work or frame scheduling, retain dirty regions and refresh on opening', async () => {
    const f = fixture();
    for (let i = 0; i < 50; i++) await f.queue.request('background', ['current', 'history', 'view']);
    assert.equal(f.frames.length, 0); assert.equal(f.calls.length, 0);
    f.open(); f.queue.wake(); await f.frame();
    assert.deepEqual(f.calls[0].regions, ['current', 'view']);
    f.page('history'); f.queue.wake(); await f.frame();
    assert.deepEqual(f.calls[1].regions, ['history']);
});
test('one frame merges synchronous requests and causes; page changes never render hidden pages', async () => {
    const f = fixture(); f.open();
    const a = f.queue.request('notify', ['current', 'view']);
    const b = f.queue.request('message', ['current', 'history']);
    assert.equal(f.frames.length, 1); assert.equal(f.calls.length, 0);
    await f.frame(); await Promise.all([a, b]);
    assert.equal(f.calls.length, 1); assert.equal(f.calls[0].reason, 'notify,message');
    const c = f.queue.request('close-before-frame', ['current']); f.open(false);
    await f.frame(); await c; assert.equal(f.calls.length, 1);
});
test('in-flight updates serialize, retain new dirtiness, and never overlap renderers', async () => {
    let release; const f = fixture(() => new Promise(resolve => { release = resolve; })); f.open();
    const first = f.queue.request('first', ['current']);
    f.frames.shift()(); await Promise.resolve();
    const second = f.queue.request('second', ['current']);
    assert.equal(f.calls.length, 1); assert.equal(f.frames.length, 0);
    release(); await first; assert.equal(f.frames.length, 1);
    f.frames.shift()(); await Promise.resolve(); release(); await second;
    assert.equal(f.calls.length, 2);
});
test('failed renderer releases callers and later frames still work', async () => {
    let fail = true; const f = fixture(async () => { if (fail) throw Error('fixture'); }); f.open();
    const a = f.queue.request('failure', ['current']); await f.frame(); await a;
    assert.equal(f.errors.length, 1); fail = false;
    const b = f.queue.request('retry', ['current']); await f.frame(); await b; assert.equal(f.calls.length, 2);
});
test('settings dependencies detect nested edits and deletions without depending on host saves', () => {
    const config = { enabled: true, prompts: { task: 'fixture' }, modelTags: [] };
    const initial = settingsChanges(null, config).next;
    for (let i = 0; i < 100; i++) assert.deepEqual(settingsChanges(initial, config).changed, []);
    config.prompts.task = 'edited'; delete config.enabled;
    assert.deepEqual(settingsChanges(initial, config).changed.sort(), ['enabled', 'prompts']);
});
test('100 unrelated settings-save events produce zero render calls with the panel open', async () => {
    const f = fixture(); f.open();
    const settings = { enabled: true, prompts: { task: 'fixture' } };
    let baseline = settingsChanges(null, settings).next;
    for (let i = 0; i < 100; i++) {
        const delta = settingsChanges(baseline, settings); baseline = delta.next;
        const regions = settingsRegions(delta.changed, false);
        if (regions.length) await f.queue.request('SETTINGS_UPDATED', regions);
    }
    assert.equal(f.frames.length, 0); assert.equal(f.calls.length, 0);
});
test('settings changes route to their dependencies, not the current workspace unconditionally', () => {
    assert.deepEqual(settingsRegions(['historyLimit']), ['settings', 'history']);
    assert.deepEqual(settingsRegions(['timeout']), ['settings']);
    assert.deepEqual(settingsRegions(['enabled']), ['settings', 'view']);
    assert.ok(settingsRegions(['modelTags']).includes('current'));
    assert.ok(settingsRegions([], true).includes('current'));
    assert.ok(settingsRegions(['analysisMigrationPending']).includes('modules'));
});
test('hidden token inputs are detected without computed style or layout reads', () => {
    const input = { isConnected: true, closest: () => null, parentElement: null };
    assert.equal(textInputVisible(input), true);
    input.isConnected = false; assert.equal(textInputVisible(input), false);
    input.isConnected = true; input.closest = () => ({}); assert.equal(textInputVisible(input), false);
    input.closest = () => null; input.parentElement = { tagName: 'DETAILS', open: false, querySelector: () => ({ contains: () => false }) };
    assert.equal(textInputVisible(input), false);
    input.parentElement.open = true; assert.equal(textInputVisible(input), true);
});
test('palette sync reads once per explicit call and does not rewrite unchanged local CSS variables', () => {
    const original = globalThis.getComputedStyle;
    let reads = 0, writes = 0; const values = new Map();
    const root = { isConnected: true, querySelector: () => ({}), style: { getPropertyValue: key => values.get(key), setProperty: (key, value) => { values.set(key, value); writes++; } } };
    globalThis.getComputedStyle = () => { reads++; return { color: 'rgb(100, 150, 200)' }; };
    try { syncControlColors(root); syncControlColors(root); assert.equal(reads, 2); assert.equal(writes, 2); }
    finally { globalThis.getComputedStyle = original; }
});
test('render statistics are disabled by default, opt in, bounded aggregates and resettable', async () => {
    renderPerformance.enable(false); renderPerformance.reset();
    measureRender('fixture', 'closed', () => 1); assert.deepEqual(renderPerformance.snapshot(), {});
    renderPerformance.enable(); measureRender('fixture', 'event', () => 2);
    await measureRender('fixture', 'event', async () => 3);
    assert.equal(renderPerformance.snapshot().fixture.calls, 2);
    assert.equal(renderPerformance.snapshot().fixture.reasons.event, 2);
    renderPerformance.enable(false); renderPerformance.reset();
});
