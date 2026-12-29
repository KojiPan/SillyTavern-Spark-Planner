// Official wand mount pattern (Gallery/Token Counter), and getContext().Popup.
export function createPanelHost(panel, context, beforeOpen, afterClose = () => {}) {
    const parking = document.createElement('div');
    parking.id = 'spark-panel-store'; parking.hidden = true;
    parking.append(panel); document.body.append(parking);
    let popup = null;
    let closing = null;
    const resize = () => {
        if (!popup) return;
        const viewport = window.visualViewport;
        const center = document.querySelector('#sheld')?.getBoundingClientRect();
        const height = (viewport?.height || innerHeight) * .9;
        const top = (viewport?.offsetTop || 0) + (viewport?.height || innerHeight) * .05;
        const width = Math.min(center?.width || innerWidth, viewport?.width || innerWidth);
        const values={'--spark-panel-top':`${top}px`,'--spark-panel-height':`${height}px`,'--spark-panel-width':`${width}px`,'--spark-panel-left':`${Math.max(0,Math.min(center?.left || 0,innerWidth-width))}px`};
        for(const [key,value] of Object.entries(values))if(popup.dlg.style.getPropertyValue(key)!==value)popup.dlg.style.setProperty(key,value);
    };
    const observer = new ResizeObserver(resize);
    const compose = document.querySelector('#form_sheld');
    const center = document.querySelector('#sheld');
    function startObserving(){if(compose)observer.observe(compose);if(center)observer.observe(center);window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);window.visualViewport?.addEventListener('scroll',resize);}
    function stopObserving(){observer.disconnect();window.removeEventListener('resize',resize);window.visualViewport?.removeEventListener('resize',resize);window.visualViewport?.removeEventListener('scroll',resize);}

    async function open() {
        if (popup || closing) return;
        const c = context();
        popup = new c.Popup(panel, c.POPUP_TYPE.DISPLAY, '', {
            allowVerticalScrolling: true, leftAlign: true, animation: 'none',
            onClose: () => {
                parking.append(panel); popup = null;afterClose();stopObserving();
                document.querySelector('#send_textarea')?.focus({ preventScroll: true });
            },
        });
        popup.dlg.classList.add('spark-dialog');
        popup.dlg.setAttribute('aria-label', '火花规划器');
        popup.onOpen = beforeOpen;
        startObserving();resize();
        void popup.show();
    }
    async function close() {
        if (closing) return closing;
        if (!popup) return;
        closing = popup.completeCancelled();
        try { await closing; } finally { closing = null; }
    }
    const entry = document.createElement('div');
    entry.id = 'spark-planner-wand';
    entry.className = 'list-group-item flex-container flexGap5';
    entry.setAttribute('role', 'button'); entry.tabIndex = 0;
    const icon = document.createElement('span');
    icon.className = 'fa-solid fa-wand-magic-sparkles extensionsMenuExtensionButton';
    icon.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span'); title.textContent = '火花规划器';
    entry.append(icon, title);
    entry.addEventListener('click', open);
    entry.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); entry.click(); }
    });
    // ST initializes the wand before loading UI extensions. APP_READY also covers deferred hosts.
    const mount = () => { if (!entry.isConnected) document.querySelector('#extensionsMenu')?.append(entry); };
    mount(); context().eventSource.on(context().eventTypes.APP_READY, mount);
    const shortcut = document.createElement('div');
    shortcut.id = 'spark-planner-shortcut';
    const hint = document.createElement('p'); hint.textContent = '火花规划器：从聊天左下角魔法棒菜单打开。';
    const button = document.createElement('button'); button.type = 'button'; button.textContent = '打开火花规划器';
    button.addEventListener('click', open); shortcut.append(hint, button);
    document.querySelector('#extensions_settings2, #extensions_settings')?.append(shortcut);
    panel.querySelector('[data-close]').addEventListener('click', close);
    return { open, close, isOpen: () => !!popup?.dlg.open };
}
