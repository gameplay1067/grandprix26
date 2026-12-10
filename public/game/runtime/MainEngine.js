import { GAME_CONFIG, GAME_INFO, GRID_SIZE } from '../core/GameConfig.js';
const AI_OPPONENT_COUNT = GAME_INFO.aiOpponents;
import { FixedTimestepLoop } from '../core/GameLoop.js';
import { InputManager } from '../input/InputManager.js';
import { resolveVehicleInput } from '../vehicles/VehicleController.js';
import { getGameElement } from '../types/GameDom.js';
import { clamp, lerp } from '../utils/math.js';
import { buildTrackScenery, getRendererPixelRatio } from '../rendering/Renderer.js';
import { getCameraFollowProfile } from '../rendering/Camera.js';
import { pickUniqueTrackIndices, clampTrackIndex, distanceToTrack } from '../tracks/TrackManager.js';
import { getVehicleAtIndex, getVehicleIndexById } from '../vehicles/CarManager.js';
import { TRACKS, TRACK_THEMES } from '../tracks/TrackData.js';
import { buildRallyKit, rallyArchetypeFor, mergeStaticChildren } from '../vehicles/RallyKit.js';
import { CAR_DATA, BASE_PERFORMANCE, CAR_PROFILES, playerSpecial, performanceFor, vehicleEnvelope, bodyWidthFor, WHEELBASE_FRONT, WHEELBASE_REAR, CABIN_LENGTH_SCALE } from '../vehicles/CarData.js';
import { getAIDifficultyConfig } from '../ai/AIDifficulty.js';
import { wrapAngle, playerBodyYaw, cornerTractionState, steeringYawRateForSpeed, steeringResponseForSpeed, speedDriftBodyAngleTarget, driftYawRateForSpeed, driftMotionFactor, driftSlipScaleForSpeed, driftAngleLimitForSpeed, approachAngle } from '../physics/DriftSystem.js';
import { installSecretCoinProducer } from '../systems/SecretCoinProducer.js';
import { GP_AUTO_FINALIZE_S, TRACK_NOTICE_AHEAD_S, TRACK_NOTICE_CHANGED_S, PARC_BRAKE_MAX, PARC_ACCEL, trackNoticePhase, skipButtonVisible, classifyGrandPrix, snapshotGrandPrixResults, parcSlot, parcLayout, parcTargetSpeed, followSpeedLimit, approachSpeed } from '../systems/RaceFlow.js';
import { buildCheckpointGate, buildFinishArch, buildDistanceBoard, buildParcFerme } from '../rendering/RaceGates.js';
import { resolveRoadEdgeContact, sweptLongitudinalContact, sweptPlanarContact, resolveRacerCollision } from '../physics/CollisionSystem.js';
import { REVERSE_SPEED_LIMIT, speedKmhText, stepLongitudinalSpeed } from '../physics/VehiclePhysics.js';
import { GP_STAGE_TRIGGER_RATIO, grandPrixStageTriggerDistance as getGrandPrixStageTriggerDistance, grandPrixExpectedTotal as getGrandPrixExpectedTotal } from '../systems/GrandPrixSystem.js';
import { chargeDriftNitro, updateNitroConsumption } from '../physics/NitroSystem.js';
import { t, getLanguage, setLanguage, onLanguageChange, getDateLocale, getLanguageLabel } from '../i18n/index.js';
import { GrandPrixPodium, PodiumAudio } from '../rendering/GrandPrixPodium.js';
import { VehiclePreview } from '../rendering/VehiclePreview.js';
const $ = getGameElement;
/** Null-safe lookup for elements that only exist in some layouts. */
const $opt = (id) => document.getElementById(id);
const hexColor = (value) => '#' + value.toString(16).padStart(6, '0');
const fmtCoins = (value) => Math.max(0, Math.floor(Number(value) || 0)).toLocaleString('en-US');
const fmtTime = (seconds) => { if (!Number.isFinite(seconds))
    return '00:00.000'; const m = Math.floor(seconds / 60); const s = seconds % 60; return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`; };
const randomSeed = (seed) => (() => { let value = seed >>> 0; return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; }; })();
export async function startMainEngine() {
    const THREE_CDN_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
    let THREE = null;
    try {
        THREE = await import(THREE_CDN_URL);
    }
    catch (firstError) {
        try {
            THREE = await import('https://unpkg.com/three@0.160.0/build/three.module.js');
        }
        catch (secondError) {
            THREE = null;
            window.activateUltimateRacingFallback?.(t('boot.cdnFailed'));
        }
    }
    if (!THREE || window.__UR_FALLBACK_ACTIVE__)
        return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070c19);
    scene.fog = new THREE.FogExp2(0x070c19, 0.000105);
    const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .1, 12000);
    const sceneryViewDirection = new THREE.Vector3();
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false });
    }
    catch (error) {
        const overlay = $('bootFailure');
        if (overlay) {
            overlay.style.display = 'grid';
            $('bootFailureMessage').textContent = t('boot.webglCreateFailed', { error: String(error?.message || error) });
        }
        console.error('WebGL initialization failed', error);
        window.activateUltimateRacingFallback?.(t('boot.webglInitFailed', { error: String(error?.message || error) }));
        throw error;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.45));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.domElement.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        const overlay = $('bootFailure');
        if (overlay) {
            overlay.style.display = 'grid';
            $('bootFailureMessage').textContent = t('boot.contextLost');
        }
    });
    const hemi = new THREE.HemisphereLight(0x9ecfff, 0x111521, 1.15);
    scene.add(hemi);
    const moon = new THREE.DirectionalLight(0x9fcaff, 1.25);
    moon.position.set(-800, 1200, -500);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.left = -500;
    moon.shadow.camera.right = 500;
    moon.shadow.camera.top = 500;
    moon.shadow.camera.bottom = -500;
    moon.shadow.bias = -.0002;
    scene.add(moon);
    const cityGlow = new THREE.PointLight(0x1d8dff, 1500, 3500, 2);
    cityGlow.position.set(0, 120, 0);
    scene.add(cityGlow);
    const pinkGlow = new THREE.PointLight(0xff287e, 900, 2600, 2);
    pinkGlow.position.set(1300, 90, -700);
    scene.add(pinkGlow);
    let selectedTrackIndex = Math.max(0, Math.min(TRACKS.length - 1, Number(localStorage.getItem('ur_selected_track') || 0)));
    let selectedTrack = TRACKS[selectedTrackIndex];
    // 2.2.2: the Time Attack choice is remembered separately because Grand Prix stages rebuild the world.
    let timeAttackTrackIndex = selectedTrackIndex, worldNeedsTimeAttackRebuild = false;
    // Set once all UI state exists, so early world-building calls cannot touch uninitialised bindings.
    let uiReady = false;
    let trackControl = [], trackCurve = null, trackLength = 1, mapCache = null;
    const roadSamples = GAME_CONFIG.roadSamples;
    // 2.2.4: road width is a per-mode setting passed into the shared track generator (no duplicated track data).
    // Time Attack/menus keep GAME_CONFIG.roadWidth; AI Grand Prix uses GAME_CONFIG.grandPrixRoadWidth. Road mesh,
    // edge lines, guardrails, scenery clearance and the lane/edge-collision limits all read ROAD_WIDTH, so they
    // always match the world that is currently built.
    function roadWidthForMode(mode) { return mode === 'grandprix' ? GAME_CONFIG.grandPrixRoadWidth : GAME_CONFIG.roadWidth; }
    let roadWidthMode = 'timeattack', ROAD_WIDTH = roadWidthForMode(roadWidthMode), builtRoadWidth = ROAD_WIDTH;
    let groundMaterial = null, groundWater = null, stageVisualBlend = null;
    const WORLD_UP = new THREE.Vector3(0, 1, 0);
    let trackWorld = new THREE.Group();
    scene.add(trackWorld);
    const fadingTrackSceneries = [];
    let trackSceneryLayer = null, trackEnvironment = null;
    const dummy = new THREE.Object3D();
    function trackBestKey(index = selectedTrackIndex) { return `ur_best_track_${index}`; }
    function createTrackCurve(points, smoothed = false, arcLengthDivisions = 16000) {
        const curve = new THREE.CatmullRomCurve3(points, true, smoothed ? 'centripetal' : 'catmullrom', .42);
        curve.arcLengthDivisions = arcLengthDivisions;
        curve.updateArcLengths();
        return curve;
    }
    function usesRoundedRoad(track) { return track.theme === 'highland' || track.theme === 'coast'; }
    function roundedTrackControls(points) {
        // Sample a periodic cubic spline through the control polygon. Its continuous
        // second derivative rounds abrupt turns without moving the course to a new layout.
        return points.flatMap((point, i) => {
            const n = points.length, previous = points[(i + n - 1) % n], next = points[(i + 1) % n], following = points[(i + 2) % n];
            return [0, .25, .5, .75].map(t => {
                const t2 = t * t, t3 = t2 * t, u = 1 - t;
                return previous.clone().multiplyScalar(u * u * u / 6)
                    .addScaledVector(point, (4 - 6 * t2 + 3 * t3) / 6)
                    .addScaledVector(next, (1 + 3 * t + 3 * t2 - 3 * t3) / 6)
                    .addScaledVector(following, t3 / 6);
            });
        });
    }
    function generateTrackControls(track, index, placement = null) {
        const rnd = randomSeed(track.seed * 101 + index * 7919);
        const pts = [];
        // Every route now uses a deliberately non-elliptical line. Speed routes keep
        // longer flow sections, while balanced/drift routes receive tighter linked bends.
        const n = track.type === 'drift' ? 22 : (track.type === 'speed' ? 18 : 20);
        const phase = rnd() * Math.PI * 2;
        for (let i = 0; i < n; i++) {
            const angleJitter = track.type === 'drift' ? .105 : (track.type === 'speed' ? .075 : .09);
            const a = -Math.PI / 2 + i * Math.PI * 2 / n + (rnd() - .5) * angleJitter;
            let radius;
            if (track.type === 'drift') {
                radius = 3150 + 620 * Math.sin(3 * a + phase) + 360 * Math.cos(6 * a + phase * .7) + 210 * Math.sin(9 * a + index);
            }
            else if (track.type === 'speed') {
                radius = 3440 + 390 * Math.sin(3 * a + phase) + 235 * Math.cos(6 * a + phase * .7) + 130 * Math.sin(9 * a + index);
            }
            else {
                radius = 3300 + 500 * Math.sin(2 * a + phase) + 325 * Math.cos(5 * a + phase * .4) + 180 * Math.sin(8 * a + index * .3);
            }
            radius += (rnd() - .5) * (track.type === 'drift' ? 130 : 105);
            const rx = radius * (1.06 + (index % 3) * .012);
            const rz = radius * (.94 + ((index + 1) % 3) * .012);
            const elevThemes = ['snow', 'volcano', 'forest', 'cliffs', 'highland', 'glacier'];
            const elevation = elevThemes.includes(track.theme) ? 95 : (track.theme === 'coast' || track.theme === 'skyway' ? 32 : 12);
            const y = elevation * (Math.sin(2 * a + phase) * .58 + Math.sin(5 * a + phase * .7) * .25 + Math.cos(3 * a - index * .2) * .17);
            pts.push(new THREE.Vector3(Math.cos(a) * rx, y, Math.sin(a) * rz));
        }
        // Rotate each generated circuit slightly so the start/finish orientation also differs.
        const rotation = (index % 7) * .19;
        for (const p of pts) {
            const x = p.x, z = p.z;
            p.x = x * Math.cos(rotation) - z * Math.sin(rotation);
            p.z = x * Math.sin(rotation) + z * Math.cos(rotation);
        }
        const rounded = usesRoundedRoad(track), controls = rounded ? roundedTrackControls(pts) : pts;
        const curve = createTrackCurve(controls, rounded, 14000);
        const target = 5400;
        const scale = target / curve.getLength();
        return controls.map(p => { const q = p.clone().multiplyScalar(scale); if (placement) {
            const c = Math.cos(placement.rotation), sn = Math.sin(placement.rotation), x = q.x, z = q.z;
            q.x = x * c + z * sn;
            q.z = -x * sn + z * c;
            q.add(placement.offset);
        } return q; });
    }
    function trackFrameAt(distance) {
        const t = ((distance % trackLength) + trackLength) % trackLength / trackLength;
        const p = trackCurve.getPointAt(t);
        const tangent = trackCurve.getTangentAt(t).normalize();
        const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        return { p, tangent, right, t };
    }
    function trackYawAt(distance) { const f = trackFrameAt(distance); return Math.atan2(-f.tangent.x, -f.tangent.z); }
    function collectTrackResources(group) {
        const geometries = new Set(), materials = new Set();
        group.traverse(node => { if (node.geometry)
            geometries.add(node.geometry); if (node.material) {
            const list = Array.isArray(node.material) ? node.material : [node.material];
            for (const material of list)
                materials.add(material);
        } });
        return { geometries, materials };
    }
    function disposeTrackGroup(group) {
        const { geometries, materials } = collectTrackResources(group);
        group.removeFromParent();
        group.traverse(node => { if (node.isInstancedMesh)
            node.dispose(); });
        for (const geometry of geometries)
            geometry.dispose();
        for (const material of materials) {
            if (material.userData?.disposeMap && material.map)
                material.map.dispose();
            material.dispose();
        }
        group.clear();
    }
    function setSceneryFade(group, direction, duration) {
        if (!group)
            return;
        const { materials } = collectTrackResources(group), states = [];
        for (const material of materials) {
            states.push({ material, opacity: material.opacity, transparent: material.transparent, depthWrite: material.depthWrite });
            material.transparent = true;
            material.depthWrite = false;
            if (direction > 0)
                material.opacity = 0;
            material.needsUpdate = true;
        }
        fadingTrackSceneries.push({ group, states, direction, elapsed: 0, duration });
    }
    function restoreSceneryMaterials(states) {
        for (const state of states) {
            state.material.opacity = state.opacity;
            state.material.transparent = state.transparent;
            state.material.depthWrite = state.depthWrite;
            state.material.needsUpdate = true;
        }
    }
    function clearTrackWorld({ crossFade = false } = {}) {
        const oldWorld = trackWorld;
        // A new handoff or leaving the mode invalidates every older fade. The active
        // scenery can become the outgoing group, but its materials must be restored first.
        for (const fade of fadingTrackSceneries.splice(0)) {
            if (fade.direction < 0)
                disposeTrackGroup(fade.group);
            else if (crossFade)
                restoreSceneryMaterials(fade.states);
        }
        stageVisualBlend = null;
        if (crossFade && oldWorld.userData.sceneryLayer) {
            const oldScenery = oldWorld.userData.sceneryLayer;
            oldWorld.remove(oldScenery);
            scene.add(oldScenery);
            setSceneryFade(oldScenery, -1, 8.2);
        }
        // Road, kerbs and guardrails are replaced immediately. Their geometry is
        // aligned at the seam, so fading them would make the road itself disappear.
        disposeTrackGroup(oldWorld);
        trackWorld = new THREE.Group();
        scene.add(trackWorld);
        trackSceneryLayer = null;
        trackEnvironment = null;
    }
    function fadeInTrackScenery(duration = 8.2) { setSceneryFade(trackSceneryLayer, 1, duration); }
    function updateFadingTrackWorlds(dt) {
        for (let i = fadingTrackSceneries.length - 1; i >= 0; i--) {
            const fade = fadingTrackSceneries[i];
            fade.elapsed += dt;
            const t = smoothStep01(fade.elapsed / fade.duration), alpha = fade.direction > 0 ? t : 1 - t;
            for (const state of fade.states)
                state.material.opacity = state.opacity * alpha;
            if (t >= 1) {
                fadingTrackSceneries.splice(i, 1);
                if (fade.direction < 0)
                    disposeTrackGroup(fade.group);
                else
                    restoreSceneryMaterials(fade.states);
            }
        }
    }
    function makeAsphaltTexture() {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const x = c.getContext('2d');
        x.fillStyle = '#202630';
        x.fillRect(0, 0, 512, 512);
        const rnd = randomSeed(42);
        for (let i = 0; i < 16000; i++) {
            const v = Math.floor(40 + rnd() * 40);
            x.fillStyle = `rgba(${v},${v + 3},${v + 7},${rnd() * .19})`;
            const z = .3 + rnd() * 1.4;
            x.fillRect(rnd() * 512, rnd() * 512, z, z);
        }
        for (let i = 0; i < 85; i++) {
            x.strokeStyle = `rgba(145,165,185,${rnd() * .055})`;
            x.lineWidth = .5 + rnd();
            x.beginPath();
            x.moveTo(rnd() * 512, rnd() * 512);
            x.lineTo(rnd() * 512, rnd() * 512);
            x.stroke();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        return tex;
    }
    const asphaltTexture = makeAsphaltTexture();
    const SHORE_PATCH_COUNT = 10;
    function makeTrackGround(theme, previousPatches) {
        const material = new THREE.MeshBasicMaterial({ color: theme.ground, toneMapped: false });
        const emptyPatches = () => Array.from({ length: SHORE_PATCH_COUNT }, () => new THREE.Vector4());
        const water = {
            previous: { value: previousPatches ?? emptyPatches() },
            current: { value: emptyPatches() },
            hasPrevious: { value: previousPatches?.some(patch => patch.z > 0) ?? false },
            hasCurrent: { value: false },
            blend: { value: previousPatches ? 0 : 1 },
            color: { value: new THREE.Color(0x1b6680) },
        };
        // Paint the union of the coves onto the single ground surface. Separate
        // overlapping water discs competed for depth and changed draw order during fades.
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, {
                shorePrevious: water.previous, shoreCurrent: water.current, shoreBlend: water.blend, shoreColor: water.color,
                hasPreviousShore: water.hasPrevious, hasCurrentShore: water.hasCurrent,
            });
            shader.vertexShader = 'varying vec2 groundXZ;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\ngroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
            shader.fragmentShader = `
      varying vec2 groundXZ;
      uniform vec4 shorePrevious[${SHORE_PATCH_COUNT}];
      uniform vec4 shoreCurrent[${SHORE_PATCH_COUNT}];
      uniform float shoreBlend;
      uniform vec3 shoreColor;
      uniform bool hasPreviousShore;
      uniform bool hasCurrentShore;
      float coveAt(vec4 cove) {
        vec2 scaled = (groundXZ - cove.xy) * cove.zw;
        return (1.0 - smoothstep(0.985, 1.0, dot(scaled, scaled))) * step(0.000001, cove.z);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float oldWater = 0.0;
      float newWater = 0.0;
      if (hasPreviousShore && shoreBlend < 1.0) {
        for (int i = 0; i < ${SHORE_PATCH_COUNT}; i++) oldWater = max(oldWater, coveAt(shorePrevious[i]));
      }
      if (hasCurrentShore && shoreBlend > 0.0) {
        for (int i = 0; i < ${SHORE_PATCH_COUNT}; i++) newWater = max(newWater, coveAt(shoreCurrent[i]));
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, shoreColor, mix(oldWater, newWater, shoreBlend));
    `);
        };
        return { material, water };
    }
    function seamWeight(t) {
        const u = clamp(t, 0, 1);
        return u * u * u * (10 + u * (-15 + 6 * u));
    }
    function sampleJoinedRoad(previous, generated, sourceDistance, headHold, tailHold, rounded) {
        const length = generated.getLength(), previousLength = previous.getLength();
        const tailStart = length - tailHold, tailFade = rounded ? tailHold * .78 : Math.min(1050, Math.max(620, tailHold * .62));
        const headAnchor = rounded ? 60 : 0, weight = rounded ? seamWeight : smoothStep01;
        const sampleCount = Math.max(1100, Math.ceil(length / 5)), points = [];
        for (let i = 0; i < sampleCount; i++) {
            const u = i / sampleCount, d = u * length, next = generated.getPointAt(u);
            if (d < headHold) {
                const old = previous.getPointAt(((sourceDistance + d) % previousLength) / previousLength);
                next.copy(old.lerp(next, weight((d - headAnchor) / (headHold - headAnchor))));
            }
            else if (d >= tailStart) {
                const oldDistance = (sourceDistance + d - length + previousLength) % previousLength;
                const old = previous.getPointAt(oldDistance / previousLength);
                next.lerp(old, weight((d - tailStart) / tailFade));
            }
            points.push(next);
        }
        // Centripetal interpolation avoids a second set of sharp bends between the
        // densely sampled join points when their spacing changes.
        if (rounded)
            return createTrackCurve(points, true);
        const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', .28);
        curve.arcLengthDivisions = 16000;
        curve.updateArcLengths();
        return curve;
    }
    function joinedRoadQuality(curve) {
        const step = curve.getLength() / roadSamples;
        let previous = curve.getTangentAt(0), tightestRadius = Infinity, steepestGrade = 0;
        for (let i = 1; i <= roadSamples; i++) {
            const tangent = curve.getTangentAt(i / roadSamples);
            const angle = Math.abs(Math.atan2(previous.x * tangent.z - previous.z * tangent.x, previous.x * tangent.x + previous.z * tangent.z));
            if (angle > 1e-6)
                tightestRadius = Math.min(tightestRadius, step / angle);
            steepestGrade = Math.max(steepestGrade, Math.abs(tangent.y) / Math.hypot(tangent.x, tangent.z));
            previous = tangent;
        }
        return Math.min(tightestRadius / (ROAD_WIDTH * .8), .13 / Math.max(steepestGrade, 1e-6));
    }
    function joinTrackCurves(previous, generated, { sourceDistance, headHold, tailHold, rounded }) {
        const length = previous.getLength();
        const source = ((sourceDistance % length) + length) % length;
        if (!rounded)
            return sampleJoinedRoad(previous, generated, source, headHold, tailHold, false);
        const candidates = [
            [headHold, tailHold], [Math.min(headHold, 1250), Math.min(tailHold, 1250)],
            [Math.min(headHold, 1050), Math.min(tailHold, 1050)], [900, 900], [1080, 980], [980, 1160],
        ];
        let best = null, bestQuality = -Infinity;
        const tried = new Set();
        // Long blends preserve more of a spread-out field, but a tight turn or hill
        // in one route can pinch the offset road edges. Try shorter spans at the same anchor.
        for (const [head, tail] of candidates) {
            const key = head + ':' + tail;
            if (tried.has(key))
                continue;
            tried.add(key);
            const curve = sampleJoinedRoad(previous, generated, source, head, tail, true), quality = joinedRoadQuality(curve);
            if (quality >= 1)
                return curve;
            if (quality > bestQuality) {
                best = curve;
                bestQuality = quality;
            }
        }
        return best;
    }
    function buildTrackWorld(index = selectedTrackIndex, placement = null, blendFrom = null, seamBlend = null) {
        ROAD_WIDTH = roadWidthForMode(roadWidthMode);
        builtRoadWidth = ROAD_WIDTH;
        selectedTrackIndex = Math.max(0, Math.min(TRACKS.length - 1, index));
        selectedTrack = TRACKS[selectedTrackIndex];
        const previousPatches = blendFrom ? groundWater?.current.value : null;
        clearTrackWorld({ crossFade: !!blendFrom });
        trackControl = generateTrackControls(selectedTrack, selectedTrackIndex, placement);
        const generatedCurve = createTrackCurve(trackControl, usesRoundedRoad(selectedTrack));
        trackCurve = blendFrom ? joinTrackCurves(blendFrom, generatedCurve, seamBlend) : generatedCurve;
        trackLength = trackCurve.getLength();
        mapCache = null;
        const theme = TRACK_THEMES[selectedTrack.theme] || TRACK_THEMES.city;
        const rnd = randomSeed(selectedTrack.seed * 31 + selectedTrackIndex * 977);
        scene.background = new THREE.Color(theme.sky);
        scene.fog = new THREE.FogExp2(theme.fog, selectedTrack.type === 'speed' ? .000055 : .000075);
        cityGlow.color.setHex(theme.accent);
        cityGlow.intensity = ['city', 'raincity', 'skyway', 'expressway', 'industrial', 'desertnight'].includes(selectedTrack.theme) ? 850 : 110;
        cityGlow.position.set(0, 110, 0);
        pinkGlow.color.setHex(theme.edgeB);
        pinkGlow.intensity = ['city', 'raincity', 'skyway', 'expressway', 'desertnight'].includes(selectedTrack.theme) ? 420 : 70;
        asphaltTexture.repeat.set(1, trackLength / 90);
        const roadMat = new THREE.MeshStandardMaterial({ map: asphaltTexture, color: 0xb8c2d0, roughness: .92, metalness: .04 });
        const edgeAMat = new THREE.MeshStandardMaterial({ color: theme.edgeA, emissive: theme.edgeA, emissiveIntensity: 1.35, roughness: .35, metalness: .2 });
        const edgeBMat = new THREE.MeshStandardMaterial({ color: theme.edgeB, emissive: theme.edgeB, emissiveIntensity: 1.15, roughness: .4 });
        const railMat = new THREE.MeshStandardMaterial({ color: theme.rail, metalness: .78, roughness: .36, emissive: theme.rail, emissiveIntensity: .12 });
        const { material: groundMat, water } = makeTrackGround(theme, previousPatches);
        groundMaterial = groundMat;
        groundWater = water;
        let lowestRoadY = Infinity;
        for (let i = 0; i <= 2400; i++)
            lowestRoadY = Math.min(lowestRoadY, trackCurve.getPointAt(i / 2400).y);
        const trackGroundY = lowestRoadY - 5.0;
        trackWorld.userData.groundY = trackGroundY;
        trackWorld.userData.accent = theme.edgeA;
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), groundMat);
        ground.name = 'track-ground';
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = trackGroundY;
        ground.receiveShadow = false;
        ground.castShadow = false;
        ground.renderOrder = -2;
        trackWorld.add(ground);
        function makeRibbon(offset, width, y, material) {
            const positions = new Float32Array((roadSamples + 1) * 2 * 3), uvs = new Float32Array((roadSamples + 1) * 2 * 2), indices = [];
            for (let i = 0; i <= roadSamples; i++) {
                const d = trackLength * i / roadSamples, f = trackFrameAt(d), c = f.p.clone().addScaledVector(f.right, offset);
                c.y = f.p.y + y;
                const a = c.clone().addScaledVector(f.right, -width / 2), b = c.clone().addScaledVector(f.right, width / 2), k = i * 6;
                positions[k] = a.x;
                positions[k + 1] = a.y;
                positions[k + 2] = a.z;
                positions[k + 3] = b.x;
                positions[k + 4] = b.y;
                positions[k + 5] = b.z;
                const uv = i * 4;
                uvs[uv] = 0;
                uvs[uv + 1] = d / 90;
                uvs[uv + 2] = 1;
                uvs[uv + 3] = d / 90;
                if (i < roadSamples) {
                    const n = i * 2;
                    indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
                }
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
            g.setIndex(indices);
            g.computeVertexNormals();
            const mesh = new THREE.Mesh(g, material);
            mesh.receiveShadow = false;
            mesh.castShadow = false;
            trackWorld.add(mesh);
            return mesh;
        }
        makeRibbon(0, ROAD_WIDTH, .02, roadMat).name = 'track-road';
        makeRibbon(-ROAD_WIDTH / 2 + .35, .7, .045, edgeAMat);
        makeRibbon(ROAD_WIDTH / 2 - .35, .7, .045, edgeBMat);
        makeRibbon(-ROAD_WIDTH / 2 - 1.15, .28, .02, railMat);
        makeRibbon(ROAD_WIDTH / 2 + 1.15, .28, .02, railMat);
        function makeOffsetTube(side, y, radius, material) { const pts = []; for (let i = 0; i < 800; i++) {
            const f = trackFrameAt(trackLength * i / 800), v = f.p.clone().addScaledVector(f.right, side);
            v.y = f.p.y + y;
            pts.push(v);
        } const c = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', .35); const mesh = new THREE.Mesh(new THREE.TubeGeometry(c, 1800, radius, 6, true), material); mesh.castShadow = false; mesh.receiveShadow = false; trackWorld.add(mesh); }
        makeOffsetTube(-(ROAD_WIDTH / 2 + 1.3), 1.25, .25, railMat);
        makeOffsetTube(ROAD_WIDTH / 2 + 1.3, 1.25, .25, railMat);
        const dashCount = Math.floor(trackLength / (selectedTrack.type === 'speed' ? 72 : 52));
        const dashMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.22, .045, selectedTrack.type === 'speed' ? 12 : 8), new THREE.MeshStandardMaterial({ color: 0xcbd9e5, emissive: theme.edgeA, emissiveIntensity: .16, roughness: .6 }), dashCount);
        for (let i = 0; i < dashCount; i++) {
            const f = trackFrameAt(i * trackLength / dashCount + 12);
            dummy.position.copy(f.p);
            dummy.position.y = f.p.y + .08;
            dummy.rotation.y = Math.atan2(-f.tangent.x, -f.tangent.z);
            dummy.updateMatrix();
            dashMesh.setMatrixAt(i, dummy.matrix);
        }
        dashMesh.instanceMatrix.needsUpdate = true;
        trackWorld.add(dashMesh);
        // Only the first race stage has a visible start arch. A seamless tour stage
        // has no checker/finish line to cross: the environment changes on the route.
        const startFrame = trackFrameAt(0), startYaw = Math.atan2(-startFrame.tangent.x, -startFrame.tangent.z);
        if (!blendFrom) {
            const checkGeo = new THREE.BoxGeometry(ROAD_WIDTH / 16, .075, 2.7), checkA = new THREE.MeshStandardMaterial({ color: 0xe8f4ff }), checkB = new THREE.MeshStandardMaterial({ color: theme.edgeA, emissive: theme.edgeA, emissiveIntensity: .55 });
            for (let i = 0; i < 16; i++) {
                const mesh = new THREE.Mesh(checkGeo, (i % 2 === 0) ? checkA : checkB);
                mesh.position.copy(startFrame.p).addScaledVector(startFrame.right, (i - 7.5) * (ROAD_WIDTH / 16));
                mesh.position.y = startFrame.p.y + .09;
                mesh.rotation.y = startYaw;
                trackWorld.add(mesh);
            }
            const gantry = new THREE.Group(), gantryMat = new THREE.MeshStandardMaterial({ color: 0x192a43, metalness: .8, roughness: .28 }), postGeo = new THREE.BoxGeometry(.8, 10, .8), beamGeo = new THREE.BoxGeometry(ROAD_WIDTH + 5, .8, .8);
            for (const side of [-1, 1]) {
                const post = new THREE.Mesh(postGeo, gantryMat);
                post.position.set(side * (ROAD_WIDTH / 2 + 1.6), 5, 0);
                gantry.add(post);
            }
            const beam = new THREE.Mesh(beamGeo, gantryMat);
            beam.position.y = 10;
            gantry.add(beam);
            const glow = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 4, .18, .95), edgeAMat);
            glow.position.y = 9.45;
            gantry.add(glow);
            const gp = startFrame.p.clone().addScaledVector(startFrame.tangent, 22);
            gantry.position.set(gp.x, startFrame.p.y, gp.z);
            gantry.rotation.y = startYaw;
            trackWorld.add(gantry);
        }
        // Scenery is separated from the solid road so only the environment fades.
        trackSceneryLayer = new THREE.Group();
        trackSceneryLayer.name = 'track-scenery';
        trackWorld.add(trackSceneryLayer);
        trackWorld.userData.sceneryLayer = trackSceneryLayer;
        // Test the full horizontal footprint of large scenery against every section of this road.
        const roadSafetySamples = [];
        for (let j = 0; j < 3200; j++)
            roadSafetySamples.push(trackCurve.getPointAt(j / 3200));
        function addLegacyScenery(classicSites) {
            const occupied = [];
            const vista = classicSites.find(site => site.kind === 'landmark');
            const vistaApproach = vista ? [trackFrameAt(vista.distance - 185).p, vista.center] : null;
            function roadSiteClear(pos, footprint, margin = 28) {
                // Keep the full prop footprint outside the road, rail, body envelope and a small recovery buffer.
                if (classicSites.some(site => Math.hypot(pos.x - site.center.x, pos.z - site.center.z) < site.radius + footprint + 4))
                    return false;
                // Keep the approach to the new skyline or landscape visible through the older scenery.
                if (vistaApproach && distanceToTrack(pos, vistaApproach) < footprint + 18)
                    return false;
                const required = footprint + ROAD_WIDTH * .5 + 2.9 + margin, requiredSq = required * required;
                for (const p of roadSafetySamples) {
                    const dx = pos.x - p.x, dz = pos.z - p.z;
                    if (dx * dx + dz * dz < requiredSq)
                        return false;
                }
                occupied.push({ center: pos.clone(), radius: footprint });
                return true;
            }
            function safeRoadsidePosition(frame, side, footprint, offsets, margin = 28) {
                for (let attempt = 0; attempt < offsets.length * 2; attempt++) {
                    const direction = attempt < offsets.length ? side : -side, offset = offsets[attempt % offsets.length];
                    const candidate = frame.p.clone().addScaledVector(frame.right, direction * offset);
                    if (roadSiteClear(candidate, footprint, margin))
                        return candidate;
                }
                return null;
            }
            function hiddenSceneryInstance(color) { return { position: new THREE.Vector3(0, -10000, 0), rotation: new THREE.Euler(), scale: new THREE.Vector3(0, 0, 0), color: new THREE.Color(color || theme.ground) }; }
            // Environment props are instanced for performance; each biome uses a different silhouette.
            const count = selectedTrack.type === 'drift' ? 180 : 130, prop = theme.prop;
            function createInstances(geometry, material, n, makeTransform) { const mesh = new THREE.InstancedMesh(geometry, material, n); mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage); for (let i = 0; i < n; i++) {
                const f = trackFrameAt((i + .35 + rnd() * .3) * trackLength / n), side = i % 2 === 0 ? -1 : 1, off = makeTransform(f, side, i);
                dummy.position.copy(off.position);
                dummy.rotation.copy(off.rotation || new THREE.Euler());
                dummy.scale.copy(off.scale);
                dummy.updateMatrix();
                mesh.setMatrixAt(i, dummy.matrix);
                if (off.color)
                    mesh.setColorAt(i, off.color);
            } mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor)
                mesh.instanceColor.needsUpdate = true; trackSceneryLayer.add(mesh); return mesh; }
            if (prop === 'city' || prop === 'industrial' || prop === 'airport' || prop === 'port' || prop === 'sky') {
                const geo = prop === 'industrial' ? new THREE.CylinderGeometry(.55, .8, 1, 10) : new THREE.BoxGeometry(1, 1, 1);
                const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .72, metalness: .3, emissive: theme.accent, emissiveIntensity: prop === 'city' ? .13 : .035 });
                createInstances(geo, mat, count, (f, side, i) => { const width = prop === 'airport' ? 80 : 28 + rnd() * 65, depth = prop === 'airport' ? 65 : 26 + rnd() * 58, height = prop === 'airport' ? 18 + rnd() * 22 : prop === 'sky' ? 65 + rnd() * 170 : prop === 'industrial' ? 35 + rnd() * 95 : 35 + rnd() * 170; const baseOffset = prop === 'airport' ? 95 + rnd() * 250 : 130 + rnd() * 300, footprint = Math.hypot(width, depth) * .5; const pos = safeRoadsidePosition(f, side, footprint, [baseOffset, baseOffset + 110, baseOffset + 250], 30); if (!pos)
                    return hiddenSceneryInstance(theme.ground); pos.y += height / 2 - .5; return { position: pos, rotation: new THREE.Euler(0, (rnd() - .5) * .45, 0), scale: new THREE.Vector3(width, height, depth), color: new THREE.Color([0x29394e, 0x35485c, 0x243449, theme.accent][i % 4]) }; });
                if (prop === 'city' || prop === 'industrial' || prop === 'sky') {
                    const antennaGeo = new THREE.CylinderGeometry(.18, .3, 1, 7);
                    const antennaMat = new THREE.MeshStandardMaterial({ color: theme.accent, emissive: theme.accent, emissiveIntensity: 1.2 });
                    createInstances(antennaGeo, antennaMat, Math.floor(count * .35), (f, side) => { const pos = safeRoadsidePosition(f, side, 1, [210 + rnd() * 260, 360 + rnd() * 260, 560 + rnd() * 280], 30); if (!pos)
                        return hiddenSceneryInstance(theme.ground); pos.y += 40 + rnd() * 130; return { position: pos, rotation: new THREE.Euler(), scale: new THREE.Vector3(1, 60 + rnd() * 120, 1) }; });
                }
            }
            else if (prop === 'tree') {
                const trunkMat = new THREE.MeshStandardMaterial({ color: 0x51402d, roughness: 1 }), leafMat = new THREE.MeshStandardMaterial({ color: theme.accent, roughness: .9, emissive: theme.accent, emissiveIntensity: .06 });
                createInstances(new THREE.CylinderGeometry(.24, .48, 1, 7), trunkMat, count, (f, side) => { const pos = safeRoadsidePosition(f, side, 2, [85 + rnd() * 120, 240 + rnd() * 130, 420 + rnd() * 160], 22); if (!pos)
                    return hiddenSceneryInstance(0x51402d); pos.y += 7; return { position: pos, rotation: new THREE.Euler(0, rnd() * Math.PI, 0), scale: new THREE.Vector3(1, 12 + rnd() * 12, 1) }; });
                createInstances(new THREE.ConeGeometry(1, 1, 7), leafMat, count, (f, side) => { const width = 7 + rnd() * 7, depth = 7 + rnd() * 7, pos = safeRoadsidePosition(f, side, Math.hypot(width, depth), [100 + rnd() * 120, 260 + rnd() * 140, 450 + rnd() * 160], 24); if (!pos)
                    return hiddenSceneryInstance(theme.ground); pos.y += 16; return { position: pos, rotation: new THREE.Euler(), scale: new THREE.Vector3(width, 18 + rnd() * 16, depth), color: new THREE.Color([theme.accent, 0x397a53, 0x6d9e5e][Math.floor(rnd() * 3)]) }; });
            }
            else if (prop === 'mountain') {
                const mat = new THREE.MeshStandardMaterial({ color: theme.accent, roughness: 1, flatShading: true });
                const mountainGeo = new THREE.ConeGeometry(1, 1, 7), mountains = [];
                function mountainSiteClear(pos, footprint) { return roadSiteClear(pos, footprint, 32); }
                for (let i = 0; i < count; i++) {
                    const d = (i + .35 + rnd() * .3) * trackLength / count, f = trackFrameAt(d), side = i % 2 === 0 ? -1 : 1;
                    const height = 145 + rnd() * 175, width = 92 + rnd() * 78, depth = 100 + rnd() * 90, footprint = Math.hypot(width, depth);
                    let accepted = null;
                    const offsets = [620 + rnd() * 300, 980 + rnd() * 360];
                    for (let attempt = 0; attempt < offsets.length * 2 && !accepted; attempt++) {
                        const direction = attempt < offsets.length ? side : -side, offset = offsets[attempt % offsets.length];
                        const pos = f.p.clone().addScaledVector(f.right, direction * offset);
                        if (mountainSiteClear(pos, footprint))
                            accepted = pos;
                    }
                    if (accepted) {
                        accepted.y = trackGroundY + height * .5;
                        mountains.push({ position: accepted, rotation: new THREE.Euler(0, rnd() * Math.PI, 0), scale: new THREE.Vector3(width, height, depth), color: new THREE.Color([theme.ground, 0x526a7e, 0xc1d6e4][Math.floor(rnd() * 3)]) });
                    }
                }
                if (mountains.length) {
                    const mesh = new THREE.InstancedMesh(mountainGeo, mat, mountains.length);
                    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
                    for (let i = 0; i < mountains.length; i++) {
                        const off = mountains[i];
                        dummy.position.copy(off.position);
                        dummy.rotation.copy(off.rotation);
                        dummy.scale.copy(off.scale);
                        dummy.updateMatrix();
                        mesh.setMatrixAt(i, dummy.matrix);
                        mesh.setColorAt(i, off.color);
                    }
                    mesh.instanceMatrix.needsUpdate = true;
                    mesh.instanceColor.needsUpdate = true;
                    trackSceneryLayer.add(mesh);
                }
            }
            else if (prop === 'ruin') {
                const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb49a70, roughness: .92, metalness: .04 });
                createInstances(new THREE.CylinderGeometry(.8, 1, 1, 8), stoneMat, Math.floor(count * .62), (f, side) => { const pos = safeRoadsidePosition(f, side, 2, [95 + rnd() * 270, 260 + rnd() * 280, 440 + rnd() * 280], 24); if (!pos)
                    return hiddenSceneryInstance(theme.ground); pos.y += 9; return { position: pos, rotation: new THREE.Euler(0, rnd() * .25, 0), scale: new THREE.Vector3(1.35, 18 + rnd() * 22, 1.35), color: new THREE.Color([0xa78e68, 0xc1aa83, 0x837457][Math.floor(rnd() * 3)]) }; });
                createInstances(new THREE.BoxGeometry(1, 1, 1), stoneMat, Math.floor(count * .38), (f, side) => { const width = 18 + rnd() * 26, depth = 8 + rnd() * 16, pos = safeRoadsidePosition(f, side, Math.hypot(width, depth) * .5, [115 + rnd() * 310, 340 + rnd() * 280, 570 + rnd() * 300], 24); if (!pos)
                    return hiddenSceneryInstance(theme.ground); pos.y += 5; return { position: pos, rotation: new THREE.Euler(0, rnd() * Math.PI, 0), scale: new THREE.Vector3(width, 8 + rnd() * 18, depth), color: new THREE.Color([0x9e8867, 0xb8a17a, 0x796d56][Math.floor(rnd() * 3)]) }; });
            }
            else {
                const geo = new THREE.DodecahedronGeometry(1, 0), mat = new THREE.MeshStandardMaterial({ color: theme.accent, roughness: .95, flatShading: true });
                createInstances(geo, mat, count, (f, side) => {
                    const width = 16 + rnd() * 36, height = 18 + rnd() * 55, depth = 20 + rnd() * 46, footprint = Math.hypot(width, depth);
                    const pos = safeRoadsidePosition(f, side, footprint, [120 + rnd() * 80, 260 + rnd() * 130, 430 + rnd() * 170, 650 + rnd() * 200], 30);
                    if (!pos)
                        return hiddenSceneryInstance(theme.ground);
                    pos.y += 8 + rnd() * 22;
                    return { position: pos, rotation: new THREE.Euler(rnd(), rnd() * Math.PI, rnd()), scale: new THREE.Vector3(width, height, depth), color: new THREE.Color([theme.ground, theme.accent, 0x776453][Math.floor(rnd() * 3)]) };
                });
            }
            // BIOME LANDMARKS: distinctive, readable silhouettes kept well outside the driving envelope.
            const landmarkStone = new THREE.MeshStandardMaterial({ color: 0x766b5d, roughness: .96, flatShading: true });
            const landmarkDark = new THREE.MeshBasicMaterial({ color: 0x080d13 });
            const landmarkWood = new THREE.MeshStandardMaterial({ color: 0x64462d, roughness: .9 });
            const landmarkSand = new THREE.MeshStandardMaterial({ color: 0xb58a55, roughness: 1 });
            const landmarkWater = new THREE.MeshStandardMaterial({ color: 0x238da6, roughness: .28, metalness: .12, emissive: 0x073743, emissiveIntensity: .16 });
            const landmarkIce = new THREE.MeshStandardMaterial({ color: 0xa9e7f4, roughness: .23, metalness: .12, emissive: 0x2d9bb7, emissiveIntensity: .22, flatShading: true });
            const landmarkPalm = new THREE.MeshStandardMaterial({ color: 0x4f8b48, roughness: .92, emissive: 0x173c18, emissiveIntensity: .08 });
            function landmarkGroup(distance, side, offset, faceRoad = false, footprint = 18) {
                const f = trackFrameAt(distance);
                const position = safeRoadsidePosition(f, side, footprint, [offset, offset + 64, offset + 128, offset + 208], 20);
                if (!position)
                    return null;
                const group = new THREE.Group();
                group.position.set(position.x, f.p.y, position.z);
                group.rotation.y = trackYawAt(distance) + (faceRoad ? side * Math.PI / 2 : 0);
                trackSceneryLayer.add(group);
                return group;
            }
            function landmarkMesh(group, geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = false; mesh.receiveShadow = false; group.add(mesh); return mesh; }
            function addMineEntrance(distance, side, offset = 118, icy = false) {
                const g = landmarkGroup(distance, side, offset, true, 24);
                if (!g)
                    return;
                const rock = icy ? landmarkIce : landmarkStone, opening = landmarkDark;
                landmarkMesh(g, new THREE.BoxGeometry(5, 15, 5), rock, -12, 7.5, 0, 0, 0, -.08);
                landmarkMesh(g, new THREE.BoxGeometry(5, 15, 5), rock, 12, 7.5, 0, 0, 0, .08);
                landmarkMesh(g, new THREE.BoxGeometry(29, 4.4, 7), rock, 0, 15.1, 0, 0, 0, 0);
                landmarkMesh(g, new THREE.PlaneGeometry(21, 12), opening, 0, 6.4, -3, 0, 0, 0);
                landmarkMesh(g, new THREE.BoxGeometry(1.1, .55, 15), landmarkWood, -2.8, .3, -8, 0, 0, 0);
                landmarkMesh(g, new THREE.BoxGeometry(1.1, .55, 15), landmarkWood, 2.8, .3, -8, 0, 0, 0);
                landmarkMesh(g, new THREE.BoxGeometry(7, .7, 1.1), landmarkWood, 0, .65, -8, 0, 0, 0);
                // Ore piles / ice crystals make the landmark legible at speed.
                if (icy) {
                    for (let i = 0; i < 5; i++)
                        landmarkMesh(g, new THREE.ConeGeometry(2.3, 8 + rnd() * 7, 5), landmarkIce, -19 + i * 9, 4, -8 - rnd() * 6, 0, rnd() * Math.PI, 0);
                }
                else {
                    for (let i = 0; i < 4; i++)
                        landmarkMesh(g, new THREE.DodecahedronGeometry(2.4, 0), landmarkSand, -18 + i * 12, 1.4, -9 - rnd() * 4, rnd(), rnd(), rnd());
                }
            }
            function addDesertWell(distance, side) {
                const g = landmarkGroup(distance, side, 82, false, 9);
                if (!g)
                    return;
                landmarkMesh(g, new THREE.CylinderGeometry(4.1, 4.4, 2.4, 14, 1, true), landmarkStone, 0, 1.2, 0);
                landmarkMesh(g, new THREE.TorusGeometry(4.1, .35, 8, 20), landmarkSand, 0, 2.35, 0, Math.PI / 2, 0, 0);
                landmarkMesh(g, new THREE.CylinderGeometry(2.65, 2.65, .18, 20), landmarkWater, 0, 1.35, 0);
                for (const x of [-3.1, 3.1])
                    landmarkMesh(g, new THREE.BoxGeometry(.42, 5.8, .42), landmarkWood, x, 4.5, 0);
                landmarkMesh(g, new THREE.BoxGeometry(7.2, .5, .55), landmarkWood, 0, 7.3, 0);
                landmarkMesh(g, new THREE.BoxGeometry(1.1, 1.4, 1.1), landmarkWood, 0, 4.9, 0);
            }
            function addOasis(distance, side) {
                const g = landmarkGroup(distance, side, 142, false, 34);
                if (!g)
                    return;
                landmarkMesh(g, new THREE.TorusGeometry(25, .95, 8, 40), landmarkSand, 0, .12, 0, Math.PI / 2, 0, 0);
                landmarkMesh(g, new THREE.CircleGeometry(23, 32), landmarkWater, 0, .18, 0, -Math.PI / 2, 0, 0);
                for (const [x, z, lean] of [[-29, -8, -.18], [24, -12, .14], [4, 28, -.08]]) {
                    landmarkMesh(g, new THREE.CylinderGeometry(.65, .95, 10, 7), landmarkWood, x, 5, z, 0, 0, lean);
                    const crown = new THREE.Group();
                    crown.position.set(x, 10, z);
                    g.add(crown);
                    for (let k = 0; k < 6; k++) {
                        const leaf = landmarkMesh(crown, new THREE.ConeGeometry(1.1, 9, 5), landmarkPalm, Math.cos(k * Math.PI / 3) * 3, 1.3, Math.sin(k * Math.PI / 3) * 3, 0, 0, Math.PI / 2 - Math.PI / 3);
                        leaf.rotation.z = Math.PI / 2;
                        leaf.rotation.y = k * Math.PI / 3;
                    }
                }
            }
            function addWindmill(distance, side) {
                const g = landmarkGroup(distance, side, 108, false, 48);
                if (!g)
                    return;
                landmarkMesh(g, new THREE.CylinderGeometry(1.2, 2.2, 19, 8), landmarkWood, 0, 9.5, 0);
                landmarkMesh(g, new THREE.SphereGeometry(1.35, 10, 8), landmarkSand, 0, 19, 0);
                const rotor = new THREE.Group();
                rotor.position.set(0, 19, 0);
                g.add(rotor);
                for (let k = 0; k < 4; k++) {
                    const blade = landmarkMesh(rotor, new THREE.BoxGeometry(1.2, 10, .42), landmarkWood, 0, 5.2, 0);
                    blade.rotation.z = k * Math.PI / 2;
                }
                landmarkMesh(g, new THREE.BoxGeometry(18, 10, 13), new THREE.MeshStandardMaterial({ color: 0x8a7658, roughness: 1 }), 24, 5, 0);
                landmarkMesh(g, new THREE.ConeGeometry(13, 7, 4), new THREE.MeshStandardMaterial({ color: 0x5a5045, roughness: 1 }), 24, 13, 0, 0, Math.PI / 4, 0);
                landmarkMesh(g, new THREE.CylinderGeometry(4, 4, 17, 12), new THREE.MeshStandardMaterial({ color: 0xaaa18a, roughness: .82 }), 43, 8.5, -9);
            }
            function addTunnelSegment(centerDistance, length = 92, icy = false) {
                const along = 28, across = 24, radius = ROAD_WIDTH / 2 + 6, roofPositions = [], roofIndices = [];
                for (let i = 0; i <= along; i++) {
                    const d = centerDistance - length / 2 + length * i / along, f = trackFrameAt(d);
                    for (let j = 0; j <= across; j++) {
                        const u = -1 + 2 * j / across, x = radius * u, y = 4.1 + 9.6 * Math.sqrt(Math.max(0, 1 - u * u));
                        const p = f.p.clone().addScaledVector(f.right, x);
                        p.y = f.p.y + y;
                        roofPositions.push(p.x, p.y, p.z);
                        if (i < along && j < across) {
                            const a = i * (across + 1) + j, b = a + across + 1;
                            roofIndices.push(a, b, a + 1, b, b + 1, a + 1);
                        }
                    }
                }
                const roofGeo = new THREE.BufferGeometry();
                roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPositions, 3));
                roofGeo.setIndex(roofIndices);
                roofGeo.computeVertexNormals();
                const roofMat = new THREE.MeshStandardMaterial({ color: icy ? 0x426477 : 0x34312f, roughness: .98, metalness: .02, side: THREE.DoubleSide, emissive: icy ? 0x143c4b : 0x080707, emissiveIntensity: .16 });
                const roof = new THREE.Mesh(roofGeo, roofMat);
                roof.castShadow = false;
                roof.receiveShadow = false;
                trackSceneryLayer.add(roof);
                // Short side walls close the cave silhouette without entering the vehicle envelope.
                for (const side of [-1, 1]) {
                    const wallPos = [], wallIdx = [];
                    for (let i = 0; i <= along; i++) {
                        const d = centerDistance - length / 2 + length * i / along, f = trackFrameAt(d);
                        for (let j = 0; j <= 4; j++) {
                            const p = f.p.clone().addScaledVector(f.right, side * radius);
                            p.y = f.p.y + j * 1.025;
                            wallPos.push(p.x, p.y, p.z);
                            if (i < along && j < 4) {
                                const a = i * 5 + j, b = a + 5;
                                wallIdx.push(a, a + 1, b, b, a + 1, b + 1);
                            }
                        }
                    }
                    const wg = new THREE.BufferGeometry();
                    wg.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
                    wg.setIndex(wallIdx);
                    wg.computeVertexNormals();
                    const wm = new THREE.MeshStandardMaterial({ color: icy ? 0x587f91 : 0x4a433e, roughness: 1, side: THREE.DoubleSide });
                    const wall = new THREE.Mesh(wg, wm);
                    wall.castShadow = false;
                    wall.receiveShadow = false;
                    trackSceneryLayer.add(wall);
                }
                const archMat = new THREE.MeshStandardMaterial({ color: icy ? 0x9ad9ec : 0x776d63, roughness: .9, metalness: .03 });
                for (const d of [centerDistance - length / 2, centerDistance + length / 2]) {
                    const f = trackFrameAt(d), points = [];
                    for (let j = 0; j <= 28; j++) {
                        const a = Math.PI * j / 28, x = -radius * Math.cos(a), y = 4.1 + 9.6 * Math.sin(a), p = f.p.clone().addScaledVector(f.right, x);
                        p.y = f.p.y + y;
                        points.push(p);
                    }
                    const archCurve = new THREE.CatmullRomCurve3(points);
                    const arch = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 48, .82, 8, false), archMat);
                    arch.castShadow = false;
                    arch.receiveShadow = false;
                    trackSceneryLayer.add(arch);
                }
                const lampMat = new THREE.MeshStandardMaterial({ color: icy ? 0x9ceeff : 0xffc987, emissive: icy ? 0x4bc7e9 : 0xff8b3d, emissiveIntensity: 1.25 });
                for (let i = 1; i < 7; i++) {
                    const f = trackFrameAt(centerDistance - length / 2 + length * i / 7);
                    for (const side of [-1, 1]) {
                        const lamp = new THREE.Mesh(new THREE.BoxGeometry(.65, .28, 1.3), lampMat);
                        lamp.position.copy(f.p).addScaledVector(f.right, side * (ROAD_WIDTH / 2 + 1.9));
                        lamp.position.y = f.p.y + 5.2;
                        lamp.rotation.y = trackYawAt(centerDistance - length / 2 + length * i / 7);
                        trackSceneryLayer.add(lamp);
                    }
                }
            }
            if (['desert', 'desertnight'].includes(selectedTrack.theme)) {
                addDesertWell(trackLength * .22, -1);
                addOasis(trackLength * .7, 1);
                addMineEntrance(trackLength * .48, -1, 132, false);
            }
            if (['snow', 'glacier', 'highland', 'forest', 'cliffs'].includes(selectedTrack.theme)) {
                addTunnelSegment(trackLength * .56, selectedTrack.theme === 'glacier' ? 118 : 92, selectedTrack.theme === 'snow' || selectedTrack.theme === 'glacier');
                if (['highland', 'forest', 'cliffs'].includes(selectedTrack.theme))
                    addMineEntrance(trackLength * .34, 1, 138, false);
                if (selectedTrack.theme === 'snow' || selectedTrack.theme === 'glacier') {
                    const lodge = landmarkGroup(trackLength * .78, -1, 112, false, 20);
                    if (lodge) {
                        landmarkMesh(lodge, new THREE.BoxGeometry(22, 11, 17), new THREE.MeshStandardMaterial({ color: 0x536d7d, roughness: .94 }), 0, 5.5, 0);
                        landmarkMesh(lodge, new THREE.ConeGeometry(16, 9, 4), landmarkIce, 0, 15, 0, 0, Math.PI / 4, 0);
                    }
                    for (let i = 0; i < 8; i++) {
                        const d = trackLength * (.18 + i * .075), side = i % 2 ? -1 : 1, g = landmarkGroup(d, side, 82 + rnd() * 22, false, 8);
                        if (g)
                            landmarkMesh(g, new THREE.ConeGeometry(3 + rnd() * 2, 14 + rnd() * 11, 5), landmarkIce, 0, 7, 0, 0, rnd() * Math.PI, 0);
                    }
                }
            }
            if (selectedTrack.theme === 'countryside') {
                addWindmill(trackLength * .24, -1);
                addWindmill(trackLength * .68, 1);
                const tower = landmarkGroup(trackLength * .48, 1, 118, false, 9);
                if (tower) {
                    landmarkMesh(tower, new THREE.CylinderGeometry(1.2, 1.5, 15, 10), landmarkWood, 0, 7.5, 0);
                    landmarkMesh(tower, new THREE.CylinderGeometry(5, 5, 1.5, 12), landmarkSand, 0, 15.2, 0);
                    landmarkMesh(tower, new THREE.ConeGeometry(5, 3.5, 10), landmarkWood, 0, 17.5, 0);
                }
            }
            // Water coves and shoreline patches for coastal/harbor/resort routes.
            if (['coast', 'port', 'cliffs', 'resort'].includes(selectedTrack.theme)) {
                water.hasCurrent.value = true;
                water.current.value.forEach((patch, i) => {
                    const f = trackFrameAt((i + .25) * trackLength / SHORE_PATCH_COUNT), side = i % 2 === 0 ? -1 : 1;
                    const pos = f.p.clone().addScaledVector(f.right, side * (1150 + rnd() * 650)), radius = 550 + rnd() * 550;
                    patch.set(pos.x, pos.z, 1 / (radius * 1.35), 1 / (radius * .85));
                });
            }
            // Roadside lights and reflective markers; density follows the route's character.
            const lightN = selectedTrack.type === 'speed' ? 145 : 205;
            const poleGeo = new THREE.CylinderGeometry(.12, .2, 7, 7), headGeo = new THREE.BoxGeometry(1.5, .18, .58), poleMat = new THREE.MeshStandardMaterial({ color: theme.rail, metalness: .75, roughness: .36 }), lightMat = new THREE.MeshStandardMaterial({ color: theme.edgeA, emissive: theme.edgeA, emissiveIntensity: 2.0, roughness: .28 });
            const poles = new THREE.InstancedMesh(poleGeo, poleMat, lightN), heads = new THREE.InstancedMesh(headGeo, lightMat, lightN);
            for (let i = 0; i < lightN; i++) {
                const f = trackFrameAt(i * trackLength / lightN), side = i % 2 === 0 ? -1 : 1, pos = f.p.clone().addScaledVector(f.right, side * (ROAD_WIDTH / 2 + 5.5));
                dummy.position.set(pos.x, f.p.y + 3.5, pos.z);
                dummy.rotation.set(0, Math.atan2(-f.tangent.x, -f.tangent.z), 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                poles.setMatrixAt(i, dummy.matrix);
                dummy.position.set(pos.x + side * .55, f.p.y + 7, pos.z);
                dummy.updateMatrix();
                heads.setMatrixAt(i, dummy.matrix);
            }
            poles.instanceMatrix.needsUpdate = true;
            heads.instanceMatrix.needsUpdate = true;
            trackSceneryLayer.add(poles, heads);
            // A handful of biome-specific route markers make corners easier to read.
            const markerCount = selectedTrack.type === 'drift' ? 34 : 22, markerGeo = new THREE.BoxGeometry(.28, 3.2, .28), markerMat = new THREE.MeshStandardMaterial({ color: theme.edgeB, emissive: theme.edgeB, emissiveIntensity: 1.1 });
            const markers = new THREE.InstancedMesh(markerGeo, markerMat, markerCount);
            for (let i = 0; i < markerCount; i++) {
                const f = trackFrameAt((i + .4) * trackLength / markerCount), side = i % 2 === 0 ? -1 : 1, pos = f.p.clone().addScaledVector(f.right, side * (ROAD_WIDTH / 2 + 2.8));
                dummy.position.set(pos.x, f.p.y + 1.6, pos.z);
                dummy.rotation.set(0, Math.atan2(-f.tangent.x, -f.tangent.z), 0);
                dummy.updateMatrix();
                markers.setMatrixAt(i, dummy.matrix);
            }
            markers.instanceMatrix.needsUpdate = true;
            trackSceneryLayer.add(markers);
            return occupied;
        }
        // The expanded world is rebuilt for each actual route, including GP seams.
        trackEnvironment = buildTrackScenery(THREE, { themeId: selectedTrack.theme, theme, length: trackLength, roadWidth: ROAD_WIDTH,
            groundY: trackGroundY, centerline: roadSafetySamples, frameAt: trackFrameAt, reserveLegacy: addLegacyScenery });
        trackWorld.add(trackEnvironment.root);
        if (blendFrom) {
            fadeInTrackScenery(8.2);
            setSceneryFade(trackEnvironment.root, 1, 2.1);
        }
    }
    buildTrackWorld(selectedTrackIndex);
    function trackMiniPath(trackIndex) {
        const pts = [];
        for (let i = 0; i <= 90; i++)
            pts.push(trackCurve.getPointAt(i / 90));
        const minX = Math.min(...pts.map(p => p.x)), maxX = Math.max(...pts.map(p => p.x)), minZ = Math.min(...pts.map(p => p.z)), maxZ = Math.max(...pts.map(p => p.z));
        const scale = Math.min(270 / (maxX - minX), 92 / (maxZ - minZ));
        const ox = (320 - (maxX - minX) * scale) / 2, oy = (130 - (maxZ - minZ) * scale) / 2;
        return pts.map((p, i) => `${i ? 'L' : 'M'}${(ox + (p.x - minX) * scale + 25).toFixed(1)},${(oy + (p.z - minZ) * scale + 15).toFixed(1)}`).join(' ') + ' Z';
    }
    // ---------- 2.2.2 localized content helpers ----------
    function trackText(index, field) { return t(`track.${index}.${field}`, undefined, TRACKS[index]?.[field] ?? ''); }
    function trackDisplayName(index) { const track = TRACKS[index]; return getLanguage() === 'ko' ? track.kr : track.name; }
    function trackTypeTag(type) { return t(type === 'drift' ? 'tag.drift' : type === 'speed' ? 'tag.speed' : 'tag.balanced'); }
    function profileLabel(id) { return t(`profile.${id}.label`, undefined, CAR_PROFILES[id]?.label ?? ''); }
    function profileDescription(id) { return t(`profile.${id}.description`, undefined, CAR_PROFILES[id]?.description ?? ''); }
    function carDescription(style) { return t(`car.${style.id}.desc`, undefined, style.desc); }
    function abilityLabel(style) { const ability = style.specialAbility; return ability ? t(`ability.${ability.id}.label`, undefined, ability.label) : ''; }
    function abilityDescription(style) { const ability = style.specialAbility; return ability ? t(`ability.${ability.id}.description`, undefined, ability.description) : ''; }
    function difficultyLabel(value) { return t(`diff.${value}`, undefined, String(value).toUpperCase()); }
    function trackBestTime(index) { try {
        return Number(localStorage.getItem(trackBestKey(index)) || (index === 0 ? localStorage.getItem('ur_neon_best') : '0') || 0);
    }
    catch {
        return 0;
    } }
    function updateTrackUI() {
        const track = selectedTrack;
        const no = String(selectedTrackIndex + 1).padStart(2, '0');
        const noEl = document.querySelector('.top-right .track-no'), nameEl = document.querySelector('.top-right .track-name'), typeEl = document.querySelector('.top-right .track-type');
        if (noEl)
            noEl.textContent = `TRACK ${no} / 20`;
        if (nameEl)
            nameEl.textContent = track.name;
        if (typeEl)
            typeEl.textContent = `${trackText(selectedTrackIndex, 'environment').toUpperCase()} · ${track.type.toUpperCase()}`;
        if ($opt('trackMapCaption'))
            $opt('trackMapCaption').textContent = `${track.name} · CIRCUIT`;
        renderTrackDetail();
        updateMenuMeta();
    }
    function renderTrackDetail() {
        if (!$opt('taTrackName'))
            return;
        const index = selectedTrackIndex, track = selectedTrack, color = hexColor(TRACK_THEMES[track.theme].edgeA);
        const path = trackMiniPath(index);
        for (const id of ['taTrackPath', 'taTrackGlow']) {
            const el = $opt(id);
            if (el) {
                el.setAttribute('d', path);
                el.setAttribute('stroke', color);
            }
        }
        $opt('taTrackNo').textContent = t('ta.trackNo', { no: `${String(index + 1).padStart(2, '0')} / ${TRACKS.length}` });
        $opt('taTrackName').textContent = track.name;
        $opt('taTrackSub').textContent = `${getLanguage() === 'ko' ? `${track.kr} · ` : ''}${trackText(index, 'environment')} · ${trackText(index, 'typeLabel')}`;
        $opt('taTrackDesc').textContent = trackText(index, 'desc');
        const best = trackBestTime(index);
        const runs = safeReadJSON(RACE_HISTORY_KEY, []).filter(entry => entry && entry.mode !== 'grandprix' && Number(entry.trackIndex) === index);
        const last = runs[0];
        const cells = [
            [t('ta.personalBest'), best > 0 ? fmtTime(best) : t('ta.noRecord')],
            [t('ta.runs'), String(runs.length)],
            [t('ta.lastRun'), last ? `${fmtTime(Number(last.time) || 0)} · ${escapeHTML(last.car || '')}` : '—'],
            [t('ta.targetTime'), `~ ${track.minutes}`],
            [t('ta.environment'), escapeHTML(trackText(index, 'environment'))],
            [t('ta.layout'), escapeHTML(trackTypeTag(track.type))]
        ];
        $opt('taTrackStats').innerHTML = cells.map(([label, value]) => `<div class="detail-cell"><span>${label}</span><b>${value}</b></div>`).join('');
    }
    function trackCardSvg(index) {
        const colors = TRACK_THEMES[TRACKS[index].theme], main = '#' + colors.edgeA.toString(16).padStart(6, '0');
        const controls = generateTrackControls(TRACKS[index], index);
        const curve = new THREE.CatmullRomCurve3(controls, true, 'catmullrom', .42);
        curve.arcLengthDivisions = 1200;
        curve.updateArcLengths();
        const pts = [];
        for (let i = 0; i <= 48; i++)
            pts.push(curve.getPointAt(i / 48));
        const minX = Math.min(...pts.map(p => p.x)), maxX = Math.max(...pts.map(p => p.x)), minZ = Math.min(...pts.map(p => p.z)), maxZ = Math.max(...pts.map(p => p.z));
        const scale = Math.min(84 / (maxX - minX), 40 / (maxZ - minZ));
        const ox = (100 - (maxX - minX) * scale) / 2, oy = (54 - (maxZ - minZ) * scale) / 2;
        const path = pts.map((p, i) => `${i ? 'L' : 'M'}${(ox + (p.x - minX) * scale + 1).toFixed(1)},${(oy + (p.z - minZ) * scale + 7).toFixed(1)}`).join(' ') + ' Z';
        return `<svg viewBox="0 0 100 54" fill="none"><path d="${path}" stroke="${main}" stroke-width="8" opacity=".16"/><path d="${path}" stroke="${main}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 2"/><circle cx="50" cy="7" r="2.3" fill="#fff"/></svg>`;
    }
    let trackFilter = 'all';
    function renderTrackSelection() {
        const grid = $opt('trackGrid');
        if (!grid)
            return;
        const list = TRACKS.map((track, i) => ({ track, i })).filter(({ track }) => trackFilter === 'all' || track.type === trackFilter);
        grid.innerHTML = list.map(({ track, i }) => { const color = hexColor(TRACK_THEMES[track.theme].edgeA); const best = trackBestTime(i); return `<button type="button" class="track-card ${i === selectedTrackIndex ? 'selected' : ''}" data-track-index="${i}" aria-pressed="${i === selectedTrackIndex}" style="--track-accent:${color}"><div class="track-card-top"><span class="track-card-no">${t('ta.trackNo', { no: String(i + 1).padStart(2, '0') })}</span><span>${escapeHTML(trackTypeTag(track.type))}</span></div><div class="track-card-art">${trackCardSvg(i)}</div><div class="track-card-name">${escapeHTML(track.name)}</div><div class="track-card-kr">${getLanguage() === 'ko' ? `${escapeHTML(track.kr)} · ` : ''}${escapeHTML(trackText(i, 'environment'))}</div><div class="track-card-bottom"><span class="track-tag">${escapeHTML(trackText(i, 'typeLabel'))}</span><span class="track-lap">${t('ta.course', { minutes: track.minutes })}</span></div><div class="track-card-best"><span>${t('ta.personalBest')}</span><b>${best > 0 ? fmtTime(best) : '--:--.---'}</b></div></button>`; }).join('');
        grid.querySelectorAll('[data-track-index]').forEach(button => button.addEventListener('click', () => selectTrack(Number(button.dataset.trackIndex))));
        document.querySelectorAll('[data-track-filter]').forEach(button => { const active = button.dataset.trackFilter === trackFilter; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); });
    }
    function renderGrandPrixRoute() {
        const list = $opt('gpRouteList');
        if (!list)
            return;
        list.innerHTML = gpRoute.map((index, stage) => { const track = TRACKS[index]; return `<div class="gp-route-item"><span class="gp-route-num">${String(stage + 1).padStart(2, '0')}</span><div class="gp-route-text"><div class="gp-route-name">${escapeHTML(track.name)}</div><div class="gp-route-env">${escapeHTML(trackText(index, 'environment'))} · ${escapeHTML(trackText(index, 'typeLabel'))}</div></div></div>`; }).join('');
        if ($opt('gpRouteSummary'))
            $opt('gpRouteSummary').textContent = t('gp.routeSummary', { count: gpRoute.length });
        renderGpRewards();
    }
    function generateGrandPrixRoute(count = 5) {
        count = clamp(Math.round(Number(count) || 5), 2, Math.min(20, TRACKS.length));
        gpRoute = pickUniqueTrackIndices(TRACKS.length, count);
        renderGrandPrixRoute();
        return gpRoute;
    }
    function updateGrandPrixHud() {
        const current = gpRoute[gpStageIndex];
        if (current === undefined)
            return;
        const track = TRACKS[current];
        const no = document.querySelector('.top-right .track-no'), name = document.querySelector('.top-right .track-name'), type = document.querySelector('.top-right .track-type');
        if (no)
            no.textContent = `GRAND PRIX ${String(gpStageIndex + 1).padStart(2, '0')} / ${String(gpRoute.length).padStart(2, '0')}`;
        if (name)
            name.textContent = track.name;
        if (type)
            type.textContent = `${trackText(current, 'environment').toUpperCase()} · OPEN-ROAD TOUR`;
        if ($('trackMapCaption'))
            $('trackMapCaption').textContent = `${track.name} · STAGE ${gpStageIndex + 1}/${gpRoute.length}`;
        if ($('lapCounterLabel'))
            $('lapCounterLabel').textContent = 'TRACK';
        if ($('lapCounter'))
            $('lapCounter').textContent = `${gpStageIndex + 1} / ${gpRoute.length}`;
        if ($('progressLabel'))
            $('progressLabel').textContent = t('hud.courseProgress');
    }
    function transitionGrandPrixStage(completedProgress) {
        if (gameMode !== 'grandprix' || gpStageIndex >= gpRoute.length - 1)
            return false;
        const previousCurve = trackCurve, oldLength = trackLength, oldRaceStart = raceStartDistance;
        // Anchor the route handoff to the player's exact world position. AI may be ahead
        // or behind, but their local progress is preserved on the same continuous road.
        const sourceDistance = distanceAlong;
        const passedGate = raceFlow.gate ? { distance: raceFlow.gate.distance - sourceDistance, label: raceFlow.gate.label, stageText: raceFlow.gate.stageText, accent: raceFlow.gate.accent } : null;
        const sourceT = ((sourceDistance % oldLength) + oldLength) % oldLength / oldLength;
        const oldFrame = { p: previousCurve.getPointAt(sourceT), tangent: previousCurve.getTangentAt(sourceT).normalize() };
        const playerOldRoadYaw = trackYawAt(distanceAlong), playerHeadingError = wrapAngle(vehicleYaw - playerOldRoadYaw), anchorYaw = Math.atan2(-oldFrame.tangent.x, -oldFrame.tangent.z);
        const fromSky = scene.background.clone(), fromFog = scene.fog.color.clone(), fromFogDensity = scene.fog.density;
        const fromGround = groundMaterial?.color.clone() || new THREE.Color(0x202630), fromCity = cityGlow.color.clone(), fromPink = pinkGlow.color.clone();
        const nextIndex = gpRoute[gpStageIndex + 1];
        // Place the next biome at the player handoff point and align its tangent.
        const nextTrack = TRACKS[nextIndex], rounded = usesRoundedRoad(selectedTrack) || usesRoundedRoad(nextTrack);
        const rawCurve = createTrackCurve(generateTrackControls(nextTrack, nextIndex), usesRoundedRoad(nextTrack));
        const rawYaw = Math.atan2(-rawCurve.getTangentAt(0).x, -rawCurve.getTangentAt(0).z), rotation = wrapAngle(anchorYaw - rawYaw);
        const rotatedStart = rawCurve.getPointAt(0).clone().applyAxisAngle(WORLD_UP, rotation), offset = oldFrame.p.clone().sub(rotatedStart), placement = { rotation, offset };
        const racerDistances = [distanceAlong, ...aiCars.filter(r => !r.finished).map(r => r.distance)];
        const maxTrailingGap = Math.max(360, ...racerDistances.map(d => sourceDistance - d));
        const maxLeadingGap = Math.max(420, ...racerDistances.map(d => d - sourceDistance));
        const tailHold = clamp(maxTrailingGap + 520, 900, 1880), headHold = clamp(maxLeadingGap + 520, 900, 1880);
        // Rebase every racer against the same handoff point. This keeps exact world
        // positions and preserves their cumulative race progress and starting offsets.
        for (const rival of aiCars) {
            if (rival.finished)
                continue;
            const previousStart = rival.startDistance;
            rival.distance -= sourceDistance;
            rival.previousDistance = rival.distance;
            rival.previousLaneOffset = rival.laneOffset;
            rival.startDistance = previousStart + completedProgress - sourceDistance;
            rival.progress = rival.distance - rival.startDistance;
            rival.waitingForStage = false;
            rival.waitingSpeed = 0;
            rival.root.visible = true;
        }
        distanceAlong -= sourceDistance;
        playerPreviousDistance = distanceAlong;
        playerPreviousLaneOffset = laneOffset;
        raceStartDistance = oldRaceStart + completedProgress - sourceDistance;
        gpCompletedDistance += completedProgress;
        gpStageIndex++;
        buildTrackWorld(nextIndex, placement, previousCurve, { sourceDistance, tailHold, headHold, rounded });
        gpTotalRaceDistance = grandPrixExpectedTotal();
        raceFlow.seams.push(gpCompletedDistance);
        placeRaceGates(passedGate);
        vehicleYaw = wrapAngle(trackYawAt(distanceAlong) + playerHeadingError);
        barrierHitCooldown = 0;
        const toSky = scene.background.clone(), toFog = scene.fog.color.clone(), toFogDensity = scene.fog.density, toGround = groundMaterial.color.clone(), toCity = cityGlow.color.clone(), toPink = pinkGlow.color.clone();
        stageVisualBlend = { elapsed: 0, duration: 10.5, fromSky, fromFog, fromFogDensity, fromGround, fromCity, fromPink, toSky, toFog, toFogDensity, toGround, toCity, toPink };
        scene.background.copy(fromSky);
        scene.fog.color.copy(fromFog);
        scene.fog.density = fromFogDensity;
        groundMaterial.color.copy(fromGround);
        cityGlow.color.copy(fromCity);
        pinkGlow.color.copy(fromPink);
        bestTime = Number(localStorage.getItem(trackBestKey()) || 0);
        updateBestUI();
        updateTrackUI();
        for (const rival of aiCars)
            if (!rival.finished)
                setAICarPose(rival, 0);
        updateGrandPrixHud();
        drawMap();
        return true;
    }
    function maybeAdvanceGrandPrix() {
        if (gameMode !== 'grandprix' || gameState !== 'racing' || playerFinished)
            return;
        const playerProgress = Math.max(0, distanceAlong - raceStartDistance);
        if (gpStageIndex >= gpRoute.length - 1) {
            // 2.2.5: the final track has one shared finish line (player and AI use the same
            // world distance). Crossing it hands the car to the parc-fermé controller; no stop.
            updateFinalStageStructures(playerProgress);
            const line = finishLineDistance();
            if (distanceAlong < line)
                return;
            queueFinishCrossing(null, (distanceAlong - line) / Math.max(speed, 1));
            playerCrossedFinish();
            return;
        }
        const trigger = grandPrixStageTriggerDistance();
        if (trackNoticePhase(playerProgress, trigger, false) === 'ahead' && raceFlow.aheadNoticeStage !== gpStageIndex) {
            raceFlow.aheadNoticeStage = gpStageIndex;
            showTrackNotice(t('gp.notice.ahead'), t('gp.notice.next', { name: trackDisplayName(gpRoute[gpStageIndex + 1]) }), TRACK_NOTICE_AHEAD_S, 'ahead');
        }
        if (playerProgress < trigger)
            return;
        const split = Math.max(0, elapsed - lapStartedAt);
        completedLapTimes.push(split);
        lapStartedAt = elapsed;
        lastCompletedLap++;
        if (transitionGrandPrixStage(playerProgress) && raceFlow.changedNoticeStage !== gpStageIndex) {
            // Same physics step as the world swap: the notice names the track that was just loaded.
            raceFlow.changedNoticeStage = gpStageIndex;
            showTrackNotice(t('gp.notice.checkpoint', { n: gpStageIndex, total: gpRoute.length - 1 }), t('gp.notice.changed', { name: trackDisplayName(gpRoute[gpStageIndex]) }), TRACK_NOTICE_CHANGED_S, 'changed');
        }
    }
    // ---------------------------------------------------------------------------
    // 2.2.5 race flow: checkpoint gates, track notices, shared finish line, parc fermé,
    // skip / final classification. Pure rules live in systems/RaceFlow.ts.
    const FINAL_STRUCTURE_BUILD_M = 700, PARC_FOLLOW_MARGIN_M = 1.0, PARC_CORRIDOR_MARGIN_M = 1.5, PARC_LATERAL_MARGIN_M = .35, PARC_STALL_LIMIT_S = 3, PARC_PRESENTATION_LIMIT_S = 120, PARC_FREE_BRAKE = 14, PARC_SOFT_BRAKE = 9.5, PARC_EMERGENCY_BRAKE = 30, PARC_LAT_ACCEL = 6;
    let raceGateGroup = null;
    function createRaceFlowState() { return { aheadNoticeStage: -1, changedNoticeStage: -1, noticeTimer: 0, noticeKind: '', noticeLog: [], gate: null, seamGate: null, finishBuilt: false, finishLine: NaN, seams: [], pending: [], finishCount: 0, parc: [], parcById: new Map(), parcActive: false, allParked: false, classification: null, finalized: false, finalizedBy: '', finalizedAt: NaN, finalizeCalls: 0, resultsShown: false, parcStall: 0, skipVisible: false, skipPresses: 0, ignoredSkipPresses: 0, playerYawOffset: 0, cameraBlend: 0, minClearance: Infinity, maxStep: 0, slotMismatch: 0, uiTimer: 0 }; }
    let raceFlow = createRaceFlowState();
    let podium = null, podiumResolution = null, podiumAudio = null;
    function finishLineDistance() { return raceStartDistance + trackLength; }
    function playerCourseDistance() { return gpCompletedDistance + distanceAlong - raceStartDistance; }
    function rivalCourseDistance(rival) { return gpCompletedDistance + rival.distance - raceStartDistance; }
    function seamsPassed(course) { let n = 0; for (const seam of raceFlow.seams)
        if (course >= seam - 1e-6)
            n++; return n; }
    function gateSpec(accent) { return { roadWidth: ROAD_WIDTH, groundY: Number.isFinite(trackWorld.userData.groundY) ? trackWorld.userData.groundY : -5, accent: accent ?? trackWorld.userData.accent ?? 0x38d8ff }; }
    function clearRaceGates() {
        if (raceGateGroup) {
            raceGateGroup.parent?.remove(raceGateGroup);
            disposeTrackGroup(raceGateGroup);
            raceGateGroup = null;
        }
        raceFlow.gate = null;
        raceFlow.seamGate = null;
        raceFlow.finishBuilt = false;
    }
    function placeRaceGates(seam = null) {
        clearRaceGates();
        if (gameMode !== 'grandprix' || !gpRoute.length)
            return;
        raceGateGroup = new THREE.Group();
        raceGateGroup.name = 'gp-race-gates';
        trackWorld.add(raceGateGroup);
        if (seam) {
            // The gate the player just drove through stays at the same world position on the new track.
            const group = buildCheckpointGate(THREE, trackFrameAt(seam.distance), gateSpec(seam.accent), seam.label, seam.stageText);
            raceGateGroup.add(group);
            raceFlow.seamGate = { group, distance: seam.distance };
        }
        if (gpStageIndex < gpRoute.length - 1) {
            const distance = raceStartDistance + grandPrixStageTriggerDistance(), label = TRACKS[gpRoute[gpStageIndex + 1]].name, stageText = `${gpStageIndex + 1} \u25B8 ${gpStageIndex + 2}`, spec = gateSpec();
            const group = buildCheckpointGate(THREE, trackFrameAt(distance), spec, label, stageText);
            raceGateGroup.add(group);
            raceFlow.gate = { group, distance, label, stageText, accent: spec.accent };
        }
        else if (!seam)
            buildFinishStructures();
    }
    function buildFinishStructures() {
        if (raceFlow.finishBuilt || !raceGateGroup)
            return;
        const line = finishLineDistance(), spec = gateSpec();
        raceGateGroup.add(buildFinishArch(THREE, trackFrameAt(line), spec));
        for (const metres of [300, 200, 100])
            raceGateGroup.add(buildDistanceBoard(THREE, trackFrameAt(line - metres), spec, metres));
        raceGateGroup.add(buildParcFerme(THREE, parcLayout(GRID_SIZE).map(slot => ({ position: slot.position, lane: slot.lane, frame: trackFrameAt(line + slot.along) }))));
        raceFlow.finishBuilt = true;
        raceFlow.finishLine = line;
    }
    function updateFinalStageStructures(playerProgress) {
        if (raceFlow.finishBuilt || playerProgress < FINAL_STRUCTURE_BUILD_M)
            return;
        // The seam gate is far behind the camera by now; the parc zone wraps onto the same stretch.
        if (raceFlow.seamGate) {
            raceGateGroup?.remove(raceFlow.seamGate.group);
            disposeTrackGroup(raceFlow.seamGate.group);
            raceFlow.seamGate = null;
        }
        buildFinishStructures();
    }
    function trackNoticeElement() { return $opt('trackNotice'); }
    function showTrackNotice(kicker, title, seconds, kind) {
        const el = trackNoticeElement();
        raceFlow.noticeTimer = seconds;
        raceFlow.noticeKind = kind;
        raceFlow.noticeLog.push({ kind, kicker, title, stage: gpStageIndex, elapsed: Number(elapsed.toFixed(3)) });
        if (!el)
            return;
        el.querySelector('.track-notice-kicker').textContent = kicker;
        el.querySelector('.track-notice-title').textContent = title;
        el.dataset.kind = kind;
        el.classList.add('show');
    }
    function hideTrackNotice() { raceFlow.noticeTimer = 0; raceFlow.noticeKind = ''; trackNoticeElement()?.classList.remove('show'); }
    function updateTrackNotice(dt) { if (raceFlow.noticeTimer > 0) {
        raceFlow.noticeTimer -= dt;
        if (raceFlow.noticeTimer <= 0)
            hideTrackNotice();
    } }
    function queueFinishCrossing(rival, overshootSeconds) { raceFlow.pending.push({ rival, over: clamp(Number.isFinite(overshootSeconds) ? overshootSeconds : 0, 0, PHYSICS_FIXED_DT) }); }
    function commitFinishCrossings() {
        if (!raceFlow.pending.length)
            return;
        // Several cars may cross inside one physics step: order them by the exact crossing instant.
        const batch = raceFlow.pending.splice(0).sort((a, b) => b.over - a.over);
        for (const item of batch) {
            const time = Math.max(0, elapsed - item.over);
            if (item.rival) {
                item.rival.finishTime = time;
                item.rival.finished = true;
            }
            else {
                playerFinishTime = time;
                completedLapTimes.push(Math.max(0, time - lapStartedAt));
            }
            addParcAgent(item.rival, ++raceFlow.finishCount, 'finisher');
        }
    }
    function playerCrossedFinish() {
        playerFinished = true;
        playerFinishWait = 0;
        gpTotalRaceDistance = gpCompletedDistance + trackLength;
        lastCompletedLap++;
        // Driving ends here: drift, nitro and steering input are released without any pose snap.
        const roadYaw = trackYawAt(distanceAlong), bodyYaw = playerBodyYaw(vehicleYaw, driftAngle);
        raceFlow.playerYawOffset = wrapAngle(bodyYaw - roadYaw);
        if (drifting || wasDriftingAudio)
            playSfx('driftOff');
        drifting = false;
        wasDriftingAudio = false;
        wasUsingNitroAudio = false;
        driftTime = 0;
        driftQualityTime = 0;
        driftQualityElapsed = 0;
        playerDriftExitTimer = 0;
        boostTimer = 0;
        steerInput = 0;
        vehicleYawRate = 0;
        playerDriftSlip = 0;
        driftAngle = 0;
        playerSpecialTimer = 0;
        playerCruiseTimer = 0;
        vehicleYaw = wrapAngle(roadYaw + raceFlow.playerYawOffset);
        for (const flame of flames) {
            flame.visible = false;
        }
        if (nitroLight)
            nitroLight.intensity = 0;
        if (underGlow)
            underGlow.intensity = 18;
        $opt('driftBadge')?.classList.remove('active');
        $('speedFx').className = 'speed-fx';
        $opt('driveState') && ($('driveState').textContent = t('hud.finished'));
        showToast(t('hud.parcFerme'));
    }
    function addParcAgent(rival, position, kind) {
        const isPlayer = !rival, id = isPlayer ? 'player' : rival.id;
        if (raceFlow.parcById.has(id))
            return raceFlow.parcById.get(id);
        const slot = parcSlot(position), env = vehicleEnvelope(isPlayer ? selectedCar : rival.style, 0);
        const s = isPlayer ? distanceAlong : rival.distance, lane = isPlayer ? laneOffset : rival.laneOffset, prevLane = isPlayer ? playerPreviousLaneOffset : rival.previousLaneOffset, v = isPlayer ? speed : rival.speed;
        const target = finishLineDistance() + slot.along;
        const cap = kind === 'finisher' ? Math.max(v, 35) : Math.max(30, v, Math.min(130, (target - s) / 8));
        const agent = { id, isPlayer, rival, position, kind, slot, targetS: target, targetLane: slot.lane, s, lane, speed: v, latVel: clamp((lane - prevLane) / PHYSICS_FIXED_DT, -12, 12), yawOffset: isPlayer ? raceFlow.playerYawOffset : (rival.driftAngle || 0), cap, bypass: null, halfLength: env.halfLength, halfWidth: env.halfWidth, laneLimit: roadLaneLimit(isPlayer ? selectedCar : rival.style), parked: false, maxStep: 0 };
        if (rival) {
            rival.drifting = false;
            rival.wasDrifting = false;
            rival.nitroTimer = 0;
            rival.targetLane = slot.lane;
        }
        raceFlow.parc.push(agent);
        raceFlow.parcById.set(id, agent);
        raceFlow.parcActive = true;
        raceFlow.allParked = false;
        return agent;
    }
    function setParcSlot(agent, position) { const slot = parcSlot(position); agent.position = position; agent.slot = slot; agent.targetS = finishLineDistance() + slot.along; agent.targetLane = slot.lane; if (agent.rival)
        agent.rival.targetLane = slot.lane; }
    function updateParcFerme(dt) {
        const agents = raceFlow.parc;
        if (!agents.length || !raceFlow.parcActive)
            return;
        let allParked = true;
        for (const a of agents) {
            if (a.parked)
                continue;
            const s0 = a.s, l0 = a.lane;
            let desired = parcTargetSpeed(a.targetS - a.s, a.cap), brake = PARC_FREE_BRAKE, soft = Infinity;
            // A lower-ranked car can reach its slot before a higher-ranked car arriving from another lane.
            // Keep the higher-ranked car in a passing corridor until its rear clears the occupied slot.
            if (a.bypass && a.s >= a.bypass.until)
                a.bypass = null;
            if (raceFlow.finalized && !a.bypass && a.s < a.targetS - 5) {
                const blocker = agents.find(b => b.parked && b.position > a.position && b.s >= a.s && b.s - a.s < 34 && Math.abs(b.lane - a.targetLane) < .1);
                if (blocker) {
                    const outer = a.targetLane + Math.sign(a.targetLane) * (a.halfWidth + blocker.halfWidth + PARC_LATERAL_MARGIN_M + .6);
                    const lane = clamp(outer, -a.laneLimit, a.laneLimit);
                    a.bypass = { lane, until: blocker.s + a.halfLength + blocker.halfLength + PARC_CORRIDOR_MARGIN_M + 1.2 };
                }
            }
            // Queue rules (no overtaking that could block a slot, no overlap):
            //  - a car that overlaps another laterally right now keeps its full length behind it (hard);
            //  - inside one slot column (odd / even positions) finishing order is kept: never pass a better position;
            //  - a car whose path to its slot lane will cross another car's path drops back gently (soft).
            for (const b of agents) {
                if (b === a || b.s < a.s)
                    continue;
                const overlapNow = Math.abs(a.lane - b.lane) < a.halfWidth + b.halfWidth + PARC_LATERAL_MARGIN_M;
                const sameColumn = (b.position & 1) === (a.position & 1) && b.position < a.position;
                if (overlapNow || sameColumn) {
                    const gap = b.s - a.s - (overlapNow ? a.halfLength + b.halfLength : 0) - PARC_FOLLOW_MARGIN_M, limit = followSpeedLimit(gap, b.speed);
                    if (limit < desired) {
                        desired = limit;
                        const need = gap > .05 ? (a.speed * a.speed - b.speed * b.speed) / (2 * gap) : PARC_EMERGENCY_BRAKE;
                        brake = Math.max(brake, PARC_BRAKE_MAX, Math.min(PARC_EMERGENCY_BRAKE, need));
                    }
                    continue;
                }
                if (b.parked)
                    continue;
                const steeringLane = a.bypass?.lane ?? a.targetLane;
                const aLo = Math.min(a.lane, steeringLane) - a.halfWidth, aHi = Math.max(a.lane, steeringLane) + a.halfWidth;
                const bLo = Math.min(b.lane, b.targetLane) - b.halfWidth, bHi = Math.max(b.lane, b.targetLane) + b.halfWidth;
                if (aLo < bHi + .5 && bLo < aHi + .5)
                    soft = Math.min(soft, followSpeedLimit(b.s - a.s - (a.halfLength + b.halfLength) - PARC_FOLLOW_MARGIN_M, b.speed));
            }
            a.speed = approachSpeed(a.speed, desired, dt, PARC_ACCEL, brake);
            if (soft < a.speed)
                a.speed = Math.max(soft, a.speed - PARC_SOFT_BRAKE * dt);
            a.s = Math.min(a.targetS, a.s + a.speed * dt);
            if (a.s >= a.targetS)
                a.speed = 0;
            const latError = (a.bypass?.lane ?? a.targetLane) - a.lane, latMax = Math.min(4.2, .14 * a.speed + 1.2);
            let desiredLat = clamp(latError * 1.2, -latMax, latMax);
            {
                // Look ahead by the lateral stopping distance of both cars, so a blocked move never drifts into a neighbour.
                const nv = approachValue(a.latVel, desiredLat, PARC_LAT_ACCEL * dt), next = a.lane + nv * dt + nv * Math.abs(nv) / (2 * PARC_LAT_ACCEL);
                for (const b of agents) {
                    if (b === a || Math.abs(b.s - a.s) >= a.halfLength + b.halfLength + PARC_CORRIDOR_MARGIN_M)
                        continue;
                    const bNext = b.lane + b.latVel * Math.abs(b.latVel) / (2 * PARC_LAT_ACCEL);
                    const need = a.halfWidth + b.halfWidth + PARC_LATERAL_MARGIN_M, now = Math.abs(b.lane - a.lane), after = Math.min(Math.abs(b.lane - next), Math.abs(bNext - next));
                    if (after < need && after < now) {
                        desiredLat = 0;
                        break;
                    }
                }
            }
            a.latVel = approachValue(a.latVel, desiredLat, PARC_LAT_ACCEL * dt);
            a.lane = clamp(a.lane + a.latVel * dt, -a.laneLimit, a.laneLimit);
            const heading = Math.atan2(-a.latVel, Math.max(a.speed, 3));
            a.yawOffset = approachAngle(a.yawOffset, lerp(a.yawOffset, heading, 1 - Math.exp(-dt / .35)), .9, dt);
            a.maxStep = Math.max(a.maxStep, Math.hypot(a.s - s0, a.lane - l0));
            raceFlow.maxStep = Math.max(raceFlow.maxStep, a.maxStep);
            if (a.targetS - a.s < .02 && Math.abs(a.targetLane - a.lane) < .03 && Math.abs(a.yawOffset) < .01 && a.speed < .05) {
                a.parked = true;
                a.s = a.targetS;
                a.lane = a.targetLane;
                a.speed = 0;
                a.latVel = 0;
                a.yawOffset = 0;
            }
            else
                allParked = false;
            applyParcPose(a, dt);
        }
        // QA metric: smallest separation seen between any two parc cars (positive = never overlapped).
        for (let i = 0; i < agents.length; i++)
            for (let j = i + 1; j < agents.length; j++) {
                const a = agents[i], b = agents[j];
                const sep = Math.max(Math.abs(a.s - b.s) - (a.halfLength + b.halfLength), Math.abs(a.lane - b.lane) - (a.halfWidth + b.halfWidth));
                if (sep < raceFlow.minClearance) {
                    raceFlow.minClearance = sep;
                    raceFlow.minPair = `${a.id}@${a.s.toFixed(1)},${a.lane.toFixed(2)}|${b.id}@${b.s.toFixed(1)},${b.lane.toFixed(2)}|t=${elapsed.toFixed(2)}`;
                }
            }
        const everyone = raceFlow.parc.length === GRID_SIZE;
        raceFlow.allParked = allParked && everyone;
        if (raceFlow.allParked)
            raceFlow.parcActive = false;
    }
    function applyParcPose(a, dt) {
        const f = trackFrameAt(a.s), roadYaw = Math.atan2(-f.tangent.x, -f.tangent.z);
        if (a.isPlayer) {
            distanceAlong = a.s;
            laneOffset = a.lane;
            speed = a.speed;
            playerPreviousDistance = a.s;
            playerPreviousLaneOffset = a.lane;
            vehicleYaw = wrapAngle(roadYaw + a.yawOffset);
            const pos = f.p.clone().addScaledVector(f.right, a.lane);
            pos.y = f.p.y + .16;
            car.position.copy(pos);
            car.rotation.y = vehicleYaw;
            car.rotation.z = lerp(car.rotation.z, 0, 1 - Math.exp(-5.8 * dt));
            for (const wheel of wheels) {
                wheel.pivot.rotation.y = wheel.front ? clamp(-a.latVel * .05, -.2, .2) : 0;
                wheel.tire.rotation.x -= a.speed * dt / .48;
            }
            // Camera eases from the chase position to a higher, wider view of the parc.
            if (a.speed < 10)
                raceFlow.cameraBlend = Math.min(1, raceFlow.cameraBlend + dt / 3.5);
            const blend = smoothStep01(raceFlow.cameraBlend), profile = getCameraFollowProfile(cameraMode, clamp(a.speed / performanceFor(selectedCar).maxSpeed, 0, 1), false);
            camera.fov = lerp(camera.fov, profile.fieldOfView, 1 - Math.exp(-3 * dt));
            camera.updateProjectionMatrix();
            const camYaw = wrapAngle(roadYaw + a.yawOffset * .35), forward = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
            cameraPos.copy(pos).addScaledVector(forward, -lerp(profile.back, 26, blend));
            cameraPos.y += lerp(profile.height, 13, blend);
            camera.position.lerp(cameraPos, 1 - Math.exp(-3.6 * dt));
            lookPos.copy(pos).addScaledVector(forward, lerp(profile.lookAhead, 4, blend));
            lookPos.y += 1.5;
            camera.lookAt(lookPos);
        }
        else {
            const r = a.rival;
            r.distance = a.s;
            r.previousDistance = a.s;
            r.laneOffset = a.lane;
            r.previousLaneOffset = a.lane;
            r.speed = a.speed;
            r.driftAngle = a.yawOffset;
            r.drifting = false;
            r.progress = r.distance - r.startDistance;
            setAICarPose(r, dt);
        }
    }
    function smoothStep01(x) { const v = clamp(x, 0, 1); return v * v * (3 - 2 * v); }
    function grandPrixEntries() {
        const live = getLiveStandings(), order = new Map(live.map((r, i) => [r.id, i]));
        const bestLap = completedLapTimes.length ? Math.min(...completedLapTimes) : null;
        const playerCourse = playerCourseDistance();
        const entries = [{ id: 'player', isPlayer: true, name: 'YOU', finished: playerFinished, finishTime: playerFinished ? playerFinishTime : null, courseDistance: playerCourse, progress: playerCourse, trackIndex: seamsPassed(playerCourse), speed, bestLapTime: bestLap, liveOrder: order.get('player') ?? 0 }];
        for (const rival of aiCars) {
            const course = rivalCourseDistance(rival);
            entries.push({ id: rival.id, isPlayer: false, name: rival.name, finished: !!rival.finished, finishTime: Number.isFinite(rival.finishTime) ? rival.finishTime : null, courseDistance: course, progress: course, trackIndex: seamsPassed(course), speed: rival.speed, bestLapTime: Number.isFinite(rival.bestLapTime) ? rival.bestLapTime : null, liveOrder: order.get(rival.id) ?? GRID_SIZE });
        }
        return entries;
    }
    function finalizeGrandPrixClassification(reason) {
        raceFlow.finalizeCalls++;
        if (gameMode !== 'grandprix' || raceFlow.finalized || !playerFinished)
            return false;
        commitFinishCrossings();
        const classification = classifyGrandPrix(grandPrixEntries());
        if (classification.length !== GRID_SIZE || new Set(classification.map(r => r.position)).size !== GRID_SIZE) {
            console.error('GP classification invalid', classification.length);
            return false;
        }
        raceFlow.classification = classification;
        raceFlow.finalized = true;
        raceFlow.finalizedBy = reason;
        raceFlow.finalizedAt = elapsed;
        for (const row of classification) {
            if (row.status === 'finished') {
                const agent = raceFlow.parcById.get(row.id);
                if (agent && agent.position !== row.position) {
                    raceFlow.slotMismatch++;
                    setParcSlot(agent, row.position);
                }
                continue;
            }
            const rival = aiCars.find(r => r.id === row.id);
            if (!rival)
                continue;
            rival.retired = true;
            addParcAgent(rival, row.position, 'classified');
        }
        raceFlow.parcActive = raceFlow.parc.some(a => !a.parked);
        updateSkipButton();
        return true;
    }
    function startGrandPrixPodium(direct = false) {
        if (!raceFlow.finalized || raceFlow.resultsShown)
            return;
        const classification = raceFlow.classification;
        const player = classification.find(row => row.isPlayer);
        finishTime = player.finishTime;
        // One race transaction supplies the board, records, career points and post-payment balance.
        raceFlow.resultsShown = true;
        saveRaceResult(player.position, false);
        recordGrandPrixClassification(classification, gpRunId);
        const reward = gpRunReward(player.position, gpRunId, playerFinished);
        const results = snapshotGrandPrixResults({ classification, splits: completedLapTimes, courseCount: gpRoute.length,
            seams: raceFlow.seams, courseEnd: gpCompletedDistance + trackLength, points: GP_POSITION_POINTS,
            difficulty: difficultyLabel(difficulty), reward, balance: economy.coins, nextRound: economy.gpRound });
        const entries = classification.slice(0, 3).map(row => {
            const rival = row.isPlayer ? null : raceFlow.parcById.get(row.id)?.rival;
            const style = rival?.style ?? selectedCar;
            return { position: row.position, name: row.isPlayer ? t('finish.you') : row.name, carName: style.name,
                color: rival?.bodyMat.color.getHex() ?? style.color,
                model: rival?.root ?? carVariantModels[selectedCarIndex].root };
        });
        gameState = 'podium';
        inputManager.clear();
        hideTrackNotice();
        updateAudio();
        updateBestUI();
        renderRecords();
        $('hud').style.display = 'none';
        $('soundBtn').style.display = 'none';
        $('helpText').hidden = true;
        $('speedFx').className = 'speed-fx';
        setScreen('podium');
        document.body.dataset.podium = direct ? 'direct' : 'ceremony';
        $('podiumRanks').replaceChildren(...entries.map(entry => {
            const item = document.createElement('li');
            item.textContent = `${entry.position}. ${entry.name} · ${entry.carName}`;
            return item;
        }));
        $('podiumControls').hidden = false;
        try {
            podium = new GrandPrixPodium(THREE, entries, results, t, innerWidth / innerHeight, direct);
            podiumResolution = { scale: 1, frames: 0, seconds: 0 };
        }
        catch (error) {
            console.error('Grand Prix results display could not start', error);
            $('podiumError').hidden = false;
        }
        updatePodiumControls();
        if (podium && !direct && engineCtx && sfxBus) {
            podiumAudio = new PodiumAudio(engineCtx, sfxBus);
            podiumAudio.update(0, soundEnabled && audioVolume > .001);
        }
        else
            playSfx('finish');
    }
    function updatePodiumControls() {
        const skip = $('podiumSkipBtn'), actions = $('podiumActions'), replay = $('podiumReplay'), home = $('podiumHome');
        const show = !!podium?.skipAvailable;
        if (skip.hidden === show)
            skip.hidden = !show;
        const hasNextAction = podium?.phase === 'aftermath' || (gameState === 'podium' && !podium);
        if (hasNextAction && document.body.dataset.podium === 'ceremony')
            document.body.dataset.podium = 'results';
        if (actions.hidden === hasNextAction) {
            actions.hidden = !hasNextAction;
            replay.disabled = home.disabled = !hasNextAction;
            if (hasNextAction)
                replay.focus({ preventScroll: true });
        }
        $('podiumIntro').hidden = !podium || podium.boardVisible;
    }
    function adjustPodiumResolution(frameSeconds) {
        if (frameSeconds <= 0 || frameSeconds > .5)
            return;
        const profile = podiumResolution;
        profile.frames++;
        profile.seconds += frameSeconds;
        if (profile.seconds < .58 || profile.frames < 4)
            return;
        const average = profile.seconds / profile.frames;
        const next = average > .032 ? Math.max(.65, profile.scale * .81) : average < .016 ? Math.min(1, profile.scale + .09) : profile.scale;
        profile.frames = 0;
        profile.seconds = 0;
        if (next === profile.scale)
            return;
        profile.scale = next;
        applyGraphicsQuality();
    }
    function clearGrandPrixPodium() {
        podiumAudio?.stop();
        podiumAudio = null;
        if (podium) {
            podium.dispose();
            podium = null;
            podiumResolution = null;
            applyGraphicsQuality();
        }
        $('podiumControls').hidden = true;
        $('podiumSkipBtn').hidden = true;
        $('podiumActions').hidden = true;
        $('podiumError').hidden = true;
        $('podiumReplay').disabled = true;
        $('podiumHome').disabled = true;
        $('helpText').hidden = false;
        delete document.body.dataset.podium;
    }
    function updateSkipButton() {
        const btn = $opt('gpSkipBtn');
        const unfinished = gameMode === 'grandprix' ? aiCars.reduce((n, r) => n + (r.finished ? 0 : 1), 0) : 0;
        const show = gameMode === 'grandprix' && gameState === 'racing' && skipButtonVisible({ playerFinished, waitSeconds: playerFinishWait, unfinishedAi: unfinished, finalized: raceFlow.finalized });
        raceFlow.skipVisible = show;
        if (btn && btn.hidden === show)
            btn.hidden = !show;
    }
    function requestGrandPrixSkip() {
        if (!raceFlow.skipVisible) {
            raceFlow.ignoredSkipPresses++;
            return false;
        }
        raceFlow.skipPresses++;
        if (!finalizeGrandPrixClassification('skip'))
            return false;
        startGrandPrixPodium(true);
        return true;
    }
    function stepFinishedGrandPrix(step) {
        elapsed += step;
        if (!raceFlow.finalized)
            updateAICars(step);
        commitFinishCrossings();
        playerFinishWait += step;
        updateParcFerme(step);
        if (!raceFlow.finalized) {
            if (aiCars.every(r => r.finished))
                finalizeGrandPrixClassification('complete');
            else if (playerFinishWait >= GP_AUTO_FINALIZE_S)
                finalizeGrandPrixClassification('timeout');
        }
        if (raceFlow.finalized) {
            // The 3D result must also be reachable when the parking queue becomes stationary.
            const idle = raceFlow.parc.every(agent => agent.parked || (agent.speed < .075 && Math.abs(agent.latVel) < .045));
            raceFlow.parcStall = idle ? raceFlow.parcStall + step : 0;
            if (raceFlow.allParked || raceFlow.parcStall >= PARC_STALL_LIMIT_S || elapsed - raceFlow.finalizedAt >= PARC_PRESENTATION_LIMIT_S)
                startGrandPrixPodium();
        }
    }
    function updateFinishedHud(dt) {
        raceFlow.uiTimer -= dt;
        if (raceFlow.uiTimer > 0)
            return;
        raceFlow.uiTimer = .25;
        const standing = getStandings();
        $('positionText').textContent = String(standing.findIndex(r => r.isPlayer) + 1).padStart(2, '0');
        updateSpeedDisplay();
        drawMap();
    }
    function resetRaceFlow() {
        clearGrandPrixPodium();
        clearRaceGates();
        raceFlow = createRaceFlowState();
        for (const rival of aiCars) {
            rival.retired = false;
        }
        trackNoticeElement()?.classList.remove('show');
        const btn = $opt('gpSkipBtn');
        if (btn)
            btn.hidden = true;
    }
    function raceFlowDiagnostics() {
        return { stage: gpStageIndex, finalized: raceFlow.finalized, finalizedBy: raceFlow.finalizedBy, finalizeCalls: raceFlow.finalizeCalls, skipVisible: raceFlow.skipVisible, skipPresses: raceFlow.skipPresses, ignoredSkipPresses: raceFlow.ignoredSkipPresses, waitSeconds: Number(playerFinishWait.toFixed(2)),
            notice: { visible: raceFlow.noticeTimer > 0, kind: raceFlow.noticeKind, log: raceFlow.noticeLog.slice() },
            gates: { checkpoint: raceFlow.gate ? { distance: raceFlow.gate.distance, label: raceFlow.gate.label, stageText: raceFlow.gate.stageText } : null, seam: raceFlow.seamGate ? { distance: raceFlow.seamGate.distance } : null, finishBuilt: raceFlow.finishBuilt, finishLine: raceFlow.finishBuilt ? raceFlow.finishLine : finishLineDistance(), groupChildren: raceGateGroup ? raceGateGroup.children.length : 0, inScene: !!raceGateGroup?.parent },
            seams: raceFlow.seams.slice(), finishCount: raceFlow.finishCount, classification: raceFlow.classification ? raceFlow.classification.map(r => ({ id: r.id, position: r.position, status: r.status, finishTime: r.finishTime, courseDistance: Number(r.courseDistance.toFixed(2)), trackIndex: r.trackIndex })) : null,
            parc: raceFlow.parc.map(a => ({ id: a.id, position: a.position, kind: a.kind, s: Number(a.s.toFixed(3)), lane: Number(a.lane.toFixed(3)), targetS: Number(a.targetS.toFixed(3)), targetLane: a.targetLane, speed: Number(a.speed.toFixed(3)), yaw: Number(a.yawOffset.toFixed(4)), parked: a.parked, maxStep: Number(a.maxStep.toFixed(3)) })),
            parcActive: raceFlow.parcActive, allParked: raceFlow.allParked, minClearance: Number.isFinite(raceFlow.minClearance) ? Number(raceFlow.minClearance.toFixed(3)) : null, maxStep: Number(raceFlow.maxStep.toFixed(3)), slotMismatch: raceFlow.slotMismatch, minPair: raceFlow.minPair || '', elapsed: Number(elapsed.toFixed(3)), resultsShown: raceFlow.resultsShown,
            memory: { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }, player: { drifting, driftAngle, boostTimer, yawOffset: Number(wrapAngle(vehicleYaw - trackYawAt(distanceAlong)).toFixed(4)) } };
    }
    function updateStageVisualBlend(dt) {
        if (!stageVisualBlend)
            return;
        const blend = stageVisualBlend;
        blend.elapsed += dt;
        const t = smoothStep01(blend.elapsed / blend.duration);
        scene.background.copy(blend.fromSky).lerp(blend.toSky, t);
        scene.fog.color.copy(blend.fromFog).lerp(blend.toFog, t);
        scene.fog.density = lerp(blend.fromFogDensity, blend.toFogDensity, t);
        groundMaterial?.color.copy(blend.fromGround).lerp(blend.toGround, t);
        cityGlow.color.copy(blend.fromCity).lerp(blend.toCity, t);
        pinkGlow.color.copy(blend.fromPink).lerp(blend.toPink, t);
        groundWater.blend.value = t;
        updateFadingTrackWorlds(dt);
        if (blend.elapsed >= blend.duration)
            stageVisualBlend = null;
    }
    function selectTrack(index, { silent = false } = {}) {
        if (gameState === 'racing' || gameState === 'countdown' || gameState === 'paused')
            return;
        selectedTrackIndex = Math.max(0, Math.min(TRACKS.length - 1, index));
        selectedTrack = TRACKS[selectedTrackIndex];
        timeAttackTrackIndex = selectedTrackIndex;
        worldNeedsTimeAttackRebuild = false;
        roadWidthMode = 'timeattack';
        try {
            localStorage.setItem('ur_selected_track', String(selectedTrackIndex));
        }
        catch (error) {
            console.warn('Track selection could not be saved', error);
        }
        buildTrackWorld(selectedTrackIndex);
        distanceAlong = 0;
        raceStartDistance = 0;
        laneOffset = 0;
        vehicleYaw = trackYawAt(0);
        speed = 0;
        elapsed = 0;
        skidCount = 0;
        skidGeo.setDrawRange(0, 0);
        for (const puff of smokePool) {
            puff.life = 0;
            puff.mesh.visible = false;
        }
        bestTime = trackBestTime(selectedTrackIndex);
        updateBestUI();
        updateTrackUI();
        drawMap();
        renderTrackSelection();
        if (!silent)
            showToast(t('ta.selectedToast', { name: selectedTrack.name, type: trackText(selectedTrackIndex, 'typeLabel') }));
    }
    const ECONOMY_KEY = 'ur_economy_v1';
    const GP_ROUND_REWARDS = [100, 150, 225, 300, 450, 600, 800, 1050, 1400, 2000];
    const GP_POSITION_REWARDS = [180, 160, 145, 125, 125, 125, 100, 100, 100, 100];
    const GP_TOP10_BONUS = 50;
    const GP_COMPLETION_BASE = 20;
    const TIME_ATTACK_BASE_REWARD = 80;
    const TIME_ATTACK_BONUS_CHANCE = .30;
    const TIME_ATTACK_BONUS_RATE = .50;
    const FREE_VEHICLE_IDS = CAR_DATA.slice(0, 10).map(car => car.id);
    function localDayKey() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    function loadEconomyData() {
        let legacyIndex = 0, raw = null;
        try {
            const oldIndex = Number(localStorage.getItem('ur_selected_car') || 0);
            legacyIndex = Number.isFinite(oldIndex) ? Math.max(0, Math.min(9, Math.floor(oldIndex))) : 0;
            raw = JSON.parse(localStorage.getItem(ECONOMY_KEY) || 'null');
        }
        catch (error) {
            console.warn('Economy migration read failed', error);
        }
        const validIds = new Set(CAR_DATA.map(car => car.id));
        const owned = [...new Set(Array.isArray(raw?.ownedVehicleIds) ? raw.ownedVehicleIds.filter(id => validIds.has(id)) : [])];
        for (const id of FREE_VEHICLE_IDS)
            if (!owned.includes(id))
                owned.push(id);
        let equipped = validIds.has(raw?.equippedVehicleId) ? raw.equippedVehicleId : CAR_DATA[legacyIndex].id;
        if (!owned.includes(equipped))
            equipped = FREE_VEHICLE_IDS[0];
        return {
            schema: 3,
            coins: Math.max(0, Math.floor(Number(raw?.coins) || 0)),
            ownedVehicleIds: owned,
            equippedVehicleId: equipped,
            gpRound: Math.max(1, Math.min(10, Math.floor(Number(raw?.gpRound) || 1))),
            season: Math.max(1, Math.floor(Number(raw?.season) || 1)),
            winStreak: Math.max(0, Math.floor(Number(raw?.winStreak) || 0)),
            completedGrandPrix: Math.max(0, Math.floor(Number(raw?.completedGrandPrix) || 0)),
            lifetimeCoinsEarned: Math.max(0, Math.floor(Number(raw?.lifetimeCoinsEarned) || 0)),
            lifetimeCoinsSpent: Math.max(0, Math.floor(Number(raw?.lifetimeCoinsSpent) || 0)),
            claimedGrandPrixRuns: Array.isArray(raw?.claimedGrandPrixRuns) ? raw.claimedGrandPrixRuns.slice(-5000) : [],
            claimedTimeAttackRuns: Array.isArray(raw?.claimedTimeAttackRuns) ? raw.claimedTimeAttackRuns.slice(-5000) : []
        };
    }
    let economy = loadEconomyData();
    function saveEconomy() { try {
        localStorage.setItem(ECONOMY_KEY, JSON.stringify(economy));
        return true;
    }
    catch (error) {
        console.warn('Economy save failed', error);
        return false;
    } }
    function isVehicleOwned(id) { return economy.ownedVehicleIds.includes(id); }
    function purchaseVehicle(id) {
        const item = CAR_DATA.find(car => car.id === id);
        if (!item || !item.price)
            return { ok: false, reason: 'not-for-sale' };
        if (isVehicleOwned(id))
            return { ok: false, reason: 'already-owned' };
        if (item.price > 2000)
            return { ok: false, reason: 'price-cap' };
        if (economy.coins < item.price)
            return { ok: false, reason: 'insufficient-coins' };
        const before = JSON.stringify(economy);
        economy.coins -= item.price;
        economy.lifetimeCoinsSpent += item.price;
        economy.ownedVehicleIds.push(id);
        if (!saveEconomy()) {
            economy = JSON.parse(before);
            updateEconomyUI();
            return { ok: false, reason: 'save-failed' };
        }
        updateEconomyUI();
        return { ok: true, item, remaining: economy.coins };
    }
    function updateEconomyUI() {
        const coins = fmtCoins(economy.coins);
        document.querySelectorAll('[data-coin-chip] b').forEach(el => { el.textContent = coins; });
        const info = $opt('gpCareerInfo');
        if (info)
            info.textContent = t('gp.career', { season: economy.season, round: economy.gpRound });
        if (!uiReady)
            return;
        renderGarageStats();
        renderGpRewards();
        updateMenuMeta();
    }
    function gpRunReward(position, runId, finished = true) {
        const empty = { paid: 0, placement: 0, top10: 0, roundBonus: 0, completion: 0, streak: 0, champion: 0, reason: t('reason.noReward') };
        if (!finished)
            return { ...empty, reason: t('reason.notFinished') };
        if (!runId || economy.claimedGrandPrixRuns.includes(runId))
            return { ...empty, reason: t('reason.alreadyClaimed') };
        const validPosition = Math.max(1, Math.floor(Number(position) || GRID_SIZE));
        const round = economy.gpRound, placement = GP_POSITION_REWARDS[validPosition - 1] ?? 70;
        const top10 = validPosition <= 10 ? GP_TOP10_BONUS : 0;
        const isWinner = validPosition === 1;
        const diff = { easy: .88, normal: 1, hard: 1.12, expert: 1.25 }[difficulty] || 1;
        const roundBonus = isWinner ? Math.round((GP_ROUND_REWARDS[round - 1] || 100) * diff) : 0;
        const completion = GP_COMPLETION_BASE + Math.max(2, gpRoute.length) * 5;
        const streak = isWinner ? Math.min(200, economy.winStreak * 25) : 0;
        const champion = isWinner && round === 10 ? 1500 : 0;
        const paid = placement + top10 + roundBonus + completion + streak + champion;
        const before = JSON.stringify(economy);
        economy.coins += paid;
        economy.lifetimeCoinsEarned += paid;
        economy.winStreak = isWinner ? economy.winStreak + 1 : 0;
        economy.claimedGrandPrixRuns.push(runId);
        economy.claimedGrandPrixRuns = economy.claimedGrandPrixRuns.slice(-5000);
        economy.completedGrandPrix++;
        if (round === 10) {
            economy.gpRound = 1;
            economy.season++;
        }
        else
            economy.gpRound = round + 1;
        if (!saveEconomy()) {
            economy = JSON.parse(before);
            updateEconomyUI();
            return { ...empty, reason: t('reason.saveFailed') };
        }
        updateEconomyUI();
        return { paid, placement, top10, roundBonus, completion, streak, champion, reason: isWinner ? t('reason.gpWin') : t('reason.gpPosition', { position: t('position.ordinal', { position: validPosition }) }) };
    }
    function advanceCareerWithoutWin(runId) {
        if (!runId || economy.claimedGrandPrixRuns.includes(runId))
            return;
        const before = JSON.stringify(economy);
        economy.claimedGrandPrixRuns.push(runId);
        economy.claimedGrandPrixRuns = economy.claimedGrandPrixRuns.slice(-5000);
        economy.winStreak = 0;
        economy.completedGrandPrix++;
        if (economy.gpRound === 10) {
            economy.gpRound = 1;
            economy.season++;
        }
        else
            economy.gpRound++;
        if (!saveEconomy()) {
            economy = JSON.parse(before);
            showToast(t('career.saveFailed'));
        }
        updateEconomyUI();
    }
    function timeAttackReward(runId) {
        const empty = { base: 0, bonus: 0, paid: 0, bonusTriggered: false, reason: t('reason.none') };
        if (!runId || economy.claimedTimeAttackRuns.includes(runId))
            return { ...empty, reason: t('reason.taAlready') };
        const base = TIME_ATTACK_BASE_REWARD;
        const bonusTriggered = Math.random() < TIME_ATTACK_BONUS_CHANCE;
        const bonus = bonusTriggered ? Math.round(base * TIME_ATTACK_BONUS_RATE) : 0;
        const paid = base + bonus, before = JSON.stringify(economy);
        economy.coins += paid;
        economy.lifetimeCoinsEarned += paid;
        economy.claimedTimeAttackRuns.push(runId);
        economy.claimedTimeAttackRuns = economy.claimedTimeAttackRuns.slice(-5000);
        if (!saveEconomy()) {
            economy = JSON.parse(before);
            updateEconomyUI();
            return { ...empty, reason: t('reason.saveFailed') };
        }
        updateEconomyUI();
        return { base, bonus, paid, bonusTriggered, reason: bonusTriggered ? t('reason.taBonus') : t('reason.taBase') };
    }
    const GP_POSITION_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
    const GP_CLASSIFICATION_KEY = 'ur_gp_classification_v1';
    function loadGrandPrixClassification() {
        try {
            const raw = JSON.parse(localStorage.getItem(GP_CLASSIFICATION_KEY) || 'null') || {};
            return { schema: 1, drivers: raw.drivers && typeof raw.drivers === 'object' ? raw.drivers : {}, processedRuns: Array.isArray(raw.processedRuns) ? raw.processedRuns.slice(-5000) : [] };
        }
        catch (error) {
            console.warn('GP classification read failed', error);
            return { schema: 1, drivers: {}, processedRuns: [] };
        }
    }
    let gpClassification = loadGrandPrixClassification();
    function getCareerClassification() {
        return Object.values(gpClassification.drivers).filter(row => row && row.races > 0).sort((a, b) => {
            const points = b.points - a.points;
            if (points)
                return points;
            const timeA = (a.completedRaces || 0) > 0 ? a.totalCompletionTime : Infinity;
            const timeB = (b.completedRaces || 0) > 0 ? b.totalCompletionTime : Infinity;
            if (timeA !== timeB)
                return timeA - timeB;
            const wins = b.wins - a.wins;
            if (wins)
                return wins;
            const bestA = Number.isFinite(a.bestLapTime) ? a.bestLapTime : Infinity;
            const bestB = Number.isFinite(b.bestLapTime) ? b.bestLapTime : Infinity;
            if (bestA !== bestB)
                return bestA - bestB;
            return String(a.name).localeCompare(String(b.name));
        });
    }
    function recordGrandPrixClassification(standings, runId) {
        if (!runId || gpClassification.processedRuns.includes(runId))
            return { ok: false, reason: 'duplicate' };
        const before = JSON.stringify(gpClassification), next = JSON.parse(before);
        standings.forEach((row, index) => {
            const id = row.isPlayer ? 'player' : String(row.id || row.name || `rival-${index + 1}`);
            const current = next.drivers[id] || { id, name: row.isPlayer ? 'YOU' : row.name, races: 0, wins: 0, points: 0, completedRaces: 0, dnfs: 0, totalCompletionTime: 0, bestLapTime: null, lastPosition: null };
            const position = index + 1;
            current.name = row.isPlayer ? 'YOU' : row.name;
            current.races++;
            current.points += row.finished ? (GP_POSITION_POINTS[index] || 0) : 0;
            current.lastPosition = position;
            if (row.finished && Number.isFinite(row.finishTime)) {
                current.completedRaces++;
                current.totalCompletionTime += row.finishTime;
                if (position === 1)
                    current.wins++;
            }
            else
                current.dnfs++;
            if (Number.isFinite(row.bestLapTime) && row.bestLapTime > 0)
                current.bestLapTime = current.bestLapTime === null ? row.bestLapTime : Math.min(current.bestLapTime, row.bestLapTime);
            next.drivers[id] = current;
        });
        next.processedRuns.push(runId);
        next.processedRuns = next.processedRuns.slice(-5000);
        gpClassification = next;
        try {
            localStorage.setItem(GP_CLASSIFICATION_KEY, JSON.stringify(gpClassification));
            return { ok: true };
        }
        catch (error) {
            gpClassification = JSON.parse(before);
            console.warn('GP classification save failed', error);
            return { ok: false, reason: 'save-failed' };
        }
    }
    function roadLaneLimit(style, yawError = 0) { return Math.max(0, ROAD_WIDTH * .5 - vehicleEnvelope(style, yawError).halfWidth - .45); }
    let selectedCarIndex = Math.max(0, CAR_DATA.findIndex(item => item.id === economy.equippedVehicleId));
    if (selectedCarIndex < 0)
        selectedCarIndex = 0;
    let garageViewCarIndex = selectedCarIndex;
    let selectedCar = CAR_DATA[selectedCarIndex];
    const car = new THREE.Group();
    scene.add(car);
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x09121d, metalness: .68, roughness: .31 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x090d13, roughness: .94, metalness: .02 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xbefaff, emissive: 0x44dcff, emissiveIntensity: 3.1 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xff5679, emissive: 0xff164e, emissiveIntensity: 2.2 });
    let wheels = [], flames = [], nitroLight = null, underGlow = null;
    const carVariantModels = [];
    function createHypercarHullGeometry(width, length) {
        const stations = [
            { z: -length * .76, w: width * .035, b: .55, t: .77 },
            { z: -length * .57, w: width * .34, b: .53, t: .96 },
            { z: -length * .29, w: width * .48, b: .51, t: 1.00 },
            { z: length * .25, w: width * .49, b: .51, t: .95 },
            { z: length * .56, w: width * .39, b: .53, t: .89 },
            { z: length * .75, w: width * .13, b: .55, t: .82 }
        ];
        const positions = [], indices = [];
        for (const st of stations) {
            positions.push(0, st.t + .055, st.z, -st.w, st.t, st.z, st.w, st.t, st.z, -st.w, st.b, st.z, st.w, st.b, st.z);
        }
        for (let i = 0; i < stations.length - 1; i++) {
            const a = i * 5, b = (i + 1) * 5;
            // Crowning centerline, tapered upper deck, side shoulders and flat undertray.
            indices.push(a + 1, b + 1, a, a, b + 1, b, a, b, b + 2, a, b + 2, a + 2);
            indices.push(a + 1, a + 3, b + 1, b + 1, a + 3, b + 3, a + 2, b + 2, a + 4, a + 4, b + 2, b + 4);
            indices.push(a + 3, a + 4, b + 3, a + 4, b + 4, b + 3);
        }
        const first = 0, last = (stations.length - 1) * 5;
        indices.push(first, first + 3, first + 1, first, first + 4, first + 2, last, last + 1, last + 3, last, last + 4, last + 2);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        return geometry;
    }
    function buildPlayerCar(style) {
        const root = new THREE.Group();
        const bodyMat = new THREE.MeshPhysicalMaterial({ color: style.color, metalness: .72, roughness: .23, clearcoat: 1, clearcoatRoughness: .12 });
        const accentMat = new THREE.MeshStandardMaterial({ color: style.accent, metalness: .72, roughness: .25, emissive: new THREE.Color(style.accent).multiplyScalar(.075), emissiveIntensity: .6 });
        const glassMat = new THREE.MeshPhysicalMaterial({ color: style.glass, metalness: .5, roughness: .12, transparent: true, opacity: .94, clearcoat: 1 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0x101923, metalness: .82, roughness: .3 });
        const add = (geo, mat, x, y, z, parent = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
        // 2.2.4: body width uses the realistic rally proportion (same value as the collision envelope).
        const w = bodyWidthFor(style.width), L = style.length, cabL = style.cabinL * CABIN_LENGTH_SCALE;
        // Long low nose, extended rear deck and a compact rear-set canopy give every car a hypercar stance.
        add(createHypercarHullGeometry(w, L), bodyMat, 0, 0, 0);
        add(new THREE.BoxGeometry(w * .72, .22, L * .58), bodyMat, 0, .99, -L * .39);
        add(new THREE.BoxGeometry(w * .76, .2, L * .42), bodyMat, 0, .98, L * .43);
        add(new THREE.BoxGeometry(w * .77, .28, L * .84), trimMat, 0, .49, .02);
        add(new THREE.BoxGeometry(style.cabinW * .92, .56, cabL * .92), glassMat, 0, 1.34, .12);
        add(new THREE.BoxGeometry(style.cabinW * 1.02, .11, cabL * .94), bodyMat, 0, style.roofH, .12);
        add(new THREE.BoxGeometry(w * .53, .12, L * .27), bodyMat, 0, .86, -L * .62);
        add(new THREE.BoxGeometry(w * .60, .17, .42), trimMat, 0, .54, -L * .68);
        add(new THREE.BoxGeometry(w * .7, .18, L * .2), bodyMat, 0, .87, L * .62);
        add(new THREE.BoxGeometry(w * .70, .13, .42), trimMat, 0, .48, L * .69);
        // Sculpted side pods and wheel-arch shoulders create distinct silhouettes.
        for (const side of [-1, 1]) {
            add(new THREE.BoxGeometry(.28, .3, L * .88), bodyMat, side * (w * .48), .79, .02);
            add(new THREE.BoxGeometry(.16, .17, L * .68), accentMat, side * (w * .51), .66, .08);
            add(new THREE.BoxGeometry(.62, .13, .22), headMat, side * (w * .34), .91, -L * .62);
            add(new THREE.BoxGeometry(.7, .12, .18), tailMat, side * (w * .34), .91, L * .62);
            add(new THREE.BoxGeometry(.14, .25, .24), trimMat, side * (w * .49), .79, -.95);
        }
        // Aero silhouette kits: these change appearance only, never the physics constants.
        if (style.kit === 'splitter') {
            add(new THREE.BoxGeometry(w * .86, .12, .62), accentMat, 0, .48, -L * .52);
            add(new THREE.BoxGeometry(.16, .28, .65), trimMat, -w * .4, .55, -L * .47);
            add(new THREE.BoxGeometry(.16, .28, .65), trimMat, w * .4, .55, -L * .47);
        }
        else if (style.kit === 'canard') {
            for (const side of [-1, 1]) {
                const fin = add(new THREE.BoxGeometry(.72, .09, .38), accentMat, side * (w * .48), .69, -L * .38);
                fin.rotation.y = side * .18;
            }
            add(new THREE.BoxGeometry(.12, .42, .16), accentMat, 0, 1.22, L * .12);
        }
        else if (style.kit === 'fender') {
            for (const side of [-1, 1]) {
                add(new THREE.BoxGeometry(.25, .34, 1.22), accentMat, side * (w * .51), .83, -.25);
                add(new THREE.BoxGeometry(.26, .34, 1.22), accentMat, side * (w * .51), .83, .95);
            }
        }
        else if (style.kit === 'fin') {
            const fin = add(new THREE.BoxGeometry(.18, .6, L * .46), accentMat, 0, 1.12, .27);
            fin.rotation.x = .06;
            add(new THREE.BoxGeometry(w * .72, .12, .3), trimMat, 0, 1.15, L * .49);
        }
        else if (style.kit === 'gtwing') {
            add(new THREE.BoxGeometry(w * .94, .13, .42), accentMat, 0, 1.62, L * .49);
            for (const side of [-1, 1])
                add(new THREE.BoxGeometry(.12, .52, .16), trimMat, side * (w * .34), 1.37, L * .47);
            add(new THREE.BoxGeometry(w * .68, .18, .38), trimMat, 0, .49, L * .53);
        }
        else if (style.kit === 'scoop') {
            add(new THREE.BoxGeometry(.78, .22, .72), accentMat, 0, 1.56, .32);
            add(new THREE.BoxGeometry(.5, .12, .5), trimMat, 0, 1.69, .32);
        }
        // GRANDPRIX 26 rally kit (visual only): flares, bumpers, lamps, scoop, spoiler, flaps, number boards.
        const rally = buildRallyKit(THREE, { archetype: rallyArchetypeFor(style.id), width: w, length: L, glassY: 1.34, glassH: .56, glassW: style.cabinW * .92, glassL: cabL * .92, cabinZ: .12, roofH: style.roofH, roofL: cabL * .94, roofW: style.cabinW * 1.02, wing: style.wing, frontWheelZ: -L * WHEELBASE_FRONT, rearWheelZ: L * WHEELBASE_REAR, wheelRadius: .48, number: Number(String(style.id).replace(/\D/g, '')) || 1, accent: style.accent, livery: true, castShadow: true }, { body: bodyMat, accent: accentMat, trim: trimMat });
        root.add(rally.group);
        // Wing height and width differ by model profile (speed/power rally cars with a small stock wing use the rally wing instead).
        if (style.wing > 0 && !rally.replacesWing) {
            const wingWidth = w * (style.wing === 4 ? .98 : (style.wing === 3 ? .78 : .7));
            add(new THREE.BoxGeometry(wingWidth, .14, .38), accentMat, 0, style.wing >= 3 ? 1.62 : 1.38, L * .48);
            if (style.wing >= 2) {
                for (const side of [-1, 1])
                    add(new THREE.BoxGeometry(.12, .42, .14), trimMat, side * wingWidth * .34, style.wing >= 3 ? 1.42 : 1.2, L * .47);
            }
        }
        const localWheels = [];
        const tireGeo = new THREE.CylinderGeometry(.48, .48, .34, 20), rimGeo = new THREE.CylinderGeometry(.27, .27, .355, 16), hubGeo = new THREE.CylinderGeometry(.1, .1, .37, 12);
        for (const x of [-rally.trackHalf, rally.trackHalf])
            for (const z of [-L * .29, L * .3]) {
                const pivot = new THREE.Group();
                pivot.position.set(x, .48, z < 0 ? -L * WHEELBASE_FRONT : L * WHEELBASE_REAR);
                root.add(pivot);
                const tire = new THREE.Mesh(tireGeo, rubberMat);
                tire.rotation.z = Math.PI / 2;
                tire.castShadow = true;
                tire.name = 'podiumWheel';
                pivot.add(tire);
                const rim = new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({ color: style.accent, metalness: .94, roughness: .2 }));
                rim.rotation.z = Math.PI / 2;
                pivot.add(rim);
                const hub = new THREE.Mesh(hubGeo, trimMat);
                hub.rotation.z = Math.PI / 2;
                pivot.add(hub);
                localWheels.push({ pivot, tire, front: z < 0 });
            }
        const flameMat = new THREE.MeshBasicMaterial({ color: style.accent, transparent: true, opacity: .9, blending: THREE.AdditiveBlending });
        const localFlames = [];
        for (const x of [-.58, .58]) {
            const f = add(new THREE.ConeGeometry(.2, .95, 10), flameMat, x, .56, L * .73);
            f.rotation.x = Math.PI / 2;
            f.visible = false;
            localFlames.push(f);
        }
        const localNitroLight = new THREE.PointLight(style.accent, 0, 24, 2);
        localNitroLight.position.set(0, .6, L * .73);
        root.add(localNitroLight);
        const localUnderGlow = new THREE.PointLight(style.accent, 17, 12, 2);
        localUnderGlow.position.set(0, .25, 0);
        root.add(localUnderGlow);
        car.add(root);
        return { root, wheels: localWheels, flames: localFlames, nitroLight: localNitroLight, underGlow: localUnderGlow };
    }
    for (const style of CAR_DATA)
        carVariantModels.push(buildPlayerCar(style));
    function selectCar(index, save = true) {
        const next = clampTrackIndex(index, CAR_DATA.length);
        const nextCar = getVehicleAtIndex(CAR_DATA, next);
        if (!isVehicleOwned(nextCar.id)) {
            showToast(t('car.lockedToast'));
            return false;
        }
        selectedCarIndex = next;
        selectedCar = nextCar;
        garageViewCarIndex = next;
        carVariantModels.forEach((model, i) => model.root.visible = i === selectedCarIndex);
        const model = carVariantModels[selectedCarIndex];
        wheels = model.wheels;
        flames = model.flames;
        nitroLight = model.nitroLight;
        underGlow = model.underGlow;
        if (save) {
            const previousId = economy.equippedVehicleId;
            economy.equippedVehicleId = selectedCar.id;
            if (!saveEconomy()) {
                economy.equippedVehicleId = previousId;
                selectedCarIndex = getVehicleIndexById(CAR_DATA, previousId);
                selectedCar = getVehicleAtIndex(CAR_DATA, selectedCarIndex);
                carVariantModels.forEach((item, i) => item.root.visible = i === selectedCarIndex);
                const previousModel = carVariantModels[selectedCarIndex];
                wheels = previousModel.wheels;
                flames = previousModel.flames;
                nitroLight = previousModel.nitroLight;
                underGlow = previousModel.underGlow;
                showToast(t('car.equipFailed'));
                return false;
            }
            try {
                localStorage.setItem('ur_selected_car', String(selectedCarIndex));
            }
            catch (error) {
                console.warn('Legacy car index could not be saved', error);
            }
        }
        const hudName = $('hudCarName');
        if (hudName)
            hudName.textContent = selectedCar.id;
        if (engineOsc)
            engineOsc.type = selectedCar.wave;
        updateEconomyUI();
        if (uiReady)
            refreshCarViews();
        return true;
    }
    // 2.2.2 shared live 3D vehicle preview (Garage / Time Attack / Grand Prix).
    // One WebGL context is moved between screen hosts; see rendering/VehiclePreview.ts for the root-cause notes.
    let vehiclePreview = null;
    function getVehiclePreview() {
        if (!vehiclePreview)
            vehiclePreview = new VehiclePreview(THREE, { loading: () => t('preview.loading'), unsupported: () => t('preview.unsupported'), lost: () => t('preview.lost'), hint: () => t('preview.hint') });
        return vehiclePreview;
    }
    function showVehiclePreview(hostId, carIndex) {
        const host = $opt(hostId);
        if (!host)
            return;
        const index = clampTrackIndex(carIndex, CAR_DATA.length), style = CAR_DATA[index], model = carVariantModels[index];
        if (!model)
            return;
        const preview = getVehiclePreview();
        preview.setModel(style.id, model.root, t('preview.aria', { name: `${style.id} ${style.name}` }));
        preview.attach(host);
    }
    function hideVehiclePreview() { vehiclePreview?.detach(); }
    window.addEventListener('pagehide', () => { vehiclePreview?.dispose(); vehiclePreview = null; });
    // Lightweight AI vehicle fleet: shared geometries keep the 26-car race (GRID_SIZE) efficient.
    const aiFleet = new THREE.Group();
    aiFleet.visible = false;
    scene.add(aiFleet);
    const aiBodyGeo = createHypercarHullGeometry(4.15, 5.95);
    const aiHoodGeo = new THREE.BoxGeometry(3.65, .18, 2.35);
    const aiCabinGeo = new THREE.BoxGeometry(2.12, .57, 1.62);
    const aiRoofGeo = new THREE.BoxGeometry(1.82, .11, 1.28);
    const aiWingGeo = new THREE.BoxGeometry(2.35, .13, .42);
    const aiBumperGeo = new THREE.BoxGeometry(3.85, .18, .3);
    const aiWheelGeo = new THREE.CylinderGeometry(.47, .47, .32, 12);
    const aiRimGeo = new THREE.CylinderGeometry(.25, .25, .335, 10);
    const aiHeadGeo = new THREE.BoxGeometry(.62, .12, .16);
    const aiTailGeo = new THREE.BoxGeometry(.7, .12, .16);
    const aiRubberMat = new THREE.MeshStandardMaterial({ color: 0x080c12, roughness: .95 });
    const aiRimMat = new THREE.MeshStandardMaterial({ color: 0xa9c8df, metalness: .9, roughness: .22 });
    const aiGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x081522, metalness: .45, roughness: .15, clearcoat: 1 });
    const aiHeadMat = new THREE.MeshBasicMaterial({ color: 0x9defff });
    const aiTailMat = new THREE.MeshBasicMaterial({ color: 0xff355f });
    const aiPalette = [0xff5c5c, 0xffb347, 0xa98bff, 0x47e0a5, 0xffffff, 0xff67c8, 0x7fa9ff, 0xd2e05a, 0x57d9ed, 0xe77d4b, 0x9aa7b8, 0xe3e8ef];
    const aiCars = [];
    function makeAICar(index) {
        const root = new THREE.Group();
        const styleIndex = index % CAR_DATA.length, style = CAR_DATA[styleIndex], variant = Math.floor(index / CAR_DATA.length);
        const width = bodyWidthFor(style.width) * (.955 + ((index * 3) % 7) * .014), length = style.length * (.948 + ((index * 5) % 7) * .014);
        const color = aiPalette[index % aiPalette.length], accent = new THREE.Color(style.accent);
        const bodyMat = new THREE.MeshPhysicalMaterial({ color, metalness: .68 + (index % 3) * .05, roughness: .22 + (index % 4) * .025, clearcoat: 1, clearcoatRoughness: .16 });
        const accentMat = new THREE.MeshStandardMaterial({ color: accent, metalness: .76, roughness: .28, emissive: accent.clone().multiplyScalar(.06), emissiveIntensity: .55 });
        const glassMat = new THREE.MeshPhysicalMaterial({ color: style.glass, metalness: .48, roughness: .13, clearcoat: 1, clearcoatRoughness: .12 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0x101923, metalness: .82, roughness: .32 });
        const add = (geo, mat, x, y, z, parent = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = false; m.receiveShadow = false; parent.add(m); return m; };
        const bodyGeo = createHypercarHullGeometry(width, length);
        // 2.2.3b: the hull now sits on the chassis like the player car (it previously floated at y+.76 and hid the cabin).
        add(bodyGeo, bodyMat, 0, 0, 0);
        // Different nose, cabin, deck and shoulder dimensions create real silhouette differences.
        const noseLength = length * (.50 + ((index + 1) % 4) * .045), noseWidth = width * (.68 + ((index * 2) % 4) * .035);
        add(new THREE.BoxGeometry(noseWidth, .16, noseLength), bodyMat, 0, .985, -length * .38);
        add(new THREE.BoxGeometry(width * (.70 + (index % 3) * .035), .19, length * (.34 + (index % 4) * .035)), bodyMat, 0, .985, length * .42);
        const cabinW = style.cabinW * (.92 + (index % 4) * .04), cabinL = style.cabinL * CABIN_LENGTH_SCALE * (.90 + ((index + 2) % 5) * .035), roofH = style.roofH + ((index % 5) - 2) * .045;
        add(new THREE.BoxGeometry(cabinW, .50 + ((index % 3) * .045), cabinL), glassMat, 0, 1.30, .10 + ((index % 4) - 1.5) * .12);
        add(new THREE.BoxGeometry(cabinW * .88, .10, cabinL * .82), bodyMat, 0, roofH, .10 + ((index % 4) - 1.5) * .12);
        // Per-rival kit variation: splitter, canards, flared arches, fins, scoops and different rear wings.
        const kit = (style.kit === 'splitter' || index % 6 === 0) ? 'splitter' : (style.kit === 'fender' || index % 6 === 1) ? 'fender' : (style.kit === 'fin' || index % 6 === 2) ? 'fin' : (style.kit === 'scoop' || index % 6 === 3) ? 'scoop' : 'canard';
        if (kit === 'splitter')
            add(new THREE.BoxGeometry(width * .88, .11, .62), accentMat, 0, .49, -length * .53);
        if (kit === 'canard')
            for (const side of [-1, 1]) {
                const fin = add(new THREE.BoxGeometry(.66, .08, .42), accentMat, side * width * .48, .69, -length * .39);
                fin.rotation.y = side * .2;
            }
        if (kit === 'fender')
            for (const side of [-1, 1]) {
                add(new THREE.BoxGeometry(.24, .30, 1.24), accentMat, side * width * .51, .84, -.35);
                add(new THREE.BoxGeometry(.25, .30, 1.18), accentMat, side * width * .51, .84, .95);
            }
        if (kit === 'fin') {
            const fin = add(new THREE.BoxGeometry(.16, .58, length * .42), accentMat, 0, 1.12, .30);
            fin.rotation.x = .06;
        }
        if (kit === 'scoop')
            add(new THREE.BoxGeometry(.72, .20, .72), accentMat, 0, 1.58, .18);
        const wingKind = (style.wing + index + variant) % 5;
        const cabinZ = .10 + ((index % 4) - 1.5) * .12, glassH = .50 + ((index % 3) * .045);
        const rally = buildRallyKit(THREE, { archetype: rallyArchetypeFor(style.id), width, length, glassY: 1.30, glassH, glassW: cabinW, glassL: cabinL, cabinZ, roofH, roofL: cabinL * .82, roofW: cabinW * .88, wing: wingKind, frontWheelZ: -length * (WHEELBASE_FRONT - .01), rearWheelZ: length * (WHEELBASE_REAR - .01), wheelRadius: .425 + (index % 5) * .022, number: index + 1, accent: style.accent, livery: false, castShadow: false }, { body: bodyMat, accent: accentMat, trim: trimMat });
        root.add(rally.group);
        if (!rally.replacesWing && wingKind === 1)
            add(new THREE.BoxGeometry(width * .66, .12, .30), accentMat, 0, 1.18, length * .54);
        else if (!rally.replacesWing && wingKind >= 2) {
            const wingW = width * (wingKind === 4 ? 1.02 : wingKind === 3 ? .92 : .78), wingY = wingKind === 4 ? 1.78 : wingKind === 3 ? 1.60 : 1.42;
            add(new THREE.BoxGeometry(wingW, .13, .40), accentMat, 0, wingY, length * .50);
            for (const side of [-1, 1])
                add(new THREE.BoxGeometry(.12, .42, .16), trimMat, side * wingW * .34, wingY - .24, length * .48);
        }
        add(new THREE.BoxGeometry(width * (.66 + (index % 3) * .05), .17, .30), trimMat, 0, .55, -length * .70);
        add(new THREE.BoxGeometry(width * (.70 + (index % 4) * .04), .18, .34), trimMat, 0, .55, length * .69);
        // Livery marks are separate geometry, not just a palette swap.
        if (index % 3 !== 1) {
            const stripe = add(new THREE.BoxGeometry(.16, .035, length * (.72 + (index % 4) * .04)), accentMat, (index % 2 ? 1 : -1) * width * .19, 1.015, -.015);
            stripe.material = accentMat;
        }
        if (index % 4 === 0) {
            add(new THREE.BoxGeometry(width * .46, .045, .68), accentMat, 0, 1.08, -length * .43);
        }
        if (index % 4 === 2) {
            for (const side of [-1, 1])
                add(new THREE.BoxGeometry(.12, .07, length * .64), accentMat, side * width * .47, .78, .03);
        }
        const lampGeo = new THREE.BoxGeometry(.60, .11, .15);
        for (const side of [-1, 1]) {
            add(lampGeo, aiHeadMat, side * width * .34, .88, -length * .69);
            add(new THREE.BoxGeometry(.66, .12, .15), aiTailMat, side * width * .34, .88, length * .70);
        }
        const wheelPivots = [], wheelRadius = .425 + (index % 5) * .022, wheelSegments = 10 + (index % 5) * 2;
        const aiWheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, .33, 18);
        const aiRimGeo = new THREE.CylinderGeometry(wheelRadius * .58, wheelRadius * .58, .345, wheelSegments);
        const hubGeo = new THREE.CylinderGeometry(.105, .105, .35, 10);
        for (const x of [-rally.trackHalf, rally.trackHalf])
            for (const z of [-length * (WHEELBASE_FRONT - .01), length * (WHEELBASE_REAR - .01)]) {
                const pivot = new THREE.Group();
                pivot.position.set(x, .47, z);
                root.add(pivot);
                const tire = new THREE.Mesh(aiWheelGeo, aiRubberMat);
                tire.rotation.z = Math.PI / 2;
                tire.name = 'podiumWheel';
                pivot.add(tire);
                const rim = new THREE.Mesh(aiRimGeo, aiRimMat.clone());
                rim.material.color.setHex(index % 2 ? style.accent : 0xc5d4e3);
                rim.rotation.z = Math.PI / 2;
                pivot.add(rim);
                const hub = new THREE.Mesh(hubGeo, accentMat);
                hub.rotation.z = Math.PI / 2;
                pivot.add(hub);
                if (index % 3 === 0) {
                    for (let spoke = 0; spoke < 5; spoke++) {
                        const bar = new THREE.Mesh(new THREE.BoxGeometry(.035, .22, .045), accentMat);
                        bar.position.set(0, Math.sin(spoke * Math.PI * 2 / 5) * wheelRadius * .35, Math.cos(spoke * Math.PI * 2 / 5) * wheelRadius * .35);
                        bar.rotation.x = spoke * Math.PI * 2 / 5;
                        pivot.add(bar);
                    }
                }
                wheelPivots.push({ pivot, front: z < 0, tire });
            }
        mergeStaticChildren(THREE, root, false);
        aiFleet.add(root);
        const envelope = vehicleEnvelope(style);
        const modelSignature = [width.toFixed(3), length.toFixed(3), noseLength.toFixed(3), noseWidth.toFixed(3), cabinW.toFixed(3), cabinL.toFixed(3), roofH.toFixed(3), kit, wingKind, rally.group.userData.rallyArchetype, wheelRadius.toFixed(3), wheelSegments].join('|');
        root.userData.aiModelSignature = modelSignature;
        return { index, id: `rival-${String(index + 1).padStart(2, '0')}`, name: `RIVAL-${String(index + 1).padStart(2, '0')}`, carStyle: style.id, style, performance: performanceFor(style), variation: .975 + (index % 9) * .006, envelope, modelSignature, root, wheelPivots, bodyMat, distance: 0, previousDistance: 0, startDistance: 0, laneOffset: 0, previousLaneOffset: 0, baseLane: 0, targetLane: 0, speed: 0, nitro: .22 + (index % 5) * .09, nitroTimer: 0, drifting: false, wasDrifting: false, driftExitTimer: 0, specialTimer: 0, specialCooldown: 0, cruiseTimer: 0, launchTimer: 0, special: CAR_PROFILES[style.id]?.special || '', driftAngle: 0, overtakeCooldown: 0, finished: false, finishTime: null, bestLapTime: null, progress: 0 };
    }
    for (let i = 0; i < AI_OPPONENT_COUNT; i++)
        aiCars.push(makeAICar(i));
    let aiVehicleMode = (localStorage.getItem('ur_ai_vehicle_mode') === 'ghost' ? 'ghost' : 'normal'), aiGhostMode = aiVehicleMode === 'ghost';
    const aiGhostMaterialCache = new WeakMap();
    function setAIGhostVisuals(enabled) {
        for (const rival of aiCars) {
            rival.root.traverse(node => {
                if (!node.isMesh)
                    return;
                if (!node.userData.urOriginalMaterial)
                    node.userData.urOriginalMaterial = node.material;
                const original = node.userData.urOriginalMaterial;
                if (enabled) {
                    const convert = material => {
                        if (!aiGhostMaterialCache.has(material)) {
                            const ghost = material.clone();
                            ghost.transparent = true;
                            ghost.opacity = Math.min(Number.isFinite(material.opacity) ? material.opacity : 1, .43);
                            ghost.depthWrite = false;
                            ghost.needsUpdate = true;
                            aiGhostMaterialCache.set(material, ghost);
                        }
                        return aiGhostMaterialCache.get(material);
                    };
                    node.material = Array.isArray(original) ? original.map(convert) : convert(original);
                    node.renderOrder = 4;
                }
                else {
                    node.material = original;
                    node.renderOrder = 0;
                }
            });
        }
    }
    function setAIVehicleMode(value, save = true) {
        aiVehicleMode = value === 'ghost' ? 'ghost' : 'normal';
        aiGhostMode = aiVehicleMode === 'ghost';
        if (save) {
            try {
                localStorage.setItem('ur_ai_vehicle_mode', aiVehicleMode);
            }
            catch (error) {
                console.warn('AI mode preference could not be saved', error);
            }
        }
        setAIGhostVisuals(aiGhostMode);
        const select = $('aiVehicleModeSelect');
        if (select && select.value !== aiVehicleMode)
            select.value = aiVehicleMode;
        const hint = $opt('aiVehicleModeHint');
        if (hint)
            hint.textContent = t(aiGhostMode ? 'gp.aiHint.ghost' : 'gp.aiHint.normal');
        return aiVehicleMode;
    }
    setAIVehicleMode(aiVehicleMode, false);
    // A small illuminated display platform is only shown while the garage is open.
    const garageStage = new THREE.Group();
    garageStage.visible = false;
    scene.add(garageStage);
    const initialFrameForGarage = trackFrameAt(0);
    const garageCenter = initialFrameForGarage.p.clone().addScaledVector(initialFrameForGarage.right, 54);
    garageCenter.y = 0;
    const stageBase = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 1.0, 64), new THREE.MeshStandardMaterial({ color: 0x101b2b, metalness: .72, roughness: .28, emissive: 0x071522, emissiveIntensity: .35 }));
    stageBase.position.set(garageCenter.x, -.45, garageCenter.z);
    stageBase.receiveShadow = true;
    garageStage.add(stageBase);
    const stageTop = new THREE.Mesh(new THREE.CylinderGeometry(15.8, 15.8, .12, 64), new THREE.MeshStandardMaterial({ color: 0x202d3d, metalness: .55, roughness: .48 }));
    stageTop.position.set(garageCenter.x, .11, garageCenter.z);
    stageTop.receiveShadow = true;
    garageStage.add(stageTop);
    const stageRing = new THREE.Mesh(new THREE.TorusGeometry(15.3, .18, 8, 96), new THREE.MeshStandardMaterial({ color: 0x35ddff, emissive: 0x1dbde8, emissiveIntensity: 2.2, metalness: .5, roughness: .25 }));
    stageRing.rotation.x = Math.PI / 2;
    stageRing.position.set(garageCenter.x, .22, garageCenter.z);
    garageStage.add(stageRing);
    const stageLightA = new THREE.PointLight(0x35dfff, 220, 60, 2);
    stageLightA.position.set(garageCenter.x - 10, 10, garageCenter.z - 7);
    garageStage.add(stageLightA);
    const stageLightB = new THREE.PointLight(0xff4b9b, 170, 55, 2);
    stageLightB.position.set(garageCenter.x + 10, 8, garageCenter.z + 7);
    garageStage.add(stageLightB);
    const garageTarget = new THREE.Vector3(garageCenter.x, 1.15, garageCenter.z);
    function carSwatchSVG(style) {
        const hex = '#' + style.color.toString(16).padStart(6, '0');
        const accent = '#' + style.accent.toString(16).padStart(6, '0');
        return `<svg viewBox="0 0 150 58" aria-hidden="true"><ellipse cx="75" cy="43" rx="51" ry="7" fill="rgba(0,0,0,.35)"/><path d="M18 34 L28 25 L45 21 L56 13 L94 13 L108 23 L125 27 L134 35 L127 42 L24 42Z" fill="${hex}" stroke="${accent}" stroke-width="1.4"/><path d="M55 20 L64 14 L91 14 L103 23 L52 23Z" fill="#0b1d2b" stroke="${accent}" stroke-opacity=".75"/><path d="M31 31 L49 29 L103 29 L122 32" stroke="${accent}" stroke-width="2" fill="none"/><circle cx="43" cy="41" r="7" fill="#070c13" stroke="#8ea3b6" stroke-width="2"/><circle cx="109" cy="41" r="7" fill="#070c13" stroke="#8ea3b6" stroke-width="2"/><path d="M20 35 L10 38 L22 39 M129 34 L141 37 L130 39" stroke="${accent}" stroke-width="2" fill="none"/></svg>`;
    }
    function performanceRows(style, compact = false) {
        const perf = performanceFor(style);
        const rows = [['stat.topSpeed', perf.maxSpeed, BASE_PERFORMANCE.maxSpeed], ['stat.acceleration', perf.acceleration, BASE_PERFORMANCE.acceleration], ['stat.handling', perf.handling, BASE_PERFORMANCE.handling], ['stat.drift', perf.driftHandling, BASE_PERFORMANCE.driftHandling]];
        if (!compact)
            rows.push(['stat.braking', perf.braking, BASE_PERFORMANCE.braking], ['stat.nitro', perf.nitroPower, BASE_PERFORMANCE.nitroPower]);
        // Bars show the real percentage against the shared baseline on a 85–115% scale so ±3% differences stay visible.
        return rows.map(([key, value, base]) => { const pct = value / base * 100; const fill = clamp((pct - 85) / 30, .04, 1) * 100; return `<div class="stat-bar" style="--v:${fill.toFixed(1)}%" title="${Number(value).toFixed(2)}"><span>${t(key)}</span><b>${Math.round(pct)}%</b><i></i></div>`; }).join('');
    }
    function vehicleBadge(style) {
        if (selectedCar.id === style.id)
            return `<span class="badge badge-equipped">${t('common.equipped')}</span>`;
        if (isVehicleOwned(style.id))
            return `<span class="badge badge-owned">${t('common.owned')}</span>`;
        return `<span class="badge badge-locked">${t('car.lockedPrice', { price: fmtCoins(style.price) })}</span>`;
    }
    function renderGarageStats() {
        const el = $opt('garageStats');
        if (!el)
            return;
        const total = CAR_DATA.length, ownedCars = CAR_DATA.filter(item => isVehicleOwned(item.id)), locked = total - ownedCars.length;
        const lockedPrice = CAR_DATA.filter(item => !isVehicleOwned(item.id)).reduce((sum, item) => sum + (Number(item.price) || 0), 0);
        const pct = Math.round(ownedCars.length / Math.max(1, total) * 100);
        el.innerHTML = `<div class="garage-stat coins"><span>${t('garage.coins')}</span><b>${fmtCoins(economy.coins)}</b><small>${t('garage.coinsSub')}</small></div><div class="garage-stat owned"><span>${t('garage.owned')}</span><b>${ownedCars.length}</b><small>${t('garage.progress', { pct })}</small><div class="progress"><i style="width:${pct}%"></i></div></div><div class="garage-stat locked"><span>${t('garage.locked')}</span><b>${locked}</b><small>${t('garage.lockedSub', { price: fmtCoins(lockedPrice) })}</small></div><div class="garage-stat total"><span>${t('garage.total')}</span><b>${total}</b><small>${t('garage.collection', { total })}</small></div>`;
        const title = $opt('garageBrowserTitle');
        if (title)
            title.textContent = t('garage.collection', { total });
    }
    function renderGarageSelection() {
        if (!$opt('garageGrid'))
            return;
        const index = garageViewCarIndex;
        const style = CAR_DATA[index];
        const owned = isVehicleOwned(style.id), equipped = selectedCar.id === style.id;
        $('garageCarIndex').textContent = t('garage.vehicleIndex', { no: String(index + 1).padStart(2, '0'), total: CAR_DATA.length });
        $('garageCarName').textContent = `${style.id} ${style.name}`;
        $('garageCarClass').textContent = `${style.className} · ${profileLabel(style.id)}`;
        $('garageCarDesc').textContent = `${carDescription(style)} ${profileDescription(style.id)}`;
        $('garageSpecs').innerHTML = performanceRows(style);
        $('garageSpecial').innerHTML = `<b>${t('stat.special')}</b>${style.specialAbility ? `${escapeHTML(abilityLabel(style))} · ${escapeHTML(abilityDescription(style))}` : escapeHTML(t('stat.noSpecial'))}`;
        const status = $('garageVehicleStatus');
        status.className = `garage-status ${equipped ? 'equipped' : owned ? 'owned' : 'locked'}`;
        status.textContent = equipped ? t('garage.status.equipped') : owned ? t('garage.status.owned') : t('garage.status.locked', { price: fmtCoins(style.price) });
        const confirm = $('garageConfirm');
        confirm.textContent = equipped ? t('garage.btn.equipped') : owned ? t('garage.btn.equip') : economy.coins >= style.price ? t('garage.btn.buy', { price: fmtCoins(style.price) }) : t('garage.btn.needCoins', { missing: fmtCoins(style.price - economy.coins) });
        confirm.disabled = equipped;
        confirm.dataset.state = equipped ? 'equipped' : owned ? 'owned' : economy.coins >= style.price ? 'buy' : 'insufficient';
        $('garageGrid').innerHTML = CAR_DATA.map((item, i) => { const has = isVehicleOwned(item.id), isEquipped = selectedCar.id === item.id; return `<button type="button" class="car-card ${i === index ? 'selected' : ''} ${has ? '' : 'locked'} ${isEquipped ? 'equipped' : ''}" data-car-index="${i}" aria-pressed="${i === index}"><span class="car-card-flag">${vehicleBadge(item)}</span><div class="car-swatch">${carSwatchSVG(item)}</div><div class="car-card-name">${item.id} · ${escapeHTML(item.name)}</div><div class="car-card-type">${escapeHTML(item.className)} · ${escapeHTML(profileLabel(item.id))}</div><div class="car-card-bottom"><span class="car-card-free">${isEquipped ? t('common.equipped') : (has ? t('common.owned') : `${fmtCoins(item.price)} COINS`)}</span><span class="car-card-num">${String(i + 1).padStart(2, '0')} / ${CAR_DATA.length}</span></div></button>`; }).join('');
        $('garageGrid').querySelectorAll('[data-car-index]').forEach(button => button.addEventListener('click', () => { garageViewCarIndex = Number(button.dataset.carIndex); renderGarageSelection(); showVehiclePreview('garagePreviewHost', garageViewCarIndex); }));
        renderGarageStats();
        if ($opt('hudCarName'))
            $opt('hudCarName').textContent = selectedCar.id;
    }
    function enterGarage(carIndex) {
        if (isRaceActive())
            return;
        gameState = 'garage';
        gameMode = 'timeattack';
        aiFleet.visible = false;
        garageStage.visible = true;
        garageViewCarIndex = Number.isInteger(carIndex) ? clampTrackIndex(carIndex, CAR_DATA.length) : selectedCarIndex;
        setScreen('garage');
        $('hud').style.display = 'none';
        $('soundBtn').style.display = 'none';
        car.position.set(garageCenter.x, .2, garageCenter.z);
        car.rotation.y = initialFrameForGarage.tangent ? Math.atan2(-initialFrameForGarage.tangent.x, -initialFrameForGarage.tangent.z) : 0;
        camera.position.set(garageCenter.x - 17, 7.2, garageCenter.z + 18);
        camera.lookAt(garageTarget);
        camera.fov = 48;
        camera.updateProjectionMatrix();
        renderGarageSelection();
        showVehiclePreview('garagePreviewHost', garageViewCarIndex);
    }
    function leaveGarage() {
        garageStage.visible = false;
        gameState = 'menu';
        distanceAlong = 0;
        raceStartDistance = 0;
        laneOffset = 0;
        vehicleYaw = trackYawAt(0);
        speed = 0;
        nitro = .35;
        camera.fov = 70;
        camera.updateProjectionMatrix();
    }
    function updateGarage(dt) {
        car.position.set(garageCenter.x, .2, garageCenter.z);
        car.rotation.y += dt * .24;
        const time = performance.now() * .00016;
        camera.position.set(garageCenter.x - Math.cos(time) * 17, 7.0 + Math.sin(time * 1.7) * .55, garageCenter.z + Math.sin(time) * 17);
        camera.lookAt(garageTarget);
        if (underGlow)
            underGlow.intensity = 24;
    }
    // ---------- 2.2.2 setup-screen car selection (Time Attack / Grand Prix) ----------
    let setupViewCarIndex = selectedCarIndex;
    function renderCarStrip(prefix) {
        const strip = $opt(`${prefix}CarStrip`);
        if (!strip)
            return;
        strip.innerHTML = CAR_DATA.map((item, i) => { const has = isVehicleOwned(item.id), isEquipped = selectedCar.id === item.id; const state = isEquipped ? t('common.equipped') : has ? t('common.owned') : `${fmtCoins(item.price)} COINS`; return `<button type="button" class="car-chip ${i === setupViewCarIndex ? 'selected' : ''} ${has ? '' : 'locked'} ${isEquipped ? 'equipped' : ''}" data-car-index="${i}" role="option" aria-selected="${i === setupViewCarIndex}" title="${escapeHTML(`${item.id} ${item.name}`)}"><span class="car-chip-art">${carSwatchSVG(item)}</span><span class="car-chip-id">${item.id}</span><span class="car-chip-name">${escapeHTML(item.name)}</span><span class="car-chip-state">${state}</span></button>`; }).join('');
        strip.querySelectorAll('[data-car-index]').forEach(button => button.addEventListener('click', () => chooseSetupCar(Number(button.dataset.carIndex))));
    }
    function renderCarSummary(prefix) {
        const el = $opt(`${prefix}CarSummary`);
        if (!el)
            return;
        const index = setupViewCarIndex, item = CAR_DATA[index], has = isVehicleOwned(item.id);
        el.innerHTML = `<div class="car-summary-head"><div><div class="car-summary-name">${item.id} ${escapeHTML(item.name)}</div><div class="car-summary-class">${escapeHTML(item.className)} · ${escapeHTML(profileLabel(item.id))}</div></div>${vehicleBadge(item)}</div><div class="stat-bars compact">${performanceRows(item, true)}</div>${has ? '' : `<div class="car-summary-note">${t('car.viewing')}</div><div><button type="button" class="ghost-btn" data-open-garage="${index}">${t('car.buyInGarage')}</button></div>`}`;
        el.querySelector('[data-open-garage]')?.addEventListener('click', () => navigateTo('garage', { carIndex: index }));
    }
    function chooseSetupCar(index) {
        setupViewCarIndex = clampTrackIndex(index, CAR_DATA.length);
        const item = CAR_DATA[setupViewCarIndex];
        if (isVehicleOwned(item.id) && selectedCar.id !== item.id) {
            if (selectCar(setupViewCarIndex, true))
                showToast(t('car.equippedToast', { name: item.name, label: profileLabel(item.id) }));
        }
        refreshCarViews();
    }
    function activeSetupPrefix() { return activeScreen === 'timeattack' ? 'ta' : activeScreen === 'grandprix' ? 'gp' : ''; }
    /** Re-render every car-dependent view on the visible screen (strip, summary, preview, garage). */
    function refreshCarViews() {
        updateMenuMeta();
        const prefix = activeSetupPrefix();
        if (prefix) {
            renderCarStrip(prefix);
            renderCarSummary(prefix);
            showVehiclePreview(`${prefix}PreviewHost`, setupViewCarIndex);
        }
        else if (activeScreen === 'garage')
            renderGarageSelection();
    }
    // ---------- 2.2.2 screen navigation ----------
    const SCREEN_IDS = { menu: 'menuScreen', timeattack: 'timeAttackScreen', grandprix: 'grandPrixScreen', garage: 'garageScreen', settings: 'settingsScreen', secretPassword: 'secretPasswordScreen', secretCoins: 'secretCoinScreen' };
    let secretCoinUI = null;
    let activeScreen = 'menu';
    const screenHistory = [];
    function isRaceActive() { return gameState === 'racing' || gameState === 'countdown' || gameState === 'paused' || gameState === 'podium' || gameState === 'finished'; }
    function setScreen(name) {
        for (const [key, id] of Object.entries(SCREEN_IDS)) {
            const el = $opt(id);
            if (el)
                el.style.display = key === name ? 'flex' : 'none';
        }
        // 2.2.4: leaving the main menu resets the hidden coin-click sequence; leaving the producer re-locks it.
        if (name !== 'menu')
            secretCoinUI?.resetMenu();
        if (activeScreen === 'secretCoins' && name !== 'secretCoins')
            secretCoinUI?.lock();
        activeScreen = name;
        document.body.dataset.screen = name;
        if (!['timeattack', 'grandprix', 'garage'].includes(name))
            hideVehiclePreview();
    }
    function enterScreen(name, options = {}) {
        if (activeScreen === 'garage' && name !== 'garage')
            leaveGarage();
        if (name === 'garage')
            return enterGarage(options.carIndex);
        if (name === 'timeattack')
            return enterTimeAttack();
        if (name === 'grandprix')
            return enterGrandPrix();
        if (name === 'settings')
            return enterSettings();
        if (name === 'secretPassword') {
            if (!isRaceActive())
                gameState = 'menu';
            setScreen('secretPassword');
            secretCoinUI?.preparePasswordScreen();
            setTimeout(() => $opt('secretPasswordInput')?.focus(), 0);
            return;
        }
        if (name === 'secretCoins') {
            if (!secretCoinUI?.unlocked)
                return enterMenu();
            if (!isRaceActive())
                gameState = 'menu';
            setScreen('secretCoins');
            updateEconomyUI();
            secretCoinUI.refresh();
            return;
        }
        return enterMenu();
    }
    function navigateTo(name, options = {}) {
        if (isRaceActive() || name === activeScreen && name !== 'garage')
            return;
        if (activeScreen !== 'race' && activeScreen !== name)
            screenHistory.push(activeScreen);
        enterScreen(name, options);
        playSfx('click');
    }
    function navigateBack() { if (isRaceActive())
        return; enterScreen(screenHistory.pop() || 'menu'); }
    function navigateHome() { if (isRaceActive())
        return; screenHistory.length = 0; enterScreen('menu'); }
    function enterMenu() {
        if (!isRaceActive())
            gameState = 'menu';
        setScreen('menu');
        updateMenuMeta();
    }
    function enterTimeAttack() {
        if (worldNeedsTimeAttackRebuild || selectedTrackIndex !== timeAttackTrackIndex)
            selectTrack(timeAttackTrackIndex, { silent: true });
        gameState = 'menu';
        gameMode = 'timeattack';
        aiFleet.visible = false;
        setupViewCarIndex = selectedCarIndex;
        setScreen('timeattack');
        renderTrackSelection();
        renderTrackDetail();
        refreshCarViews();
    }
    function enterGrandPrix() {
        gameState = 'menu';
        updateEconomyUI();
        setupViewCarIndex = selectedCarIndex;
        const saved = clamp(Number(localStorage.getItem('ur_gp_track_count') || 5), 2, 20);
        $('gpTrackCount').value = String(saved);
        if (gpRoute.length !== saved)
            generateGrandPrixRoute(saved);
        else
            renderGrandPrixRoute();
        setAIVehicleMode(aiVehicleMode, false);
        setScreen('grandprix');
        refreshCarViews();
    }
    function enterSettings() {
        gameState = 'menu';
        setScreen('settings');
        $('settingLanguage').value = getLanguage();
        $('settingSound').checked = soundEnabled;
        $('settingMusic').checked = localStorage.getItem('ur_music_enabled') !== 'false';
        $('settingEffects').checked = effectsEnabled;
        $('settingShake').checked = cameraShakeEnabled;
        $('settingVolume').value = audioVolume;
        $('volumeValue').textContent = `${Math.round(audioVolume * 100)}%`;
        $('settingQuality').value = graphicsQuality;
        window.__UR_SETTINGS__?.refresh();
    }
    function updateMenuMeta() {
        if (!uiReady)
            return;
        const set = (id, value) => { const el = $opt(id); if (el)
            el.textContent = value; };
        const no = String(timeAttackTrackIndex + 1).padStart(2, '0');
        set('menuTaMeta', t('menu.ta.meta', { no, name: TRACKS[timeAttackTrackIndex].name }));
        const count = clamp(Number(localStorage.getItem('ur_gp_track_count') || 5), 2, 20);
        set('menuGpMeta', t('menu.gp.meta', { count, difficulty: difficultyLabel($opt('difficultySelect')?.value || 'normal'), round: economy.gpRound }));
        set('menuGarageMeta', t('menu.garage.meta', { owned: CAR_DATA.filter(item => isVehicleOwned(item.id)).length, total: CAR_DATA.length }));
        set('menuSettingsMeta', t('menu.settings.meta', { language: getLanguageLabel(getLanguage()) }));
        set('menuCarName', `${selectedCar.id} ${selectedCar.name}`);
        set('menuCarClass', `${selectedCar.className} · ${profileLabel(selectedCar.id)}`);
        const swatch = $opt('menuCarSwatch');
        if (swatch)
            swatch.innerHTML = carSwatchSVG(selectedCar);
    }
    function renderGpRewards() {
        const grid = $opt('gpRewardGrid');
        if (!grid)
            return;
        const round = economy.gpRound, diffValue = $opt('difficultySelect')?.value || 'normal';
        const multiplier = { easy: .88, normal: 1, hard: 1.12, expert: 1.25 }[diffValue] || 1;
        const winBonus = Math.round((GP_ROUND_REWARDS[round - 1] || 100) * multiplier);
        const cells = [
            [t('gp.winReward'), `${fmtCoins(winBonus)} COINS · ${difficultyLabel(diffValue)}`, false],
            [t('gp.top10'), `+${fmtCoins(GP_TOP10_BONUS)} COINS`, false],
            [t('gp.positionRewards'), t('gp.positionRewardsValue', { p1: GP_POSITION_REWARDS[0], p2: GP_POSITION_REWARDS[1], p3: GP_POSITION_REWARDS[2], p4: GP_POSITION_REWARDS[3], p7: GP_POSITION_REWARDS[6] }), true],
            [t('gp.completion'), t('gp.completionValue', { base: GP_COMPLETION_BASE }), false],
            [t('gp.points'), GP_POSITION_POINTS.join(' · '), false]
        ];
        grid.innerHTML = cells.map(([label, value, wide]) => `<div class="detail-cell ${wide ? 'wide' : ''}"><span>${label}</span><b>${value}</b></div>`).join('');
        const count = clamp(Number($opt('gpTrackCount')?.value) || 5, 2, 20);
        // Same formula as gpRunReward() for a P1 finish, so the estimate never promises more than is paid.
        const maxWin = GP_POSITION_REWARDS[0] + GP_TOP10_BONUS + winBonus + (GP_COMPLETION_BASE + Math.max(2, count) * 5) + Math.min(200, economy.winStreak * 25) + (round === 10 ? 1500 : 0);
        const estimate = $opt('gpEstimate');
        if (estimate)
            estimate.textContent = t('gp.estimate', { count, reward: fmtCoins(maxWin) });
    }
    // Tire smoke puffs, kept lightweight and recycled.
    const smokeGeo = new THREE.SphereGeometry(.34, 7, 6);
    const smokeMat = new THREE.MeshBasicMaterial({ color: 0xb7d7e7, transparent: true, opacity: .24, depthWrite: false });
    const smokePool = [];
    for (let i = 0; i < 46; i++) {
        const m = new THREE.Mesh(smokeGeo, smokeMat.clone());
        m.visible = false;
        scene.add(m);
        smokePool.push({ mesh: m, life: 0 });
    }
    let smokeCursor = 0, smokeSpawn = 0;
    function spawnSmoke() { for (const x of [-1.05, 1.05]) {
        const item = smokePool[smokeCursor++ % smokePool.length];
        item.life = 1.15;
        item.mesh.visible = true;
        const f = trackFrameAt(distanceAlong);
        const p = f.p.clone().addScaledVector(f.right, laneOffset + x);
        p.addScaledVector(f.tangent, -5);
        p.y = f.p.y + .55;
        item.mesh.position.copy(p);
        item.mesh.scale.setScalar(.7 + Math.random() * .35);
        item.mesh.material.opacity = .2;
    } }
    // Skid trails as a ring buffer of short dark marks.
    const skidMax = 700;
    const skidPositions = new Float32Array(skidMax * 2 * 3);
    const skidGeo = new THREE.BufferGeometry();
    skidGeo.setAttribute('position', new THREE.BufferAttribute(skidPositions, 3));
    skidGeo.setDrawRange(0, 0);
    const skidMat = new THREE.LineBasicMaterial({ color: 0x060b12, transparent: true, opacity: .42 });
    const skidLine = new THREE.LineSegments(skidGeo, skidMat);
    skidLine.frustumCulled = false;
    scene.add(skidLine);
    let skidCount = 0, skidAccumulator = 0;
    function addSkid() { const f = trackFrameAt(distanceAlong); for (const side of [-1, 1]) {
        const p = f.p.clone().addScaledVector(f.right, laneOffset + side * 1.0).addScaledVector(f.tangent, -2.8);
        const i = (skidCount++ % skidMax) * 6;
        skidPositions[i] = p.x;
        skidPositions[i + 1] = f.p.y + .09;
        skidPositions[i + 2] = p.z;
        skidPositions[i + 3] = p.x - f.tangent.x * 2;
        skidPositions[i + 4] = f.p.y + .09;
        skidPositions[i + 5] = p.z - f.tangent.z * 2;
    } skidGeo.attributes.position.needsUpdate = true; skidGeo.setDrawRange(0, Math.min(skidCount, skidMax) * 2); }
    let steerInput = 0, playerDriftSlip = 0;
    const STEER_RISE_RATE = 6.5, STEER_RETURN_RATE = 9, STEER_FULL_AUTHORITY_SPEED = 9, WALL_SCRUB_DECEL = 40;
    // 2.2.1 STEERING_STRENGTH (1.05) is now folded into STEERING_YAW_RATE_CURVE (DriftSystem.ts).
    // 2.2.4 drift tuning (see DriftSystem.ts speed curves for steering/drift-angle bands).
    const DRIFT_ANGLE_MAX_RATE = 1.35, DRIFT_ANGLE_RECOVER_RATE = 1.1;
    function smoothstep01(x) { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); }
    // 2.2.1 camera tuning. The chase camera absorbs this share of every collision-induced heading/lateral jump
    // (2.2.0: 0 → camera followed 100% instantly), then eases back. Physics is not changed.
    const CAMERA_IMPACT_DAMPING = .20, CAMERA_IMPACT_RECOVERY = .16, CAMERA_IMPACT_MAX_YAW = .09, CAMERA_IMPACT_MAX_LATERAL = .35;
    let cameraImpactYaw = 0, cameraImpactLateral = 0;
    function registerCameraImpact(yawJump, lateralJump) {
        // Offsets are capped so repeated hits cannot accumulate into a larger camera swing.
        cameraImpactYaw = clamp(cameraImpactYaw - yawJump * CAMERA_IMPACT_DAMPING, -CAMERA_IMPACT_MAX_YAW, CAMERA_IMPACT_MAX_YAW);
        cameraImpactLateral = clamp(cameraImpactLateral - lateralJump * CAMERA_IMPACT_DAMPING, -CAMERA_IMPACT_MAX_LATERAL, CAMERA_IMPACT_MAX_LATERAL);
    }
    function approachValue(current, target, maxDelta) { return current < target ? Math.min(target, current + maxDelta) : Math.max(target, current - maxDelta); }
    let distanceAlong = 0, speed = 0, laneOffset = 0, vehicleYaw = 0, vehicleYawRate = 0, driftAngle = 0, nitro = .35, boostTimer = 0, driftTime = 0, drifting = false, driftQualityTime = 0, driftQualityElapsed = 0, playerPreviousDistance = 0, playerPreviousLaneOffset = 0;
    let reversing = false;
    let elapsed = 0, bestTime = Number(localStorage.getItem(trackBestKey()) || (selectedTrackIndex === 0 ? localStorage.getItem('ur_neon_best') : '0') || 0), gameState = 'menu', countdownElapsed = 0, finishTime = 0, cameraMode = 0, toastTimer = 0;
    let playerSpecialTimer = 0, playerSpecialCooldown = 0, playerCruiseTimer = 0, playerDriftExitTimer = 0, playerAbilityName = '';
    let gameMode = 'timeattack', totalLaps = 1, difficulty = 'normal', raceStartDistance = 0, playerHitCooldown = 0, barrierHitCooldown = 0;
    let gpRoute = [], gpStageIndex = 0, gpCompletedDistance = 0, gpTotalRaceDistance = 0, gpRunId = '', timeAttackRunId = '';
    function grandPrixStageTriggerDistance() { return getGrandPrixStageTriggerDistance(trackLength, gpStageIndex, gpRoute.length); }
    function grandPrixExpectedTotal() { return getGrandPrixExpectedTotal(trackLength, gpStageIndex, gpRoute.length, gpCompletedDistance); }
    let playerFinished = false, playerFinishTime = null, playerFinishWait = 0;
    const PHYSICS_FIXED_DT = GAME_CONFIG.fixedDeltaSeconds, MAX_PHYSICS_STEPS = GAME_CONFIG.maxCatchUpSteps;
    const physicsLoop = new FixedTimestepLoop(PHYSICS_FIXED_DT, MAX_PHYSICS_STEPS);
    const inputManager = new InputManager();
    function updateSpeedDisplay() { const text = speedKmhText(speed); $('speedNum').textContent = text; $('topSpeed').textContent = text; }
    let engineCtx = null, engineOsc = null, engineGain = null, engineFilter = null, sfxBus = null;
    let soundEnabled = localStorage.getItem('ur_sound_enabled') !== 'false';
    let audioVolume = clamp(Number(localStorage.getItem('ur_volume') ?? .75), 0, 1);
    let effectsEnabled = localStorage.getItem('ur_effects') !== 'false';
    let cameraShakeEnabled = localStorage.getItem('ur_camera_shake') !== 'false';
    let graphicsQuality = localStorage.getItem('ur_graphics_quality') || 'normal';
    let wasDriftingAudio = false, wasUsingNitroAudio = false, lastCountdownCue = -1;
    const RACE_HISTORY_KEY = 'ur_race_history', RACE_STATS_KEY = 'ur_race_stats';
    let lastCompletedLap = 0, lapStartedAt = 0, completedLapTimes = [];
    selectCar(selectedCarIndex, false);
    function initAudio() { if (engineCtx)
        return; try {
        engineCtx = new (window.AudioContext || window.webkitAudioContext)();
        engineOsc = engineCtx.createOscillator();
        engineOsc.type = 'sawtooth';
        engineFilter = engineCtx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 350;
        engineGain = engineCtx.createGain();
        engineGain.gain.value = .0001;
        sfxBus = engineCtx.createGain();
        sfxBus.gain.value = audioVolume;
        engineOsc.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(engineCtx.destination);
        sfxBus.connect(engineCtx.destination);
        engineOsc.start();
    }
    catch (e) {
        console.warn('Audio unavailable', e);
    } }
    function updateAudio() { if (!engineCtx)
        return; if (engineCtx.state === 'suspended' && soundEnabled)
        engineCtx.resume(); const now = engineCtx.currentTime; engineOsc.type = selectedCar.wave; engineOsc.frequency.setTargetAtTime((48 + speed * 1.55 + (boostTimer > 0 ? 34 : 0)) * selectedCar.pitch, now, .08); engineFilter.frequency.setTargetAtTime(240 + speed * 10 + (boostTimer > 0 ? 1300 : 0), now, .09); const target = soundEnabled && gameState === 'racing' ? .025 + speed / 6000 : .0001; engineGain.gain.setTargetAtTime(target * audioVolume, now, .12); if (sfxBus)
        sfxBus.gain.setTargetAtTime(soundEnabled ? audioVolume : 0, now, .05); }
    function playSfx(kind) { if (!soundEnabled || audioVolume <= .001)
        return; initAudio(); if (!engineCtx || !sfxBus)
        return; if (engineCtx.state === 'suspended')
        engineCtx.resume(); const now = engineCtx.currentTime; const presets = { count: { f: 620, to: 470, d: .12, w: 'sine', v: .22 }, go: { f: 520, to: 1040, d: .32, w: 'triangle', v: .32 }, driftOn: { f: 240, to: 145, d: .16, w: 'sawtooth', v: .12 }, driftOff: { f: 360, to: 560, d: .12, w: 'triangle', v: .12 }, nitro: { f: 180, to: 880, d: .42, w: 'sawtooth', v: .2 }, hit: { f: 115, to: 55, d: .16, w: 'square', v: .09 }, rail: { f: 175, to: 120, d: .09, w: 'triangle', v: .025 }, lap: { f: 680, to: 910, d: .18, w: 'sine', v: .2 }, finish: { f: 520, to: 1040, d: .7, w: 'triangle', v: .24 }, coin: { f: 740, to: 1480, d: .36, w: 'sine', v: .22 }, click: { f: 440, to: 520, d: .06, w: 'sine', v: .1 } }; const p = presets[kind] || presets.click; try {
        const osc = engineCtx.createOscillator(), gain = engineCtx.createGain();
        osc.type = p.w;
        osc.frequency.setValueAtTime(p.f, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(35, p.to), now + p.d);
        gain.gain.setValueAtTime(.0001, now);
        gain.gain.exponentialRampToValueAtTime(p.v, now + .018);
        gain.gain.exponentialRampToValueAtTime(.0001, now + p.d);
        osc.connect(gain);
        gain.connect(sfxBus);
        osc.start(now);
        osc.stop(now + p.d + .025);
    }
    catch (e) {
        console.warn('SFX unavailable', e);
    } }
    function triggerFlash() { if (!effectsEnabled)
        return; const el = $('fxFlash'); if (!el)
        return; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
    function triggerShake() { if (!cameraShakeEnabled)
        return; const game = $('game'); game.classList.remove('screen-shake'); void game.offsetWidth; game.classList.add('screen-shake'); }
    function setSoundEnabled(value) { soundEnabled = !!value; localStorage.setItem('ur_sound_enabled', String(soundEnabled)); $('soundBtn').textContent = t(soundEnabled ? 'hud.soundOn' : 'hud.soundOff'); if (engineGain && engineCtx)
        engineGain.gain.setTargetAtTime(soundEnabled && gameState === 'racing' ? .025 + speed / 6000 : 0.0001, engineCtx.currentTime, .08); if (sfxBus && engineCtx)
        sfxBus.gain.setTargetAtTime(soundEnabled ? audioVolume : 0, engineCtx.currentTime, .08); if (!soundEnabled)
        podiumAudio?.stop(); }
    function applyGraphicsQuality() { renderer.setPixelRatio(getRendererPixelRatio(graphicsQuality, devicePixelRatio || 1, window.__UR_RENDER_SCALE__ || 1) * (podiumResolution?.scale ?? 1)); renderer.shadowMap.enabled = false; renderer.shadowMap.type = graphicsQuality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; renderer.setSize(innerWidth, innerHeight, false); }
    function showToast(message) { $('toast').textContent = message; $('toast').classList.add('show'); toastTimer = 1.8; }
    function updateBestUI() { $('bestTime').textContent = bestTime > 0 ? fmtTime(bestTime) : '--:--.---'; }
    function safeReadJSON(key, fallback) { try {
        const value = JSON.parse(localStorage.getItem(key));
        return value === null || value === undefined ? fallback : value;
    }
    catch {
        return fallback;
    } }
    function safeWriteJSON(key, value) { try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    }
    catch (e) {
        console.warn('Could not save', key, e);
        showToast(t('toast.storage'));
        return false;
    } }
    function escapeHTML(value) { return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
    function renderRecords() {
        const stats = safeReadJSON(RACE_STATS_KEY, { races: 0, timeAttacks: 0, grandPrix: 0, wins: 0, podiums: 0, totalTime: 0, totalDistance: 0, newRecords: 0 });
        const history = safeReadJSON(RACE_HISTORY_KEY, []);
        const trackRecords = TRACKS.map((track, i) => ({ track, i, time: trackBestTime(i) }));
        const setStat = (label, value, sub) => `<div class="record-stat"><span>${label}</span><strong>${value}</strong><small>${sub}</small></div>`;
        const best = trackRecords.filter(x => x.time > 0).sort((a, b) => a.time - b.time)[0];
        const seasonRows = getCareerClassification().slice(0, 10).map((row, index) => `<div class="classification-row"><span>${String(index + 1).padStart(2, '0')} &nbsp; ${row.id === 'player' ? escapeHTML(t('finish.you')) : escapeHTML(row.name)}</span><span>${row.points} PTS · ${row.wins} W · ${row.completedRaces} FIN · ${Number.isFinite(row.bestLapTime) ? fmtTime(row.bestLapTime) : '—'}</span></div>`).join('');
        $('recordsCareer').innerHTML = seasonRows || '<p>' + escapeHTML(t('finish.noSeason')) + '</p>';
        $('recordsStats').innerHTML = [setStat(t('records.completed'), stats.races || 0, `TA ${stats.timeAttacks || 0} · GP ${stats.grandPrix || 0}`), setStat(t('records.gpWins'), stats.wins || 0, t('records.podiums', { count: stats.podiums || 0 })), setStat(t('records.trackRecordsStat'), trackRecords.filter(x => x.time > 0).length + '/' + TRACKS.length, t('records.personalBests')), setStat(t('records.totalTime'), fmtTime(stats.totalTime || 0), best ? t('records.bestOn', { name: escapeHTML(best.track.name) }) : t('records.noRecordYet'))].join('');
        $('trackRecords').innerHTML = `<table class="records-table"><thead><tr><th>${t('records.th.track')}</th><th>${t('records.th.style')}</th><th>${t('records.th.best')}</th></tr></thead><tbody>` + trackRecords.map(({ track, i, time }) => `<tr><td>${String(i + 1).padStart(2, '0')} · ${escapeHTML(track.name)}</td><td>${escapeHTML(trackTypeTag(track.type))}</td><td>${time > 0 ? fmtTime(time) : '--:--.---'}</td></tr>`).join('') + '</tbody></table>';
        const locale = getDateLocale();
        $('recentRaces').innerHTML = history.length ? history.slice(0, 10).map(r => `<div class="recent-item"><div><b>${escapeHTML(r.track || t('records.unknownTrack'))}</b><small>${r.mode === 'grandprix' ? t('mode.gp') : t('mode.ta')} · ${escapeHTML(r.car || 'CAR')} · ${new Date(r.at || Date.now()).toLocaleDateString(locale)}</small><small>${r.mode === 'grandprix' ? t('records.gpEntry', { position: r.position ? t('position.ordinal', { position: r.position }) : '-', count: r.trackCount || r.laps || 3, difficulty: escapeHTML(difficultyLabel(r.difficulty || 'normal')) }) : t('records.taEntry')}</small></div><strong>${fmtTime(Number(r.time) || 0)}</strong></div>`).join('') : `<div class="records-empty">${t('records.empty')}</div>`;
        $('achievementList').innerHTML = window.__UR_RENDER_ACHIEVEMENTS__?.() || '';
    }
    // Records and How-to are overlays on top of the current screen, so closing them returns to where the player was.
    function openRecords() { renderRecords(); $('recordsScreen').style.display = 'flex'; }
    function closeRecords() { $('recordsScreen').style.display = 'none'; }
    function isOverlayOpen(id) { return $opt(id)?.style.display === 'flex'; }
    function saveRaceResult(position, isBest) { const stats = safeReadJSON(RACE_STATS_KEY, { races: 0, timeAttacks: 0, grandPrix: 0, wins: 0, podiums: 0, totalTime: 0, totalDistance: 0, newRecords: 0 }); stats.races = (stats.races || 0) + 1; stats.totalTime = (stats.totalTime || 0) + finishTime; stats.totalDistance = (stats.totalDistance || 0) + (gameMode === 'grandprix' ? gpTotalRaceDistance : trackLength * totalLaps); if (gameMode === 'grandprix') {
        stats.grandPrix = (stats.grandPrix || 0) + 1;
        if (position === 1)
            stats.wins = (stats.wins || 0) + 1;
        if (position <= 3)
            stats.podiums = (stats.podiums || 0) + 1;
        const gpKey = `ur_best_gp_${gpRoute.length}_${difficulty}`;
        try {
            const old = Number(localStorage.getItem(gpKey) || 0);
            if (!old || finishTime < old)
                localStorage.setItem(gpKey, String(finishTime));
        }
        catch (error) {
            console.warn('Could not save Grand Prix record', error);
        }
    }
    else {
        stats.timeAttacks = (stats.timeAttacks || 0) + 1;
        if (isBest)
            stats.newRecords = (stats.newRecords || 0) + 1;
    } safeWriteJSON(RACE_STATS_KEY, stats); const entry = { at: Date.now(), mode: gameMode, track: gameMode === 'grandprix' ? (TRACKS[gpRoute[0]]?.name || selectedTrack.name) : selectedTrack.name, trackIndex: selectedTrackIndex, trackCount: gameMode === 'grandprix' ? gpRoute.length : 1, route: gameMode === 'grandprix' ? gpRoute.map(i => TRACKS[i].name) : [selectedTrack.name], car: selectedCar.id, carIndex: selectedCarIndex, time: finishTime, position, laps: totalLaps, difficulty: gameMode === 'grandprix' ? difficulty : '-', bestLap: completedLapTimes.length ? Math.min(...completedLapTimes) : finishTime }; const history = safeReadJSON(RACE_HISTORY_KEY, []); history.unshift(entry); safeWriteJSON(RACE_HISTORY_KEY, history.slice(0, 40)); }
    updateBestUI();
    $('soundBtn').textContent = t(soundEnabled ? 'hud.soundOn' : 'hud.soundOff');
    applyGraphicsQuality();
    const mapCtx = $('mapCanvas').getContext('2d');
    function rebuildMapCache() {
        const c = $('mapCanvas'), w = c.width, h = c.height, pts = [];
        for (let i = 0; i <= 260; i++)
            pts.push(trackCurve.getPointAt(i / 260));
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of pts) {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minZ = Math.min(minZ, p.z);
            maxZ = Math.max(maxZ, p.z);
        }
        const sx = (w - 36) / Math.max(1, maxX - minX), sy = (h - 30) / Math.max(1, maxZ - minZ), scale = Math.min(sx, sy), ox = (w - (maxX - minX) * scale) / 2, oy = (h - (maxZ - minZ) * scale) / 2;
        const points = pts.map(p => ({ x: ox + (p.x - minX) * scale + 18, y: h - (oy + (p.z - minZ) * scale + 15) }));
        mapCache = { points, scale, ox, oy, minX, minZ, w, h };
    }
    function mapPointAtDistance(distance) { const c = mapCache; if (!c)
        return { x: 0, y: 0 }; const t = (((distance % trackLength) + trackLength) % trackLength) / trackLength; const i = t * 260, lo = Math.floor(i), f = i - lo, a = c.points[lo], b = c.points[Math.min(260, lo + 1)]; return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; }
    function drawMap() {
        const c = $('mapCanvas'), w = c.width, h = c.height;
        if (!mapCache || mapCache.w !== w || mapCache.h !== h)
            rebuildMapCache();
        mapCtx.clearRect(0, 0, w, h);
        mapCtx.fillStyle = 'rgba(4,10,19,.1)';
        mapCtx.fillRect(0, 0, w, h);
        const pts = mapCache.points;
        mapCtx.beginPath();
        pts.forEach((p, i) => { if (i === 0)
            mapCtx.moveTo(p.x, p.y);
        else
            mapCtx.lineTo(p.x, p.y); });
        mapCtx.closePath();
        mapCtx.strokeStyle = 'rgba(74,123,157,.32)';
        mapCtx.lineWidth = 14;
        mapCtx.stroke();
        mapCtx.strokeStyle = 'rgba(71,222,255,.86)';
        mapCtx.lineWidth = 2.1;
        mapCtx.stroke();
        if (gameMode === 'grandprix' && aiFleet.visible) {
            for (const rival of aiCars) {
                if (rival.finished)
                    continue;
                const rp = mapPointAtDistance(rival.distance);
                mapCtx.beginPath();
                mapCtx.arc(rp.x, rp.y, 2.5, 0, Math.PI * 2);
                mapCtx.fillStyle = '#ff679e';
                mapCtx.fill();
            }
        }
        const q = mapPointAtDistance(distanceAlong);
        mapCtx.beginPath();
        mapCtx.arc(q.x, q.y, 5, 0, Math.PI * 2);
        mapCtx.fillStyle = '#fff';
        mapCtx.fill();
        mapCtx.strokeStyle = '#43eaff';
        mapCtx.lineWidth = 2;
        mapCtx.stroke();
    }
    updateTrackUI();
    drawMap();
    function cornerFactorAt(distance) { const t = (((distance % trackLength) + trackLength) % trackLength) / trackLength; const ahead = trackCurve.getTangentAt((t + 34 / trackLength) % 1).normalize(); const behind = trackCurve.getTangentAt((t - 34 / trackLength + 1) % 1).normalize(); const angle = Math.acos(clamp(ahead.dot(behind), -1, 1)); return clamp(1 - angle * 1.35, .70, 1); }
    function getCornerFactor() { return cornerFactorAt(distanceAlong); }
    function shortestTrackDelta(a, b) { const d = b - a; if (gameMode === 'grandprix')
        return d; return ((d + trackLength / 2) % trackLength + trackLength) % trackLength - trackLength / 2; }
    function resetCar(full = false) { if (full) {
        distanceAlong = raceStartDistance;
        speed = 0;
        reversing = false;
        elapsed = 0;
        nitro = .35;
    }
    else {
        speed *= .55;
    } laneOffset = 0; vehicleYaw = trackYawAt(distanceAlong); vehicleYawRate = 0; steerInput = 0; playerDriftSlip = 0; cameraImpactYaw = 0; cameraImpactLateral = 0; driftAngle = 0; drifting = false; driftTime = 0; driftQualityTime = 0; driftQualityElapsed = 0; boostTimer = 0; barrierHitCooldown = 0; showToast(t('hud.carReset')); }
    function gridLaneForColumn(col) { return [-5.8, 0, 5.8][col]; }
    function setAICarPose(rival, dt = 0) { const f = trackFrameAt(rival.distance); const pos = f.p.clone().addScaledVector(f.right, rival.laneOffset); pos.y = f.p.y + .16; rival.root.position.copy(pos); const yaw = Math.atan2(-f.tangent.x, -f.tangent.z); rival.root.rotation.set(0, yaw + rival.driftAngle, rival.drifting ? -.045 * Math.sign(rival.driftAngle || 1) : 0); for (const w of rival.wheelPivots) {
        w.pivot.rotation.y = w.front ? -(rival.targetLane - rival.laneOffset) * .025 : 0;
        w.tire.rotation.x -= rival.speed * dt / .48;
    } }
    // 2.2.3a: grid slots for GRID_SIZE cars (3 per row, 12.2 m rows). The player keeps slot 13; AI fill the rest in order.
    const GRID_PLAYER_SLOT = 13, GRID_COLUMNS = 3, GRID_ROW_SPACING = 12.2;
    // QA counters only (two integer increments per contact); exposed via diagnostics.
    const raceContactStats = { aiAi: 0, playerAi: 0 };
    function aiGridSlot(i) { return i >= GRID_PLAYER_SLOT ? i + 1 : i; }
    function gridSlotsAreUnique() { const slots = new Set([GRID_PLAYER_SLOT]); for (let i = 0; i < aiCars.length; i++)
        slots.add(aiGridSlot(i)); return slots.size === GRID_SIZE && Math.max(...slots) === GRID_SIZE - 1; }
    function gridSnapshot() { return [{ id: 'player', slot: GRID_PLAYER_SLOT, row: Math.floor(GRID_PLAYER_SLOT / GRID_COLUMNS), col: GRID_PLAYER_SLOT % GRID_COLUMNS, distance: raceStartDistance, lane: laneOffset }, ...aiCars.map((r, i) => { const slot = aiGridSlot(i); return { id: r.id, slot, row: Math.floor(slot / GRID_COLUMNS), col: slot % GRID_COLUMNS, distance: r.startDistance, lane: r.baseLane }; })]; }
    function setupGrid() { const playerSlot = GRID_PLAYER_SLOT; const rowSpacing = GRID_ROW_SPACING; const playerRow = Math.floor(playerSlot / GRID_COLUMNS); raceStartDistance = -playerRow * rowSpacing; distanceAlong = raceStartDistance; playerPreviousDistance = distanceAlong; laneOffset = gridLaneForColumn(playerSlot % GRID_COLUMNS); playerPreviousLaneOffset = laneOffset; vehicleYaw = trackYawAt(distanceAlong); for (let i = 0; i < aiCars.length; i++) {
        const slot = aiGridSlot(i);
        const row = Math.floor(slot / GRID_COLUMNS), col = slot % GRID_COLUMNS;
        const rival = aiCars[i];
        rival.startDistance = -row * rowSpacing;
        rival.distance = rival.startDistance;
        rival.previousDistance = rival.distance;
        rival.previousLaneOffset = rival.laneOffset;
        rival.baseLane = gridLaneForColumn(col);
        rival.targetLane = rival.baseLane;
        rival.laneOffset = clamp(rival.baseLane, -roadLaneLimit(rival.style), roadLaneLimit(rival.style));
        rival.speed = 0;
        rival.nitro = .22 + (i % 5) * .09;
        rival.nitroTimer = 0;
        rival.drifting = false;
        rival.wasDrifting = false;
        rival.driftExitTimer = 0;
        rival.barrierHitCooldown = 0;
        rival.specialTimer = 0;
        rival.specialCooldown = 0;
        rival.cruiseTimer = 0;
        rival.launchTimer = rival.special === 'street-falcon' ? 3 : 0;
        rival.driftAngle = 0;
        rival.overtakeCooldown = 0;
        rival.finished = false;
        rival.finishQueued = false;
        rival.retired = false;
        rival.finishTime = null;
        rival.bestLapTime = null;
        rival.progress = 0;
        rival.root.visible = true;
        setAICarPose(rival, 0);
    } }
    function beginRace(mode = 'timeattack', reuseGrandPrixRoute = false) {
        inputManager.clear();
        resetRaceFlow();
        gameMode = mode;
        difficulty = $('difficultySelect').value;
        playerFinished = false;
        playerFinishTime = null;
        playerFinishWait = 0;
        physicsLoop.reset();
        vehicleYawRate = 0;
        steerInput = 0;
        playerDriftSlip = 0;
        cameraImpactYaw = 0;
        cameraImpactLateral = 0;
        timeAttackRunId = gameMode === 'timeattack' ? `ta-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` : '';
        if (gameMode !== 'grandprix' && (worldNeedsTimeAttackRebuild || selectedTrackIndex !== timeAttackTrackIndex))
            selectTrack(timeAttackTrackIndex, { silent: true });
        if (gameMode === 'grandprix') {
            gpRunId = `gp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            const requested = clamp(Number($('gpTrackCount')?.value || 5), 2, 20);
            if (!reuseGrandPrixRoute || gpRoute.length !== requested)
                generateGrandPrixRoute(requested);
            try {
                localStorage.setItem('ur_gp_track_count', String(gpRoute.length));
            }
            catch { }
            $('gpTrackCount').value = String(gpRoute.length);
            worldNeedsTimeAttackRebuild = true;
            gpStageIndex = 0;
            gpCompletedDistance = 0;
            gpTotalRaceDistance = 5400 + (gpRoute.length - 1) * 5400 * GP_STAGE_TRIGGER_RATIO;
            roadWidthMode = 'grandprix';
            if (selectedTrackIndex !== gpRoute[0] || builtRoadWidth !== roadWidthForMode('grandprix'))
                buildTrackWorld(gpRoute[0]);
            updateTrackUI();
            bestTime = Number(localStorage.getItem(trackBestKey()) || 0);
            totalLaps = gpRoute.length;
        }
        else {
            gpRoute = [];
            gpStageIndex = 0;
            gpCompletedDistance = 0;
            gpTotalRaceDistance = trackLength;
            totalLaps = 1;
        }
        initAudio();
        if (engineCtx && engineCtx.state === 'suspended')
            engineCtx.resume();
        speed = 0;
        reversing = false;
        updateSpeedDisplay();
        nitro = .35;
        boostTimer = 0;
        vehicleYawRate = 0;
        driftTime = 0;
        driftQualityTime = 0;
        driftQualityElapsed = 0;
        playerSpecialTimer = 0;
        playerSpecialCooldown = 0;
        playerCruiseTimer = 0;
        playerDriftExitTimer = 0;
        playerPreviousDistance = distanceAlong;
        elapsed = 0;
        drifting = false;
        driftAngle = 0;
        playerHitCooldown = 0;
        barrierHitCooldown = 0;
        completedLapTimes = [];
        lastCompletedLap = 0;
        lapStartedAt = 0;
        lastCountdownCue = -1;
        wasDriftingAudio = false;
        wasUsingNitroAudio = false;
        setSoundEnabled(soundEnabled);
        if (gameMode === 'grandprix') {
            setAIVehicleMode(aiVehicleMode, false);
            setupGrid();
            placeRaceGates();
            aiFleet.visible = true;
            $('raceStatusLabel').textContent = t('hud.position');
            $('positionSuffix').textContent = `/ ${GRID_SIZE}`;
            $('raceStatusLabel').style.color = '#8ea4bc';
            updateGrandPrixHud();
        }
        else {
            raceStartDistance = 0;
            distanceAlong = 0;
            laneOffset = 0;
            vehicleYaw = trackYawAt(0);
            aiFleet.visible = false;
            $('raceStatusLabel').textContent = t('hud.mode');
            $('positionSuffix').textContent = '';
            $('positionText').textContent = 'TA';
            $('lapCounterLabel').textContent = 'LAP';
            $('progressLabel').textContent = t('hud.lapProgress');
        }
        gameState = 'countdown';
        countdownElapsed = 0;
        garageStage.visible = false;
        setScreen('race');
        $('recordsScreen').style.display = 'none';
        $('howScreen').style.display = 'none';
        $('hud').style.display = 'block';
        $('soundBtn').style.display = 'block';
        $('countdown').style.display = 'flex';
        $('pauseScreen').style.display = 'none';
        $('finishScreen').style.display = 'none';
        $('resultReward').textContent = '';
        $('raceResults').style.display = 'none';
        if (gameMode !== 'grandprix') {
            const typeEl = document.querySelector('.top-right .track-type');
            if (typeEl)
                typeEl.textContent = `${trackText(selectedTrackIndex, 'environment').toUpperCase()} · TIME ATTACK`;
        }
        updateBestUI();
        $('lapCounter').textContent = gameMode === 'grandprix' ? `1 / ${gpRoute.length}` : '1 / 1';
        updateSpeedDisplay();
    }
    function getStandings() {
        if (gameMode === 'grandprix' && raceFlow.finalized && raceFlow.classification)
            return raceFlow.classification.map(r => ({ id: r.id, isPlayer: r.isPlayer, name: r.name, progress: r.courseDistance, speed: r.isPlayer ? speed : (aiCars.find(a => a.id === r.id)?.speed ?? 0), finished: r.finished, finishTime: r.finishTime, bestLapTime: r.bestLapTime }));
        return getLiveStandings();
    }
    function getLiveStandings() {
        const raceDistance = gameMode === 'grandprix' ? gpTotalRaceDistance : trackLength * totalLaps;
        const playerProgress = clamp(gpCompletedDistance + distanceAlong - raceStartDistance, 0, raceDistance);
        const racers = [{ id: 'player', isPlayer: true, name: 'YOU', progress: playerProgress, speed, finished: playerFinished, finishTime: playerFinished ? playerFinishTime : null, bestLapTime: completedLapTimes.length ? Math.min(...completedLapTimes) : null }];
        for (const rival of aiCars) {
            const progress = Math.min(raceDistance, gameMode === 'grandprix' ? rivalCourseDistance(rival) : gpCompletedDistance + rival.distance - rival.startDistance); // 2.2.5: same course reference as the player
            racers.push({ id: rival.id, isPlayer: false, name: rival.name, progress, speed: rival.speed, finished: !!rival.finished, finishTime: Number.isFinite(rival.finishTime) ? rival.finishTime : null, bestLapTime: Number.isFinite(rival.bestLapTime) ? rival.bestLapTime : null });
        }
        racers.sort((a, b) => {
            if (a.finished !== b.finished)
                return a.finished ? -1 : 1;
            if (a.finished && b.finished && Number.isFinite(a.finishTime) && Number.isFinite(b.finishTime) && Math.abs(a.finishTime - b.finishTime) > .0005)
                return a.finishTime - b.finishTime;
            if (Math.abs(a.progress - b.progress) > .05)
                return b.progress - a.progress;
            if (Number.isFinite(a.bestLapTime) && Number.isFinite(b.bestLapTime) && a.bestLapTime !== b.bestLapTime)
                return a.bestLapTime - b.bestLapTime;
            if (a.speed !== b.speed)
                return b.speed - a.speed;
            return String(a.id).localeCompare(String(b.id));
        });
        return racers;
    }
    function finishRace() {
        if (gameState === 'finished')
            return;
        gameState = 'finished';
        finishTime = elapsed;
        updateAudio();
        const isBest = bestTime === 0 || finishTime < bestTime;
        if (isBest) {
            bestTime = finishTime;
            try {
                localStorage.setItem(trackBestKey(), String(bestTime));
                if (selectedTrackIndex === 0)
                    localStorage.setItem('ur_neon_best', String(bestTime));
            }
            catch (error) {
                console.warn('Could not save personal best', error);
                showToast(t('toast.recordSaveFailed'));
            }
        }
        saveRaceResult(1, isBest);
        const taReward = timeAttackReward(timeAttackRunId);
        updateBestUI();
        renderRecords();
        playSfx('finish');
        triggerFlash();
        $('resultTime').textContent = fmtTime(finishTime);
        $('finishKicker').textContent = t('finish.taKicker');
        $('finishTitle').textContent = t('finish.courseComplete');
        $('finishMessage').textContent = t('finish.taMessage', { track: trackDisplayName(selectedTrackIndex) });
        $('resultTimeLabel').textContent = t('finish.taTimeLabel');
        $('resultBest').textContent = isBest ? t('finish.newBest') : t('finish.personalBest', { time: fmtTime(bestTime) });
        $('raceResults').style.display = 'none';
        $('resultSplits').innerHTML = completedLapTimes.map((lapTime, i) => `<span class="split-chip">${t('finish.splitLap')} ${i + 1}<b>${fmtTime(lapTime)}</b></span>`).join('');
        $('resultSummary').textContent = t('finish.taSummary', { time: fmtTime(finishTime), car: selectedCar.id, track: selectedTrack.name });
        const rewardPanel = $('resultReward');
        rewardPanel.classList.remove('bonus-pop');
        rewardPanel.textContent = `${t('reward.taBase', { base: taReward.base })}
${taReward.bonusTriggered ? t('reward.taBonus', { bonus: taReward.bonus }) : t('reward.taNoBonus')}
${t('reward.taTotal', { paid: taReward.paid, coins: fmtCoins(economy.coins) })}`;
        if (taReward.bonusTriggered) {
            rewardPanel.classList.add('bonus-pop');
            playSfx('coin');
            triggerFlash();
        }
        $('finishScreen').style.display = 'flex';
        $('speedFx').className = 'speed-fx';
    }
    function goToMenu() { inputManager.clear(); resetRaceFlow(); gameState = 'menu'; updateAudio(); gameMode = 'timeattack'; aiFleet.visible = false; if (worldNeedsTimeAttackRebuild || builtRoadWidth !== roadWidthForMode('timeattack'))
        selectTrack(timeAttackTrackIndex, { silent: true }); raceStartDistance = 0; distanceAlong = 0; speed = 0; updateSpeedDisplay(); laneOffset = 0; vehicleYaw = trackYawAt(0); elapsed = 0; updateTrackUI(); $('hud').style.display = 'none'; $('countdown').style.display = 'none'; $('pauseScreen').style.display = 'none'; $('finishScreen').style.display = 'none'; $('soundBtn').style.display = 'none'; $('speedFx').className = 'speed-fx'; $('lapProgressFill').style.width = '0%'; screenHistory.length = 0; activeScreen = 'race'; enterScreen('menu'); }
    function pauseRace() { if (gameState === 'racing') {
        inputManager.clear();
        physicsLoop.reset();
        gameState = 'paused';
        updateAudio();
        $('pauseScreen').style.display = 'flex';
    }
    else if (gameState === 'paused') {
        inputManager.clear();
        physicsLoop.reset();
        gameState = 'racing';
        updateAudio();
        $('pauseScreen').style.display = 'none';
    } }
    // ---------- 2.2.2 UI wiring ----------
    $('startBtn').addEventListener('click', () => navigateTo('timeattack'));
    $('aiStartBtn').addEventListener('click', () => navigateTo('grandprix'));
    $('garageBtn').addEventListener('click', () => navigateTo('garage'));
    $('settingsBtn').addEventListener('click', () => navigateTo('settings'));
    document.querySelectorAll('[data-nav="back"]').forEach(button => button.addEventListener('click', () => { playSfx('click'); navigateBack(); }));
    document.querySelectorAll('[data-nav="home"]').forEach(button => button.addEventListener('click', () => { playSfx('click'); navigateHome(); }));
    document.querySelectorAll('[data-track-filter]').forEach(button => button.addEventListener('click', () => { trackFilter = button.dataset.trackFilter; renderTrackSelection(); }));
    $('taStartBtn').addEventListener('click', () => beginRace('timeattack'));
    $('garageConfirm').addEventListener('click', () => {
        const item = CAR_DATA[garageViewCarIndex];
        if (isVehicleOwned(item.id)) {
            if (selectedCar.id !== item.id && selectCar(garageViewCarIndex, true)) {
                showToast(t('car.equippedToast', { name: item.name, label: profileLabel(item.id) }));
                renderGarageSelection();
            }
            return;
        }
        if (economy.coins < item.price) {
            showToast(t('garage.notEnough', { price: fmtCoins(item.price) }));
            return;
        }
        $('shopConfirmTitle').textContent = t('shop.title', { name: item.name });
        $('shopConfirmDescription').textContent = item.specialAbility ? `${abilityLabel(item)}: ${abilityDescription(item)}` : t('shop.desc');
        $('shopConfirmPrice').textContent = `${fmtCoins(item.price)} COINS`;
        $('shopConfirmBalance').textContent = `${fmtCoins(economy.coins - item.price)} COINS`;
        $('shopConfirmScreen').style.display = 'flex';
    });
    $('shopPurchaseCancel').addEventListener('click', () => $('shopConfirmScreen').style.display = 'none');
    $('shopPurchaseConfirm').addEventListener('click', () => {
        const item = CAR_DATA[garageViewCarIndex];
        const result = purchaseVehicle(item.id);
        $('shopConfirmScreen').style.display = 'none';
        if (!result.ok) {
            showToast(t(result.reason === 'insufficient-coins' ? 'shop.insufficient' : result.reason === 'already-owned' ? 'shop.alreadyOwned' : 'shop.failed'));
            renderGarageSelection();
            return;
        }
        renderGarageSelection();
        updateMenuMeta();
        showToast(t('shop.done', { name: item.name }));
    });
    (() => { const saved = localStorage.getItem('ur_ai_difficulty'); if (saved && ['easy', 'normal', 'hard', 'expert'].includes(saved))
        $('difficultySelect').value = saved; })();
    $('difficultySelect').addEventListener('change', e => { try {
        localStorage.setItem('ur_ai_difficulty', e.target.value);
    }
    catch { } renderGpRewards(); updateMenuMeta(); });
    $('gpTrackCount').addEventListener('change', () => { const count = clamp(Number($('gpTrackCount').value) || 5, 2, 20); $('gpTrackCount').value = String(count); try {
        localStorage.setItem('ur_gp_track_count', String(count));
    }
    catch { } ; generateGrandPrixRoute(count); updateMenuMeta(); });
    $('gpShuffleBtn').addEventListener('click', () => generateGrandPrixRoute(Number($('gpTrackCount').value) || 5));
    $('gpStartBtn').addEventListener('click', () => beginRace('grandprix', true));
    $('aiVehicleModeSelect').value = aiVehicleMode;
    setAIVehicleMode(aiVehicleMode, false);
    $('aiVehicleModeSelect').addEventListener('change', e => setAIVehicleMode(e.target.value, true));
    $('howBtn').addEventListener('click', () => $('howScreen').style.display = 'flex');
    $('closeHowBtn').addEventListener('click', () => $('howScreen').style.display = 'none');
    $('resumeBtn').addEventListener('click', pauseRace);
    $('restartPauseBtn').addEventListener('click', () => beginRace(gameMode, true));
    $('menuPauseBtn').addEventListener('click', goToMenu);
    $('againBtn').addEventListener('click', () => beginRace(gameMode, true));
    $('menuFinishBtn').addEventListener('click', goToMenu);
    $('gpSkipBtn').addEventListener('click', event => { event.currentTarget.blur(); requestGrandPrixSkip(); });
    $('podiumSkipBtn').addEventListener('click', () => {
        if (podium?.skip()) {
            podiumAudio?.stop();
            updatePodiumControls();
        }
    });
    $('podiumReplay').addEventListener('click', () => {
        if (gameState === 'podium' && !$('podiumReplay').disabled)
            beginRace('grandprix', true);
    });
    $('podiumHome').addEventListener('click', () => {
        if (gameState === 'podium' && !$('podiumHome').disabled)
            goToMenu();
    });
    $('soundBtn').addEventListener('click', () => { setSoundEnabled(!soundEnabled); if (soundEnabled)
        playSfx('click'); });
    $('recordsBtn').addEventListener('click', () => { playSfx('click'); openRecords(); });
    $opt('settingsRecordsBtn')?.addEventListener('click', () => { playSfx('click'); openRecords(); });
    $('closeRecords').addEventListener('click', closeRecords);
    $('closeRecordsBottom').addEventListener('click', closeRecords);
    $('settingLanguage').value = getLanguage();
    $('settingLanguage').addEventListener('change', e => setLanguage(e.target.value));
    $('settingSound').addEventListener('change', e => setSoundEnabled(e.target.checked));
    $('settingEffects').addEventListener('change', e => { effectsEnabled = e.target.checked; localStorage.setItem('ur_effects', String(effectsEnabled)); if (!effectsEnabled)
        $('speedFx').className = 'speed-fx'; });
    $('settingShake').addEventListener('change', e => { cameraShakeEnabled = e.target.checked; localStorage.setItem('ur_camera_shake', String(cameraShakeEnabled)); });
    $('settingVolume').addEventListener('input', e => { audioVolume = clamp(Number(e.target.value), 0, 1); localStorage.setItem('ur_volume', String(audioVolume)); $('volumeValue').textContent = `${Math.round(audioVolume * 100)}%`; if (audioVolume <= .001)
        podiumAudio?.stop(); if (engineCtx) {
        if (sfxBus)
            sfxBus.gain.setTargetAtTime(soundEnabled ? audioVolume : 0, engineCtx.currentTime, .04);
        if (engineGain)
            engineGain.gain.setTargetAtTime(soundEnabled && gameState === 'racing' ? .025 + speed / 6000 : .0001, engineCtx.currentTime, .08);
    } });
    $('settingQuality').addEventListener('change', e => { graphicsQuality = e.target.value; localStorage.setItem('ur_graphics_quality', graphicsQuality); applyGraphicsQuality(); showToast(t('settings.qualityToast', { quality: t(`quality.${graphicsQuality}`, undefined, graphicsQuality.toUpperCase()) })); });
    $('resetRecords').addEventListener('click', () => { if (!confirm(t('settings.resetConfirm')))
        return; for (let i = 0; i < TRACKS.length; i++)
        localStorage.removeItem(`ur_best_track_${i}`); localStorage.removeItem('ur_neon_best'); for (let count = 2; count <= 20; count++)
        for (const d of ['easy', 'normal', 'hard', 'expert'])
            localStorage.removeItem(`ur_best_gp_${count}_${d}`); localStorage.removeItem(RACE_HISTORY_KEY); localStorage.removeItem(RACE_STATS_KEY); bestTime = 0; updateBestUI(); renderRecords(); renderTrackSelection(); renderTrackDetail(); showToast(t('settings.resetDone')); });
    $('exportRecords').addEventListener('click', () => { const payload = { game: GAME_INFO.name, version: 5, exportedAt: new Date().toISOString(), stats: safeReadJSON(RACE_STATS_KEY, {}), history: safeReadJSON(RACE_HISTORY_KEY, []), trackRecords: TRACKS.map((track, i) => ({ track: track.name, best: Number(localStorage.getItem(`ur_best_track_${i}`) || 0) })) }; const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'grandprix26-records.json'; a.click(); URL.revokeObjectURL(url); showToast(t('records.exported')); });
    // Re-render every dynamic string when the language changes (no reload needed).
    onLanguageChange(() => {
        $('soundBtn').textContent = t(soundEnabled ? 'hud.soundOn' : 'hud.soundOff');
        if ($opt('settingLanguage'))
            $opt('settingLanguage').value = getLanguage();
        setAIVehicleMode(aiVehicleMode, false);
        updateTrackUI();
        renderTrackSelection();
        renderGrandPrixRoute();
        updateEconomyUI();
        if (gameMode === 'grandprix' && isRaceActive()) {
            updateGrandPrixHud();
            $('raceStatusLabel').textContent = t('hud.position');
        }
        else if (isRaceActive()) {
            $('raceStatusLabel').textContent = t('hud.mode');
            $('progressLabel').textContent = t('hud.lapProgress');
        }
        if (isOverlayOpen('recordsScreen'))
            renderRecords();
        vehiclePreview?.refreshMessages();
        const prefix = activeSetupPrefix();
        if (prefix) {
            renderCarStrip(prefix);
            renderCarSummary(prefix);
        }
        if (activeScreen === 'garage')
            renderGarageSelection();
    });
    updateEconomyUI();
    saveEconomy();
    uiReady = true;
    setScreen('menu');
    updateEconomyUI();
    // 2.2.4 hidden Secret Coin Producer: edits the real economy.coins (ur_economy_v1) through saveEconomy().
    secretCoinUI = installSecretCoinProducer(document, {
        getCoins: () => economy.coins,
        setCoins: value => { if (!Number.isSafeInteger(value) || value < 0)
            return false; const before = JSON.stringify(economy); economy.coins = value; if (!saveEconomy()) {
            economy = JSON.parse(before);
            updateEconomyUI();
            return false;
        } updateEconomyUI(); return true; },
        navigate: screen => { if (screen === 'menu')
            navigateHome();
        else
            navigateTo(screen); },
        click: () => playSfx('click'),
    });
    inputManager.attach({
        onEscape: () => {
            if (isOverlayOpen('howScreen'))
                $('howScreen').style.display = 'none';
            else if (isOverlayOpen('recordsScreen'))
                closeRecords();
            else if (isOverlayOpen('shopConfirmScreen'))
                $('shopConfirmScreen').style.display = 'none';
            else if (gameState === 'racing' || gameState === 'paused')
                pauseRace();
            else if (!isRaceActive() && activeScreen !== 'menu')
                navigateBack();
        },
        onCameraChange: () => { if (gameState === 'racing') {
            cameraMode = (cameraMode + 1) % 3;
            showToast(t('hud.camera', { n: cameraMode + 1 }));
        } },
        onResetVehicle: () => { if (gameState === 'racing')
            resetCar(false); },
        onTogglePerformance: () => { const badge = $('perfOverlay'); badge.style.display = badge.style.display === 'block' ? 'none' : 'block'; },
        onFocusLost: () => { if (gameState === 'racing')
            pauseRace(); },
    });
    const cameraPos = new THREE.Vector3(), lookPos = new THREE.Vector3(), cameraFocus = new THREE.Vector3(), targetQuat = new THREE.Quaternion();
    let qaAutopilot = false;
    // QA autopilot (only reachable through window.GP26_QA): proportional steering toward the road heading.
    function qaAutopilotInput(base) { const desired = trackYawAt(distanceAlong + 14) + clamp(.03 * laneOffset, -.25, .25); const err = wrapAngle(desired - vehicleYaw); return { ...base, throttle: true, brake: false, hardBrake: false, steering: clamp(-err * 6, -1, 1) }; }
    function updateCar(dt) {
        const perf = performanceFor(selectedCar);
        const previousDistance = distanceAlong;
        playerPreviousDistance = previousDistance;
        playerPreviousLaneOffset = laneOffset;
        const controls = qaAutopilot ? qaAutopilotInput(resolveVehicleInput(inputManager.state)) : resolveVehicleInput(inputManager.state);
        const steer = controls.steering, throttle = controls.throttle, brake = controls.brake;
        const steerStrength = clamp((Math.abs(steer) - .12) / .88, 0, 1);
        const speedQuality = clamp((speed - 14) / 42, .25, 1);
        // A clean, sustained drift gains 15–20% more charge than v1.6.0;
        // input and minimum speed gates still prevent passive/idle charging.
        const driftQuality = steerStrength * (.90 + .10 * speedQuality);
        const wantsDrift = controls.drift && steerStrength > 0;
        drifting = wantsDrift && !reversing && speed > 0;
        const ability = playerSpecial(selectedCar);
        playerAbilityName = '';
        const playerBaseSpeed = perf.maxSpeed * 1.06;
        const playerBaseAcceleration = perf.acceleration * 1.07;
        let abilityAccel = 1, abilityMax = 1, abilityHandling = 1, abilityDriftCharge = 1, abilityNitroDrain = .255, abilityNitroPower = perf.nitroPower, abilityNitroAccel = perf.nitroAcceleration;
        if (ability === 'street-falcon' && elapsed < 3) {
            abilityAccel *= 1.08;
            playerAbilityName = 'LAUNCH CONTROL';
        }
        if (ability === 'corner-phantom') {
            abilityHandling *= 1.03;
            abilityMax *= 1.01;
            playerAbilityName = 'ACTIVE CORNERING';
        }
        if (ability === 'drift-viper') {
            abilityDriftCharge *= 1.15;
            playerAbilityName = 'DRIFT CELL +15%';
            if (drifting)
                abilityMax *= 1.02;
        }
        if (ability === 'aero-specter') {
            abilityAccel *= .96;
            playerAbilityName = 'AERO DRAG REDUCTION';
        }
        if (ability === 'nitro-reaper') {
            abilityNitroDrain *= .85;
            abilityNitroAccel *= 1.06;
            playerAbilityName = 'NITRO RESERVE';
        }
        if (ability === 'phantom-overlord') {
            abilityMax *= 1.01;
            abilityAccel *= 1.01;
            abilityDriftCharge *= 1.04;
            abilityNitroPower *= 1.02;
            playerAbilityName = 'OVERLORD SYSTEM';
        }
        if (ability === 'thunder-gt' && speed > 70) {
            abilityAccel *= 1.07;
            abilityMax *= 1.02;
            playerAbilityName = 'HIGH-SPEED TORQUE';
        }
        if (playerDriftExitTimer > 0) {
            playerDriftExitTimer = Math.max(0, playerDriftExitTimer - dt);
            if (ability === 'phantom-rx')
                abilityAccel *= 1.07;
            if (ability === 'inferno-x')
                abilityAccel *= 1.10;
            if (ability === 'drift-viper')
                abilityHandling *= 1.07;
            playerAbilityName = ability === 'inferno-x' ? 'INFERNO OVERRUN' : (ability === 'drift-viper' ? 'DRIFT STABILITY' : 'CORNER EXIT RECOVERY');
        }
        if (ability === 'inferno-x')
            abilityDriftCharge *= 1.20;
        const corner = getCornerFactor();
        const cornerSkill = clamp(corner + (perf.handling * abilityHandling / BASE_PERFORMANCE.handling - 1) * .42, .70, 1.04);
        const traction = cornerTractionState(speed, cornerSkill, perf.grip, drifting);
        const signedSpeed = stepLongitudinalSpeed(reversing ? -speed : speed, controls, playerBaseAcceleration * abilityAccel * traction.longitudinalGrip, perf.braking, 2.1, dt);
        reversing = signedSpeed < 0;
        speed = Math.abs(signedSpeed);
        if (ability === 'aero-specter' && cornerSkill > .965 && speed > 65) {
            abilityMax *= 1.08;
            playerAbilityName = 'AERO HIGH-SPEED MODE';
        }
        // Curvature no longer applies a hard 0.72 top-speed multiplier (the old ~277km/h lock).
        // Cornering load affects longitudinal grip and tyre scrub continuously instead.
        let maxSpeed = playerBaseSpeed * abilityMax;
        if (ability === 'turbo-lynx' && throttle && Math.abs(steer) < .2 && cornerSkill > .97 && speed > 40) {
            playerCruiseTimer += dt;
            if (playerCruiseTimer >= 4.2 && playerSpecialCooldown <= 0) {
                playerSpecialTimer = 2.8;
                playerSpecialCooldown = 15;
                playerCruiseTimer = 0;
                playSfx('nitro');
            }
        }
        else
            playerCruiseTimer = Math.max(0, playerCruiseTimer - dt * 1.8);
        const canApplyBoost = !brake && !reversing;
        if (playerSpecialTimer > 0) {
            playerSpecialTimer = Math.max(0, playerSpecialTimer - dt);
            if (ability === 'turbo-lynx' && canApplyBoost) {
                speed += playerBaseAcceleration * .08 * dt;
                maxSpeed *= 1.02;
                playerAbilityName = 'TURBO LYNX · BOOST';
            }
        }
        playerSpecialCooldown = Math.max(0, playerSpecialCooldown - dt);
        const usingNitro = canApplyBoost && controls.nitro && nitro > .005;
        if (usingNitro && !wasUsingNitroAudio) {
            playSfx('nitro');
            triggerFlash();
            triggerShake();
        }
        wasUsingNitroAudio = usingNitro;
        const nitroState = updateNitroConsumption({ amount: nitro, boostTimer }, usingNitro, abilityNitroDrain, dt);
        nitro = nitroState.amount;
        boostTimer = nitroState.boostTimer;
        if (boostTimer > 0) {
            maxSpeed *= abilityNitroPower;
            if (canApplyBoost)
                speed += abilityNitroAccel * traction.longitudinalGrip * dt;
        }
        speed = Math.min(speed, maxSpeed);
        speed = Math.max(0, speed);
        drifting = wantsDrift && !reversing && speed > 0;
        const audibleDrift = drifting && speed >= 5;
        if (audibleDrift && !wasDriftingAudio)
            playSfx('driftOn');
        if (!audibleDrift && wasDriftingAudio)
            playSfx('driftOff');
        wasDriftingAudio = audibleDrift;
        // Kinematic spline movement: all racers share the same road corridor and body-envelope rules.
        const frameBefore = trackFrameAt(distanceAlong);
        const roadYaw = Math.atan2(-frameBefore.tangent.x, -frameBefore.tangent.z);
        // 2.2.1 steering model: vehicleYaw is an absolute world heading and only
        // changes from A/D input (or a barrier contact). With W alone the car keeps
        // driving straight; it never auto-steers to follow the road.
        // Digital keys ramp in/out instead of snapping between -1/0/+1.
        const steerReversing = steer !== 0 && steerInput !== 0 && Math.sign(steer) !== Math.sign(steerInput);
        steerInput = approachValue(steerInput, steer, (steer === 0 || steerReversing ? STEER_RETURN_RATE : STEER_RISE_RATE) * dt);
        const handlingRatio = perf.handling * abilityHandling / BASE_PERFORMANCE.handling;
        // Use the post-braking speed every physics step, even while the keys stay held.
        const steeringAuthority = (drifting ? driftYawRateForSpeed(speed) : steeringYawRateForSpeed(speed)) * handlingRatio;
        // Releasing A/D stops the rotation; the heading stays where the player left it.
        const direction = reversing ? -1 : 1;
        const targetYawRate = -steerInput * steeringAuthority * direction;
        const recoveringDrift = !drifting && Math.abs(driftAngle) > .01;
        const yawLimit = recoveringDrift ? Math.max(steeringAuthority, driftYawRateForSpeed(speed) * handlingRatio) : steeringAuthority;
        const yawResponse = 1 - Math.exp(-dt / steeringResponseForSpeed(speed, drifting, brake));
        // Keep the drift-to-grip transition smooth, while discarding residual yaw at a stop.
        vehicleYawRate = speed === 0 ? 0 : clamp(lerp(vehicleYawRate, targetYawRate, yawResponse), -yawLimit, yawLimit);
        vehicleYaw = wrapAngle(vehicleYaw + vehicleYawRate * dt);
        let headingOffset = wrapAngle(vehicleYaw - roadYaw);
        // The chassis and the travel heading both respond to drift, with independent smoothing.
        const driftBodyTarget = speedDriftBodyAngleTarget(steerInput, drifting, speed, perf.driftHandling / BASE_PERFORMANCE.driftHandling, driftQuality);
        const driftBodyResponse = 1 - Math.exp(-dt / (drifting ? .16 : .30));
        const driftAngleCap = .68 * driftMotionFactor(speed);
        driftAngle = clamp(approachAngle(driftAngle, lerp(driftAngle, driftBodyTarget, driftBodyResponse), drifting ? DRIFT_ANGLE_MAX_RATE : DRIFT_ANGLE_RECOVER_RATE, dt), -driftAngleCap, driftAngleCap);
        let bodyYaw = playerBodyYaw(vehicleYaw, driftAngle);
        // Drift slip is smoothed too, so pressing Space no longer jerks the travel direction sideways.
        const driftSlipTarget = drifting ? -steerInput * .22 * driftMotionFactor(speed) * driftSlipScaleForSpeed(speed) * (perf.driftHandling / BASE_PERFORMANCE.driftHandling) * (.83 + driftQuality * .17) : 0;
        // Slower slip release keeps drift inertia: travel direction rejoins the body gradually, never snaps.
        playerDriftSlip = speed === 0 ? 0 : lerp(playerDriftSlip, driftSlipTarget, 1 - Math.exp(-dt / (drifting ? .18 : .32)));
        const driftSlip = playerDriftSlip;
        const travelError = wrapAngle(headingOffset + driftSlip);
        const forwardSpeed = direction * speed * Math.cos(travelError);
        const lateralSpeed = -direction * speed * Math.sin(travelError);
        distanceAlong += forwardSpeed * dt;
        const requestedLane = laneOffset + lateralSpeed * dt;
        const safeRoadLimit = roadLaneLimit(selectedCar, wrapAngle(headingOffset + driftAngle));
        const edgeContact = resolveRoadEdgeContact(laneOffset, requestedLane, lateralSpeed, safeRoadLimit, Math.max(0, barrierHitCooldown - dt));
        laneOffset = edgeContact.laneOffset;
        barrierHitCooldown = edgeContact.cooldown;
        const pressedSide = Math.abs(requestedLane) > safeRoadLimit ? (Math.sign(requestedLane) || 1) : 0;
        if (edgeContact.hit || pressedSide !== 0) {
            // side=+1 is the right barrier, -1 the left one. Positive yaw turns left,
            // so turning *away* from a barrier means adding side*angle.
            const side = edgeContact.hit ? edgeContact.side : pressedSide;
            const intoWall = Math.max(0, -side * direction * headingOffset);
            if (edgeContact.hit) {
                const yawBeforeImpact = vehicleYaw;
                headingOffset += side * direction * (intoWall * (.55 + edgeContact.strength * .30) + .012 + edgeContact.strength * .045);
                vehicleYawRate = side * direction * (.10 + edgeContact.strength * .30 + edgeContact.rebound * .010);
                speed = Math.max(0, speed - edgeContact.speedLoss);
                playSfx('rail');
                // Only an actual barrier impact deflects the heading; A/D is otherwise the sole steering source.
                vehicleYaw = wrapAngle(roadYaw + headingOffset);
                bodyYaw = playerBodyYaw(vehicleYaw, driftAngle);
                // Instant heading jump plus the rotation the yaw kick will add while it settles.
                registerCameraImpact(wrapAngle(vehicleYaw - yawBeforeImpact) + vehicleYawRate * (drifting ? .20 : .12), 0);
            }
            else {
                // Scraping along the barrier: no automatic rotation, just tyre/wall scrub.
                speed = Math.max(0, speed - WALL_SCRUB_DECEL * Math.sin(Math.min(intoWall, Math.PI / 2)) * dt);
            }
        }
        if (drifting) {
            // Low-speed steering is available without opening a new way to farm drift boost.
            if (speed > 16) {
                driftTime += dt;
                driftQualityTime += driftQuality * dt;
                driftQualityElapsed += dt;
                nitro = chargeDriftNitro(nitro, perf.driftChargeRate, driftQuality, abilityDriftCharge, dt);
            }
            speed = Math.max(0, speed - perf.driftSpeedLoss * driftMotionFactor(speed) * (ability === 'drift-viper' ? .92 : 1) * dt);
            skidAccumulator += dt;
            smokeSpawn += dt;
            if (smokeSpawn > .12) {
                spawnSmoke();
                smokeSpawn = 0;
            }
            if (skidAccumulator > .055) {
                addSkid();
                skidAccumulator = 0;
            }
        }
        else {
            const averageDriftQuality = driftQualityElapsed > 0 ? driftQualityTime / driftQualityElapsed : 0;
            if (driftTime > .55 && averageDriftQuality > .32) {
                nitro = Math.min(1, nitro + .075 * averageDriftQuality);
                boostTimer = Math.max(boostTimer, .12 + averageDriftQuality * .08);
                playerDriftExitTimer = Math.max(playerDriftExitTimer, ability === 'inferno-x' ? 2.5 : (ability === 'phantom-rx' ? 2 : (ability === 'drift-viper' ? 1.25 : .85)));
            }
            driftTime = 0;
            driftQualityTime = 0;
            driftQualityElapsed = 0;
            smokeSpawn = 0;
            skidAccumulator = 0;
        }
        elapsed += dt;
        const playerProgress = distanceAlong - raceStartDistance;
        if (gameMode !== 'grandprix' && playerProgress >= trackLength) {
            const split = Math.max(0, elapsed - lapStartedAt);
            completedLapTimes.push(split);
            distanceAlong = raceStartDistance + trackLength;
            finishRace();
        }
        const f = trackFrameAt(distanceAlong);
        const pos = f.p.clone().addScaledVector(f.right, laneOffset);
        pos.y = f.p.y + .16;
        car.position.copy(pos);
        car.rotation.y = bodyYaw;
        car.rotation.z = lerp(car.rotation.z, drifting ? -steer * .105 : 0, 1 - Math.exp(-5.8 * dt));
        for (const wheel of wheels) {
            wheel.pivot.rotation.y = wheel.front ? -steerInput * (drifting ? .27 : .20) : 0;
            wheel.tire.rotation.x -= direction * speed * dt / .48;
        }
        const activeFlame = usingNitro && speed > 18;
        for (const flame of flames) {
            flame.visible = activeFlame;
            flame.scale.setScalar(activeFlame ? .75 + Math.random() * .55 : .01);
        }
        nitroLight.intensity = activeFlame ? 55 : 0;
        underGlow.intensity = drifting ? 32 : 18;
        // Decay/recycle smoke.
        for (const item of smokePool) {
            if (item.life > 0) {
                item.life -= dt;
                item.mesh.position.y += dt * 1.8;
                item.mesh.scale.multiplyScalar(1 + dt * .38);
                item.mesh.material.opacity = Math.max(0, item.life / 1.15 * .22);
                if (item.life <= 0)
                    item.mesh.visible = false;
            }
        }
        const ratio = clamp(speed / performanceFor(selectedCar).maxSpeed, 0, 1);
        const cameraProfile = getCameraFollowProfile(cameraMode, ratio, activeFlame);
        camera.fov = lerp(camera.fov, cameraProfile.fieldOfView, 1 - Math.exp(-3 * dt));
        camera.updateProjectionMatrix();
        // Camera follows the travel direction (plus a little body yaw) so drifts don't swing the whole view.
        const impactRecovery = Math.exp(-dt / CAMERA_IMPACT_RECOVERY);
        cameraImpactYaw *= impactRecovery;
        cameraImpactLateral *= impactRecovery;
        const cameraYaw = wrapAngle(vehicleYaw + playerDriftSlip + driftAngle * .35 + cameraImpactYaw);
        const carForward = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
        cameraFocus.copy(pos).addScaledVector(f.right, cameraImpactLateral);
        cameraPos.copy(cameraFocus).addScaledVector(carForward, -cameraProfile.back);
        cameraPos.y += cameraProfile.height;
        camera.position.lerp(cameraPos, 1 - Math.exp(-4.8 * dt));
        lookPos.copy(cameraFocus).addScaledVector(carForward, cameraProfile.lookAhead);
        lookPos.y += 1.5;
        camera.lookAt(lookPos);
        updateAudio();
        updateSpeedDisplay();
        const lapProgress = Math.max(0, distanceAlong - raceStartDistance);
        const currentLap = gameMode === 'grandprix' ? gpStageIndex + 1 : 1;
        const lapPct = Math.floor(clamp(lapProgress / (gameMode === 'grandprix' ? grandPrixStageTriggerDistance() : trackLength), 0, 1) * 100);
        $('progressPct').textContent = String(lapPct);
        $('lapCounter').textContent = gameMode === 'grandprix' ? `${currentLap} / ${gpRoute.length}` : '1 / 1';
        $('lapTime').textContent = fmtTime(elapsed);
        $('lapProgressFill').style.width = `${lapPct}%`;
        if (gameMode === 'grandprix') {
            const standing = getStandings();
            const pos = standing.findIndex(r => r.isPlayer) + 1;
            $('positionText').textContent = String(pos).padStart(2, '0');
        }
        else {
            $('positionText').textContent = 'TA';
        }
        $('nitroFill').style.width = `${Math.round(nitro * 100)}%`;
        $('nitroPercent').innerHTML = `N₂O&nbsp; ${Math.round(nitro * 100)}%`;
        $('driveState').textContent = drifting ? 'DRIFTING' : (usingNitro ? 'NITRO BOOST' : 'NORMAL DRIVE');
        const specialHud = $('specialStatus');
        if (specialHud)
            specialHud.textContent = playerAbilityName || (ability === 'turbo-lynx' ? `CRUISE CHARGE ${Math.floor(playerCruiseTimer / 4.2 * 100)}%` : ability ? `SPECIAL · ${ability.toUpperCase()}` : 'VEHICLE SYSTEM READY');
        $('driftBadge').classList.toggle('active', drifting);
        const fx = $('speedFx');
        if (fx) {
            fx.classList.toggle('fast', effectsEnabled && speed > 50);
            fx.classList.toggle('boost', effectsEnabled && activeFlame);
            fx.classList.toggle('drifting', effectsEnabled && drifting);
        }
        drawMap();
    }
    function updateAICars(dt) {
        if (gameMode !== 'grandprix' || !aiFleet.visible)
            return;
        const preset = getAIDifficultyConfig(difficulty);
        const playerEnvelopeNow = vehicleEnvelope(selectedCar, wrapAngle(playerBodyYaw(vehicleYaw, driftAngle) - trackYawAt(distanceAlong)));
        const player = { id: 'player', isPlayer: true, style: selectedCar, distance: distanceAlong, previousDistance: playerPreviousDistance, laneOffset, previousLaneOffset: playerPreviousLaneOffset, targetLane: laneOffset, speed: reversing ? -speed : speed, finished: playerFinished, envelope: playerEnvelopeNow };
        // Preserve each previous-frame position and the yaw-expanded body envelope until swept contacts are resolved.
        for (const rival of aiCars)
            rival.envelope = vehicleEnvelope(rival.style, rival.driftAngle);
        for (const rival of aiCars)
            rival.previousLaneOffset = rival.laneOffset;
        const physical = aiGhostMode ? [] : [player, ...aiCars.map(r => ({ owner: r, id: r.id, style: r.style, distance: r.distance, previousDistance: r.previousDistance, laneOffset: r.laneOffset, previousLaneOffset: r.previousLaneOffset, speed: r.speed, finished: r.finished, envelope: r.envelope }))];
        for (const rival of aiCars) {
            rival.progress = rival.distance - rival.startDistance;
            if (rival.finished)
                continue;
            const perf = rival.performance;
            rival.overtakeCooldown = Math.max(0, rival.overtakeCooldown - dt);
            const corner = cornerFactorAt(rival.distance + 22);
            const cornerHandlingBonus = rival.special === 'corner-phantom' ? 1.03 : 1;
            const cornerSkill = clamp(corner + (perf.handling * cornerHandlingBonus / BASE_PERFORMANCE.handling - 1) * .42, .70, 1.04);
            rival.drifting = cornerSkill < .982 && rival.speed > 28;
            if (rival.wasDrifting && !rival.drifting && rival.special === 'phantom-rx')
                rival.driftExitTimer = 2;
            if (rival.wasDrifting && !rival.drifting && rival.special === 'drift-viper')
                rival.driftExitTimer = 1.25;
            if (rival.wasDrifting && !rival.drifting && rival.special === 'inferno-x')
                rival.driftExitTimer = 2.5;
            rival.wasDrifting = rival.drifting;
            rival.driftExitTimer = Math.max(0, rival.driftExitTimer - dt);
            let blocked = null;
            for (const other of physical) {
                if (other.owner === rival || other.finished)
                    continue;
                const gap = shortestTrackDelta(rival.distance, other.distance);
                const priorGap = shortestTrackDelta(rival.previousDistance, other.previousDistance);
                const otherHalfWidth = other.envelope?.halfWidth ?? vehicleEnvelope(selectedCar).halfWidth;
                const lateralLimit = rival.envelope.halfWidth + otherHalfWidth + .45;
                const longitudinalLimit = rival.envelope.halfLength + (other.envelope?.halfLength ?? vehicleEnvelope(selectedCar).halfLength) + 1.5;
                if (sweptLongitudinalContact(priorGap, gap, longitudinalLimit) && Math.abs(other.laneOffset - rival.laneOffset) < lateralLimit) {
                    if (gap > .2 && (!blocked || gap < blocked.gap))
                        blocked = { gap, other };
                }
            }
            const laneLimit = roadLaneLimit(rival.style, rival.driftAngle);
            if (blocked && rival.overtakeCooldown <= 0 && ((rival.index % 10) / 10 < preset.aggression || blocked.gap < 9)) {
                const laneOptions = [-laneLimit * .72, 0, laneLimit * .72];
                let bestLane = rival.laneOffset, bestScore = Infinity;
                for (const candidateLane of laneOptions) {
                    let score = 0;
                    for (const other of physical) {
                        if (other.owner === rival || other.finished)
                            continue;
                        const gap = shortestTrackDelta(rival.distance, other.distance);
                        const otherHalfWidth = other.envelope?.halfWidth ?? vehicleEnvelope(selectedCar).halfWidth;
                        if (Math.abs(candidateLane - other.laneOffset) < rival.envelope.halfWidth + otherHalfWidth + .35 && gap > -12 && gap < 31)
                            score += gap > 0 ? 2.2 : 1.15;
                    }
                    if (score < bestScore) {
                        bestScore = score;
                        bestLane = candidateLane;
                    }
                }
                rival.targetLane = bestLane;
                rival.overtakeCooldown = 1.35 + ((rival.index % 4) * .22);
            }
            else if (!blocked && rival.overtakeCooldown <= 0) {
                rival.targetLane = rival.baseLane;
            }
            if (difficulty === 'easy' && !aiGhostMode) {
                const playerGapAhead = shortestTrackDelta(distanceAlong, rival.distance);
                const sameCorridor = Math.abs(rival.laneOffset - laneOffset) < rival.envelope.halfWidth + playerEnvelopeNow.halfWidth + 2.2;
                const playerClosing = playerGapAhead > .5 && playerGapAhead < preset.yieldDistance && speed > rival.speed - 2.5;
                if (sameCorridor && playerClosing) {
                    const awaySide = Math.sign(rival.laneOffset - laneOffset) || (rival.index % 2 === 0 ? 1 : -1);
                    const options = [awaySide * laneLimit * .70, -awaySide * laneLimit * .70];
                    let best = options[0], bestScore = Infinity;
                    for (const candidateLane of options) {
                        let score = 0;
                        for (const other of aiCars) {
                            if (other === rival || other.finished)
                                continue;
                            const gap = Math.abs(shortestTrackDelta(rival.distance, other.distance));
                            if (gap < 20 && Math.abs(candidateLane - other.laneOffset) < rival.envelope.halfWidth + (other.envelope?.halfWidth || 2.4) + .7)
                                score += 30 - gap * .4;
                        }
                        if (score < bestScore) {
                            bestScore = score;
                            best = candidateLane;
                        }
                    }
                    rival.targetLane = best;
                    rival.overtakeCooldown = Math.max(rival.overtakeCooldown, .8);
                }
            }
            const previousLaneOffset = rival.laneOffset;
            const laneResponse = 1 - Math.exp(-3.6 * dt * (perf.handling / BASE_PERFORMANCE.handling) * (rival.special === 'corner-phantom' ? 1.04 : (rival.special === 'drift-viper' && rival.driftExitTimer > 0 ? 1.12 : 1)));
            const requestedLane = lerp(rival.laneOffset, rival.targetLane, laneResponse);
            const aiLateralSpeed = dt > 0 ? (requestedLane - previousLaneOffset) / dt : 0;
            rival.barrierHitCooldown = Math.max(0, (rival.barrierHitCooldown || 0) - dt);
            const aiEdge = resolveRoadEdgeContact(previousLaneOffset, requestedLane, aiLateralSpeed, laneLimit, rival.barrierHitCooldown);
            rival.laneOffset = aiEdge.laneOffset;
            rival.barrierHitCooldown = aiEdge.cooldown;
            if (aiEdge.hit) {
                rival.speed = Math.max(0, rival.speed - aiEdge.speedLoss);
                rival.driftAngle = clamp(rival.driftAngle - aiEdge.side * (.02 + aiEdge.strength * .08), -.45, .45);
                rival.targetLane = clamp(rival.laneOffset - aiEdge.side * (.65 + aiEdge.rebound * .12), -laneLimit, laneLimit);
                rival.overtakeCooldown = Math.max(rival.overtakeCooldown, .65);
            }
            let desired = perf.maxSpeed * preset.speed * rival.variation;
            const aiTraction = cornerTractionState(rival.speed, cornerSkill, perf.grip, rival.drifting);
            let aiAccelerationMultiplier = 1, aiTopSpeedMultiplier = 1;
            const straight = cornerSkill > .965;
            if (rival.launchTimer > 0) {
                rival.launchTimer = Math.max(0, rival.launchTimer - dt);
                aiAccelerationMultiplier *= 1.08;
            }
            if (rival.special === 'corner-phantom' && cornerSkill < .98)
                desired *= 1.01;
            if (rival.special === 'drift-viper' && rival.drifting)
                desired *= 1.02;
            if (rival.special === 'thunder-gt' && rival.speed > 70) {
                desired *= 1.02;
                aiAccelerationMultiplier *= 1.07;
            }
            if (rival.special === 'phantom-overlord') {
                desired *= 1.01;
                aiAccelerationMultiplier *= 1.01;
            }
            if (rival.special === 'aero-specter' && straight && rival.speed > 65)
                desired *= 1.08;
            if (rival.special === 'turbo-lynx' && straight && rival.speed > 40) {
                rival.cruiseTimer += dt;
                if (rival.cruiseTimer > 4.2 && rival.specialCooldown <= 0) {
                    rival.specialTimer = 2.8;
                    rival.specialCooldown = 15;
                    rival.cruiseTimer = 0;
                }
            }
            else
                rival.cruiseTimer = Math.max(0, rival.cruiseTimer - dt * 1.6);
            rival.specialCooldown = Math.max(0, rival.specialCooldown - dt);
            if (rival.specialTimer > 0) {
                rival.specialTimer = Math.max(0, rival.specialTimer - dt);
                desired *= 1.02;
                aiAccelerationMultiplier *= 1.08;
            }
            if (rival.driftExitTimer > 0)
                aiAccelerationMultiplier *= rival.special === 'inferno-x' ? 1.10 : (rival.special === 'phantom-rx' ? 1.07 : 1);
            const canBoost = straight && rival.nitro > .24 && ((Math.floor(rival.distance / 420) + rival.index) % 4 !== 0) && rival.speed > 42;
            if (canBoost && rival.nitroTimer <= 0)
                rival.nitroTimer = .72 + (rival.index % 3) * .2;
            if (rival.nitroTimer > 0) {
                rival.nitroTimer = Math.max(0, rival.nitroTimer - dt);
                const drain = rival.special === 'nitro-reaper' ? .195 : .23;
                rival.nitro = Math.max(0, rival.nitro - drain * dt);
                desired += 10.5 * perf.nitroPower * (rival.special === 'nitro-reaper' ? 1.06 : 1) * (rival.special === 'phantom-overlord' ? 1.02 : 1);
            }
            else if (rival.drifting) {
                const aiDriftQuality = clamp((1 - cornerSkill) / .22, .18, 1);
                const charge = rival.special === 'drift-viper' ? 1.15 : (rival.special === 'inferno-x' ? 1.20 : (rival.special === 'phantom-overlord' ? 1.04 : 1));
                rival.nitro = Math.min(1, rival.nitro + perf.driftChargeRate * .33 * aiDriftQuality * dt * charge);
            }
            if (blocked && Math.abs(blocked.other.laneOffset - rival.laneOffset) < rival.envelope.halfWidth + (blocked.other.envelope?.halfWidth ?? 2.4) && blocked.gap < 8) {
                desired = Math.min(desired, Math.max(0, blocked.other.speed - 5));
            }
            rival.speed += clamp(desired - rival.speed, -perf.braking * dt, perf.acceleration * aiAccelerationMultiplier * aiTraction.longitudinalGrip * dt);
            rival.speed = clamp(rival.speed, 0, perf.maxSpeed * 1.08);
            rival.distance += rival.speed * dt;
            rival.progress = rival.distance - rival.startDistance;
            if (gpStageIndex >= gpRoute.length - 1 && !rival.finishQueued && rival.distance >= finishLineDistance()) { /* 2.2.5: shared finish line; keep speed, end drift/nitro, hand over to parc fermé */
                rival.finishQueued = true;
                rival.finished = true;
                rival.drifting = false;
                rival.nitroTimer = 0;
                rival.bestLapTime = Number.isFinite(rival.bestLapTime) ? rival.bestLapTime : null;
                queueFinishCrossing(rival, (rival.distance - finishLineDistance()) / Math.max(rival.speed, 1));
                continue;
            }
            const f = trackFrameAt(rival.distance), ahead = trackCurve.getTangentAt((f.t + 48 / trackLength) % 1).normalize();
            const cross = f.tangent.x * ahead.z - f.tangent.z * ahead.x;
            const aiDriftLimit = driftAngleLimitForSpeed(rival.speed) * .92; // 2.2.4: same speed-based drift-angle curve as the player
            const targetDrift = rival.drifting ? -clamp(cross * 1.6 * (perf.driftHandling / BASE_PERFORMANCE.driftHandling), -aiDriftLimit, aiDriftLimit) : 0;
            rival.driftAngle = lerp(rival.driftAngle, targetDrift, 1 - Math.exp(-5.5 * dt * (perf.handling / BASE_PERFORMANCE.handling) * (rival.special === 'drift-viper' && rival.driftExitTimer > 0 ? 1.10 : 1)));
        }
        for (const rival of aiCars) {
            if (!rival.finished) {
                rival.envelope = vehicleEnvelope(rival.style, rival.driftAngle);
                setAICarPose(rival, dt);
            }
        }
        if (!aiGhostMode) {
            // AI/AI and player/AI collisions share one momentum-based contact response.
            for (let i = 0; i < aiCars.length; i++) {
                const a = aiCars[i];
                if (a.finished)
                    continue;
                for (let j = i + 1; j < aiCars.length; j++) {
                    const b = aiCars[j];
                    if (b.finished)
                        continue;
                    const gap = shortestTrackDelta(a.distance, b.distance), previousGap = shortestTrackDelta(a.previousDistance, b.previousDistance);
                    const lateral = b.laneOffset - a.laneOffset, previousLateral = b.previousLaneOffset - a.previousLaneOffset, halfWidth = a.envelope.halfWidth + b.envelope.halfWidth;
                    const halfLength = a.envelope.halfLength + b.envelope.halfLength + .35;
                    if (sweptPlanarContact(previousGap, gap, previousLateral, lateral, halfLength, halfWidth)) {
                        resolveRacerCollision(a, b, gap, lateral, halfLength, halfWidth, roadLaneLimit(a.style, a.driftAngle), roadLaneLimit(b.style, b.driftAngle));
                        raceContactStats.aiAi++;
                        setAICarPose(a, 0);
                        setAICarPose(b, 0);
                    }
                }
            }
            if (playerHitCooldown > 0)
                playerHitCooldown -= dt;
            if (!playerFinished) {
                const playerBody = { id: 'player', style: selectedCar, speed: reversing ? -speed : speed, minimumSpeed: reversing ? -REVERSE_SPEED_LIMIT : 0, distance: distanceAlong, previousDistance: playerPreviousDistance, laneOffset, previousLaneOffset: playerPreviousLaneOffset, targetLane: laneOffset, finished: false };
                playerBody.envelope = vehicleEnvelope(selectedCar, wrapAngle(playerBodyYaw(vehicleYaw, driftAngle) - trackYawAt(distanceAlong)));
                const playerLimit = roadLaneLimit(selectedCar, wrapAngle(playerBodyYaw(vehicleYaw, driftAngle) - trackYawAt(distanceAlong)));
                for (const rival of aiCars) {
                    if (rival.finished)
                        continue;
                    const gap = shortestTrackDelta(playerBody.distance, rival.distance), previousGap = shortestTrackDelta(playerBody.previousDistance, rival.previousDistance);
                    const halfWidth = playerBody.envelope.halfWidth + rival.envelope.halfWidth, halfLength = playerBody.envelope.halfLength + rival.envelope.halfLength + .35;
                    const lateral = rival.laneOffset - playerBody.laneOffset, previousLateral = rival.previousLaneOffset - playerBody.previousLaneOffset;
                    if (sweptPlanarContact(previousGap, gap, previousLateral, lateral, halfLength, halfWidth)) {
                        resolveRacerCollision(playerBody, rival, gap, lateral, halfLength, halfWidth, playerLimit, roadLaneLimit(rival.style, rival.driftAngle));
                        raceContactStats.playerAi++;
                        if (playerHitCooldown <= 0) {
                            playerHitCooldown = .25;
                            playSfx('hit');
                        }
                        setAICarPose(rival, 0);
                    }
                }
                if (playerBody.laneOffset !== laneOffset)
                    registerCameraImpact(0, playerBody.laneOffset - laneOffset);
                distanceAlong = playerBody.distance;
                playerPreviousDistance = playerBody.previousDistance;
                laneOffset = playerBody.laneOffset;
                speed = Math.abs(playerBody.speed);
                reversing = playerBody.speed < 0;
                vehicleYawRate *= .92;
            }
        }
        for (const rival of aiCars) {
            rival.previousDistance = rival.distance;
            rival.previousLaneOffset = rival.laneOffset;
        }
        if (!playerFinished)
            playerPreviousLaneOffset = laneOffset;
    }
    function updateIdle(dt) { if (activeScreen === 'timeattack' && gameMode !== 'grandprix')
        distanceAlong = (distanceAlong + 26 * dt) % trackLength; const f = trackFrameAt(distanceAlong); const pos = f.p.clone().addScaledVector(f.right, laneOffset); pos.y = f.p.y + .16; const yaw = trackYawAt(distanceAlong); vehicleYaw = yaw; car.position.lerp(pos, 1 - Math.exp(-2 * dt)); car.rotation.y = yaw; const cp = pos.clone().addScaledVector(f.tangent, -18); cp.y += 8; camera.position.lerp(cp, 1 - Math.exp(-1.6 * dt)); const lp = pos.clone().addScaledVector(f.tangent, 22); lp.y += 1.5; camera.lookAt(lp); for (const item of smokePool) {
        item.life = 0;
        item.mesh.visible = false;
    } if (gameMode === 'grandprix') {
        for (const rival of aiCars)
            if (!rival.finished)
                setAICarPose(rival, 0);
    } }
    let last = performance.now(), perfFrames = 0, perfLast = last, frameTimeTotalMs = 0, frameTimeMaxMs = 0, slowFpsWindows = 0, stableFpsWindows = 0, autoQualityReduced = false;
    function updatePerformanceOverlay(now, frameMs) {
        perfFrames++;
        frameTimeTotalMs += frameMs;
        frameTimeMaxMs = Math.max(frameTimeMaxMs, frameMs);
        if (now - perfLast < 1000)
            return;
        const fps = perfFrames * 1000 / (now - perfLast);
        const averageFrameMs = frameTimeTotalMs / Math.max(1, perfFrames);
        const maximumFrameMs = frameTimeMaxMs;
        perfFrames = 0;
        frameTimeTotalMs = 0;
        frameTimeMaxMs = 0;
        perfLast = now;
        if (!podium) {
            if (fps < 38) {
                slowFpsWindows++;
                stableFpsWindows = 0;
            }
            else if (fps > 54) {
                stableFpsWindows++;
                slowFpsWindows = 0;
            }
            else {
                slowFpsWindows = 0;
                stableFpsWindows = 0;
            }
            if (slowFpsWindows >= 3 && !autoQualityReduced && graphicsQuality !== 'low') {
                autoQualityReduced = true;
                renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1));
                renderer.shadowMap.enabled = false;
            }
            else if (stableFpsWindows >= 7 && autoQualityReduced) {
                autoQualityReduced = false;
                applyGraphicsQuality();
            }
        }
        const badge = $('perfOverlay');
        if (badge && badge.style.display !== 'none')
            badge.textContent = `FPS ${Math.round(fps)} · FT ${averageFrameMs.toFixed(1)}/${maximumFrameMs.toFixed(1)}ms · DRAW ${renderer.info.render.calls} · TRI ${renderer.info.render.triangles.toLocaleString()} · ${autoQualityReduced ? 'AUTO LOW' : 'QUALITY ' + graphicsQuality.toUpperCase()}`;
    }
    function animate(now) {
        requestAnimationFrame(animate);
        const rawFrameMs = Math.max(0, now - last);
        const frameDt = clamp(rawFrameMs / 1000, 0, .10);
        last = now;
        if (podium) {
            const renderFrame = podium.update(rawFrameMs / 1000);
            if (podium.phase === 'show')
                podiumAudio?.update(podium.presentationTime, soundEnabled && audioVolume > .001);
            else
                podiumAudio?.stop();
            updatePodiumControls();
            if (renderFrame) {
                if (podium.phase === 'show')
                    adjustPodiumResolution(rawFrameMs / 1000);
                else if (podiumResolution.scale < 1) {
                    podiumResolution.scale = 1;
                    applyGraphicsQuality();
                }
                renderer.render(podium.scene, podium.camera);
                updatePerformanceOverlay(now, rawFrameMs);
            }
            return;
        }
        if (gameState === 'countdown') {
            countdownElapsed += frameDt;
            const n = 3 - Math.floor(countdownElapsed);
            if (n > 0) {
                $('countdown').textContent = String(n);
                if (n !== lastCountdownCue) {
                    playSfx('count');
                    lastCountdownCue = n;
                }
            }
            else if (countdownElapsed < 3.8) {
                $('countdown').textContent = 'GO!';
                if (lastCountdownCue !== 0) {
                    playSfx('go');
                    lastCountdownCue = 0;
                }
            }
            else {
                $('countdown').style.display = 'none';
                gameState = 'racing';
                elapsed = 0;
                physicsLoop.reset();
            }
        }
        if (gameState === 'racing') {
            physicsLoop.advance(frameDt, step => {
                if (gameMode === 'grandprix' && playerFinished) {
                    stepFinishedGrandPrix(step);
                }
                else {
                    updateCar(step);
                    if (gameState === 'racing' && gameMode === 'grandprix') {
                        updateAICars(step);
                        maybeAdvanceGrandPrix();
                        commitFinishCrossings();
                        updateParcFerme(step);
                    }
                }
            }, () => gameState === 'racing');
        }
        else {
            physicsLoop.reset();
            if (gameState === 'garage')
                updateGarage(frameDt);
            else if (gameState === 'finished' && raceFlow.parcActive) {
                let remaining = frameDt;
                while (remaining > 1e-6) {
                    const h = Math.min(remaining, 1 / 60);
                    updateParcFerme(h);
                    remaining -= h;
                }
            }
            else if (gameState !== 'paused' && gameState !== 'finished')
                updateIdle(frameDt);
        }
        if (gameState === 'racing' && gameMode === 'grandprix' && playerFinished)
            updateFinishedHud(frameDt);
        if (gameState !== 'paused')
            updateTrackNotice(frameDt);
        updateSkipButton();
        updateStageVisualBlend(frameDt);
        camera.getWorldDirection(sceneryViewDirection);
        trackEnvironment?.update(frameDt, camera.position, gameState !== 'paused' && effectsEnabled, sceneryViewDirection);
        if (toastTimer > 0) {
            toastTimer -= frameDt;
            if (toastTimer <= 0)
                $('toast').classList.remove('show');
        }
        renderer.render(scene, camera);
        updatePerformanceOverlay(now, rawFrameMs);
    }
    requestAnimationFrame(animate);
    window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); podium?.resize(camera.aspect); applyGraphicsQuality(); });
    // Initial placement and camera framing.
    const initial = trackFrameAt(0);
    vehicleYaw = trackYawAt(0);
    aiFleet.visible = false;
    car.position.copy(initial.p);
    car.position.y = initial.p.y + .16;
    camera.position.set(initial.p.x - initial.tangent.x * 18, initial.p.y + 8, initial.p.z - initial.tangent.z * 18);
    camera.lookAt(initial.p.x, initial.p.y + 1.5, initial.p.z);
    const startupChecks = { version: GAME_INFO.version, i18nReady: typeof t === 'function' && t('menu.ta.title') !== 'menu.ta.title', vehiclePreviewReady: typeof VehiclePreview === 'function', mainMenuCards: document.querySelectorAll('#menuScreen [data-main-menu]').length === 4, vehicleInputController: typeof resolveVehicleInput === 'function', inputManagerReady: inputManager.pressedKeyCount === 0 && Object.values(inputManager.state).every(value => value === false), driftBodyYaw: typeof speedDriftBodyAngleTarget === 'function' && driftYawRateForSpeed(0) === 0 && driftYawRateForSpeed(20) > driftYawRateForSpeed(90) && speedDriftBodyAngleTarget(1, true, 20, 1, 1) < speedDriftBodyAngleTarget(1, true, 90, 1, 1), ghostMode: typeof setAIVehicleMode === 'function' && typeof setAIGhostVisuals === 'function' && !!$('aiVehicleModeSelect'), rankRewards: GP_POSITION_REWARDS.length === 10 && GP_POSITION_REWARDS[0] === 180 && GP_POSITION_REWARDS[9] === 100, impactScaledGuardrail: true, actualSpeedHud: typeof updateSpeedDisplay === 'function' && typeof speedKmhText === 'function', tracks: TRACKS.length === 20, cars: CAR_DATA.length === 20, originalFreeCarsPreserved: FREE_VEHICLE_IDS.length === 10 && FREE_VEHICLE_IDS.every(id => CAR_DATA.some(c => c.id === id) && !CAR_DATA.find(c => c.id === id).price), aiOpponents: aiCars.length === AI_OPPONENT_COUNT && AI_OPPONENT_COUNT === 25, gridSize: GRID_SIZE === aiCars.length + 1 && GRID_SIZE === 26, uniqueAiIds: new Set(aiCars.map(r => r.id)).size === aiCars.length, uniqueGridSlots: gridSlotsAreUnique(), aiVariationsFinite: aiCars.every(r => Number.isFinite(r.variation) && r.variation >= .975 && r.variation <= 1.023), allThemes: TRACKS.every(t => !!TRACK_THEMES[t.theme]), carProfiles: CAR_DATA.every(c => !!CAR_PROFILES[c.id]), distinctAiModels: new Set(aiCars.map(r => r.modelSignature)).size === aiCars.length, playerPerformance: BASE_PERFORMANCE.maxSpeed === 100 && BASE_PERFORMANCE.acceleration === 33.5, driftCharge: BASE_PERFORMANCE.driftChargeRate === .173, economyMigration: economy.schema === 3 && economy.ownedVehicleIds.length >= 10 && CAR_DATA.some(c => c.id === economy.equippedVehicleId), newVehiclePricing: CAR_DATA.slice(10).length === 10 && CAR_DATA.slice(10).every(c => c.price > 0 && c.price <= 2000 && !!c.specialAbility), allVehiclesPricedUniquely: new Set(CAR_DATA.slice(10).map(c => c.price)).size === 10, economyRewardProtection: typeof purchaseVehicle === 'function' && typeof gpRunReward === 'function' && typeof timeAttackReward === 'function' && !('dailyRewardedRuns' in economy) && GP_ROUND_REWARDS.length === 10, physics: typeof cornerTractionState === 'function' && typeof resolveRacerCollision === 'function' && typeof sweptPlanarContact === 'function' && typeof resolveRoadEdgeContact === 'function' && PHYSICS_FIXED_DT === 1 / 120, grandPrixClassification: typeof recordGrandPrixClassification === 'function' && typeof getCareerClassification === 'function', trackLength: trackLength >= 5200 && trackLength <= 5600 };
    window.ULTIMATE_RACING_DIAGNOSTICS = Object.freeze({ version: GAME_INFO.version, gameName: GAME_INFO.name, gridSize: GRID_SIZE, get grid() { return gridSnapshot(); }, get standings() { return getStandings().map((r, i) => ({ position: i + 1, id: r.id, progress: Math.round(r.progress * 10) / 10, speed: Math.round(r.speed * 10) / 10, finished: r.finished })); }, get aiDifficulty() { return difficulty; }, get contacts() { return { ...raceContactStats }; }, get gameState() { return gameState; }, get language() { return getLanguage(); }, get activeScreen() { return activeScreen; }, get preview() { return vehiclePreview ? vehiclePreview.stats() : null; }, startupChecks: Object.freeze(startupChecks), get status() { return Object.values(startupChecks).every(Boolean) ? 'PASS' : 'CHECK'; }, get currentTrack() { return selectedTrack.name; }, get trackLength() { return Math.round(trackLength); }, get carCount() { return CAR_DATA.length; }, get aiCount() { return aiCars.length; }, get physicsHz() { return 1 / PHYSICS_FIXED_DT; }, get road() { return { width: builtRoadWidth, mode: roadWidthMode, gameMode, timeAttackWidth: roadWidthForMode('timeattack'), grandPrixWidth: roadWidthForMode('grandprix'), playerLaneLimit: Math.round(roadLaneLimit(selectedCar) * 1000) / 1000, aiLaneMax: aiCars.length ? Math.round(Math.max(...aiCars.map(r => Math.abs(r.laneOffset))) * 1000) / 1000 : 0 }; }, get handling() { return { speed: Math.round(speed * 100) / 100, reversing, yawRate: Math.round(vehicleYawRate * 10000) / 10000, driftAngle: Math.round(driftAngle * 10000) / 10000, drifting, steerInput: Math.round(steerInput * 1000) / 1000, laneOffset: Math.round(laneOffset * 1000) / 1000 }; }, get coins() { return economy.coins; }, get renderer() { return renderer.info.render ? { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles } : null; }, get raceFlow() { return raceFlowDiagnostics(); }, get podium() { return podium ? { ...podium.diagnostics(), resolutionScale: podiumResolution.scale } : null; } });
    // 2.2.5 QA-only hooks (test automation). Installed only when the page URL has ?qa=1; never in normal play.
    if (new URLSearchParams(location.search).get('qa') === '1') {
        const warpRivals = m => { for (const r of aiCars) {
            if (r.finished)
                continue;
            r.distance += m;
            r.previousDistance = r.distance;
            r.progress = r.distance - r.startDistance;
        } };
        const warpPlayer = m => { distanceAlong += m; playerPreviousDistance = distanceAlong; };
        window.GP26_QA = Object.freeze({
            autopilot(on = true) { qaAutopilot = !!on; return qaAutopilot; },
            startRoute(indices) {
                if (indices.length < 2 || indices.length > TRACKS.length || new Set(indices).size !== indices.length ||
                    indices.some(index => !Number.isInteger(index) || !TRACKS[index]))
                    return false;
                gpRoute = [...indices];
                $('gpTrackCount').value = String(indices.length);
                beginRace('grandprix', true);
                return true;
            },
            alignPlayer(distance = distanceAlong) {
                distanceAlong = distance;
                playerPreviousDistance = distance;
                laneOffset = 0;
                playerPreviousLaneOffset = 0;
                vehicleYaw = trackYawAt(distance);
                vehicleYawRate = 0;
                steerInput = 0;
                playerDriftSlip = 0;
            },
            player() { return { distance: distanceAlong, speed: reversing ? -speed : speed, yaw: vehicleYaw, yawRate: vehicleYawRate }; },
            environment() {
                let layers = 0;
                scene.traverse(node => { if (node.name === 'track-environment')
                    layers++; });
                return { ...trackEnvironment.metrics, ...trackEnvironment.audit(), layers,
                    sites: trackEnvironment.sites.map(site => ({ kind: site.kind, layer: site.layer, distance: site.distance, clearance: site.clearance, radius: site.radius })) };
            },
            trackGeometry() {
                const mesh = trackWorld.getObjectByName('track-road'), points = mesh.geometry.getAttribute('position'), indices = mesh.geometry.index;
                let minTriangle = Infinity, minClearance = Infinity, minWidth = Infinity, maxWidth = 0, minRadius = Infinity, maxGrade = 0;
                for (let i = 0; i < indices.count; i += 3) {
                    const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2);
                    const area = (points.getZ(b) - points.getZ(a)) * (points.getX(c) - points.getX(a)) -
                        (points.getX(b) - points.getX(a)) * (points.getZ(c) - points.getZ(a));
                    minTriangle = Math.min(minTriangle, area);
                }
                for (let i = 0; i < points.count; i += 2) {
                    const width = Math.hypot(points.getX(i) - points.getX(i + 1), points.getZ(i) - points.getZ(i + 1));
                    minWidth = Math.min(minWidth, width);
                    maxWidth = Math.max(maxWidth, width);
                    minClearance = Math.min(minClearance, points.getY(i) - trackWorld.userData.groundY);
                    const a = trackFrameAt(i / 2 * trackLength / roadSamples), b = trackFrameAt((i / 2 + 1) * trackLength / roadSamples);
                    const angle = Math.abs(wrapAngle(Math.atan2(b.tangent.z, b.tangent.x) - Math.atan2(a.tangent.z, a.tangent.x)));
                    if (angle > 1e-6)
                        minRadius = Math.min(minRadius, trackLength / roadSamples / angle);
                    maxGrade = Math.max(maxGrade, Math.abs(a.tangent.y) / Math.hypot(a.tangent.x, a.tangent.z));
                }
                let groundCount = 0, circleMeshes = 0;
                scene.traverse(node => { if (node.name === 'track-ground')
                    groundCount++; if (node.geometry?.type === 'CircleGeometry')
                    circleMeshes++; });
                return { minTriangle, minClearance, minWidth, maxWidth, minRadius, maxGrade, groundCount, circleMeshes,
                    groundColor: groundMaterial.color.getHexString(), shoreBlend: groundWater.blend.value,
                    shorePatches: groundWater.current.value.filter(patch => patch.z > 0).length,
                    outgoingScenery: fadingTrackSceneries.filter(fade => fade.direction < 0).length };
            },
            warpField(m) { warpPlayer(m); warpRivals(m); },
            warpPlayer, warpAI: warpRivals,
            placeAIBeforeLine(ids, gaps) { const line = finishLineDistance(); ids.forEach((id, i) => { const r = aiCars.find(c => c.id === id); if (!r || r.finished)
                return; r.distance = line - gaps[i]; r.previousDistance = r.distance; r.progress = r.distance - r.startDistance; }); },
            warpAIById(ids, m) { for (const r of aiCars) {
                if (r.finished || !ids.includes(r.id))
                    continue;
                r.distance += m;
                r.previousDistance = r.distance;
                r.progress = r.distance - r.startDistance;
            } },
            setSpeed(v) { speed = Math.abs(Number(v) || 0); reversing = Number(v) < 0; },
            setAISpeed(v) { for (const r of aiCars)
                if (!r.finished)
                    r.speed = Number(v) || 0; },
            toCheckpoint(before = 200) { const d = raceStartDistance + grandPrixStageTriggerDistance() - before; const delta = d - distanceAlong; warpPlayer(delta); warpRivals(delta); return delta; },
            toFinish(before = 150, aiBehind = 0) { const d = finishLineDistance() - before; const delta = d - distanceAlong; warpPlayer(delta); warpRivals(delta - aiBehind); return delta; },
            skip() { return requestGrandPrixSkip(); },
            finalize(reason = 'qa') { return finalizeGrandPrixClassification(reason); }
        });
    }
    console.info(`${GAME_INFO.name} ${GAME_INFO.version} ready. QA:`, startupChecks, 'Tracks:', TRACKS.length, 'Selected track:', selectedTrack.name, 'Cars:', CAR_DATA.length, 'AI opponents:', aiCars.length, 'Player baseline:', BASE_PERFORMANCE, 'Track length:', Math.round(trackLength), 'm');
    window.__UR_MAIN_READY__ = true;
    window.__UR_FALLBACK_ACTIVE__ = false;
}
//# sourceMappingURL=MainEngine.js.map