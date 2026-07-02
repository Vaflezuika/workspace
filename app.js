/* ===== MAIN APP ===== */
(() => {
    // ── Internationalization (i18n) ──
    const TRANSLATIONS = {
        ru: {
            navCalendar: 'Календарь',
            navWhiteboard: 'Доска',
            navSync: 'Синхронизация',
            syncConnecting: 'Подключение...',
            syncConnected: 'Синхронизировано',
            syncError: 'Нет связи',
            months: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
            weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
            today: 'Сегодня',
            moreEvents: '+{count} ещё',
            newEvent: 'Новое мероприятие',
            editEvent: 'Редактировать',
            delete: 'Удалить',
            cancel: 'Отмена',
            save: 'Сохранить',
            lblTitle: 'Название',
            lblTime: 'Время',
            lblColor: 'Цвет',
            lblNote: 'Заметка',
            phTitle: 'Введите название...',
            phNote: 'Доп. информация...',
            confirmEventDelete: 'Удалить это мероприятие?',
            confirmClearBoard: 'Очистить всю доску?',
            areYouSure: 'Вы уверены?',
            toolPen: 'Карандаш',
            toolEraser: 'Ластик',
            toolText: 'Текст',
            toolSticky: 'Стикер',
            toolMove: 'Перемещение',
            toolUndo: 'Отменить (Ctrl+Z)',
            toolRedo: 'Вернуть (Ctrl+Y)',
            toolClear: 'Очистить доску',
            toolThickness: 'Толщина линии',
            toolZoom: 'Масштаб',
            lock: 'Закрепить',
            unlock: 'Открепить',
            phSticky: 'Заметка...',
            phText: 'Текст...',
            btnGoToWork: 'Приступить к работе'
        },
        en: {
            navCalendar: 'Calendar',
            navWhiteboard: 'Board',
            navSync: 'Sync',
            syncConnecting: 'Connecting...',
            syncConnected: 'Synchronized',
            syncError: 'No Connection',
            months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
            weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
            today: 'Today',
            moreEvents: '+{count} more',
            newEvent: 'New Event',
            editEvent: 'Edit Event',
            delete: 'Delete',
            cancel: 'Cancel',
            save: 'Save',
            lblTitle: 'Title',
            lblTime: 'Time',
            lblColor: 'Color',
            lblNote: 'Note',
            phTitle: 'Enter title...',
            phNote: 'Additional info...',
            confirmEventDelete: 'Delete this event?',
            confirmClearBoard: 'Clear the entire board?',
            areYouSure: 'Are you sure?',
            toolPen: 'Pencil',
            toolEraser: 'Eraser',
            toolText: 'Text',
            toolSticky: 'Sticky Note',
            toolMove: 'Move',
            toolUndo: 'Undo (Ctrl+Z)',
            toolRedo: 'Redo (Ctrl+Y)',
            toolClear: 'Clear Board',
            toolThickness: 'Line thickness',
            toolZoom: 'Zoom',
            lock: 'Lock',
            unlock: 'Unlock',
            phSticky: 'Sticky...',
            phText: 'Text...',
            btnGoToWork: 'Go to work'
        }
    };

    window.currentLang = localStorage.getItem('workspace_lang') || 'ru';

    window.t = (key, replacements = {}) => {
        let text = TRANSLATIONS[window.currentLang]?.[key] || key;
        Object.entries(replacements).forEach(([k, v]) => {
            text = text.replace(`{${k}}`, v);
        });
        return text;
    };

    window.updateLanguage = () => {
        localStorage.setItem('workspace_lang', window.currentLang);
        
        // Update textContent for elements with data-i18n
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.dataset.i18n;
            el.textContent = window.t(key);
        });

        // Update titles
        document.querySelectorAll('[data-i18n-title]').forEach(el => {
            const key = el.dataset.i18nTitle;
            el.title = window.t(key);
        });

        // Update placeholders
        document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
            const key = el.dataset.i18nPlaceholder;
            el.placeholder = window.t(key);
        });

        // Update switcher button label
        const langBtn = document.getElementById('lang-switch-btn');
        if (langBtn) {
            langBtn.textContent = window.currentLang === 'ru' ? 'EN' : 'RU';
        }

        const landingLangBtn = document.getElementById('landing-lang-btn');
        if (landingLangBtn) {
            landingLangBtn.textContent = window.currentLang === 'ru' ? 'EN' : 'RU';
        }

        // Trigger update on Calendar component if loaded
        if (typeof Calendar !== 'undefined' && Calendar.render) {
            Calendar.render();
        }

        // Update placeholders on active text overlays
        if (typeof Whiteboard !== 'undefined') {
            document.querySelectorAll('.wb-text-item').forEach(el => {
                el.placeholder = window.t('phText');
            });
            document.querySelectorAll('.sticky-note-text').forEach(el => {
                el.placeholder = window.t('phSticky');
            });
        }
    };

    // ── Navigation ──
    const tabs = document.querySelectorAll('.nav-tab');
    const views = document.querySelectorAll('.view');
    let lastWorkspaceView = 'calendar';

    function switchView(viewName) {
        if (viewName !== 'landing') {
            lastWorkspaceView = viewName;
        }

        tabs.forEach(t => t.classList.toggle('active', t.dataset.view === viewName));
        views.forEach(v => {
            const isTarget = v.id === `view-${viewName}`;
            if (isTarget) {
                v.style.display = 'flex';
                requestAnimationFrame(() => {
                    v.classList.add('active');
                });
            } else {
                v.classList.remove('active');
                // Delay hiding to allow fade-out
                setTimeout(() => {
                    if (!v.classList.contains('active')) {
                        v.style.display = 'none';
                    }
                }, 400);
            }
        });

        // Resize whiteboard canvas when switching to it
        if (viewName === 'whiteboard') {
            setTimeout(() => {
                window.dispatchEvent(new Event('resize'));
            }, 50);
        }
    }

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            switchView(tab.dataset.view);
        });
    });

    // Logo click: go to landing
    const brandLogo = document.getElementById('nav-brand-logo');
    if (brandLogo) {
        brandLogo.addEventListener('click', () => {
            switchView('landing');
        });
    }

    // Go to work button click
    const goBtn = document.getElementById('landing-go-btn');
    if (goBtn) {
        goBtn.addEventListener('click', () => {
            switchView(lastWorkspaceView);
        });
    }

    // Keyboard shortcut: 1 = calendar, 2 = whiteboard
    document.addEventListener('keydown', (e) => {
        // Don't trigger when typing in inputs
        if (e.target.matches('input, textarea, [contenteditable]')) return;
        if (document.querySelector('.modal-overlay.active')) return;
        if (document.getElementById('view-landing')?.classList.contains('active')) return;

        if (e.key === '1') switchView('calendar');
        if (e.key === '2') switchView('whiteboard');
    });

    // ── Global Confirm Modal Helper ──
    window.confirmCallback = null;
    window.showConfirm = (text, onConfirm) => {
        const confirmOverlay = document.getElementById('confirm-modal-overlay');
        const confirmText = document.getElementById('confirm-text');
        confirmText.textContent = text;
        confirmOverlay.classList.add('active');
        window.confirmCallback = onConfirm;
    };

    const confirmOverlay = document.getElementById('confirm-modal-overlay');
    document.getElementById('confirm-ok').addEventListener('click', () => {
        if (window.confirmCallback) {
            window.confirmCallback();
            window.confirmCallback = null;
        }
        confirmOverlay.classList.remove('active');
    });

    document.getElementById('confirm-cancel').addEventListener('click', () => {
        window.confirmCallback = null;
        confirmOverlay.classList.remove('active');
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (confirmOverlay.classList.contains('active')) {
                window.confirmCallback = null;
                confirmOverlay.classList.remove('active');
            }
        }
    });

    // ── Init modules ──
    Collaboration.init();
    Calendar.init();
    Whiteboard.init();

    // ── Wire up P2P sync handlers ──
    Collaboration.on('calendar:sync', (data) => {
        Calendar.applySync(data);
    });

    Collaboration.on('whiteboard:strokes:sync', (data) => {
        Whiteboard.applySyncStrokes(data);
    });

    Collaboration.on('whiteboard:stickies:sync', (data) => {
        Whiteboard.applySyncStickies(data);
    });

    Collaboration.on('whiteboard:texts:sync', (data) => {
        Whiteboard.applySyncTexts(data);
    });

    // Bind language switcher button
    const langBtn = document.getElementById('lang-switch-btn');
    if (langBtn) {
        langBtn.addEventListener('click', () => {
            window.currentLang = window.currentLang === 'ru' ? 'en' : 'ru';
            window.updateLanguage();
        });
    }

    // Bind landing language switcher button
    const landingLangBtn = document.getElementById('landing-lang-btn');
    if (landingLangBtn) {
        landingLangBtn.addEventListener('click', () => {
            window.currentLang = window.currentLang === 'ru' ? 'en' : 'ru';
            window.updateLanguage();
        });
    }

    // ── Theme Switcher ──
    const THEME_STORAGE_KEY = 'workspace_theme';
    let currentTheme = localStorage.getItem(THEME_STORAGE_KEY) || 'dark';

    const sunSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="5"/>
        <line x1="12" y1="1" x2="12" y2="3"/>
        <line x1="12" y1="21" x2="12" y2="23"/>
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
        <line x1="1" y1="12" x2="3" y2="12"/>
        <line x1="21" y1="12" x2="23" y2="12"/>
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
    </svg>`;

    const moonSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
    </svg>`;

    function updateTheme() {
        const root = document.documentElement;
        const themeBtns = [document.getElementById('theme-switch-btn'), document.getElementById('landing-theme-switch-btn')];
        
        if (currentTheme === 'light') {
            root.classList.add('light-theme');
            themeBtns.forEach(btn => {
                if (btn) btn.innerHTML = moonSvg;
            });
        } else {
            root.classList.remove('light-theme');
            themeBtns.forEach(btn => {
                if (btn) btn.innerHTML = sunSvg;
            });
        }
        localStorage.setItem(THEME_STORAGE_KEY, currentTheme);
    }

    function toggleTheme() {
        currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
        updateTheme();
    }

    // Bind theme switchers
    const themeBtn = document.getElementById('theme-switch-btn');
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

    const landingThemeBtn = document.getElementById('landing-theme-switch-btn');
    if (landingThemeBtn) landingThemeBtn.addEventListener('click', toggleTheme);

    // Initial theme setup
    updateTheme();

    // Run initial language setup
    window.updateLanguage();

    // ── Spotlight Reveal for Landing View ──
    const SPOTLIGHT_R = 260;
    const canvas = document.getElementById('reveal-canvas');
    const imgLayer = document.getElementById('reveal-img');
    
    if (canvas && imgLayer) {
        const ctx = canvas.getContext('2d');
        
        function resizeCanvas() {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
        }
        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);
        
        const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        const smooth = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        
        window.addEventListener('mousemove', function(e) {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
        });
        
        function loop() {
            // Only draw if landing view is active to save resources
            if (document.getElementById('view-landing').classList.contains('active')) {
                smooth.x += (mouse.x - smooth.x) * 0.1;
                smooth.y += (mouse.y - smooth.y) * 0.1;
                
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                
                var grad = ctx.createRadialGradient(smooth.x, smooth.y, 0, smooth.x, smooth.y, SPOTLIGHT_R);
                grad.addColorStop(0, 'rgba(255,255,255,1)');
                grad.addColorStop(0.4, 'rgba(255,255,255,1)');
                grad.addColorStop(0.6, 'rgba(255,255,255,0.75)');
                grad.addColorStop(0.75, 'rgba(255,255,255,0.4)');
                grad.addColorStop(0.88, 'rgba(255,255,255,0.12)');
                grad.addColorStop(1, 'rgba(255,255,255,0)');
                
                ctx.beginPath();
                ctx.arc(smooth.x, smooth.y, SPOTLIGHT_R, 0, Math.PI * 2);
                ctx.fillStyle = grad;
                ctx.fill();
                
                var dataUrl = canvas.toDataURL();
                imgLayer.style.webkitMaskImage = 'url(' + dataUrl + ')';
                imgLayer.style.maskImage = 'url(' + dataUrl + ')';
                imgLayer.style.webkitMaskSize = '100% 100%';
                imgLayer.style.maskSize = '100% 100%';
            }
            requestAnimationFrame(loop);
        }
        requestAnimationFrame(loop);
    }

    // Set initial view
    switchView('landing');
})();
