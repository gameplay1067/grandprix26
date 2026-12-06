// @ts-nocheck -- preserved legacy compatibility script; typed API boundaries are defined in adjacent modules.
import { INPUT_ACTIONS, normalizeKey, normalizeKeyBindings, setKeyBinding } from './InputManager.js';
import { onLanguageChange, t } from '../i18n/index.js';
import { GAME_INFO } from '../core/GameConfig.js';
export function installSettingsBridge() {
    /* GRANDPRIX 26 desktop settings bridge: shared by Next.js/Electron and browser fallback. */
    (function () {
        const labels = { shift: 'SHIFT', control: 'CTRL', alt: 'ALT', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', ' ': 'SPACE' };
        const read = () => { try {
            return normalizeKeyBindings(JSON.parse(localStorage.getItem('ur_key_bindings') || 'null'));
        }
        catch {
            return normalizeKeyBindings(null);
        } };
        const pretty = key => key === null ? t('keys.unbound') : labels[key] || key.toUpperCase();
        const desktop = () => window.ultimateDesktop || window.parent?.ultimateDesktop || null;
        const buttons = [...document.querySelectorAll('[data-bind-action][data-bind-slot]')];
        let listening = null, bindingToastTimer = null;
        function refreshBindings() {
            const map = read();
            for (const button of buttons) {
                const { bindAction, bindSlot } = button.dataset;
                const slotName = t(bindSlot === '0' ? 'keys.primary' : 'keys.secondary');
                const label = button === listening ? t('keys.pressKey') : pretty(map[bindAction][bindSlot]);
                button.classList.toggle('listening', button === listening);
                button.querySelector('kbd').textContent = label;
                button.setAttribute('aria-label', t('keys.slotLabel', { action: t('keys.' + bindAction), slot: slotName, key: label }));
            }
        }
        function stopListening() { if (listening) {
            listening = null;
            refreshBindings();
        } }
        function bindingToast(key) {
            const toast = document.getElementById('toast');
            if (!toast)
                return;
            clearTimeout(bindingToastTimer);
            toast.textContent = t(key);
            toast.classList.add('show');
            bindingToastTimer = setTimeout(() => toast.classList.remove('show'), 1600);
        }
        function refresh() { refreshBindings(); const fs = document.getElementById('settingFullscreen'); if (fs) {
            if (desktop()?.isFullscreen)
                desktop().isFullscreen().then(v => { fs.checked = !!v; }).catch(() => { });
            else
                fs.checked = !!document.fullscreenElement;
        } const res = document.getElementById('settingResolution'); if (res) {
            const stored = localStorage.getItem('ur_resolution') || 'auto';
            res.value = [...res.options].some(o => o.value === stored) ? stored : 'auto';
        } }
        const bgm = (() => { let ctx = null, bus = null, timer = null, step = 0, enabled = true, master = (localStorage.getItem('ur_sound_enabled') !== 'false' && localStorage.getItem('ur_sound') !== 'false'), volume = .14, interacted = false; const melody = [0, 7, 12, 7, 3, 10, 15, 10, 0, 7, 14, 7, 5, 12, 17, 12]; const scale = [0, 2, 3, 7, 10, 12, 14, 15, 19, 22, 24, 26, 27, 31, 34, 36]; function init() { if (ctx)
            return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC)
            return; ctx = new AC(); bus = ctx.createGain(); bus.gain.value = 0; bus.connect(ctx.destination); } function note(freq, when, dur, amp, type = 'triangle') { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, when); g.gain.setValueAtTime(.0001, when); g.gain.exponentialRampToValueAtTime(Math.max(.0002, amp), when + .025); g.gain.exponentialRampToValueAtTime(.0001, when + dur); o.connect(g); g.connect(bus); o.start(when); o.stop(when + dur + .04); } function tick() { if (!ctx || !enabled || !master)
            return; const t = ctx.currentTime + .035; const degree = melody[step % melody.length]; const n = scale[degree % scale.length] + (degree >= scale.length ? 36 : 0); if (!Number.isFinite(n)) {
            step++;
            return;
        } note(110 * Math.pow(2, n / 12), t, .20, .018, 'triangle'); if (step % 2 === 0)
            note(55 * Math.pow(2, Math.floor(n / 12)), t, .34, .025, 'sine'); step++; } function apply() { if (!ctx || !bus)
            return; const target = enabled && master ? volume : 0; bus.gain.setTargetAtTime(target, ctx.currentTime, .18); } function start() { if (!interacted || !enabled || !master || timer)
            return; init(); if (!ctx)
            return; ctx.resume().catch(() => { }); apply(); tick(); timer = setInterval(tick, 250); } function stop() { if (timer) {
            clearInterval(timer);
            timer = null;
        } } function setEnabled(v) { enabled = !!v; if (enabled && master)
            start();
        else {
            stop();
            apply();
        } } function setMaster(v) { master = !!v; if (master && enabled)
            start();
        else {
            stop();
            apply();
        } } function setVolume(v) { volume = Math.max(0, Math.min(.25, Number(v) || 0)); apply(); } return { start, activate() { interacted = true; start(); }, setEnabled, setMaster, setVolume }; })();
        window.__UR_BGM__ = bgm;
        document.addEventListener('pointerdown', () => bgm.activate(), { once: true });
        document.getElementById('settingMusic')?.addEventListener('change', e => { try {
            localStorage.setItem('ur_music_enabled', String(e.target.checked));
        }
        catch { } ; bgm.setEnabled(e.target.checked); });
        document.getElementById('settingSound')?.addEventListener('change', e => bgm.setMaster(e.target.checked));
        document.getElementById('settingVolume')?.addEventListener('input', e => bgm.setVolume(Number(e.target.value) * .19));
        document.getElementById('soundBtn')?.addEventListener('click', () => setTimeout(() => { const enabled = localStorage.getItem('ur_sound_enabled') !== 'false' && localStorage.getItem('ur_sound') !== 'false'; bgm.setMaster(enabled); }, 0));
        document.getElementById('exportErrorLog')?.addEventListener('click', () => { const rows = window.__UR_ERROR_LOG__ || []; const blob = new Blob([JSON.stringify({ game: GAME_INFO.name, version: GAME_INFO.version, exportedAt: new Date().toISOString(), errors: rows }, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'grandprix26-error-log.json'; a.click(); URL.revokeObjectURL(url); });
        window.__UR_RENDER_ACHIEVEMENTS__ = () => { let stats = {}; try {
            stats = JSON.parse(localStorage.getItem('ur_race_stats') || '{}');
        }
        catch { } ; let records = 0; for (let i = 0; i < 20; i++) {
            try {
                if (Number(localStorage.getItem('ur_best_track_' + i) || 0) > 0)
                    records++;
            }
            catch { }
        } ; const items = [[t('ach.firstFinish'), t('ach.firstFinishDesc'), Number(stats.races || 0) >= 1], [t('ach.veteran'), t('ach.veteranDesc'), Number(stats.races || 0) >= 10], [t('ach.firstWin'), t('ach.firstWinDesc'), Number(stats.wins || 0) >= 1], [t('ach.podium'), t('ach.podiumDesc'), Number(stats.podiums || 0) >= 1], [t('ach.collector'), t('ach.collectorDesc'), records >= 5], [t('ach.worldTour'), t('ach.worldTourDesc'), records >= 20]]; return items.map(([name, desc, ok]) => `<div class="achievement-card ${ok ? 'unlocked' : 'locked'}"><b>${ok ? '✦' : '◇'} ${name}</b><small>${desc} · ${ok ? t('ach.unlocked') : t('ach.locked')}</small></div>`).join(''); };
        window.__UR_SETTINGS__ = { read, pretty, refresh };
        for (const button of buttons) {
            button.addEventListener('click', () => { listening = button; refreshBindings(); });
            button.addEventListener('blur', () => { if (listening === button)
                stopListening(); });
        }
        onLanguageChange(refreshBindings);
        window.addEventListener('blur', stopListening);
        window.addEventListener('keydown', event => {
            if (!listening)
                return;
            const key = normalizeKey(event.key);
            if (key === 'tab') {
                stopListening();
                return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            if (key === 'escape') {
                stopListening();
                return;
            }
            if (event.repeat || event.isComposing || !key || ['dead', 'process', 'unidentified'].includes(key))
                return;
            if (['r', 'c', 'f3', 'f11'].includes(key)) {
                bindingToast('keys.reserved');
                return;
            }
            const { bindAction, bindSlot } = listening.dataset;
            if (!INPUT_ACTIONS.includes(bindAction))
                return;
            const map = read();
            setKeyBinding(map, bindAction, Number(bindSlot), key === 'delete' ? null : key);
            try {
                localStorage.setItem('ur_key_bindings', JSON.stringify(map));
                stopListening();
                bindingToast('keys.saved');
            }
            catch (error) {
                console.warn('Key bindings could not be saved', error);
                bindingToast('keys.saveFailed');
            }
        }, true);
        document.getElementById('settingResolution')?.addEventListener('change', async (e) => { const v = e.target.value; try {
            localStorage.setItem('ur_resolution', v);
        }
        catch { } ; if (v !== 'auto') {
            const [w, h] = v.split('x').map(Number);
            if (desktop()?.setResolution) {
                await desktop().setResolution(w, h);
            }
            else {
                window.__UR_RENDER_SCALE__ = Math.min(1, Math.sqrt((w * h) / (Math.max(1, innerWidth * innerHeight))));
                window.dispatchEvent(new Event('resize'));
            }
        }
        else {
            window.__UR_RENDER_SCALE__ = 1;
            if (desktop()?.setResolution)
                await desktop().setResolution(0, 0);
            window.dispatchEvent(new Event('resize'));
        } });
        document.getElementById('settingFullscreen')?.addEventListener('change', async (e) => { try {
            if (desktop()?.setFullscreen)
                await desktop().setFullscreen(e.target.checked);
            else if (e.target.checked)
                await document.documentElement.requestFullscreen();
            else if (document.fullscreenElement)
                await document.exitFullscreen();
        }
        catch (err) {
            console.warn('Fullscreen change failed', err);
            e.target.checked = !!document.fullscreenElement;
        } });
        document.addEventListener('fullscreenchange', refresh);
        document.addEventListener('DOMContentLoaded', refresh);
        bgm.setEnabled(localStorage.getItem('ur_music_enabled') !== 'false');
        bgm.setVolume(Number(localStorage.getItem('ur_volume') || .75) * .19);
        refresh();
    })();
}
//# sourceMappingURL=SettingsBridge.js.map