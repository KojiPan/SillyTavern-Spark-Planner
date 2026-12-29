let enabled = false;
const records = new Map();
function record(name, reason, started) {
    if (!enabled) return;
    const ms = performance.now() - started;
    const item = records.get(name) || { calls: 0, totalMs: 0, maxMs: 0, over50ms: 0, reasons: {} };
    item.calls++; item.totalMs += ms; item.maxMs = Math.max(item.maxMs, ms); item.over50ms += Number(ms > 50);
    // Callers supply static event/region names, never settings, prompts or request data.
    item.reasons[reason] = (item.reasons[reason] || 0) + 1;
    records.set(name, item);
}
export function measureRender(name, reason, callback) {
    if (!enabled) return callback();
    const started = performance.now();
    try {
        const result = callback();
        if (result?.then) return result.finally(() => record(name, reason, started));
        record(name, reason, started); return result;
    } catch (error) { record(name, reason, started); throw error; }
}
export const renderPerformance = {
    enable(value = true) { enabled = !!value; },
    reset() { records.clear(); },
    snapshot() { return structuredClone(Object.fromEntries(records)); },
};
