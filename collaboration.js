/* ===== COLLABORATION MODULE (Firebase — постоянное соединение) ===== */
const Collaboration = (() => {
    const DB_URL = 'https://business-1767d-default-rtdb.europe-west1.firebasedatabase.app';
    const ROOM = 'shared'; // Единое пространство — без комнат
    const SESSION_ID = 'sid_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

    let eventSource = null;
    let isConnected = false;
    let reconnectTimer = null;

    const handlers = {};

    const TYPE_TO_PATH = {
        'calendar:sync': 'calendar',
        'whiteboard:strokes:sync': 'strokes',
        'whiteboard:stickies:sync': 'stickies',
        'whiteboard:texts:sync': 'texts'
    };

    const PATH_TO_TYPE = {
        'calendar': 'calendar:sync',
        'strokes': 'whiteboard:strokes:sync',
        'stickies': 'whiteboard:stickies:sync',
        'texts': 'whiteboard:texts:sync'
    };

    function init() {
        updateIndicator('connecting');
        connect();
    }

    // ── Public API ──
    function on(type, callback) {
        if (!handlers[type]) handlers[type] = [];
        handlers[type].push(callback);
    }

    function broadcast(type, data) {
        const path = TYPE_TO_PATH[type];
        if (!path) return;

        const payload = { _sid: SESSION_ID, _ts: Date.now(), d: data };

        fetch(`${DB_URL}/rooms/${ROOM}/${path}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).catch(err => {
            console.error('[Sync] Write error:', err);
            updateIndicator('error');
        });
    }

    function send(type, data) {
        broadcast(type, data);
    }

    // ── Connection ──
    function connect() {
        if (eventSource) {
            eventSource.close();
            eventSource = null;
        }

        const url = `${DB_URL}/rooms/${ROOM}.json`;
        console.log('[Sync] Connecting to Firebase SSE...');

        eventSource = new EventSource(url);

        eventSource.addEventListener('put', (e) => {
            try {
                const msg = JSON.parse(e.data);
                handleEvent(msg.path, msg.data);
            } catch (err) {
                console.error('[Sync] Parse error:', err);
            }
        });

        eventSource.addEventListener('patch', (e) => {
            try {
                const msg = JSON.parse(e.data);
                handleEvent(msg.path, msg.data);
            } catch (err) {
                console.error('[Sync] Parse error:', err);
            }
        });

        eventSource.onopen = () => {
            console.log('[Sync] Connected');
            isConnected = true;
            updateIndicator('connected');

            // Upload local state on first connect
            uploadLocalState();
        };

        eventSource.onerror = () => {
            console.warn('[Sync] SSE error, reconnecting...');
            isConnected = false;
            updateIndicator('error');

            if (eventSource) {
                eventSource.close();
                eventSource = null;
            }

            // Reconnect after 3 seconds
            clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(connect, 3000);
        };
    }

    function handleEvent(path, data) {
        if (path === '/') {
            if (!data) return;
            // Full data — initial load. Only apply remote updates if the key actually exists in Firebase.
            Object.keys(PATH_TO_TYPE).forEach(key => {
                if (data[key]) applyRemote(key, data[key]);
            });
        } else {
            const key = path.replace(/^\//, '');
            if (PATH_TO_TYPE[key]) {
                applyRemote(key, data || { d: (key === 'calendar' ? {} : []) });
            }
        }
    }

    function applyRemote(key, wrapper) {
        if (!wrapper || typeof wrapper !== 'object') return;
        if (wrapper._sid === SESSION_ID) return; // Our own write

        const type = PATH_TO_TYPE[key];
        if (!type) return;

        const defaultVal = key === 'calendar' ? {} : [];
        const data = wrapper.d !== undefined ? wrapper.d : defaultVal;
        console.log('[Sync] Remote update:', key);
        const cbs = handlers[type] || [];
        cbs.forEach(cb => {
            try { cb(data); } catch (e) { console.error('[Sync] Handler error:', e); }
        });
    }

    function uploadLocalState() {
        const map = {
            calendar: 'workspace_calendar_events',
            strokes: 'workspace_wb_strokes',
            stickies: 'workspace_wb_stickies',
            texts: 'workspace_wb_texts'
        };

        Object.entries(map).forEach(([fbKey, storageKey]) => {
            try {
                const raw = localStorage.getItem(storageKey);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    const hasData = Array.isArray(parsed) ? parsed.length > 0 : Object.keys(parsed).length > 0;
                    if (hasData) {
                        // Check if Firebase already has data — don't overwrite
                        fetch(`${DB_URL}/rooms/${ROOM}/${fbKey}.json`)
                            .then(r => r.json())
                            .then(existing => {
                                if (!existing || !existing.d) {
                                    // Firebase empty — upload our local data
                                    broadcast(PATH_TO_TYPE[fbKey] || '', parsed);
                                }
                            })
                            .catch(() => {});
                    }
                }
            } catch (e) {}
        });
    }

    // ── Sync indicator (small dot in navbar) ──
    function updateIndicator(state) {
        const dot = document.getElementById('sync-indicator');
        if (!dot) return;

        dot.className = 'sync-dot ' + state;

        const labels = {
            connecting: 'Подключение...',
            connected: 'Синхронизировано',
            error: 'Нет связи'
        };
        dot.title = labels[state] || '';
    }

    return { init, on, send, broadcast, getSessionId: () => SESSION_ID };
})();
