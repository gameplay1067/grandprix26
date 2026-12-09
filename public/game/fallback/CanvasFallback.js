// @ts-nocheck -- preserved legacy compatibility script; typed API boundaries are defined in adjacent modules.
import { t as tr, getLanguage, setLanguage, onLanguageChange } from '../i18n/index.js';
import { GAME_CONFIG, GAME_INFO } from '../core/GameConfig.js';
import { FixedTimestepLoop } from '../core/GameLoop.js';
import { InputManager } from '../input/InputManager.js';
import { resolveVehicleInput } from '../vehicles/VehicleController.js';
import { stepLongitudinalSpeed } from '../physics/VehiclePhysics.js';
import { steeringYawRateForSpeed, steeringResponseForSpeed, driftYawRateForSpeed } from '../physics/DriftSystem.js';
export function installCanvasFallback() {
    /* GRANDPRIX 26 boot guard + playable Canvas compatibility mode.
       This is activated when file:// module loading, the CDN, or WebGL initialization is blocked. */
    (function () {
        'use strict';
        // Null-safe lookup: the compatibility mode must keep working even if a layout no longer has an element.
        const NULL_EL = document.createElement('div');
        const $ = (id) => document.getElementById(id) || NULL_EL;
        const trackName = (i) => getLanguage() === 'ko' ? tracks[i][1] : tracks[i][0];
        const trackType = (i) => tr(`track.${i}.typeLabel`, undefined, tracks[i][2]);
        const carLabel = (i) => tr(`profile.${cars[i][0].split(' ')[0]}.label`, undefined, cars[i][2]);
        const ordinal = (position) => tr('position.ordinal', { position });
        const SCREENS = ['menuScreen', 'timeAttackScreen', 'grandPrixScreen', 'garageScreen', 'settingsScreen'];
        function screen(id) { SCREENS.forEach(s => { const el = document.getElementById(s); if (el)
            el.style.display = s === id ? 'flex' : 'none'; }); document.body.dataset.screen = id ? id.replace('Screen', '').toLowerCase() : 'race'; }
        const safeGet = (k, d = '') => { try {
            const v = localStorage.getItem(k);
            return v === null ? d : v;
        }
        catch (e) {
            return d;
        } };
        const safeSet = (k, v) => { try {
            localStorage.setItem(k, String(v));
        }
        catch (e) { } };
        const safeJson = (k, d) => { try {
            const v = JSON.parse(localStorage.getItem(k) || 'null');
            return v ?? d;
        }
        catch (e) {
            return d;
        } };
        const tracks = [
            ['NEON METROPOLIS', '네온 메트로폴리스', '밸런스형', 'balanced', '#40dfff'], ['COASTAL HIGHWAY', '코스탈 하이웨이', '직선 중심', 'speed', '#58d7ff'], ['DESERT CANYON', '데저트 캐니언', '코너 중심', 'drift', '#ffb45d'], ['ALPINE SNOW', '알파인 스노우', '코너 중심', 'drift', '#b7edff'], ['TROPICAL JUNGLE', '트로피컬 정글', '밸런스형', 'balanced', '#68eaa0'], ['VOLCANO CIRCUIT', '볼케이노 서킷', '코너 중심', 'drift', '#ff784d'], ['INTERNATIONAL AIRPORT', '인터내셔널 에어포트', '직선 중심', 'speed', '#ffe78a'], ['HARBOR DISTRICT', '하버 디스트릭트', '밸런스형', 'balanced', '#48dfff'], ['MOUNTAIN FOREST', '마운틴 포레스트', '코너 중심', 'drift', '#8be79b'], ['INDUSTRIAL NIGHT', '인더스트리얼 나이트', '직선 중심', 'speed', '#ffa25e'], ['SKYWAY CITY', '스카이웨이 시티', '직선 중심', 'speed', '#45dfff'], ['COUNTRYSIDE RUN', '컨트리사이드 런', '밸런스형', 'balanced', '#9de7a5'], ['RAINY DOWNTOWN', '레이니 다운타운', '코너 중심', 'drift', '#e75cff'], ['GLACIER TUNNEL', '글레이셔 터널', '밸런스형', 'balanced', '#a2f3ff'], ['SEASIDE CLIFFS', '씨사이드 클리프', '코너 중심', 'drift', '#4be8ff'], ['ANCIENT RUINS', '에인션트 루인즈', '밸런스형', 'balanced', '#eac87c'], ['DESERT NIGHT', '데저트 나이트', '직선 중심', 'speed', '#ffa45e'], ['TROPICAL RESORT', '트로피컬 리조트', '밸런스형', 'balanced', '#48e3dd'], ['HIGHLAND DAM', '하이랜드 댐', '코너 중심', 'drift', '#ffb367'], ['MIDNIGHT EXPRESSWAY', '미드나이트 익스프레스웨이', '직선 중심', 'speed', '#47dcff']
        ];
        const cars = [
            ['UR-X01 PULSE', '#39dfff', '밸런스'], ['UR-X02 VORTEX', '#ff9858', '최고속도'], ['UR-X03 TEMPEST', '#ff4f91', '가속 특화'], ['UR-X04 PHANTOM', '#9f9aff', '코너링 특화'], ['UR-X05 APEX', '#c6f36a', '트랙 스페셜'], ['UR-X06 NOVA', '#f2f4fa', '미드십 가속'], ['UR-X07 TITAN', '#e7b05a', '파워 GT'], ['UR-X08 MIRAGE', '#61e7b7', '경량 코너링'], ['UR-X09 SPECTER', '#a4b9d2', '엔듀런스'], ['UR-X10 SOLARIS', '#ffdf63', '테크 밸런스']
        ];
        let activated = false, gameState = 'menu', mode = 'timeattack', selectedTrack = Math.max(0, Math.min(19, Number(safeGet('ur_selected_track', '0')) || 0)), selectedCar = Math.max(0, Math.min(9, Number(safeGet('ur_selected_car', '0')) || 0)), filter = 'all';
        let laps = 1, elapsed = 0, countdown = 0, playerProgress = 0, playerSpeed = 0, lane = 0, nitro = .35, boost = 0, drifting = false, steer = 0, carVisualAngle = 0, ai = [], last = 0, toastUntil = 0, soundOn = safeGet('ur_sound', 'true') !== 'false', effectsOn = safeGet('ur_effects', 'true') !== 'false';
        const trackLength = 5400;
        let canvas, ctx, w = 0, h = 0, dpr = 1, raf = 0;
        function formatTime(s) { const m = Math.floor(s / 60), r = s % 60; return String(m).padStart(2, '0') + ':' + r.toFixed(3).padStart(6, '0'); }
        const input = new InputManager(), keys = input.state;
        function showToast(text) { const el = $('toast'); if (!el)
            return; el.textContent = text; el.classList.add('show'); toastUntil = performance.now() + 1900; }
        function show(id, display = 'flex') { const el = $(id); if (el)
            el.style.display = display; }
        function hide(id) { const el = $(id); if (el)
            el.style.display = 'none'; }
        function updateTrackLabels() { const t = tracks[selectedTrack]; const top = document.querySelector('.top-right'); if (top) {
            top.querySelector('.track-no').textContent = `TRACK ${String(selectedTrack + 1).padStart(2, '0')} / 20`;
            top.querySelector('.track-name').textContent = t[0];
            top.querySelector('.track-type').textContent = `${trackType(selectedTrack).toUpperCase()} · ${tr('fallback.mode')}`;
        } $('menuCarName').textContent = cars[selectedCar][0]; $('menuCarClass').textContent = carLabel(selectedCar); $('menuTaMeta').textContent = tr('menu.ta.meta', { no: String(selectedTrack + 1).padStart(2, '0'), name: t[0] }); $('taTrackName').textContent = t[0]; $('taTrackSub').textContent = `${trackName(selectedTrack)} · ${trackType(selectedTrack)}`; }
        function carSvg(color) { return `<svg viewBox="0 0 160 72" aria-hidden="true"><ellipse cx="80" cy="57" rx="61" ry="8" fill="#000" opacity=".35"/><path d="M18 46 L27 34 Q34 29 49 27 L61 14 Q68 8 93 10 L111 23 L132 29 Q143 33 145 45 L138 53 L24 53Z" fill="${color}" stroke="#d9faff" stroke-opacity=".55" stroke-width="1.5"/><path d="M55 27 L67 15 Q73 12 91 14 L105 26Z" fill="#102438" stroke="#bceeff" stroke-opacity=".5"/><path d="M21 43 L139 43" stroke="#fff" stroke-opacity=".34"/><path d="M28 48h15 M117 48h15" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M27 54v-8 M134 54v-8" stroke="#111923" stroke-width="8" stroke-linecap="round"/></svg>`; }
        function renderGarage() { const grid = $('garageGrid'); if (!grid)
            return; grid.innerHTML = ''; cars.forEach((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'car-card' + (i === selectedCar ? ' selected' : ''); b.dataset.carIndex = i; b.innerHTML = `<div class="car-swatch">${carSvg(c[1])}</div><div class="car-card-name">${c[0]}</div><div class="car-card-type">${carLabel(i)}</div><div class="car-card-bottom"><span class="car-card-free">FREE · 100%</span><span class="car-card-num">${String(i + 1).padStart(2, '0')}</span></div>`; b.addEventListener('click', () => { selectedCar = i; safeSet('ur_selected_car', i); renderGarage(); updateTrackLabels(); drawGaragePreview(); }); grid.appendChild(b); }); const c = cars[selectedCar]; $('garageCarIndex').textContent = `VEHICLE ${String(selectedCar + 1).padStart(2, '0')} / 10`; $('garageCarName').textContent = c[0].replace(' ', '\n'); $('garageCarClass').textContent = carLabel(selectedCar); $('garageCarDesc').textContent = tr('fallback.carDesc'); const specs = $('garageSpecs'); if (specs)
            specs.innerHTML = [tr('stat.topSpeed'), tr('stat.acceleration'), tr('stat.handling'), tr('stat.drift'), tr('stat.braking'), tr('stat.nitro')].map((label, i) => `<div class="garage-spec"><span>${label}</span><strong>${[100, 100, 100, 100, 100, 100][i]}% <small>BASE</small></strong></div>`).join(''); drawGaragePreview(); }
        function drawGaragePreview() { const host = document.getElementById('garagePreviewHost'); if (!host)
            return; let cv = host.querySelector('canvas.compat-preview'); if (!cv) {
            cv = document.createElement('canvas');
            cv.className = 'compat-preview';
            host.appendChild(cv);
        } const box = cv.getBoundingClientRect(), ww = Math.max(240, box.width || 360), hh = Math.max(110, box.height || 166); cv.width = Math.round(ww * dpr); cv.height = Math.round(hh * dpr); const c = cv.getContext('2d'); if (!c)
            return; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, ww, hh); c.fillStyle = '#071320'; c.fillRect(0, 0, ww, hh); const glow = c.createRadialGradient(ww / 2, hh * .7, 4, ww / 2, hh * .7, ww * .48); glow.addColorStop(0, cars[selectedCar][1] + '55'); glow.addColorStop(1, 'transparent'); c.fillStyle = glow; c.fillRect(0, 0, ww, hh); c.save(); c.translate(ww / 2, hh * .58); c.scale(1.55, 1.05); c.fillStyle = cars[selectedCar][1]; c.strokeStyle = '#ddfaff'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-92, 12); c.lineTo(-75, -8); c.lineTo(-36, -15); c.lineTo(-18, -32); c.lineTo(34, -29); c.lineTo(64, -12); c.lineTo(85, -5); c.lineTo(94, 13); c.lineTo(83, 23); c.lineTo(-82, 23); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#14283d'; c.beginPath(); c.moveTo(-30, -14); c.lineTo(-14, -28); c.lineTo(29, -26); c.lineTo(53, -12); c.closePath(); c.fill(); c.fillStyle = '#060b12'; [-62, 57].forEach(x => { c.beginPath(); c.roundRect(x - 12, 12, 24, 17, 5); c.fill(); }); c.restore(); }
        function renderTracks() { const grid = $('trackGrid'); if (!grid)
            return; grid.innerHTML = ''; tracks.forEach((t, i) => { if (filter !== 'all' && t[3] !== filter)
            return; const b = document.createElement('button'); b.type = 'button'; b.className = 'track-card' + (i === selectedTrack ? ' selected' : ''); b.style.setProperty('--track-accent', t[4]); b.innerHTML = `<div class="track-card-top"><span class="track-card-no">TRACK ${String(i + 1).padStart(2, '0')}</span><span>~01:00</span></div><div class="track-card-art">${carSvg(t[4])}</div><div class="track-card-name">${t[0]}</div><div class="track-card-kr">${trackName(i)}</div><div class="track-card-bottom"><span class="track-tag">${trackType(i)}</span><span class="track-lap">1 LAP</span></div>`; b.addEventListener('click', () => { selectedTrack = i; safeSet('ur_selected_track', i); updateTrackLabels(); renderTracks(); showToast(tr('fallback.trackSelected', { name: trackName(i) })); }); grid.appendChild(b); }); }
        function openGarage() { screen('garageScreen'); renderGarage(); }
        function closeGarage() { screen('menuScreen'); updateTrackLabels(); }
        function openTracks() { screen('timeAttackScreen'); renderTracks(); }
        function closeTracks() { screen('menuScreen'); }
        function openRecords() { const stats = safeJson('ur_race_stats', {}), hist = safeJson('ur_race_history', []); $('recordsStats').innerHTML = [['RACES', stats.races || 0], ['WINS', stats.wins || 0], ['PODIUMS', stats.podiums || 0], ['DISTANCE', (Math.round((stats.distance || 0) / 1000)) + ' KM']].map(x => `<div class="record-stat"><span>${x[0]}</span><strong>${x[1]}</strong></div>`).join(''); $('trackRecords').innerHTML = `<table class="records-table"><tbody>${tracks.map((t, i) => `<tr><td>${String(i + 1).padStart(2, '0')} · ${t[0]}</td><td>${safeGet('ur_best_track_' + i, '--')}</td></tr>`).join('')}</tbody></table>`; $('recentRaces').innerHTML = hist.length ? hist.slice(0, 10).map(r => `<div class="recent-item"><span><b>${r.track || 'RACE'}</b><small>${r.mode || 'TIME ATTACK'} · ${r.date || ''}</small></span><strong>${r.time || '--'}</strong></div>`).join('') : `<div class="records-empty">${tr('fallback.empty')}</div>`; $('achievementList').innerHTML = window.__UR_RENDER_ACHIEVEMENTS__?.() || ''; show('recordsScreen'); }
        function closeRecords() { hide('recordsScreen'); }
        function openSettings() { screen('settingsScreen'); $('settingLanguage').value = getLanguage(); $('settingSound').checked = soundOn; $('settingMusic').checked = safeGet('ur_music_enabled', 'true') !== 'false'; $('settingEffects').checked = effectsOn; $('settingShake').checked = safeGet('ur_camera_shake', 'true') !== 'false'; $('settingVolume').value = safeGet('ur_volume', '0.75'); $('volumeValue').textContent = Math.round(Number($('settingVolume').value) * 100) + '%'; $('settingQuality').value = safeGet('ur_graphics_quality', 'normal'); window.__UR_SETTINGS__?.refresh(); }
        function closeSettings() { screen('menuScreen'); }
        function startRace(nextMode) { input.clear(); physicsLoop.reset(); mode = nextMode; laps = mode === 'timeattack' ? 1 : Math.max(2, Math.min(20, Number(document.getElementById('gpTrackCount')?.value || 3) || 3)); elapsed = 0; playerProgress = 0; playerSpeed = 0; lane = 0; nitro = .35; boost = 0; carVisualAngle = 0; ai = Array.from({ length: GAME_INFO.aiOpponents }, (_, i) => ({ name: `AI-${String(i + 1).padStart(2, '0')}`, progress: -(i % 6) * 9 - Math.floor(i / 6) * 18, speed: 65 + (i % 7) * 3.4, variation: .94 + (i % 9) * .016, lane: (i % 5 - 2) * 2.5, finished: false })); screen(null); hide('recordsScreen'); hide('finishScreen'); hide('pauseScreen'); show('hud', 'block'); show('soundBtn', 'block'); $('soundBtn').textContent = tr(soundOn ? 'hud.soundOn' : 'hud.soundOff'); gameState = 'countdown'; countdown = 3.8; $('countdown').style.display = 'flex'; $('countdown').textContent = '3'; $('raceStatusLabel').textContent = mode === 'grandprix' ? tr('hud.position') : tr('mode.ta'); $('positionSuffix').textContent = mode === 'grandprix' ? '/ 25' : '/ --'; $('hudCarName').textContent = cars[selectedCar][0].split(' ')[0]; $('bestTime').textContent = safeGet('ur_best_track_' + selectedTrack, '--:--.---'); showToast(tr(mode === 'grandprix' ? 'fallback.gpToast' : 'fallback.taToast')); }
        function pauseRace() { input.clear(); if (gameState === 'racing') {
            gameState = 'paused';
            show('pauseScreen');
        }
        else if (gameState === 'paused') {
            hide('pauseScreen');
            gameState = 'racing';
            last = performance.now();
        } }
        function finishRace() { gameState = 'finished'; hide('hud'); hide('countdown'); hide('pauseScreen'); const order = [{ player: true, progress: playerProgress }, ...ai.map(x => ({ player: false, progress: x.progress, name: x.name }))].sort((a, b) => b.progress - a.progress); const pos = order.findIndex(x => x.player) + 1; const time = mode === 'timeattack' ? elapsed : elapsed; const key = 'ur_best_track_' + selectedTrack; const old = Number(safeGet(key, '0')) || 0; if (mode === 'timeattack' && (!old || time < old)) {
            safeSet(key, formatTime(time));
        } const stats = safeJson('ur_race_stats', {}); stats.races = (stats.races || 0) + 1; stats.wins = (stats.wins || 0) + (pos === 1 && mode === 'grandprix' ? 1 : 0); stats.podiums = (stats.podiums || 0) + (pos <= 3 && mode === 'grandprix' ? 1 : 0); stats.distance = (stats.distance || 0) + trackLength * laps; safeSet('ur_race_stats', JSON.stringify(stats)); const hist = safeJson('ur_race_history', []); hist.unshift({ track: tracks[selectedTrack][0], mode: mode === 'grandprix' ? 'AI GRAND PRIX' : 'TIME ATTACK', time: formatTime(time), date: new Date().toLocaleDateString() }); safeSet('ur_race_history', JSON.stringify(hist.slice(0, 40))); $('finishKicker').textContent = `RACE COMPLETE · ${tracks[selectedTrack][0]}`; $('finishTitle').textContent = mode === 'grandprix' ? tr('fallback.gpTitle', { position: ordinal(pos) }) : tr('fallback.taTitle'); $('finishMessage').textContent = mode === 'grandprix' ? tr('fallback.gpMessage', { position: ordinal(pos), laps }) : tr('fallback.taMessage'); $('resultTime').textContent = formatTime(time); $('resultTimeLabel').textContent = tr(mode === 'grandprix' ? 'fallback.gpTimeLabel' : 'fallback.taTimeLabel'); $('resultBest').textContent = 'BEST LAP ' + formatTime(time); $('raceResults').style.display = mode === 'grandprix' ? 'block' : 'none'; $('raceResults').innerHTML = mode === 'grandprix' ? '<b>FINAL CLASSIFICATION · TOP 10</b><br>' + order.slice(0, 10).map((r, i) => `${i + 1}. ${r.player ? `<b>${tr('finish.you')}</b>` : r.name}`).join('<br>') : ''; $('resultSplits').innerHTML = ''; $('resultSummary').textContent = `${tracks[selectedTrack][0]} · ${cars[selectedCar][0]} · ${laps} LAP`; show('finishScreen'); }
        function drawCar(c, x, y, scale, color, angle = 0, tail = true) { c.save(); c.translate(x, y); c.rotate(angle); const ww = 20 * scale, hh = 37 * scale; c.shadowBlur = 14 * scale; c.shadowColor = color; c.fillStyle = color; c.beginPath(); c.moveTo(0, -hh); c.lineTo(ww * .72, -hh * .55); c.lineTo(ww * .9, hh * .48); c.lineTo(ww * .62, hh); c.lineTo(-ww * .62, hh); c.lineTo(-ww * .9, hh * .48); c.lineTo(-ww * .72, -hh * .55); c.closePath(); c.fill(); c.shadowBlur = 0; c.fillStyle = '#102238'; c.fillRect(-ww * .52, -hh * .45, ww * 1.04, hh * .4); c.fillStyle = tail ? '#ff526d' : '#e5faff'; c.fillRect(-ww * .62, hh * .68, ww * .35, 3 * scale); c.fillRect(ww * .27, hh * .68, ww * .35, 3 * scale); c.restore(); }
        function drawMap() { const cv = $('mapCanvas'); if (!cv)
            return; const c = cv.getContext('2d'); if (!c)
            return; const ww = cv.width, hh = cv.height; c.clearRect(0, 0, ww, hh); c.strokeStyle = 'rgba(90,180,220,.5)'; c.lineWidth = 9; c.beginPath(); c.ellipse(ww / 2, hh / 2, ww * .36, hh * .34, 0, 0, Math.PI * 2); c.stroke(); c.strokeStyle = '#43e7ff'; c.lineWidth = 2; c.beginPath(); c.ellipse(ww / 2, hh / 2, ww * .36, hh * .34, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (playerProgress % (trackLength * laps)) / (trackLength * laps)); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(ww / 2 + Math.cos(playerProgress / trackLength * Math.PI * 2 - Math.PI / 2) * ww * .36, hh / 2 + Math.sin(playerProgress / trackLength * Math.PI * 2 - Math.PI / 2) * hh * .34, 5, 0, Math.PI * 2); c.fill(); }
        function renderScene() {
            if (!ctx)
                return;
            const W = w, H = h, theme = tracks[selectedTrack][3], curve = theme === 'drift' ? 1.2 : theme === 'speed' ? .36 : .72;
            const sky = ctx.createLinearGradient(0, 0, 0, H * .55);
            sky.addColorStop(0, '#050b18');
            sky.addColorStop(.7, theme === 'drift' ? '#1c243b' : '#132a40');
            sky.addColorStop(1, '#263b4b');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, W, H);
            const horizon = H * .37;
            ctx.fillStyle = '#101b25';
            ctx.beginPath();
            ctx.moveTo(0, horizon + 20);
            for (let x = 0; x <= W; x += W / 10) {
                const y = horizon + ((Math.sin(x * .014 + selectedTrack) * 18) + (Math.sin(x * .031) * 9));
                ctx.lineTo(x, y);
            }
            ctx.lineTo(W, H);
            ctx.lineTo(0, H);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#0a121c';
            ctx.fillRect(0, horizon, W, H - horizon);
            const bend = Math.sin(playerProgress / trackLength * Math.PI * 2) * curve * .24 + Math.sin(playerProgress / 850 + selectedTrack) * curve * .10;
            const center = W * .5 + bend * W;
            const topW = W * .07, bottomW = W * .84;
            const road = ctx.createLinearGradient(0, horizon, 0, H);
            road.addColorStop(0, '#46515c');
            road.addColorStop(.2, '#343f4a');
            road.addColorStop(1, '#111923');
            ctx.fillStyle = road;
            ctx.beginPath();
            ctx.moveTo(center - topW, horizon);
            ctx.lineTo(center + topW, horizon);
            ctx.lineTo(W * .5 + bottomW, H);
            ctx.lineTo(W * .5 - bottomW, H);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = tracks[selectedTrack][4];
            ctx.lineWidth = Math.max(2, W * .003);
            ctx.shadowBlur = 18;
            ctx.shadowColor = tracks[selectedTrack][4];
            ctx.beginPath();
            ctx.moveTo(center - topW, horizon);
            ctx.lineTo(W * .5 - bottomW, H);
            ctx.moveTo(center + topW, horizon);
            ctx.lineTo(W * .5 + bottomW, H);
            ctx.stroke();
            ctx.shadowBlur = 0;
            for (let i = 0; i < 16; i++) {
                const z = ((i / 16 + (playerProgress / 1800) % 1) % 1), y = horizon + Math.pow(z, 1.65) * (H - horizon), width = topW + (bottomW - topW) * Math.pow(z, 1.5);
                ctx.fillStyle = i % 2 === 0 ? 'rgba(240,245,255,.55)' : 'rgba(240,75,120,.65)';
                const dash = Math.max(1, 3 + z * 10);
                ctx.fillRect(W * .5 - width - 4, y, dash, Math.max(2, z * 18));
                ctx.fillRect(W * .5 + width + 1, y, dash, Math.max(2, z * 18));
                if (i % 2 === 0) {
                    ctx.fillStyle = 'rgba(220,237,255,.42)';
                    ctx.fillRect(W * .5 - 1, y, 2, Math.max(1, z * 15));
                }
            }
            if (mode === 'grandprix') {
                for (const rival of ai) {
                    const gap = rival.progress - playerProgress;
                    if (gap > 0 && gap < trackLength * .24) {
                        const z = 1 - gap / (trackLength * .24), y = horizon + Math.pow(z, 1.55) * (H - horizon) * .82, x = W * .5 + bend * W + (rival.lane / 9) * (topW + (bottomW - topW) * Math.pow(z, 1.5));
                        drawCar(ctx, x, y, Math.max(.18, z * .65), '#' + ['ff6e8d', 'ffb45d', '8ab9ff', 'b3ec87', 'bc8aff'][ai.indexOf(rival) % 5], 0, true);
                    }
                }
            }
            if (gameState === 'racing' || gameState === 'countdown') {
                drawCar(ctx, W * .5 + lane * W * .035, H * .83, 1.25, cars[selectedCar][1], carVisualAngle, true);
                if (drifting && effectsOn) {
                    ctx.globalAlpha = .35;
                    ctx.fillStyle = '#dbefff';
                    for (let i = 0; i < 6; i++) {
                        ctx.beginPath();
                        ctx.arc(W * .5 + lane * W * .035 + (Math.random() - .5) * 35, H * .86 + Math.random() * 20, 4 + Math.random() * 8, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.globalAlpha = 1;
                }
                if (boost > 0 && effectsOn) {
                    ctx.fillStyle = 'rgba(52,205,255,.16)';
                    for (let i = 0; i < 18; i++) {
                        const x = (i / 18) * W;
                        ctx.fillRect(x, H * .5 + (i % 3) * 18, 1 + Math.random() * 2, H * .25);
                    }
                }
            }
            if (gameState === 'menu') {
                ctx.fillStyle = 'rgba(50,210,255,.12)';
                ctx.beginPath();
                ctx.ellipse(W * .78, H * .72, W * .18, H * .05, -.08, 0, Math.PI * 2);
                ctx.fill();
                drawCar(ctx, W * .77, H * .69, 2.15, cars[selectedCar][1], -.08, false);
            }
        }
        function resize() { const box = $('game').getBoundingClientRect(); w = Math.max(320, box.width); h = Math.max(240, box.height); dpr = Math.min(window.devicePixelRatio || 1, 1.6) * (window.__UR_RENDER_SCALE__ || 1); canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawGaragePreview(); }
        const physicsLoop = new FixedTimestepLoop(GAME_CONFIG.fixedDeltaSeconds, GAME_CONFIG.maxCatchUpSteps);
        function stepRace(dt) {
            elapsed += dt;
            const controls = resolveVehicleInput(keys);
            steer = controls.steering;
            playerSpeed = stepLongitudinalSpeed(playerSpeed, controls, 42.2, 58, 5.2, dt);
            if (controls.throttle && playerSpeed > 100)
                playerSpeed = 100;
            const usingNitro = controls.nitro && !controls.brake && playerSpeed >= 0 && nitro > .01;
            if (usingNitro) {
                nitro = Math.max(0, nitro - .24 * dt);
                boost = Math.min(1.2, boost + dt);
                playerSpeed = Math.min(115, playerSpeed + 29.2 * dt);
            }
            else {
                boost = Math.max(0, boost - dt * 1.4);
                if (controls.drift && steer !== 0 && playerSpeed > 18)
                    nitro = Math.min(1, nitro + .075 * dt);
            }
            drifting = controls.drift && steer !== 0 && playerSpeed > 0;
            const magnitude = Math.abs(playerSpeed), direction = Math.sign(playerSpeed);
            const authority = drifting ? driftYawRateForSpeed(magnitude) : steeringYawRateForSpeed(magnitude);
            const visualTarget = steer * direction * authority * (drifting ? .38 : .28);
            carVisualAngle = magnitude === 0 ? 0 : carVisualAngle + (visualTarget - carVisualAngle) * (1 - Math.exp(-dt / steeringResponseForSpeed(magnitude, drifting, controls.brake)));
            lane = Math.max(-8, Math.min(8, lane + steer * direction * authority * (drifting ? 12.5 : 10.5) * dt));
            playerProgress += playerSpeed * dt;
            for (const rival of ai) {
                if (rival.finished)
                    continue;
                rival.progress = Math.min(trackLength * laps, rival.progress + rival.speed * rival.variation * dt);
                rival.finished = rival.progress >= trackLength * laps;
            }
            if (playerProgress >= trackLength * laps)
                finishRace();
        }
        function updateRaceHud() {
            const speedText = String(Math.round(Math.abs(playerSpeed) * 3.6)).padStart(3, '0');
            const visibleProgress = Math.max(0, playerProgress), progress = (visibleProgress % trackLength) / trackLength * 100;
            $('speedNum').textContent = speedText;
            $('topSpeed').textContent = speedText;
            $('lapTime').textContent = formatTime(elapsed);
            $('lapCounter').textContent = `${Math.min(laps, Math.floor(visibleProgress / trackLength) + 1)} / ${laps}`;
            $('progressPct').textContent = Math.floor(progress);
            $('lapProgressFill').style.width = progress + '%';
            $('nitroFill').style.width = (nitro * 100) + '%';
            $('nitroPercent').textContent = `N₂O ${Math.round(nitro * 100)}%`;
            $('driveState').textContent = drifting ? 'DRIFTING' : boost > 0 ? 'NITRO BOOST' : 'NORMAL DRIVE';
            $('driftBadge').classList.toggle('active', drifting);
            $('positionText').textContent = String(1 + ai.filter(rival => rival.progress > playerProgress).length).padStart(2, '0');
            drawMap();
        }
        function frame(now) {
            if (!activated)
                return;
            const dt = Math.min(.10, Math.max(0, (now - last) / 1000 || 0));
            last = now;
            if (gameState === 'countdown') {
                countdown -= dt;
                $('countdown').textContent = countdown > 1 ? '3' : countdown > .45 ? '2' : '1';
                if (countdown <= 0) {
                    gameState = 'racing';
                    hide('countdown');
                    elapsed = 0;
                    showToast('GO!');
                }
            }
            if (gameState === 'racing') {
                physicsLoop.advance(dt, stepRace, () => gameState === 'racing');
                updateRaceHud();
            }
            else
                physicsLoop.reset();
            if (toastUntil && now > toastUntil) {
                $('toast').classList.remove('show');
                toastUntil = 0;
            }
            renderScene();
            raf = requestAnimationFrame(frame);
        }
        function activate(reason) {
            if (activated)
                return;
            activated = true;
            window.__UR_FALLBACK_ACTIVE__ = true;
            const fail = $('bootFailure');
            if (fail)
                fail.style.display = 'none';
            const view = $('view');
            if (view)
                view.style.display = 'none';
            canvas = document.createElement('canvas');
            canvas.id = 'compatCanvas';
            canvas.className = 'compat-canvas';
            $('game').insertBefore(canvas, view ? view.nextSibling : null);
            ctx = canvas.getContext('2d');
            if (!ctx) {
                const notice = document.createElement('div');
                notice.style.cssText = 'position:fixed;inset:0;background:#050914;color:white;display:grid;place-items:center;z-index:10000;padding:30px;text-align:center';
                notice.textContent = tr('fallback.canvasUnsupported');
                document.body.appendChild(notice);
                return;
            }
            resize();
            updateTrackLabels();
            renderGarage();
            renderTracks();
            screen('menuScreen');
            hide('hud');
            showToast(tr('fallback.activeToast'));
            $('garageBtn').addEventListener('click', openGarage);
            $('garageClose').addEventListener('click', closeGarage);
            $('garageConfirm').addEventListener('click', () => { closeGarage(); showToast(tr('fallback.carSelected', { name: cars[selectedCar][0] })); });
            document.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => { hide('recordsScreen'); screen('menuScreen'); updateTrackLabels(); }));
            $('aiStartBtn').addEventListener('click', () => screen('grandPrixScreen'));
            $('taStartBtn').addEventListener('click', () => startRace('timeattack'));
            $('gpStartBtn').addEventListener('click', () => startRace('grandprix'));
            $('settingsRecordsBtn').addEventListener('click', openRecords);
            document.querySelectorAll('[data-track-filter]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.trackFilter; document.querySelectorAll('[data-track-filter]').forEach(x => x.classList.toggle('active', x === b)); renderTracks(); }));
            $('startBtn').addEventListener('click', openTracks);
            $('howBtn').addEventListener('click', () => show('howScreen'));
            $('closeHowBtn').addEventListener('click', () => hide('howScreen'));
            $('recordsBtn').addEventListener('click', openRecords);
            $('closeRecords').addEventListener('click', closeRecords);
            $('closeRecordsBottom').addEventListener('click', closeRecords);
            $('settingsBtn').addEventListener('click', openSettings);
            $('resumeBtn').addEventListener('click', pauseRace);
            $('restartPauseBtn').addEventListener('click', () => startRace(mode));
            $('menuPauseBtn').addEventListener('click', () => { gameState = 'menu'; hide('pauseScreen'); hide('hud'); hide('soundBtn'); screen('menuScreen'); });
            $('againBtn').addEventListener('click', () => startRace(mode));
            $('menuFinishBtn').addEventListener('click', () => { hide('finishScreen'); hide('hud'); screen('menuScreen'); gameState = 'menu'; });
            $('settingLanguage').addEventListener('change', e => setLanguage(e.target.value));
            onLanguageChange(() => { updateTrackLabels(); renderGarage(); renderTracks(); $('soundBtn').textContent = tr(soundOn ? 'hud.soundOn' : 'hud.soundOff'); });
            $('soundBtn').addEventListener('click', () => { soundOn = !soundOn; safeSet('ur_sound', soundOn); $('soundBtn').textContent = tr(soundOn ? 'hud.soundOn' : 'hud.soundOff'); });
            $('settingSound').addEventListener('change', e => { soundOn = e.target.checked; safeSet('ur_sound', soundOn); });
            $('settingEffects').addEventListener('change', e => { effectsOn = e.target.checked; safeSet('ur_effects', effectsOn); });
            $('settingShake').addEventListener('change', e => safeSet('ur_camera_shake', e.target.checked));
            $('settingVolume').addEventListener('input', e => { $('volumeValue').textContent = Math.round(Number(e.target.value) * 100) + '%'; safeSet('ur_volume', e.target.value); });
            $('settingQuality').addEventListener('change', e => { safeSet('ur_graphics_quality', e.target.value); showToast(tr('settings.qualityToast', { quality: tr(`quality.${e.target.value}`, undefined, String(e.target.value).toUpperCase()) })); });
            $('resetRecords').addEventListener('click', () => { if (!window.confirm(tr('settings.resetConfirm')))
                return; for (let i = 0; i < 20; i++)
                safeSet('ur_best_track_' + i, ''); safeSet('ur_race_stats', '{}'); safeSet('ur_race_history', '[]'); openRecords(); });
            $('exportRecords').addEventListener('click', () => { const blob = new Blob([JSON.stringify({ tracks, stats: safeJson('ur_race_stats', {}), history: safeJson('ur_race_history', []) }, null, 2)], { type: 'application/json' }); const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = 'ultimate-racing-records.json'; a.click(); URL.revokeObjectURL(u); });
            $('howScreen').addEventListener('click', e => { if (e.target === $('howScreen'))
                hide('howScreen'); });
            $('recordsScreen').addEventListener('click', e => { if (e.target === $('recordsScreen'))
                closeRecords(); });
            input.attach({
                onEscape: () => { if (gameState === 'racing' || gameState === 'paused')
                    pauseRace();
                else if ($('howScreen').style.display === 'flex')
                    hide('howScreen');
                else if ($('recordsScreen').style.display === 'flex')
                    closeRecords();
                else if (gameState === 'menu' && document.body.dataset.screen !== 'menu') {
                    screen('menuScreen');
                    updateTrackLabels();
                } },
                onFocusLost: () => { if (gameState === 'racing')
                    pauseRace(); },
            });
            window.addEventListener('resize', resize);
            const oldStart = window.__UR_FALLBACK_ACTIVE__;
            last = performance.now();
            gameState = 'menu';
            raf = requestAnimationFrame(frame);
            window.ULTIMATE_RACING_DIAGNOSTICS = { status: 'COMPATIBILITY MODE', mode: '2D canvas fallback', tracks: 20, cars: 10, ai: 24 };
            console.warn(`${GAME_INFO.name} compatibility mode:`, reason || '3D runtime unavailable');
        }
        window.activateUltimateRacingFallback = activate;
        window.addEventListener('error', e => { if (!window.__UR_MAIN_READY__ && !activated)
            activate(e.message || tr('fallback.reason.script')); });
        window.addEventListener('unhandledrejection', e => { if (!window.__UR_MAIN_READY__ && !activated)
            activate(e.reason?.message || tr('fallback.reason.rejected')); });
        setTimeout(() => { if (!window.__UR_MAIN_READY__ && !activated)
            activate(tr('fallback.reason.timeout')); }, 9000);
    })();
}
//# sourceMappingURL=CanvasFallback.js.map