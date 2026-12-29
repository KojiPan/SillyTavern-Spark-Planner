// UI work only. Workflow, metadata persistence and generation never wait for this queue.
export const UI_REGIONS = ['current', 'history', 'library', 'modules', 'settings', 'view', 'badge'];

export function settingsRegions(changed, modelChanged = false) {
    if (!changed.length && !modelChanged) return [];
    const regions = new Set(['settings']);
    if (modelChanged || changed.some(key => ['world', 'discoveryId', 'modelTags', 'runMode', 'categories'].includes(key))) {
        for (const region of UI_REGIONS) regions.add(region);
    }
    if (changed.includes('enabled')) regions.add('view');
    if (changed.includes('historyLimit')) regions.add('history');
    if (changed.some(key => ['analysisModules', 'analysisMigrationPending', 'analysisPromptBackup', 'prompts'].includes(key))) regions.add('modules');
    return [...regions];
}

export function createRenderScheduler({ visible, render, schedule = callback => requestAnimationFrame(callback), onError = console.error }) {
    const dirty = new Set(), reasons = new Set();
    let scheduled = false, running = null, waiters = [];
    function wake() {
        if (scheduled || running || (!waiters.length && ![...dirty].some(visible))) return;
        scheduled = true;
        schedule(() => { scheduled = false; void flush(); });
    }
    async function flush() {
        if (running) return running;
        const regions = [...dirty].filter(visible);
        const completed = waiters; waiters = [];
        if (!regions.length) { for (const resolve of completed) resolve(); return; }
        for (const region of regions) dirty.delete(region);
        const reason = [...reasons].join(','); reasons.clear();
        running = Promise.resolve().then(() => render(new Set(regions), reason));
        try { await running; } catch (error) { onError(error); }
        finally { running = null; for (const resolve of completed) resolve(); wake(); }
    }
    return {
        request(reason, regions) {
            for (const region of regions) dirty.add(region);
            reasons.add(reason);
            // Explicit user operations can await the visible UI; hidden regions stay dirty.
            if (![...dirty].some(visible)) return Promise.resolve();
            const done = new Promise(resolve => waiters.push(resolve)); wake(); return done;
        },
        wake,
    };
}

// Compare only Planner-owned settings. No host settings serialization or DOM reads.
export function settingsChanges(previous, settings) {
    const next = Object.fromEntries(Object.entries(settings).map(([key, value]) => [key, JSON.stringify(value)]));
    const changed = [...new Set([...Object.keys(previous || {}), ...Object.keys(next)])].filter(key => previous?.[key] !== next[key]);
    return { next, changed };
}
