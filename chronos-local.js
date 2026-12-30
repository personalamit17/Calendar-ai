// Chronos Local-Only Engine + Settings Control Center + Backup + Upcoming (100% free, no API key required)
(() => {
const DAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const pad = n => String(n).padStart(2, '0');
const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const DEFAULT_SETTINGS = {
  sound: 'urgent',          // urgent | chime | beep | bell | mute
  volume: 85,               // 0..100
  popupStyle: 'both',       // both | banner | os
  leadMinutes: 0,           // 0 | 5 | 10 | 15 | 30
  focusMode: false,
  quietEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
  clock24h: false
};

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); }
  catch { if (typeof showToast === 'function') showToast('Could not save on this device'); }
};

let settings = { ...DEFAULT_SETTINGS, ...read('chronos-settings', {}) };
const saveSettings = () => write('chronos-settings', settings);

function understand(input, items, now = new Date()) {
  let text = ' ' + input.trim() + ' ';
  let date = null, time = '';
  const day = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
  const take = (re, fn) => {
    const m = text.match(re);
    if (m && fn(m) !== false) text = text.replace(m[0], ' ');
  };
  take(/\bin (\d+) (minute|min|hour|day|week)s?\b/i, m => {
    const n = +m[1], u = m[2].toLowerCase();
    if (u === 'day' || u === 'week') { date = day(n * (u === 'week' ? 7 : 1)); return; }
    date = new Date(now.getTime() + n * (u === 'hour' ? 3600000 : 60000));
    time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  });
  take(/\b(today|tonight|tomorrow)\b/i, m => {
    const w = m[1].toLowerCase();
    date = day(w === 'tomorrow' ? 1 : 0);
    if (w === 'tonight') time = '20:00';
  });
  take(new RegExp(`\\b(?:on |next |this )?(${DAYS.join('|')})\\b`, 'i'), m => {
    date = day((DAYS.indexOf(m[1].toLowerCase()) - now.getDay() + 7) % 7 || 7);
  });
  take(/\b(?:on )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?\b/i, m => {
    date = new Date(now.getFullYear(), MONTHS.indexOf(m[1].toLowerCase()), +m[2]);
    if (date < day(0)) date.setFullYear(date.getFullYear() + 1);
  });
  take(/\b(?:at )?(noon|midnight)\b/i, m => { time = m[1].toLowerCase() === 'noon' ? '12:00' : '00:00'; });
  take(/\b(?:at )?(\d{1,2})(?::(\d{2}))? ?(a\.?m\.?|p\.?m\.?)(?![a-z])/i, m => {
    time = `${pad((+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0))}:${m[2] || '00'}`;
  });
  take(/\bat (\d{1,2})(?::(\d{2}))?\b/i, m => {
    let h = +m[1];
    if (h > 23) return false;
    if (h >= 1 && h <= 7) h += 12;
    time = `${pad(h)}:${m[2] || '00'}`;
  });

  const command = /\b(remind|add|schedule|create|set|book|new)\b/i.test(input);
  if (!command && /^\s*(what|when|show|do i|am i|any|list)\b|\?\s*$/i.test(input)) {
    const week = /week/i.test(input);
    const from = dateKey(date || now);
    const to = week ? dateKey(day(6)) : date || /today/i.test(input) ? from : '9999';
    const found = items.filter(i => !i.completed && i.date >= from && i.date <= to)
      .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'))).slice(0, 8);
    return { action: 'answer', reply: found.length
      ? found.map(i => `${i.title} (${i.date}${i.time ? ' ' + i.time : ''})`).join('; ')
      : 'Nothing scheduled for that.' };
  }
  if (!command && !date && !time)
    return { action: 'answer', reply: 'Try: "Remind me to call John tomorrow at 3 PM" or "What do I have today?"' };

  const type = !/\bremind/i.test(input) && /\b(meeting|appointment|event|lunch|dinner|call with|schedule|book)\b/i.test(input) ? 'event' : 'reminder';
  const title = text.replace(/\s+/g, ' ').replace(/^\s*(please |can you |could you )*/i, '')
    .replace(/^\s*(remind me( to| about)?|(add|schedule|create|set|book|new)( an?)?( reminder( to| for)?| event( for)?)?)\b/i, '')
    .replace(/\s+/g, ' ').replace(/^ | ?[?.!]*$/g, '').replace(/\s+(on|at|for)$/i, '') || 'Untitled';
  if (!date) {
    date = day(0);
    if (time && time <= `${pad(now.getHours())}:${pad(now.getMinutes())}`) date = day(1);
  }
  const item = { type, title: title[0].toUpperCase() + title.slice(1), date: dateKey(date), time, priority: 'Medium', category: 'Personal', notes: '' };
  return { action: 'create', reply: 'Added.', item };
}

function formatTimePref(timeStr) {
  if (!timeStr) return 'All day';
  if (settings.clock24h) return timeStr;
  if (typeof window.formatDisplayTime === 'function') return window.formatDisplayTime(timeStr);
  const [h, m] = timeStr.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${pad(m)} ${ampm}`;
}

function isInQuietHours(now = new Date()) {
  if (!settings.quietEnabled) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = settings.quietStart.split(':').map(Number);
  const [eh, em] = settings.quietEnd.split(':').map(Number);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start <= end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

// --- Shared Web Audio Engine ---
let sharedAudioCtx = null;

function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
    return sharedAudioCtx;
  } catch { return null; }
}

document.addEventListener('pointerdown', unlockAudio, { passive: true });
document.addEventListener('keydown', unlockAudio, { passive: true });

async function playAlertSound(overrideSound = null) {
  const mode = overrideSound || settings.sound;
  if (mode === 'mute' || settings.volume <= 0) return;

  try {
    const ctx = unlockAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') await ctx.resume();

    const volScale = Math.max(0.01, Math.min(1, settings.volume / 100));
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 18;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;
    compressor.connect(ctx.destination);

    const startAt = ctx.currentTime + 0.02;

    if (mode === 'urgent') {
      const pattern = [
        { freq: 987.77, offset: 0.00, dur: 0.16 },
        { freq: 1318.51, offset: 0.18, dur: 0.16 },
        { freq: 987.77, offset: 0.42, dur: 0.16 },
        { freq: 1318.51, offset: 0.60, dur: 0.16 },
        { freq: 1567.98, offset: 0.84, dur: 0.30 }
      ];
      for (const note of pattern) {
        const t = startAt + note.offset;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(note.freq, t);
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(note.freq * 2, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.65 * volScale, t + 0.015);
        gain.gain.setValueAtTime(0.55 * volScale, t + note.dur - 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + note.dur);
        osc1.connect(gain); osc2.connect(gain); gain.connect(compressor);
        osc1.start(t); osc2.start(t);
        osc1.stop(t + note.dur + 0.02); osc2.stop(t + note.dur + 0.02);
      }
    } else if (mode === 'chime') {
      [880, 1174.66].forEach((freq, idx) => {
        const t = startAt + idx * 0.22;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.45 * volScale, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.connect(gain); gain.connect(compressor);
        osc.start(t); osc.stop(t + 0.58);
      });
    } else if (mode === 'beep') {
      [0, 0.22].forEach(offset => {
        const t = startAt + offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1046.5, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.30 * volScale, t + 0.01);
        gain.gain.setValueAtTime(0.28 * volScale, t + 0.11);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(gain); gain.connect(compressor);
        osc.start(t); osc.stop(t + 0.16);
      });
    } else if (mode === 'bell') {
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      harm.type = 'sine';
      osc.frequency.setValueAtTime(659.25, startAt);
      harm.frequency.setValueAtTime(1318.5, startAt);
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.60 * volScale, startAt + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 1.1);
      osc.connect(gain); harm.connect(gain); gain.connect(compressor);
      osc.start(startAt); harm.start(startAt);
      osc.stop(startAt + 1.15); harm.stop(startAt + 1.15);
    }
  } catch {}
}

// --- Stacking Alert Banner with Snooze ---
function getAlertStack() {
  let stack = document.getElementById('chronos-alert-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'chronos-alert-stack';
    stack.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;flex-direction:column;gap:8px;width:min(92vw,420px);pointer-events:none;';
    document.body.appendChild(stack);
  }
  return stack;
}

function showChronosBanner(title, subtitle, item = null) {
  const stack = getAlertStack();
  const box = document.createElement('div');
  box.style.cssText = 'pointer-events:auto;background:#451a03;border:1px solid #f59e0b;color:#fef3c7;border-radius:12px;padding:12px 14px;box-shadow:0 10px 25px rgba(0,0,0,0.45);display:flex;flex-direction:column;gap:8px;font-family:system-ui,sans-serif;';

  const top = document.createElement('div');
  top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:10px;';
  top.innerHTML = `<div style="min-width:0;"><div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${title}</div><div style="font-size:12px;color:#fcd34d;">${subtitle}</div></div>`;

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';

  const makeBtn = (label, bg, color, onClick) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = `background:${bg};color:${color};border:none;border-radius:8px;padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer;`;
    b.onclick = onClick;
    return b;
  };

  if (item) {
    [5, 10].forEach(mins => {
      actions.appendChild(makeBtn(`Snooze ${mins}m`, '#78350f', '#fde68a', () => {
        const snoozeMap = read('chronos-snooze', {});
        snoozeMap[item.id] = Date.now() + mins * 60000;
        write('chronos-snooze', snoozeMap);
        box.remove();
        if (typeof showToast === 'function') showToast(`Snoozed "${item.title}" for ${mins}m`);
      }));
    });
  }

  actions.appendChild(makeBtn('OK', '#f59e0b', '#1c1917', () => box.remove()));
  box.appendChild(top);
  box.appendChild(actions);
  stack.prepend(box);
}

function triggerNotification(title, subtitle, item = null, force = false) {
  const isUrgent = item?.priority === 'High';
  const silenced = !force && !isUrgent && (settings.focusMode || isInQuietHours());

  if (!silenced) playAlertSound();

  const useBanner = force || settings.popupStyle === 'both' || settings.popupStyle === 'banner';
  const useOs = force || settings.popupStyle === 'both' || settings.popupStyle === 'os';

  if (useBanner) showChronosBanner(title, subtitle, item);

  if (useOs && window.Notification?.permission === 'granted') {
    new Notification(title, { body: subtitle, requireInteraction: true });
  }
}

// --- Smart Upcoming Reminders (Next 3) ---
function formatRelative(msDiff) {
  const mins = Math.round(msDiff / 60000);
  if (mins <= 0) return 'now';
  if (mins < 60) return `in ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `in ${hrs} hr`;
  const days = Math.round(hrs / 24);
  return `in ${days} day${days === 1 ? '' : 's'}`;
}

function renderUpcomingBar() {
  const calSection = document.getElementById('view-calendar');
  if (!calSection) return;
  let bar = document.getElementById('chronos-upcoming-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'chronos-upcoming-bar';
    bar.className = 'bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col gap-2';
    calSection.prepend(bar);
  }
  const nowMs = Date.now();
  const upcoming = state.items
    .filter(i => !i.completed)
    .map(i => ({ ...i, dueMs: new Date(`${i.date}T${i.time || '09:00'}`).getTime() }))
    .filter(i => !Number.isNaN(i.dueMs) && i.dueMs >= nowMs - 60000)
    .sort((a, b) => a.dueMs - b.dueMs)
    .slice(0, 3);

  if (!upcoming.length) {
    bar.innerHTML = `<div class="text-xs font-semibold text-slate-400 uppercase tracking-wide">Upcoming</div><div class="text-xs text-slate-500">Nothing upcoming — you're all clear.</div>`;
    return;
  }

  bar.innerHTML = `
    <div class="text-xs font-semibold text-amber-400 uppercase tracking-wide">Next ${upcoming.length} Upcoming</div>
    <div class="flex flex-col sm:flex-row gap-2">
      ${upcoming.map(i => `
        <div class="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 flex justify-between items-center gap-2 min-w-0">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-slate-100 truncate">${i.title}</div>
            <div class="text-[11px] text-slate-400">${i.date} · ${formatTimePref(i.time)}</div>
          </div>
          <span class="text-[11px] font-medium text-amber-300 shrink-0">${formatRelative(i.dueMs - nowMs)}</span>
        </div>
      `).join('')}
    </div>
  `;
}

// --- Settings Control Center Modal (with Export/Import Backup) ---
function exportBackup() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    items: state.items,
    settings
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `chronos-backup-${dateKey(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(url);
  if (typeof showToast === 'function') showToast('Backup downloaded!');
}

function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (!Array.isArray(data.items)) throw new Error('Invalid backup');
      state.items = data.items;
      if (data.settings && typeof data.settings === 'object') {
        settings = { ...DEFAULT_SETTINGS, ...data.settings };
        saveSettings();
      }
      window.renderAll();
      if (typeof showToast === 'function') showToast(`Restored ${data.items.length} item(s)!`);
    } catch {
      if (typeof showToast === 'function') showToast('Invalid backup file.');
    }
  };
  reader.readAsText(file);
}

function openSettingsModal() {
  const existing = document.getElementById('chronos-settings-modal');
  if (existing) { existing.remove(); return; }

  const overlay = document.createElement('div');
  overlay.id = 'chronos-settings-modal';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.72);backdrop-filter:blur(4px);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,sans-serif;';

  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const panel = document.createElement('div');
  panel.style.cssText = 'background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:16px;width:min(96vw,440px);max-height:90vh;overflow-y:auto;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,0.6);display:flex;flex-direction:column;gap:14px;';

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <h2 style="margin:0;font-size:18px;font-weight:700;">Chronos Settings</h2>
      <button id="cs-close" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:8px;padding:4px 10px;cursor:pointer;">Close</button>
    </div>

    <div style="font-size:12px;color:#94a3b8;background:#1e293b;padding:8px 10px;border-radius:10px;">
      Browser OS alert permission: <strong style="color:#f8fafc;">${perm}</strong>
    </div>

    <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;">
      <span>Notification Sound</span>
      <select id="cs-sound" style="background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:8px;padding:8px;">
        <option value="urgent">Urgent Alarm (Loud 3-pulse)</option>
        <option value="chime">Gentle Chime</option>
        <option value="beep">Double Beep</option>
        <option value="bell">Classic Bell</option>
        <option value="mute">Mute</option>
      </select>
    </label>

    <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;">
      <span>Alarm Volume: <strong id="cs-vol-label">${settings.volume}%</strong></span>
      <input id="cs-vol" type="range" min="0" max="100" value="${settings.volume}" style="width:100%;" />
    </label>

    <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;">
      <span>Popup Style</span>
      <select id="cs-popup" style="background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:8px;padding:8px;">
        <option value="both">Top banner + OS toast</option>
        <option value="banner">Top banner only</option>
        <option value="os">OS toast only</option>
      </select>
    </label>

    <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;">
      <span>Remind Me Early (Lead Time)</span>
      <select id="cs-lead" style="background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:8px;padding:8px;">
        <option value="0">At exact time (0 min)</option>
        <option value="5">5 minutes early</option>
        <option value="10">10 minutes early</option>
        <option value="15">15 minutes early</option>
        <option value="30">30 minutes early</option>
      </select>
    </label>

    <div style="border-top:1px solid #1e293b;padding-top:10px;display:flex;flex-direction:column;gap:8px;font-size:13px;">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input id="cs-focus" type="checkbox" ${settings.focusMode ? 'checked' : ''} />
        <span>Focus Mode (silence non-High priority sounds)</span>
      </label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input id="cs-quiet" type="checkbox" ${settings.quietEnabled ? 'checked' : ''} />
        <span>Quiet Hours</span>
      </label>
      <div style="display:flex;gap:8px;align-items:center;padding-left:22px;">
        <input id="cs-qstart" type="time" value="${settings.quietStart}" style="background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:6px;padding:4px 6px;" />
        <span style="color:#94a3b8;">to</span>
        <input id="cs-qend" type="time" value="${settings.quietEnd}" style="background:#1e293b;color:#f8fafc;border:1px solid #334155;border-radius:6px;padding:4px 6px;" />
      </div>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input id="cs-24h" type="checkbox" ${settings.clock24h ? 'checked' : ''} />
        <span>Use 24-hour clock in alerts</span>
      </label>
    </div>

    <div style="border-top:1px solid #1e293b;padding-top:10px;display:flex;flex-direction:column;gap:8px;font-size:13px;">
      <span style="font-weight:600;color:#cbd5e1;">Backup & Sync (100% Free)</span>
      <div style="display:flex;gap:8px;">
        <button id="cs-export" style="flex:1;background:#0284c7;color:#f8fafc;border:none;border-radius:8px;padding:8px;font-weight:600;cursor:pointer;">Export JSON</button>
        <label style="flex:1;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:8px;font-weight:600;cursor:pointer;text-align:center;">
          Import JSON
          <input id="cs-import" type="file" accept=".json,application/json" style="display:none;" />
        </label>
      </div>
    </div>

    <div style="display:flex;gap:8px;padding-top:6px;">
      <button id="cs-test" style="flex:1;background:#f59e0b;color:#1c1917;border:none;border-radius:10px;padding:10px;font-weight:700;cursor:pointer;">Test Notification</button>
    </div>
  `;

  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  panel.querySelector('#cs-sound').value = settings.sound;
  panel.querySelector('#cs-popup').value = settings.popupStyle;
  panel.querySelector('#cs-lead').value = String(settings.leadMinutes);

  panel.querySelector('#cs-close').onclick = () => overlay.remove();
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };

  panel.querySelector('#cs-sound').onchange = e => { settings.sound = e.target.value; saveSettings(); playAlertSound(settings.sound); };
  panel.querySelector('#cs-vol').oninput = e => { settings.volume = +e.target.value; panel.querySelector('#cs-vol-label').textContent = `${settings.volume}%`; saveSettings(); };
  panel.querySelector('#cs-popup').onchange = e => { settings.popupStyle = e.target.value; saveSettings(); };
  panel.querySelector('#cs-lead').onchange = e => { settings.leadMinutes = +e.target.value; saveSettings(); };
  panel.querySelector('#cs-focus').onchange = e => { settings.focusMode = e.target.checked; saveSettings(); };
  panel.querySelector('#cs-quiet').onchange = e => { settings.quietEnabled = e.target.checked; saveSettings(); };
  panel.querySelector('#cs-qstart').onchange = e => { settings.quietStart = e.target.value; saveSettings(); };
  panel.querySelector('#cs-qend').onchange = e => { settings.quietEnd = e.target.value; saveSettings(); };
  panel.querySelector('#cs-24h').onchange = e => { settings.clock24h = e.target.checked; saveSettings(); renderUpcomingBar(); };
  panel.querySelector('#cs-export').onclick = exportBackup;
  panel.querySelector('#cs-import').onchange = e => {
    const file = e.target.files?.[0];
    if (file) importBackup(file);
    overlay.remove();
  };
  panel.querySelector('#cs-test').onclick = () => {
    triggerNotification('Chronos Test Alert', `Sound: ${settings.sound} (${settings.volume}%)`, null, true);
  };
}

// --- Hook into existing Chronos app ---
state.items = read('chronos-items', []);
const draw = window.renderAll;
window.renderAll = () => { draw(); write('chronos-items', state.items); renderUpcomingBar(); };
window.callGeminiAssistant = async text => understand(text, state.items);
window.showInPageAlert = (title, subtitle) => showChronosBanner(title, subtitle);

function updateNotifStatus() {
  const el = document.getElementById('notif-status');
  if (!el) return;
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  el.textContent = `OS alerts: ${perm} (top banners always active)`;
}

const footer = document.getElementById('sidebar-footer');
if (footer) {
  const settingsBtn = document.createElement('button');
  settingsBtn.className = 'w-full py-1.5 mb-1.5 rounded-lg text-xs font-medium bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30';
  settingsBtn.textContent = 'Settings (Sounds & Alerts)';
  settingsBtn.onclick = openSettingsModal;
  footer.prepend(settingsBtn);

  const notifBtn = document.createElement('button');
  notifBtn.className = 'w-full py-1.5 mb-1.5 rounded-lg text-xs font-medium border border-slate-700 hover:bg-slate-800';
  notifBtn.textContent = 'Turn on notifications';
  notifBtn.onclick = async () => {
    playAlertSound();
    if (!('Notification' in window)) {
      updateNotifStatus();
      return showToast('OS alerts unsupported; top banners still work.');
    }
    const perm = await Notification.requestPermission();
    updateNotifStatus();
    if (perm !== 'granted') return showToast('OS alerts blocked; top banners + sound still work.');
    new Notification('Chronos', { body: 'Notifications are on.' });
  };
  footer.prepend(notifBtn);
}
updateNotifStatus();

function check() {
  const sent = read('chronos-sent', {});
  const snoozeMap = read('chronos-snooze', {});
  const nowMs = Date.now();
  const leadMs = (settings.leadMinutes || 0) * 60000;

  for (const i of state.items) {
    if (i.completed) continue;

    if (snoozeMap[i.id] && nowMs >= snoozeMap[i.id]) {
      delete snoozeMap[i.id];
      write('chronos-snooze', snoozeMap);
      triggerNotification(`Snoozed: ${i.title}`, formatTimePref(i.time), i);
      continue;
    }

    const due = new Date(`${i.date}T${i.time || '09:00'}`).getTime() - leadMs;
    const key = `${i.id}|${i.date}|${i.time}|lead${settings.leadMinutes}`;
    const late = nowMs - due;
    if (sent[key] || Number.isNaN(due) || late < -500 || late > 43200000) continue;

    const leadNote = settings.leadMinutes > 0 ? ` (in ${settings.leadMinutes}m)` : '';
    triggerNotification(i.title, `${formatTimePref(i.time)}${leadNote}`, i);
    sent[key] = true;
    write('chronos-sent', sent);
  }
}

setInterval(check, 2000);
setInterval(renderUpcomingBar, 30000);
window.addEventListener('load', check);
window.renderAll();
})();
