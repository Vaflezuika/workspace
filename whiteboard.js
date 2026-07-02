/* ===== WHITEBOARD MODULE ===== */
const Whiteboard = (() => {
    const STORAGE_KEY_STROKES = 'workspace_wb_strokes';
    const STORAGE_KEY_STICKIES = 'workspace_wb_stickies';
    const STORAGE_KEY_TEXTS = 'workspace_wb_texts';

    const STICKY_COLORS = [
        { name: 'yellow', bg: '#fef08a' },
        { name: 'pink', bg: '#fda4af' },
        { name: 'blue', bg: '#93c5fd' },
        { name: 'green', bg: '#86efac' },
        { name: 'purple', bg: '#d8b4fe' },
        { name: 'orange', bg: '#fdba74' }
    ];

    let canvas, ctx;
    let canvasWrap;
    let currentTool = 'pen';
    let penColor = '#c026d3';
    let penSize = 3;

    // Canvas state
    let isDrawing = false;
    let currentStroke = null;
    let strokes = [];
    let stickies = [];
    let texts = [];
    let undoneStrokes = []; // Undo/Redo stack for strokes

    // Pan & zoom
    let offsetX = 0, offsetY = 0;
    let scale = 1;
    let isPanning = false;
    let panStartX = 0, panStartY = 0;
    let panOffsetStartX = 0, panOffsetStartY = 0;

    // Sticky drag
    let draggingSticky = null;
    let dragOffsetX = 0, dragOffsetY = 0;

    // Text drag
    let draggingText = null;
    let textDragOffsetX = 0, textDragOffsetY = 0;

    // Color menu for stickies
    let colorMenu = null;

    function init() {
        canvas = document.getElementById('wb-canvas');
        ctx = canvas.getContext('2d');
        canvasWrap = document.getElementById('wb-canvas-wrap');

        resizeCanvas();

        // Initialize center of the board
        const rect = canvasWrap.getBoundingClientRect();
        offsetX = rect.width / 2;
        offsetY = rect.height / 2;

        loadState();
        renderStrokes();
        renderStickies();
        renderTexts();
        bindTools();
        bindCanvas();

        window.addEventListener('resize', () => {
            resizeCanvas();
            renderStrokes();
        });
    }

    function resizeCanvas() {
        const rect = canvasWrap.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        canvas.style.width = rect.width + 'px';
        canvas.style.height = rect.height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Limit minimum scale so that the board always covers the viewport
        const minScale = Math.max(rect.width / 6000, rect.height / 4000);
        if (scale < minScale) {
            scale = minScale;
        }
        updateZoomSlider();
    }

    function updateZoomSlider() {
        const zoomSlider = document.getElementById('wb-zoom');
        const zoomPercent = document.getElementById('wb-zoom-percent');
        if (!zoomSlider || !zoomPercent) return;

        const rect = canvasWrap.getBoundingClientRect();
        const minScale = Math.max(rect.width / 6000, rect.height / 4000);
        const maxScale = 4.0;
        
        const percent = Math.round(((scale - minScale) / (maxScale - minScale)) * 100);
        const clampedPercent = Math.max(0, Math.min(100, percent));
        zoomSlider.value = clampedPercent;
        zoomPercent.value = clampedPercent + '%';
    }

    function loadState() {
        try {
            const s = localStorage.getItem(STORAGE_KEY_STROKES);
            if (s) strokes = JSON.parse(s);
        } catch (e) { strokes = []; }
        try {
            const s = localStorage.getItem(STORAGE_KEY_STICKIES);
            if (s) stickies = JSON.parse(s);
        } catch (e) { stickies = []; }
        try {
            const s = localStorage.getItem(STORAGE_KEY_TEXTS);
            if (s) texts = JSON.parse(s);
        } catch (e) { texts = []; }
    }

    function saveStrokes() {
        localStorage.setItem(STORAGE_KEY_STROKES, JSON.stringify(strokes));
        Collaboration.broadcast('whiteboard:strokes:sync', strokes);
    }

    function saveStickies() {
        localStorage.setItem(STORAGE_KEY_STICKIES, JSON.stringify(stickies));
        Collaboration.broadcast('whiteboard:stickies:sync', stickies);
    }

    let saveStickiesTimer = null;
    function saveStickiesDebounced() {
        clearTimeout(saveStickiesTimer);
        saveStickiesTimer = setTimeout(() => {
            localStorage.setItem(STORAGE_KEY_STICKIES, JSON.stringify(stickies));
            Collaboration.broadcast('whiteboard:stickies:sync', stickies);
        }, 100);
    }

    function saveTexts() {
        localStorage.setItem(STORAGE_KEY_TEXTS, JSON.stringify(texts));
        Collaboration.broadcast('whiteboard:texts:sync', texts);
    }

    let saveTextsTimer = null;
    function saveTextsDebounced() {
        clearTimeout(saveTextsTimer);
        saveTextsTimer = setTimeout(() => {
            localStorage.setItem(STORAGE_KEY_TEXTS, JSON.stringify(texts));
            Collaboration.broadcast('whiteboard:texts:sync', texts);
        }, 100);
    }

    // Local-only save (no broadcast) — used by applySync
    function saveStrokesLocal() {
        localStorage.setItem(STORAGE_KEY_STROKES, JSON.stringify(strokes));
    }
    function saveStickiesLocal() {
        localStorage.setItem(STORAGE_KEY_STICKIES, JSON.stringify(stickies));
    }
    function saveTextsLocal() {
        localStorage.setItem(STORAGE_KEY_TEXTS, JSON.stringify(texts));
    }

    function constrainOffset() {
        const rect = canvasWrap.getBoundingClientRect();
        
        // Boundaries: x from -3000 to 3000, y from -2000 to 2000
        const minOffsetX = rect.width - 3000 * scale;
        const maxOffsetX = 3000 * scale;
        if (minOffsetX <= maxOffsetX) {
            offsetX = Math.min(Math.max(offsetX, minOffsetX), maxOffsetX);
        } else {
            offsetX = rect.width / 2;
        }

        const minOffsetY = rect.height - 2000 * scale;
        const maxOffsetY = 2000 * scale;
        if (minOffsetY <= maxOffsetY) {
            offsetY = Math.min(Math.max(offsetY, minOffsetY), maxOffsetY);
        } else {
            offsetY = rect.height / 2;
        }
    }

    function clampPoint(pt) {
        return {
            x: Math.min(Math.max(pt.x, -3000), 3000),
            y: Math.min(Math.max(pt.y, -2000), 2000)
        };
    }

    // ── Drawing ──
    function screenToCanvas(sx, sy) {
        return {
            x: (sx - offsetX) / scale,
            y: (sy - offsetY) / scale
        };
    }

    function renderStrokes() {
        const rect = canvasWrap.getBoundingClientRect();
        
        // Constrain screen offset to prevent panning out of board boundaries
        constrainOffset();
        
        ctx.clearRect(0, 0, rect.width, rect.height);
 
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(scale, scale);
 
        // Update non-erasable grid background div position and size
        const gridBg = document.getElementById('wb-grid-bg');
        if (gridBg) {
            gridBg.style.left = (-3000 * scale + offsetX) + 'px';
            gridBg.style.top = (-2000 * scale + offsetY) + 'px';
            gridBg.style.width = (6000 * scale) + 'px';
            gridBg.style.height = (4000 * scale) + 'px';
            gridBg.style.backgroundSize = `${80 * scale}px ${80 * scale}px`;
        }

        // Update elements container position and size matching offset and scale
        const elementsContainer = document.getElementById('wb-elements-container');
        if (elementsContainer) {
            elementsContainer.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
        }
 
        // Board boundaries are visually represented by the grid edge, no white outline drawn

        strokes.forEach(stroke => {
            if (stroke.points.length < 2) return;
            ctx.beginPath();
            ctx.strokeStyle = stroke.color;
            ctx.lineWidth = stroke.size;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            if (stroke.eraser) {
                ctx.globalCompositeOperation = 'destination-out';
                ctx.strokeStyle = 'rgba(0,0,0,1)';
            } else {
                ctx.globalCompositeOperation = 'source-over';
            }

            ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
            for (let i = 1; i < stroke.points.length; i++) {
                const prev = stroke.points[i - 1];
                const curr = stroke.points[i];
                const midX = (prev.x + curr.x) / 2;
                const midY = (prev.y + curr.y) / 2;
                ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
            }
            ctx.stroke();
        });

        ctx.restore();
    }

    function startStroke(x, y) {
        const pt = clampPoint(screenToCanvas(x, y));
        const mySid = (typeof Collaboration !== 'undefined' && Collaboration.getSessionId) ? Collaboration.getSessionId() : 'local';
        currentStroke = {
            id: 'str_' + Date.now(),
            owner: mySid,
            color: currentTool === 'eraser' ? '#000' : penColor,
            size: currentTool === 'eraser' ? penSize * 4 : penSize,
            eraser: currentTool === 'eraser',
            points: [pt]
        };
        isDrawing = true;
    }
 
    function continueStroke(x, y) {
        if (!isDrawing || !currentStroke) return;
        const pt = clampPoint(screenToCanvas(x, y));
        currentStroke.points.push(pt);

        // Draw the last segment immediately for responsiveness
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(scale, scale);

        if (currentStroke.eraser) {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.strokeStyle = 'rgba(0,0,0,1)';
        } else {
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = currentStroke.color;
        }

        ctx.lineWidth = currentStroke.size;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const pts = currentStroke.points;
        if (pts.length >= 2) {
            ctx.beginPath();
            const prev = pts[pts.length - 2];
            const curr = pts[pts.length - 1];
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(curr.x, curr.y);
            ctx.stroke();
        }

        ctx.restore();
    }

    function endStroke() {
        if (!isDrawing || !currentStroke) return;
        if (currentStroke.points.length >= 2) {
            strokes.push(currentStroke);
            undoneStrokes = []; // Clear redo stack on new action
            saveStrokes();
        }
        currentStroke = null;
        isDrawing = false;
        renderStrokes();
    }

    // ── Stickies ──
    function createSticky(x, y, colorClass = 'yellow', text = '') {
        const sticky = {
            id: 'stk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
            x: x - 100,
            y: y - 60,
            width: 200,
            height: 120,
            colorClass,
            text
        };
        stickies.push(sticky);
        saveStickies();
        renderSingleSticky(sticky);
    }

    function renderStickies() {
        const container = document.getElementById('wb-elements-container');
        if (container) {
            container.querySelectorAll('.sticky-note').forEach(el => el.remove());
        }
        stickies.forEach(s => renderSingleSticky(s));
    }

    function renderSingleSticky(sticky) {
        const el = document.createElement('div');
        el.className = `sticky-note sticky-${sticky.colorClass} ${sticky.locked ? 'locked' : ''}`;
        el.dataset.id = sticky.id;
        el.style.left = sticky.x + 'px';
        el.style.top = sticky.y + 'px';
        if (sticky.width) el.style.width = sticky.width + 'px';
        if (sticky.height) el.style.height = sticky.height + 'px';

        const w = sticky.width || 200;
        const h = sticky.height || 120;
        const scaleVal = Math.min(w / 200, h / 120);
        const fontSize = Math.max(10, Math.min(64, Math.round(14 * scaleVal)));

        el.innerHTML = `
            <div class="sticky-note-header">
                <button class="sticky-btn sticky-lock" title="${sticky.locked ? window.t('unlock') : window.t('lock')}">${sticky.locked ? '🔒' : '🔓'}</button>
                <button class="sticky-btn sticky-delete" title="${window.t('delete')}">✕</button>
            </div>
            <textarea class="sticky-note-text" ${sticky.locked ? 'disabled' : ''} style="font-size: ${fontSize}px;" placeholder="${window.t('phSticky')}">${sticky.text || ''}</textarea>
        `;

        const view = document.getElementById('wb-elements-container');
        if (view) view.appendChild(el);

        // Scale header buttons to match sticky size
        const updateStickyButtonSizes = (sVal) => {
            const btnSize = Math.max(12, Math.round(20 * sVal));
            const btnFontSize = Math.max(8, Math.round(14 * sVal));
            const headerGap = Math.max(2, Math.round(4 * sVal));
            const headerMargin = Math.max(4, Math.round(8 * sVal));

            const headerEl = el.querySelector('.sticky-note-header');
            if (headerEl) {
                headerEl.style.gap = headerGap + 'px';
                headerEl.style.marginBottom = headerMargin + 'px';
            }
            el.querySelectorAll('.sticky-btn').forEach(btn => {
                btn.style.width = btnSize + 'px';
                btn.style.height = btnSize + 'px';
                btn.style.fontSize = btnFontSize + 'px';
            });
        };
        updateStickyButtonSizes(scaleVal);

        // Text changes
        const textarea = el.querySelector('.sticky-note-text');
        textarea.addEventListener('input', () => {
            const s = stickies.find(s => s.id === sticky.id);
            if (s) { s.text = textarea.value; saveStickies(); }
        });

        // Prevent dragging when typing
        textarea.addEventListener('mousedown', (e) => e.stopPropagation());
        textarea.addEventListener('touchstart', (e) => e.stopPropagation());

        // Delete
        el.querySelector('.sticky-delete').addEventListener('click', (e) => {
            e.stopPropagation();
            stickies = stickies.filter(s => s.id !== sticky.id);
            saveStickies();
            el.remove();
        });

        // Lock/Unlock
        el.querySelector('.sticky-lock').addEventListener('click', (e) => {
            e.stopPropagation();
            const s = stickies.find(s => s.id === sticky.id);
            if (s) {
                s.locked = !s.locked;
                saveStickies();
                renderStickies();
            }
        });

        // Drag
        el.addEventListener('mousedown', (e) => {
            if (sticky.locked) return;
            if (e.target.closest('.sticky-btn') || e.target.closest('.sticky-note-text')) return;
            // Prevent drag when clicking the resize handle (bottom right)
            const rect = el.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const clickY = e.clientY - rect.top;
            if (clickX > rect.width - 15 && clickY > rect.height - 15) {
                return;
            }
            draggingSticky = { el, id: sticky.id };
            
            const wrapRect = canvasWrap.getBoundingClientRect();
            const pt = screenToCanvas(e.clientX - wrapRect.left, e.clientY - wrapRect.top);
            dragOffsetX = pt.x - sticky.x;
            dragOffsetY = pt.y - sticky.y;
            
            el.classList.add('dragging');
            e.preventDefault();
        });

        // Observe manual resizing
        const ro = new ResizeObserver(() => {
            if (sticky.locked) return;
            const s = stickies.find(x => x.id === sticky.id);
            if (s) {
                const newW = el.offsetWidth;
                const newH = el.offsetHeight;
                if (newW > 0 && newH > 0 && (s.width !== newW || s.height !== newH)) {
                    s.width = newW;
                    s.height = newH;
                    
                    const sVal = Math.min(newW / 200, newH / 120);
                    const newFontSize = Math.max(10, Math.min(64, Math.round(14 * sVal)));
                    const textareaEl = el.querySelector('.sticky-note-text');
                    if (textareaEl) textareaEl.style.fontSize = newFontSize + 'px';

                    updateStickyButtonSizes(sVal);

                    saveStickiesDebounced();
                }
            }
        });
        ro.observe(el);

        el.addEventListener('touchstart', (e) => {
            if (sticky.locked) return;
            if (e.target.closest('.sticky-btn') || e.target.closest('.sticky-note-text')) return;
            const touch = e.touches[0];
            draggingSticky = { el, id: sticky.id };
            
            const wrapRect = canvasWrap.getBoundingClientRect();
            const pt = screenToCanvas(touch.clientX - wrapRect.left, touch.clientY - wrapRect.top);
            dragOffsetX = pt.x - sticky.x;
            dragOffsetY = pt.y - sticky.y;
            
            el.classList.add('dragging');
        }, { passive: true });
    }

    // ── Text items ──
    function createTextItem(x, y) {
        const sizeSliderVal = parseInt(document.getElementById('wb-size').value);
        const textItem = {
            id: 'txt_' + Date.now(),
            x, y,
            content: '',
            color: penColor,
            fontSize: currentTool === 'text' ? sizeSliderVal + 12 : 16
        };
        texts.push(textItem);
        saveTexts();
        renderSingleText(textItem, true);
    }

    function renderTexts() {
        const container = document.getElementById('wb-elements-container');
        if (container) {
            container.querySelectorAll('.wb-text-wrap').forEach(el => el.remove());
        }
        texts.forEach(t => renderSingleText(t));
    }

    function scaleTextLockBtn(wrap, fontSize) {
        const lockBtn = wrap.querySelector('.text-lock-btn');
        const deleteBtn = wrap.querySelector('.text-delete-btn');
        const btnSize = Math.max(12, Math.round(1.25 * fontSize));
        const btnFontSize = Math.max(8, Math.round(0.6 * fontSize));
        const spacing = Math.max(2, Math.round(4 * (fontSize / 16)));
        
        if (lockBtn) {
            lockBtn.style.width = btnSize + 'px';
            lockBtn.style.height = btnSize + 'px';
            lockBtn.style.fontSize = btnFontSize + 'px';
            lockBtn.style.top = (-btnSize - 4) + 'px';
            lockBtn.style.right = '0px';
        }
        
        if (deleteBtn) {
            deleteBtn.style.width = btnSize + 'px';
            deleteBtn.style.height = btnSize + 'px';
            deleteBtn.style.fontSize = btnFontSize + 'px';
            deleteBtn.style.top = (-btnSize - 4) + 'px';
            deleteBtn.style.right = (btnSize + spacing) + 'px';
        }
    }

    function renderSingleText(textItem, autoFocus = false) {
        const wrap = document.createElement('div');
        wrap.className = `wb-text-wrap ${textItem.locked ? 'locked' : ''}`;
        wrap.dataset.id = textItem.id;
        wrap.style.left = textItem.x + 'px';
        wrap.style.top = textItem.y + 'px';

        const el = document.createElement('textarea');
        el.className = 'wb-text-item';
        el.style.color = textItem.color;
        el.style.fontSize = textItem.fontSize + 'px';
        el.value = textItem.content;
        el.rows = 1;
        el.placeholder = window.t('phText');
        if (textItem.width) el.style.width = textItem.width + 'px';
        if (textItem.height) el.style.height = textItem.height + 'px';
        if (textItem.locked) el.disabled = true;

        const lockBtn = document.createElement('button');
        lockBtn.className = 'text-lock-btn';
        lockBtn.title = textItem.locked ? window.t('unlock') : window.t('lock');
        lockBtn.textContent = textItem.locked ? '🔒' : '🔓';

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'text-delete-btn';
        deleteBtn.title = window.t('delete');
        deleteBtn.textContent = '✕';

        wrap.appendChild(el);
        wrap.appendChild(lockBtn);
        wrap.appendChild(deleteBtn);

        const view = document.getElementById('wb-elements-container');
        if (view) view.appendChild(wrap);

        scaleTextLockBtn(wrap, textItem.fontSize);

        if (autoFocus) {
            setTimeout(() => el.focus(), 50);
        }

        // Listen for mousedown directly on textarea to capture size metrics even when focused
        el.addEventListener('mousedown', (e) => {
            if (textItem.locked) return;
            const rect = el.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const clickY = e.clientY - rect.top;
            if (clickX > rect.width - 15 && clickY > rect.height - 15) {
                el.dataset.startWidth = el.offsetWidth;
                el.dataset.startHeight = el.offsetHeight;
                el.dataset.startFontSize = textItem.fontSize;
            }
        });

        el.addEventListener('touchstart', (e) => {
            if (textItem.locked) return;
            const rect = el.getBoundingClientRect();
            const touch = e.touches[0];
            const clickX = touch.clientX - rect.left;
            const clickY = touch.clientY - rect.top;
            if (clickX > rect.width - 15 && clickY > rect.height - 15) {
                el.dataset.startWidth = el.offsetWidth;
                el.dataset.startHeight = el.offsetHeight;
                el.dataset.startFontSize = textItem.fontSize;
            }
        }, { passive: true });

        el.addEventListener('input', () => {
            const t = texts.find(t => t.id === textItem.id);
            if (t) { t.content = el.value; saveTexts(); }
            autoResizeTextarea(el, textItem);
        });

        el.addEventListener('blur', () => {
            if (!el.value.trim()) {
                texts = texts.filter(t => t.id !== textItem.id);
                saveTexts();
                wrap.remove();
            }
        });

        lockBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const t = texts.find(x => x.id === textItem.id);
            if (t) {
                t.locked = !t.locked;
                saveTexts();
                renderTexts();
            }
        });

        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            texts = texts.filter(t => t.id !== textItem.id);
            saveTexts();
            wrap.remove();
        });

        // Drag when not focused
        wrap.addEventListener('mousedown', (e) => {
            if (textItem.locked) return;
            if (e.target === lockBtn || e.target === deleteBtn || document.activeElement === el) return;
            
            const rect = el.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const clickY = e.clientY - rect.top;
            if (clickX > rect.width - 15 && clickY > rect.height - 15) {
                // Clicked on resize handle, skip dragging
                return;
            }
            
            draggingText = { el: wrap, id: textItem.id };
            
            const wrapRect = canvasWrap.getBoundingClientRect();
            const pt = screenToCanvas(e.clientX - wrapRect.left, e.clientY - wrapRect.top);
            textDragOffsetX = pt.x - textItem.x;
            textDragOffsetY = pt.y - textItem.y;
            
            e.preventDefault();
        });

        // Touch resize hook (skip drag if touching resize handle)
        el.addEventListener('touchstart', (e) => {
            if (textItem.locked) return;
            const rect = el.getBoundingClientRect();
            const touch = e.touches[0];
            const clickX = touch.clientX - rect.left;
            const clickY = touch.clientY - rect.top;
            if (clickX > rect.width - 15 && clickY > rect.height - 15) {
                return;
            }
        }, { passive: true });

        // Observe manual resizing
        const ro = new ResizeObserver(() => {
            if (textItem.locked) return;
            const t = texts.find(x => x.id === textItem.id);
            if (t) {
                const newW = el.offsetWidth;
                const newH = el.offsetHeight;
                if (newW > 0 && newH > 0 && (t.width !== newW || t.height !== newH)) {
                    t.width = newW;
                    t.height = newH;
                    
                    const startW = parseFloat(el.dataset.startWidth);
                    const startH = parseFloat(el.dataset.startHeight);
                    const startFS = parseFloat(el.dataset.startFontSize);
                    if (startW && startH && startFS) {
                        const ratioW = newW / startW;
                        const ratioH = newH / startH;
                        const ratio = Math.max(ratioW, ratioH);
                        const newFontSize = Math.max(12, Math.min(120, Math.round(startFS * ratio)));
                        t.fontSize = newFontSize;
                        el.style.fontSize = newFontSize + 'px';
                        scaleTextLockBtn(wrap, newFontSize);
                    }

                    saveTextsDebounced();
                }
            }
        });
        ro.observe(el);

    }

    function autoResizeTextarea(el, textItem) {
        if (textItem && textItem.width) {
            el.style.width = textItem.width + 'px';
            el.style.height = textItem.height + 'px';
            return;
        }
        el.style.height = 'auto';
        el.style.height = el.scrollHeight + 'px';
        const lines = el.value.split('\n');
        const maxLen = Math.max(...lines.map(l => l.length), 8);
        el.style.width = Math.max(60, maxLen * 9.5 + 20) + 'px';
    }

    // ── Tool binding ──
    function bindTools() {
        const tools = document.querySelectorAll('.wb-tool[data-tool]');
        tools.forEach(btn => {
            btn.addEventListener('click', () => {
                tools.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentTool = btn.dataset.tool;
                updateCursor();
            });
        });

        const colorPicker = document.getElementById('wb-color');
        colorPicker.addEventListener('input', (e) => {
            penColor = e.target.value;
        });

        const sizeSlider = document.getElementById('wb-size');
        sizeSlider.addEventListener('input', (e) => {
            const val = parseInt(e.target.value);
            if (currentTool === 'text') {
                const activeEl = document.activeElement;
                if (activeEl && activeEl.classList.contains('wb-text-item')) {
                    const tid = activeEl.dataset.id;
                    const t = texts.find(x => x.id === tid);
                    if (t) {
                        t.fontSize = val + 12; // Slider 1-20 -> FontSize 13-32
                        activeEl.style.fontSize = t.fontSize + 'px';
                        saveTextsDebounced();
                    }
                }
            } else {
                penSize = val;
            }
        });

        const zoomSlider = document.getElementById('wb-zoom');
        const zoomPercentInput = document.getElementById('wb-zoom-percent');
        
        if (zoomSlider) {
            zoomSlider.addEventListener('input', (e) => {
                const val = parseInt(e.target.value); // 0 to 100
                
                const rect = canvasWrap.getBoundingClientRect();
                const minScale = Math.max(rect.width / 6000, rect.height / 4000);
                const maxScale = 4.0;
                const newScale = minScale + (val / 100) * (maxScale - minScale);
                
                const centerX = rect.width / 2;
                const centerY = rect.height / 2;
                
                offsetX = centerX - (centerX - offsetX) * (newScale / scale);
                offsetY = centerY - (centerY - offsetY) * (newScale / scale);
                scale = newScale;
                
                renderStrokes();
                
                // Update percent label
                if (zoomPercentInput) {
                    zoomPercentInput.value = val + '%';
                }
            });
        }

        if (zoomPercentInput) {
            const applyZoomFromInput = () => {
                let textVal = zoomPercentInput.value.trim();
                if (textVal.endsWith('%')) {
                    textVal = textVal.slice(0, -1);
                }
                
                let val = parseInt(textVal);
                if (isNaN(val)) {
                    updateZoomSlider();
                    return;
                }
                
                val = Math.max(0, Math.min(100, val));
                
                const rect = canvasWrap.getBoundingClientRect();
                const minScale = Math.max(rect.width / 6000, rect.height / 4000);
                const maxScale = 4.0;
                const newScale = minScale + (val / 100) * (maxScale - minScale);
                
                const centerX = rect.width / 2;
                const centerY = rect.height / 2;
                
                offsetX = centerX - (centerX - offsetX) * (newScale / scale);
                offsetY = centerY - (centerY - offsetY) * (newScale / scale);
                scale = newScale;
                
                renderStrokes();
                updateZoomSlider();
            };

            zoomPercentInput.addEventListener('blur', applyZoomFromInput);

            zoomPercentInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    zoomPercentInput.blur();
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    updateZoomSlider();
                    zoomPercentInput.blur();
                }
            });

            zoomPercentInput.addEventListener('mousedown', (e) => {
                e.stopPropagation();
            });
        }

        const undoBtn = document.getElementById('tool-undo');
        if (undoBtn) undoBtn.addEventListener('click', undo);

        const redoBtn = document.getElementById('tool-redo');
        if (redoBtn) redoBtn.addEventListener('click', redo);

        document.getElementById('tool-clear').addEventListener('click', () => {
            window.showConfirm(window.t('confirmClearBoard'), () => {
                strokes = [];
                stickies = [];
                texts = [];
                undoneStrokes = []; // Clear undo/redo history
                saveStrokes();
                saveStickies();
                saveTexts();
                renderStrokes();
                renderStickies();
                renderTexts();
            });
        });
    }

    function updateCursor() {
        const wrap = canvasWrap;
        switch (currentTool) {
            case 'pen':
            case 'eraser':
                wrap.style.cursor = 'crosshair';
                break;
            case 'text':
                wrap.style.cursor = 'text';
                break;
            case 'sticky':
                wrap.style.cursor = 'copy';
                break;
            case 'move':
                wrap.style.cursor = 'grab';
                break;
            default:
                wrap.style.cursor = 'default';
        }
    }

    // ── Canvas events ──
    function bindCanvas() {
        // Mouse events on canvas
        canvas.addEventListener('mousedown', onPointerDown);
        canvas.addEventListener('mousemove', onPointerMove);
        canvas.addEventListener('mouseup', onPointerUp);
        canvas.addEventListener('mouseleave', onPointerUp);

        // Touch events
        canvas.addEventListener('touchstart', onTouchStart, { passive: false });
        canvas.addEventListener('touchmove', onTouchMove, { passive: false });
        canvas.addEventListener('touchend', onTouchEnd);

        // Zoom
        canvasWrap.addEventListener('wheel', onWheel, { passive: false });

        // Document-level drag handling
        document.addEventListener('mousemove', onDocMouseMove);
        document.addEventListener('mouseup', onDocMouseUp);
        document.addEventListener('touchmove', onDocTouchMove, { passive: false });
        document.addEventListener('touchend', onDocTouchEnd);

        // Keyboard hotkeys for undo/redo
        document.addEventListener('keydown', onKeyDown);
 
        updateCursor();
    }


    function onPointerDown(e) {
        const rect = canvasWrap.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        closeStickyColorMenu();

        if (currentTool === 'pen' || currentTool === 'eraser') {
            startStroke(x, y);
        } else if (currentTool === 'move') {
            isPanning = true;
            panStartX = e.clientX;
            panStartY = e.clientY;
            panOffsetStartX = offsetX;
            panOffsetStartY = offsetY;
            canvasWrap.style.cursor = 'grabbing';
        } else if (currentTool === 'text') {
            const pt = screenToCanvas(x, y);
            createTextItem(pt.x, pt.y);
        } else if (currentTool === 'sticky') {
            showStickyColorMenu(e.clientX, e.clientY);
        }
    }

    function onPointerMove(e) {
        const rect = canvasWrap.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        if (isDrawing) {
            continueStroke(x, y);
        } else if (isPanning) {
            offsetX = panOffsetStartX + (e.clientX - panStartX);
            offsetY = panOffsetStartY + (e.clientY - panStartY);
            renderStrokes();
        }
    }

    function onPointerUp() {
        if (isDrawing) endStroke();
        if (isPanning) {
            isPanning = false;
            canvasWrap.style.cursor = currentTool === 'move' ? 'grab' : 'crosshair';
        }
    }

    function onTouchStart(e) {
        if (e.touches.length === 1) {
            e.preventDefault();
            const touch = e.touches[0];
            const rect = canvasWrap.getBoundingClientRect();
            const x = touch.clientX - rect.left;
            const y = touch.clientY - rect.top;

            if (currentTool === 'pen' || currentTool === 'eraser') {
                startStroke(x, y);
            } else if (currentTool === 'move') {
                isPanning = true;
                panStartX = touch.clientX;
                panStartY = touch.clientY;
                panOffsetStartX = offsetX;
                panOffsetStartY = offsetY;
            } else if (currentTool === 'text') {
                const pt = screenToCanvas(x, y);
                createTextItem(pt.x, pt.y);
            } else if (currentTool === 'sticky') {
                showStickyColorMenu(touch.clientX, touch.clientY);
            }
        }
    }

    function onTouchMove(e) {
        if (e.touches.length === 1) {
            e.preventDefault();
            const touch = e.touches[0];
            const rect = canvasWrap.getBoundingClientRect();
            const x = touch.clientX - rect.left;
            const y = touch.clientY - rect.top;

            if (isDrawing) continueStroke(x, y);
            else if (isPanning) {
                offsetX = panOffsetStartX + (touch.clientX - panStartX);
                offsetY = panOffsetStartY + (touch.clientY - panStartY);
                renderStrokes();
            }
        }
    }

    function onTouchEnd() {
        if (isDrawing) endStroke();
        if (isPanning) isPanning = false;
    }

    function onWheel(e) {
        e.preventDefault();
        const rect = canvasWrap.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        // Limit minimum scale so that the board always covers the viewport
        const minScale = Math.max(rect.width / 6000, rect.height / 4000);
        const zoomFactor = e.deltaY > 0 ? 0.92 : 1.08;
        const newScale = Math.min(Math.max(scale * zoomFactor, minScale), 4.0);

        // Zoom toward cursor
        offsetX = mouseX - (mouseX - offsetX) * (newScale / scale);
        offsetY = mouseY - (mouseY - offsetY) * (newScale / scale);
        scale = newScale;

        renderStrokes();
        updateZoomSlider();
    }

    // Document-level drag for stickies and texts
    function onDocMouseMove(e) {
        if (draggingSticky) {
            const rect = canvasWrap.getBoundingClientRect();
            const pt = screenToCanvas(e.clientX - rect.left, e.clientY - rect.top);
            const newX = pt.x - dragOffsetX;
            const newY = pt.y - dragOffsetY;
            
            const clampedX = Math.max(-3000, Math.min(3000 - (parseInt(draggingSticky.el.style.width) || 200), newX));
            const clampedY = Math.max(-2000, Math.min(2000 - (parseInt(draggingSticky.el.style.height) || 120), newY));
            
            draggingSticky.el.style.left = clampedX + 'px';
            draggingSticky.el.style.top = clampedY + 'px';
        }
        if (draggingText) {
            draggingText.hasDragged = true;
            
            const rect = canvasWrap.getBoundingClientRect();
            const pt = screenToCanvas(e.clientX - rect.left, e.clientY - rect.top);
            const newX = pt.x - textDragOffsetX;
            const newY = pt.y - textDragOffsetY;
            
            const textarea = draggingText.el.querySelector('.wb-text-item');
            const w = textarea ? textarea.offsetWidth : 60;
            const h = textarea ? textarea.offsetHeight : 20;
            
            const clampedX = Math.max(-3000, Math.min(3000 - w, newX));
            const clampedY = Math.max(-2000, Math.min(2000 - h, newY));
            
            draggingText.el.style.left = clampedX + 'px';
            draggingText.el.style.top = clampedY + 'px';
        }
    }

    function onDocMouseUp(e) {
        if (draggingSticky) {
            const s = stickies.find(s => s.id === draggingSticky.id);
            if (s) {
                s.x = parseInt(draggingSticky.el.style.left);
                s.y = parseInt(draggingSticky.el.style.top);
                saveStickies();
            }
            draggingSticky.el.classList.remove('dragging');
            draggingSticky = null;
        }
        if (draggingText) {
            const t = texts.find(t => t.id === draggingText.id);
            if (t) {
                t.x = parseInt(draggingText.el.style.left);
                t.y = parseInt(draggingText.el.style.top);
                saveTexts();
                
                // If they clicked on the textarea itself and didn't drag, focus it!
                if (!draggingText.hasDragged && e && e.target && e.target.classList.contains('wb-text-item')) {
                    e.target.focus();
                }
            }
            draggingText = null;
        }
        // Clear text resizing caches
        document.querySelectorAll('.wb-text-item').forEach(el => {
            delete el.dataset.startWidth;
            delete el.dataset.startHeight;
            delete el.dataset.startFontSize;
        });
    }

    function onDocTouchMove(e) {
        if (draggingSticky && e.touches.length === 1) {
            const touch = e.touches[0];
            const rect = canvasWrap.getBoundingClientRect();
            const pt = screenToCanvas(touch.clientX - rect.left, touch.clientY - rect.top);
            const newX = pt.x - dragOffsetX;
            const newY = pt.y - dragOffsetY;
            
            const clampedX = Math.max(-3000, Math.min(3000 - (parseInt(draggingSticky.el.style.width) || 200), newX));
            const clampedY = Math.max(-2000, Math.min(2000 - (parseInt(draggingSticky.el.style.height) || 120), newY));
            
            draggingSticky.el.style.left = clampedX + 'px';
            draggingSticky.el.style.top = clampedY + 'px';
            e.preventDefault();
        }
    }

    function onDocTouchEnd() {
        if (draggingSticky) {
            const s = stickies.find(s => s.id === draggingSticky.id);
            if (s) {
                s.x = parseInt(draggingSticky.el.style.left);
                s.y = parseInt(draggingSticky.el.style.top);
                saveStickies();
            }
            draggingSticky.el.classList.remove('dragging');
            draggingSticky = null;
        }
        // Clear text resizing caches
        document.querySelectorAll('.wb-text-item').forEach(el => {
            delete el.dataset.startHeight;
            delete el.dataset.startFontSize;
        });
    }

    // ── Sticky color menu ──
    function showStickyColorMenu(clientX, clientY) {
        closeStickyColorMenu();

        const menu = document.createElement('div');
        menu.className = 'sticky-color-menu';
        menu.style.left = clientX + 'px';
        menu.style.top = (clientY - 50) + 'px';

        STICKY_COLORS.forEach(c => {
            const btn = document.createElement('button');
            btn.className = 'sticky-color-option';
            btn.style.background = c.bg;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const rect = canvasWrap.getBoundingClientRect();
                createSticky(clientX - rect.left, clientY - rect.top, c.name);
                closeStickyColorMenu();
            });
            menu.appendChild(btn);
        });

        document.body.appendChild(menu);
        colorMenu = menu;

        // Close on outside click
        setTimeout(() => {
            document.addEventListener('mousedown', closeStickyColorMenuOutside, { once: true });
        }, 10);
    }

    function closeStickyColorMenu() {
        if (colorMenu) {
            colorMenu.remove();
            colorMenu = null;
        }
    }

    function closeStickyColorMenuOutside(e) {
        if (colorMenu && !colorMenu.contains(e.target)) {
            closeStickyColorMenu();
        }
    }

    // ── Undo / Redo Actions ──
    function undo() {
        const mySid = (typeof Collaboration !== 'undefined' && Collaboration.getSessionId) ? Collaboration.getSessionId() : 'local';
        let lastIdx = -1;
        for (let i = strokes.length - 1; i >= 0; i--) {
            if (strokes[i].owner === mySid || !strokes[i].owner) {
                lastIdx = i;
                break;
            }
        }
        if (lastIdx === -1) return;

        const last = strokes.splice(lastIdx, 1)[0];
        undoneStrokes.push(last);
        saveStrokes();
        renderStrokes();
    }

    function redo() {
        if (undoneStrokes.length === 0) return;
        const mySid = (typeof Collaboration !== 'undefined' && Collaboration.getSessionId) ? Collaboration.getSessionId() : 'local';
        let lastIdx = -1;
        for (let i = undoneStrokes.length - 1; i >= 0; i--) {
            if (undoneStrokes[i].owner === mySid || !undoneStrokes[i].owner) {
                lastIdx = i;
                break;
            }
        }
        if (lastIdx === -1) return;

        const restored = undoneStrokes.splice(lastIdx, 1)[0];
        strokes.push(restored);
        saveStrokes();
        renderStrokes();
    }

    function onKeyDown(e) {
        const view = document.getElementById('view-whiteboard');
        if (!view || !view.classList.contains('active')) return;

        // Skip if typing in inputs/textareas
        if (e.target.matches('input, textarea, [contenteditable]')) return;

        if (e.ctrlKey || e.metaKey) {
            if (e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) {
                    redo();
                } else {
                    undo();
                }
            } else if (e.key.toLowerCase() === 'y') {
                e.preventDefault();
                redo();
            }
        }
    }

    // ── Sync from peer ──
    function applySyncStrokes(remoteStrokes) {
        strokes = Array.isArray(remoteStrokes) ? remoteStrokes : [];
        undoneStrokes = []; // Clear redo stack on sync
        saveStrokesLocal();
        renderStrokes();
    }

    function applySyncStickies(remoteStickies) {
        stickies = Array.isArray(remoteStickies) ? remoteStickies : [];
        saveStickiesLocal();
        renderStickies();
    }

    function applySyncTexts(remoteTexts) {
        texts = Array.isArray(remoteTexts) ? remoteTexts : [];
        saveTextsLocal();
        renderTexts();
    }

    return { init, applySyncStrokes, applySyncStickies, applySyncTexts };
})();
