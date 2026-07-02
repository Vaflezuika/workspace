/* ===== CALENDAR MODULE ===== */
const Calendar = (() => {
    // Months list is dynamically loaded via window.t('months')

    const STORAGE_KEY = 'workspace_calendar_events';

    let currentYear;
    let currentMonth;
    let events = {};
    let editingEventId = null;
    let selectedDate = null;
    let selectedColor = '#c026d3';

    function init() {
        const now = new Date();
        currentYear = now.getFullYear();
        currentMonth = now.getMonth();

        loadEvents();
        render();
        bindEvents();
    }

    function loadEvents() {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
                const parsed = JSON.parse(stored);
                events = (parsed && !Array.isArray(parsed) && typeof parsed === 'object') ? parsed : {};
            } else {
                events = {};
            }
        } catch (e) {
            events = {};
        }
    }

    function saveEvents() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
        // Broadcast to peer
        Collaboration.broadcast('calendar:sync', events);
    }

    function getDateKey(y, m, d) {
        return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    function render() {
        const titleEl = document.getElementById('cal-title');
        const gridEl = document.getElementById('cal-grid');

        renderWeekdays();
        titleEl.textContent = `${window.t('months')[currentMonth]} ${currentYear}`;

        const firstDay = new Date(currentYear, currentMonth, 1);
        const lastDay = new Date(currentYear, currentMonth + 1, 0);
        const startDayOfWeek = (firstDay.getDay() + 6) % 7; // Mon=0
        const daysInMonth = lastDay.getDate();
        const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

        const today = new Date();
        const todayKey = getDateKey(today.getFullYear(), today.getMonth(), today.getDate());

        let html = '';

        // Previous month days
        for (let i = startDayOfWeek - 1; i >= 0; i--) {
            const day = daysInPrevMonth - i;
            const prevMonth = currentMonth - 1;
            const prevYear = prevMonth < 0 ? currentYear - 1 : currentYear;
            const pm = prevMonth < 0 ? 11 : prevMonth;
            const key = getDateKey(prevYear, pm, day);
            html += renderDay(day, key, true);
        }

        // Current month days
        for (let d = 1; d <= daysInMonth; d++) {
            const key = getDateKey(currentYear, currentMonth, d);
            const isToday = key === todayKey;
            html += renderDay(d, key, false, isToday);
        }

        // Next month days
        const totalCells = Math.ceil((startDayOfWeek + daysInMonth) / 7) * 7;
        const remaining = totalCells - (startDayOfWeek + daysInMonth);
        for (let d = 1; d <= remaining; d++) {
            const nextMonth = currentMonth + 1;
            const nextYear = nextMonth > 11 ? currentYear + 1 : currentYear;
            const nm = nextMonth > 11 ? 0 : nextMonth;
            const key = getDateKey(nextYear, nm, d);
            html += renderDay(d, key, true);
        }

        gridEl.innerHTML = html;

        // Set correct number of rows
        const rowCount = totalCells / 7;
        gridEl.style.gridTemplateRows = `repeat(${rowCount}, 1fr)`;

        // Bind day click
        gridEl.querySelectorAll('.cal-day').forEach(dayEl => {
            dayEl.addEventListener('click', (e) => {
                if (e.target.closest('.cal-event')) return;
                const dateKey = dayEl.dataset.date;
                openModal(dateKey);
            });
        });

        // Bind event click
        gridEl.querySelectorAll('.cal-event').forEach(evtEl => {
            evtEl.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = evtEl.dataset.id;
                const dateKey = evtEl.closest('.cal-day').dataset.date;
                openModal(dateKey, id);
            });
        });
    }

    function renderWeekdays() {
        const weekdaysEl = document.getElementById('cal-weekdays');
        if (!weekdaysEl) return;
        const days = window.t('weekdays');
        weekdaysEl.innerHTML = days.map((d, i) => {
            const isWeekend = i === 5 || i === 6;
            return `<div class="weekday ${isWeekend ? 'sat' : ''}">${d}</div>`;
        }).join('');
    }

    function renderDay(day, dateKey, isOtherMonth, isToday = false) {
        const classes = ['cal-day'];
        if (isOtherMonth) classes.push('other-month');
        if (isToday) classes.push('today');

        const dayEvents = events[dateKey] || [];
        const maxShow = 3;
        let eventsHtml = '';

        dayEvents.slice(0, maxShow).forEach(evt => {
            const bg = evt.color || '#c026d3';
            const timeStr = evt.time ? `<span class="event-time" style="opacity: 0.85; margin-right: 4px; font-weight: 600;">${evt.time}</span>` : '';
            eventsHtml += `<div class="cal-event" data-id="${evt.id}" style="background:${bg}; color:${getContrastText(bg)}">${timeStr}${evt.title}</div>`;
        });

        if (dayEvents.length > maxShow) {
            eventsHtml += `<div class="cal-more">${window.t('moreEvents', { count: dayEvents.length - maxShow })}</div>`;
        }

        return `<div class="${classes.join(' ')}" data-date="${dateKey}">
            <div class="cal-day-number">${day}</div>
            <div class="cal-day-events">${eventsHtml}</div>
        </div>`;
    }

    function getContrastText(hex) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return lum > 0.55 ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.95)';
    }

    function openModal(dateKey, eventId = null) {
        selectedDate = dateKey;
        editingEventId = eventId;

        const overlay = document.getElementById('event-modal-overlay');
        const titleEl = document.getElementById('modal-title');
        const titleInput = document.getElementById('event-title');
        const timeInput = document.getElementById('event-time');
        const noteInput = document.getElementById('event-note');
        const deleteBtn = document.getElementById('event-delete');

        // Reset color selection
        document.querySelectorAll('#event-colors .color-dot').forEach(d => d.classList.remove('active'));

        if (eventId) {
            const evt = (events[dateKey] || []).find(e => e.id === eventId);
            if (evt) {
                titleEl.textContent = window.t('editEvent');
                titleInput.value = evt.title;
                timeInput.value = evt.time || '09:00';
                noteInput.value = evt.note || '';
                selectedColor = evt.color || '#c026d3';
                deleteBtn.style.display = 'inline-flex';
            }
        } else {
            titleEl.textContent = window.t('newEvent');
            titleInput.value = '';
            timeInput.value = '09:00';
            noteInput.value = '';
            selectedColor = '#c026d3';
            deleteBtn.style.display = 'none';
        }

        // Set active color dot
        const matchDot = document.querySelector(`#event-colors .color-dot[data-color="${selectedColor}"]`);
        if (matchDot) matchDot.classList.add('active');
        else document.querySelector('#event-colors .color-dot').classList.add('active');

        overlay.classList.add('active');
        setTimeout(() => titleInput.focus(), 200);
    }

    function closeModal() {
        document.getElementById('event-modal-overlay').classList.remove('active');
        editingEventId = null;
        selectedDate = null;
    }

    function saveEvent() {
        const title = document.getElementById('event-title').value.trim();
        if (!title) {
            document.getElementById('event-title').focus();
            return;
        }

        const time = document.getElementById('event-time').value;
        const note = document.getElementById('event-note').value.trim();

        if (!events[selectedDate]) events[selectedDate] = [];

        if (editingEventId) {
            const idx = events[selectedDate].findIndex(e => e.id === editingEventId);
            if (idx !== -1) {
                events[selectedDate][idx] = {
                    ...events[selectedDate][idx],
                    title, time, note, color: selectedColor
                };
            }
        } else {
            events[selectedDate].push({
                id: 'evt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                title,
                time,
                note,
                color: selectedColor
            });
        }

        // Sort events by time
        events[selectedDate].sort((a, b) => (a.time || '').localeCompare(b.time || ''));

        saveEvents();
        closeModal();
        render();
    }

    function deleteEvent() {
        if (!editingEventId || !selectedDate) return;

        window.showConfirm(window.t('confirmEventDelete'), () => {
            events[selectedDate] = (events[selectedDate] || []).filter(e => e.id !== editingEventId);
            if (events[selectedDate].length === 0) delete events[selectedDate];
            saveEvents();
            closeModal();
            render();
        });
    }

    function bindEvents() {
        document.getElementById('cal-prev').addEventListener('click', () => {
            currentMonth--;
            if (currentMonth < 0) { currentMonth = 11; currentYear--; }
            render();
        });

        document.getElementById('cal-next').addEventListener('click', () => {
            currentMonth++;
            if (currentMonth > 11) { currentMonth = 0; currentYear++; }
            render();
        });

        document.getElementById('cal-today').addEventListener('click', () => {
            const now = new Date();
            currentYear = now.getFullYear();
            currentMonth = now.getMonth();
            render();
        });

        document.getElementById('event-save').addEventListener('click', saveEvent);
        document.getElementById('event-cancel').addEventListener('click', closeModal);
        document.getElementById('modal-close').addEventListener('click', closeModal);
        document.getElementById('event-delete').addEventListener('click', deleteEvent);

        document.getElementById('event-modal-overlay').addEventListener('click', (e) => {
            if (e.target === e.currentTarget) closeModal();
        });

        // Color dot selection
        document.querySelectorAll('#event-colors .color-dot').forEach(dot => {
            dot.addEventListener('click', () => {
                document.querySelectorAll('#event-colors .color-dot').forEach(d => d.classList.remove('active'));
                dot.classList.add('active');
                selectedColor = dot.dataset.color;
            });
        });

        // Enter to save
        document.getElementById('event-title').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') saveEvent();
        });

        // Esc to close
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (document.getElementById('event-modal-overlay').classList.contains('active')) {
                    closeModal();
                }
            }
        });
    }

    // Called when we receive calendar data from peer
    function applySync(remoteEvents) {
        // Merge: remote wins for conflicts, ensure it is an object
        if (remoteEvents && !Array.isArray(remoteEvents) && typeof remoteEvents === 'object') {
            events = remoteEvents;
        } else {
            events = {};
        }
        saveEventsLocal(); // save without re-broadcasting
        render();
    }

    // Save to localStorage only (no broadcast) — used by applySync
    function saveEventsLocal() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
    }

    return { init, render, applySync };
})();
