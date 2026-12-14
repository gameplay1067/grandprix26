import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const exists = relative => fs.existsSync(path.join(root, relative));
const report = [];
function check(name, fn) {
  try { fn(); report.push({ name, status: 'PASS' }); }
  catch (error) { report.push({ name, status: 'FAIL', message: error instanceof Error ? error.message : String(error) }); }
}

check('version metadata is 2.2.8', () => {
  const version = JSON.parse(read('public/version.json'));
  assert.equal(version.version, '2.2.8');
  assert.equal(version.previousVersion, '2.2.7');
  assert.equal(version.name, 'GRANDPRIX 26');
  assert.equal(JSON.parse(read('package.json')).version, '2.2.8');
});
check('20 tracks are preserved', () => {
  const source = read('src/game/tracks/TrackData.ts').split('export const TRACK_THEMES')[0];
  assert.equal((source.match(/\{name:'/g) ?? []).length, 20);
});
check('20 vehicle entries are preserved', () => assert.equal((read('src/game/vehicles/CarData.ts').match(/\{id:'UR-X\d{2}'/g) ?? []).length, 20));
check('25 AI opponents are configured from GAME_INFO (26-car grid)', () => {
  const config = read('src/game/core/GameConfig.ts');
  assert.match(config, /aiOpponents:\s*25\b/);
  assert.match(config, /GRID_SIZE = GAME_INFO\.aiOpponents \+ 1/);
  const engine = read('src/game/runtime/MainEngine.ts');
  assert.match(engine, /for\(let i=0;i<AI_OPPONENT_COUNT;i\+\+\)aiCars\.push\(makeAICar\(i\)\)/);
  assert.doesNotMatch(engine, /i<24;|'\/ 25'|\|\|25\)/, 'no leftover 24/25 field-size literals');
});
check('HTML uses a single external module entry', () => {
  const html = read('public/game/index.html');
  assert.match(html, /<script type="module" src="\.\/main\.js"><\/script>/);
  assert.equal((html.match(/<script\b/g) ?? []).length, 1);
  assert.doesNotMatch(html, /<script\b[^>]*>\s*[^<\s]/i);
});
check('game CSS is extracted', () => {
  assert.match(read('public/game/index.html'), /<link rel="stylesheet" href="\.\/game\.css">/);
  assert.ok(fs.statSync(path.join(root, 'public/game/game.css')).size > 10000);
});
check('game entry and engine modules exist', () => {
  for (const file of ['src/game/main.ts','src/game/runtime/MainEngine.ts','src/game/core/GameEngine.ts','src/game/fallback/CanvasFallback.ts','src/game/input/SettingsBridge.ts']) assert.ok(exists(file), file);
});
check('fixed timestep and keyboard input are modular', () => {
  assert.match(read('src/game/core/GameConfig.ts'), /fixedDeltaSeconds:\s*1\s*\/\s*120/);
  assert.match(read('src/game/core/GameLoop.ts'), /class FixedTimestepLoop/);
  assert.match(read('src/game/input/InputManager.ts'), /class InputManager/);
  assert.match(read('src/game/runtime/MainEngine.ts'), /physicsLoop\.advance\(/);
  assert.match(read('src/game/runtime/MainEngine.ts'), /inputManager\.attach\(/);
});
check('2.2.0 input state is Set-backed and independently resolved', () => {
  const input = read('src/game/input/InputManager.ts');
  const controller = read('src/game/vehicles/VehicleController.ts');
  const engine = read('src/game/runtime/MainEngine.ts');
  assert.match(input, /new Set<string>\(\)/);
  assert.match(input, /keydown', this\.handleKeyDown, true/);
  assert.match(input, /keyup', this\.handleKeyUp, true/);
  assert.match(input, /handleFocusLost/);
  assert.match(controller, /input\.accelerate && input\.brake/);
  assert.match(controller, /input\.left === input\.right/);
  assert.match(engine, /resolveVehicleInput\(inputManager\.state\)/);
  assert.doesNotMatch(engine, /const keyState\s*=\s*inputManager\.state/);
});
check('input QA script is wired into the project QA command', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['qa:input'], 'node scripts/qa-input-system.mjs');
  assert.match(pkg.scripts.qa, /qa:input/);
  assert.ok(exists('scripts/qa-input-system.mjs'));
});
check('typed gameplay systems are split into modules', () => {
  for (const file of [
    'src/game/physics/DriftSystem.ts','src/game/physics/CollisionSystem.ts','src/game/physics/VehiclePhysics.ts',
    'src/game/physics/NitroSystem.ts','src/game/vehicles/CarData.ts','src/game/vehicles/CarManager.ts',
    'src/game/tracks/TrackData.ts','src/game/tracks/TrackManager.ts','src/game/ai/AIDifficulty.ts',
    'src/game/systems/GrandPrixSystem.ts','src/game/types/VehicleTypes.ts',
    'src/game/rendering/Camera.ts','src/game/rendering/Renderer.ts',
  ]) assert.ok(exists(file), file);
});
check('React TSX host and typed Electron entry points exist', () => {
  for (const file of ['src/components/GameCanvas.tsx','app/page.tsx','electron/main.ts','electron/preload.ts','electron/tsconfig.json']) assert.ok(exists(file), file);
  assert.match(read('electron/main.ts'), /contextIsolation: true/);
  assert.match(read('electron/main.ts'), /nodeIntegration: false/);
  assert.match(read('electron/main.ts'), /sandbox: true/);
});
check('Vercel uses the standard Next.js output while local/Electron builds keep static export', () => {
  const nextConfig = read('next.config.ts');
  assert.match(nextConfig, /process\.env\.VERCEL === '1'/, 'Vercel build detection must use the documented VERCEL environment variable');
  assert.match(nextConfig, /isVercelBuild\s*\?\s*\{\s*\}/s, 'Vercel must not set output: export');
  assert.match(nextConfig, /output:\s*'export'/, 'non-Vercel builds must keep Electron static export');
  assert.match(nextConfig, /assetPrefix:\s*'\.'/s, 'relative asset prefix must remain limited to static export');
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.buildCommand, 'npm run build:web');
  assert.equal(vercel.framework, 'nextjs');
  assert.ok(!Object.hasOwn(vercel, 'outputDirectory'), 'Vercel outputDirectory override must be omitted for Next.js');
});
check('strict TypeScript project configurations exist', () => {
  assert.equal(JSON.parse(read('tsconfig.json')).compilerOptions.strict, true);
  assert.equal(JSON.parse(read('tsconfig.game.json')).compilerOptions.strict, true);
  assert.equal(JSON.parse(read('electron/tsconfig.json')).compilerOptions.strict, true);
});
check('HTML has no inline scripts or static inline styles', () => {
  const html = read('public/game/index.html');
  assert.doesNotMatch(html, /style\s*=/i);
  assert.equal((html.match(/<script\b/g) ?? []).length, 1);
  assert.match(html, /<script type="module" src="\.\/main\.js"><\/script>/);
});
check('Electron uses a secure module-compatible custom protocol', () => {
  const source = read('electron/main.ts');
  assert.match(source, /registerSchemesAsPrivileged/);
  assert.match(source, /protocol\.handle\('ur'/);
  assert.match(source, /contextIsolation: true/);
  assert.match(source, /nodeIntegration: false/);
  assert.match(source, /sandbox: true/);
});
check('legacy compatibility boundaries are explicitly documented', () => {
  const files = ['src/game/runtime/MainEngine.ts','src/game/input/SettingsBridge.ts','src/game/fallback/CanvasFallback.ts'];
  for (const file of files) assert.match(read(file), /^\/\/ @ts-nocheck/m, file);
  assert.match(read('docs/ARCHITECTURE.md'), /완전한 strict TypeScript/);
});

// ---------- 2.2.2 UI / preview / language checks ----------
const catalogKeys = file => new Set([...read(file).matchAll(/^\s*'([A-Za-z0-9_.\-{}]+)':/gm)].map(match => match[1]).concat([...read(file).matchAll(/,\s*'([A-Za-z0-9_.\-]+)':/g)].map(match => match[1])));
check('2.2.2 English and Korean catalogs have identical keys', () => {
  const en = catalogKeys('src/game/i18n/locales/en.ts');
  const ko = catalogKeys('src/game/i18n/locales/ko.ts');
  assert.ok(en.size > 300, `expected a full catalog, got ${en.size} keys`);
  assert.deepEqual([...en].filter(key => !ko.has(key)), [], 'missing in ko');
  assert.deepEqual([...ko].filter(key => !en.has(key)), [], 'extra in ko');
  assert.match(read('src/game/i18n/locales/ko.ts'), /export const ko: Catalog/);
});
check('2.2.2 every data-i18n key in the HTML exists in the English catalog', () => {
  const en = catalogKeys('src/game/i18n/locales/en.ts');
  const html = read('public/game/index.html');
  const keys = [...html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)].map(match => match[1]);
  for (const match of html.matchAll(/data-i18n-attr="([^"]+)"/g)) for (const pair of match[1].split(',')) keys.push(pair.split(':')[1]);
  assert.ok(keys.length > 100, `expected the HTML to be translated, got ${keys.length} keys`);
  assert.deepEqual([...new Set(keys)].filter(key => !en.has(key)), []);
});
check('2.2.2 default language is English and the browser language is never auto-detected', () => {
  const i18n = read('src/game/i18n/index.ts');
  assert.match(i18n, /DEFAULT_LANGUAGE[^=]*=\s*'en'/);
  assert.match(i18n, /LANGUAGE_STORAGE_KEY\s*=\s*'ur_language'/);
  for (const file of ['src/game/i18n/index.ts','src/components/LanguageProvider.tsx','src/game/runtime/MainEngine.ts']) assert.doesNotMatch(read(file), /navigator\.(language|languages)/, file);
  assert.match(read('app/layout.tsx'), /<html lang="en">/);
});
check('2.2.2 main menu shows exactly four primary entries', () => {
  const html = read('public/game/index.html');
  assert.equal((html.match(/data-main-menu="/g) ?? []).length, 4);
  for (const id of ['startBtn','aiStartBtn','garageBtn','settingsBtn']) assert.match(html, new RegExp(`id="${id}"[^>]*data-main-menu`));
  assert.doesNotMatch(html, /id="(trackBtn|lapSelect|trackScreen|garagePreviewCanvas)"/);
});
check('2.2.2 UI stylesheet and preview module are wired', () => {
  assert.match(read('public/game/index.html'), /<link rel="stylesheet" href="\.\/ui\.css">/);
  const preview = read('src/game/rendering/VehiclePreview.ts');
  assert.doesNotMatch(preview, /@ts-nocheck/);
  assert.match(preview, /dispose\(\): void/);
  assert.match(preview, /visibilitychange/);
  assert.match(preview, /ResizeObserver/);
  const engine = read('src/game/runtime/MainEngine.ts');
  assert.match(engine, /showVehiclePreview\('garagePreviewHost'/);
  assert.match(engine, /\$\{prefix\}PreviewHost/);
  for (const host of ['taPreviewHost','gpPreviewHost','garagePreviewHost']) assert.match(read('public/game/index.html'), new RegExp(`id="${host}"`));
});
check('2.2.2 every setup screen offers Back and Home', () => {
  const html = read('public/game/index.html');
  for (const id of ['timeAttackScreen','grandPrixScreen','garageScreen','settingsScreen']) {
    const start = html.indexOf(`id="${id}"`);
    assert.ok(start > 0, id);
    const next = html.indexOf('class="ur-screen', start + 10);
    const section = html.slice(start, next > 0 ? next : undefined);
    assert.match(section, /data-nav="back"/, `${id} back`);
    assert.match(section, /data-nav="home"/, `${id} home`);
  }
});

// ---------- 2.2.3a GRANDPRIX 26 checks ----------
check('2.2.3a grid uses one helper for unique slots and every AI car', () => {
  const engine = read('src/game/runtime/MainEngine.ts');
  assert.match(engine, /function aiGridSlot\(i\)\{return i>=GRID_PLAYER_SLOT\?i\+1:i\}/);
  assert.match(engine, /for\(let i=0;i<aiCars\.length;i\+\+\)\{const slot=aiGridSlot\(i\)/);
  assert.match(engine, /uniqueAiIds:new Set\(aiCars\.map\(r=>r\.id\)\)\.size===aiCars\.length/);
  // 26 slots in 3 columns: 9 rows, player at slot 13, all slots distinct.
  const slots = new Set([13]); for (let i = 0; i < 25; i++) slots.add(i >= 13 ? i + 1 : i);
  assert.equal(slots.size, 26); assert.equal(Math.max(...slots), 25);
});
check('2.2.3a field-size text comes from config placeholders, not literals', () => {
  for (const file of ['src/game/i18n/locales/en.ts', 'src/game/i18n/locales/ko.ts']) {
    const text = read(file);
    assert.doesNotMatch(text, /\b24 AI|AI 24|\/ 25\b|of 25\b|25-car|25대/, file);
    for (const key of ['gp.participantsValue', 'gp.aiOpponentsValue', 'finish.gpPosition']) assert.match(text, new RegExp(`'${key.replace('.', '\\.')}': '[^']*\\{(gridSize|aiCount)\\}`), `${file} ${key}`);
  }
  assert.match(read('src/game/i18n/index.ts'), /aiCount: GAME_INFO\.aiOpponents/);
});
check('2.2.3a user-facing name is GRANDPRIX 26; storage keys unchanged', () => {
  for (const file of ['public/game/index.html', 'app/layout.tsx', 'src/components/GameCanvas.tsx', 'electron/main.ts', 'src/game/i18n/locales/en.ts', 'src/game/i18n/locales/ko.ts']) {
    assert.doesNotMatch(read(file).replace(/LEGACY_PACKAGED_USER_DATA_DIR = 'ULTIMATE RACING'/, ''), /ULTIMATE RACING/, file);
  }
  assert.match(read('public/game/index.html'), /<title>GRANDPRIX 26<\/title>/);
  assert.equal(JSON.parse(read('package.json')).build.productName, 'GRANDPRIX 26');
  const engine = read('src/game/runtime/MainEngine.ts');
  for (const key of ['ur_economy_v1', 'ur_selected_car', 'ur_selected_track', 'ur_gp_classification_v1']) assert.ok(engine.includes(key), key);
  assert.match(read('src/game/i18n/index.ts'), /LANGUAGE_STORAGE_KEY = 'ur_language'/);
  assert.match(read('electron/main.ts'), /app\.setPath\('userData'/, 'packaged Electron keeps the legacy userData folder');
});

// ---------- 2.2.4 rally realism / speed drift / GP road / secret coin producer ----------
const gameModule = path => import(new URL(`../public/game/${path}`, import.meta.url).href);
const { distanceToTrack, indexRoadSpace } = await gameModule('tracks/TrackManager.js');
const { TRACKS, TRACK_THEMES, TRACK_SCENERY, TRACK_WORLDS } = await gameModule('tracks/TrackData.js');
const { buildTrackScenery, buildRoadInfrastructure } = await gameModule('rendering/Renderer.js');
check('Scenery distances use closed road segments, not just samples', () => {
  const road = [{x:0,z:0},{x:10,z:0},{x:10,z:10},{x:0,z:10}];
  assert.equal(distanceToTrack({x:5,z:-2},road),2);
  assert.equal(distanceToTrack({x:-3,z:5},road),3);
  assert.equal(distanceToTrack({x:5,z:0},road),0);
});
check('Crossing road layers keep their own swept vehicle and camera space', () => {
  const points = [
    {x:-90,y:0,z:0},{x:90,y:0,z:0},{x:90,y:25,z:-90},
    {x:0,y:25,z:-90},{x:0,y:25,z:90},{x:-90,y:0,z:90},
  ];
  const road = indexRoadSpace(points, 660, 28.6);
  assert.equal(road.crossings.length, 1);
  assert.equal(road.crossings[0].separation, 25);
  assert.ok(road.clearance({x:0,z:0},3,-2,24) < 0, 'a pier would block the lower lane');
  assert.ok(road.clearance({x:0,z:0},3,23,24.5) >= 0, 'the upper slab clears the lower lane');
  assert.ok(road.clearance({x:8,z:0},2,26,31) < 0, 'upper-lane furniture would block racers');
  assert.ok(road.clearance({x:30,z:24},2,0,25) >= 0);
});
check('Each road theme builds grounded supports, markings and bounded lighting from the actual road', () => {
  const length=5400, radius=length/(Math.PI*2);
  const frameAt=distance=>{
    const t=distance/radius, height=14+8*Math.sin(t);
    return {p:new THREE.Vector3(radius*Math.cos(t),height,radius*Math.sin(t)),
      tangent:new THREE.Vector3(-Math.sin(t),0,Math.cos(t)),right:new THREE.Vector3(-Math.cos(t),0,-Math.sin(t))};
  };
  const road=Array.from({length:900},(_,i)=>frameAt(i*length/900));
  for(const {theme:themeId} of TRACKS){
    const infrastructure=buildRoadInfrastructure(THREE,{themeId,theme:TRACK_THEMES[themeId],roadWidth:28.6,
      groundY:0,length,road,frameAt});
    const {metrics,root}=infrastructure;
    assert.equal(metrics.deckConflicts,0,themeId);
    assert.ok(metrics.span<110 && metrics.supportLocations>80,themeId);
    assert.ok(metrics.partCounts.bridgeDetails>0 && metrics.partCounts.roadside>800 && metrics.partCounts.signs>=22,themeId);
    assert.ok(['coast','snow','forest','glacier','cliffs','highland'].includes(themeId)===!!metrics.tunnelDistance,themeId);
    const installed=root.children.reduce((sum,mesh)=>sum+(mesh.isInstancedMesh?mesh.instanceMatrix.count:0),0);
    assert.ok(metrics.visibleParts<installed,themeId);
    infrastructure.update(0,false,frameAt(length*.5).p);
    assert.ok(metrics.visibleParts>0 && metrics.visibleParts<installed,themeId);
    const lamp=root.getObjectByName('road-light').material;
    const intensity=lamp.emissiveIntensity;
    infrastructure.update(.5,true);
    assert.notEqual(lamp.emissiveIntensity,intensity,themeId);
    infrastructure.update(.5,false);
    assert.equal(lamp.emissiveIntensity,intensity,themeId);
    const geometries=new Set(),materials=new Set();
    for(const mesh of root.children){
      if(mesh.isInstancedMesh)mesh.dispose();
      geometries.add(mesh.geometry);materials.add(mesh.material);
    }
    for(const resource of [...geometries,...materials])resource.dispose();
  }
});
check('All twenty worlds retain classic sites and reserve layered scenery over the full circuit', () => {
  const length = 5400, radius = length / (Math.PI * 2);
  const frameAt = distance => {
    const t = distance / radius;
    return {p:new THREE.Vector3(radius*Math.cos(t),Math.sin(t)*9,radius*Math.sin(t)),
      tangent:new THREE.Vector3(-Math.sin(t),0,Math.cos(t)),right:new THREE.Vector3(-Math.cos(t),0,-Math.sin(t))};
  };
  const centerline = Array.from({length:640},(_,i)=>frameAt(length*i/640).p);
  assert.equal(new Set(Object.values(TRACK_SCENERY).map(profile=>profile.landmark)).size,20);
  assert.equal(new Set(Object.values(TRACK_WORLDS).map(profile=>profile.horizon)).size,20);
  for (const {theme:themeId} of TRACKS) {
    const scene = buildTrackScenery(THREE,{themeId,theme:TRACK_THEMES[themeId],length,
      roadWidth:28.6,groundY:-14,centerline,frameAt});
    const initial = scene.audit();
    assert.equal(initial.layerSites.original,18,themeId);
    assert.equal(initial.counts.landmark,1,themeId);
    for (const band of ['near','mid','far']) assert.ok(initial.layerSites[band]>0,themeId+' '+band);
    assert.ok(initial.coverage.every(sites=>sites>0),themeId);
    assert.ok(initial.visibleParts < scene.metrics.parts,themeId);
    assert.ok(initial.visibleTriangles < scene.metrics.triangles,themeId);
    assert.equal(initial.escaped,0,themeId);
    assert.ok(initial.minClearance >= 28.6/2+35,themeId);
    assert.ok(scene.metrics.parts>=1200 && scene.metrics.animatedParts>=30,themeId);
    const moving = scene.root.children.find(mesh=>mesh.name.endsWith('-moving'));
    const previous = [...moving.instanceMatrix.array];
    for (let i=0;i<12;i++) {
      scene.update(.217);
      assert.equal(scene.audit().escaped,0,themeId);
    }
    assert.notDeepEqual([...moving.instanceMatrix.array],previous,themeId);
    const frozen = [...moving.instanceMatrix.array];
    scene.update(1,frameAt(0).p,false);
    assert.deepEqual([...moving.instanceMatrix.array],frozen,themeId);
    scene.update(0,frameAt(length*.5).p,false);
    assert.equal(scene.audit().escaped,0,themeId);
    const geometries=new Set(),materials=new Set();
    for (const mesh of scene.root.children) {
      mesh.dispose();
      geometries.add(mesh.geometry);materials.add(mesh.material);
    }
    for (const resource of [...geometries,...materials]) resource.dispose();
  }
});
const drift = await gameModule('physics/DriftSystem.js');
const secret = await gameModule('systems/SecretCoinProducer.js');
const config = await gameModule('core/GameConfig.js');
const cars = await gameModule('vehicles/CarData.js');
check('2.2.4 steering curve: 0 at standstill, sharpest at low speed, smooth and stable at high speed', () => {
  assert.equal(drift.steeringYawRateForSpeed(0), 0);
  const r = v => drift.steeringYawRateForSpeed(v);
  assert.ok(r(8) > r(38) && r(14) > r(60), 'low speed turns faster than mid/high');
  for (const v of [4, 8, 14]) assert.ok(v / r(v) < 20, `very low/low speed radius at ${v} m/s is tight`);
  assert.ok(Math.abs(r(100) - r(75)) < .02, 'near top speed the yaw rate is flat (no snap)');
  assert.ok(drift.steeringResponseForSpeed(5, false) < drift.steeringResponseForSpeed(90, false), 'response is quicker at low speed');
  let prev = r(0); for (let v = .25; v <= 130; v += .25) { const now = r(v); assert.ok(Math.abs(now - prev) < .08, `no jump at ${v}`); prev = now; }
});
const { stepLongitudinalSpeed, REVERSE_SPEED_LIMIT } = await gameModule('physics/VehiclePhysics.js');
check('Braking uses separate service, hard brake, reverse and acceleration states', () => {
  const coast = { throttle: false, brake: false, hardBrake: false };
  const hard = { ...coast, brake: true, hardBrake: true };
  const brake = { ...coast, brake: true };
  const throttle = { ...coast, throttle: true };
  const advance = (speed, input, dt) => stepLongitudinalSpeed(speed, input, 35, 54, 2.1, dt);
  assert.ok(advance(55, hard, .2) < advance(55, brake, .2));
  assert.equal(advance(1, hard, .2), 0);
  assert.equal(advance(0, hard, .2), 0);
  assert.equal(advance(-3, hard, .2), 0);
  assert.equal(advance(1, brake, .2), 0);
  assert.ok(advance(0, brake, .2) < 0);
  assert.equal(advance(-9, brake, 1), -REVERSE_SPEED_LIMIT);
  assert.equal(advance(-1, throttle, .2), 0);
  assert.ok(advance(0, throttle, .2) > 0);
  const after = (frames, input) => Array.from({ length: frames }).reduce(speed => advance(speed, input, 1 / frames), 95);
  for (const input of [hard, brake, throttle]) assert.ok(Math.abs(after(30, input) - after(144, input)) < 1e-9);
  assert.ok(drift.steeringResponseForSpeed(34, false, true) < drift.steeringResponseForSpeed(34, false));
});
check('Player drift tightens at every 1 km/h of deceleration above the crawl-speed taper', () => {
  const yaw = kmh => drift.driftYawRateForSpeed(kmh / 3.6);
  const body = kmh => -drift.speedDriftBodyAngleTarget(1, true, kmh / 3.6, 1, 1);
  for (let kmh = 20; kmh < 440; kmh++) {
    assert.ok(yaw(kmh) > yaw(kmh + 1) && yaw(kmh) - yaw(kmh + 1) < .01);
    assert.ok(body(kmh) > body(kmh + 1) && body(kmh) - body(kmh + 1) < .004);
    assert.ok(kmh / yaw(kmh) < (kmh + 1) / yaw(kmh + 1));
  }
  assert.ok(yaw(20) - yaw(21) < yaw(75) - yaw(76), 'near the upper limit the gain levels off');
  assert.ok(yaw(8) < yaw(20) && yaw(0) === 0 && body(0) === 0);
  assert.ok(yaw(200) > drift.steeringYawRateForSpeed(200 / 3.6) * 1.45);
  assert.equal(drift.speedDriftBodyAngleTarget(-1, true, 40, 1, 1), body(144));
  assert.equal(drift.speedDriftBodyAngleTarget(.5, true, 40, 1, 1), -body(144) * .5);
  assert.equal(drift.speedDriftBodyAngleTarget(1, false, 40, 1, 1), 0);
  assert.equal(drift.speedDriftBodyAngleTarget(0, true, 40, 1, 1), 0);
  assert.equal(drift.approachAngle(0, 1, 1.35, 1 / 120), 1.35 / 120);
  assert.ok(drift.driftAngleLimitForSpeed(20) < .22 && drift.driftAngleLimitForSpeed(100) > .5, 'the existing AI drift profile is preserved');
});
check('2.2.4 road width: Time Attack unchanged, AI Grand Prix moderately wider, one shared track generator', () => {
  assert.equal(config.GAME_CONFIG.roadWidth, 25.5);
  const ratio = config.GAME_CONFIG.grandPrixRoadWidth / config.GAME_CONFIG.roadWidth;
  assert.ok(ratio > 1.05 && ratio < 1.2, `ratio ${ratio}`);
  const engine = read('src/game/runtime/MainEngine.ts');
  assert.match(engine, /function roadWidthForMode\(mode\)\{return mode==='grandprix'\?GAME_CONFIG\.grandPrixRoadWidth:GAME_CONFIG\.roadWidth\}/);
  assert.match(engine, /function buildTrackWorld\([^)]*\)\{\n  ROAD_WIDTH=roadWidthForMode\(roadWidthMode\)/);
  assert.equal((engine.match(/function buildTrackWorld\(/g) ?? []).length, 1);
});
check('2.2.4 car proportions: narrower body and collision envelope use the same scale', () => {
  assert.ok(cars.BODY_WIDTH_SCALE > .6 && cars.BODY_WIDTH_SCALE < .9);
  for (const car of cars.CAR_DATA) {
    const bodyLength = car.length * 1.52, bodyWidth = cars.bodyWidthFor(car.width) * .98;
    const ratio = bodyLength / bodyWidth; assert.ok(ratio > 1.9 && ratio < 2.5, `${car.id} length:width ${ratio.toFixed(2)}`);
    assert.equal(cars.vehicleEnvelope(car).halfWidth, cars.bodyWidthFor(car.width) * .56 + .24);
  }
  assert.equal(new Set(cars.CAR_DATA.map(car => car.width)).size > 10, true, 'cars keep individual widths');
});
check('2.2.4 secret password: exact answer, fixed English texts', () => {
  assert.equal(secret.SECRET_TEXT.wrongPassword, 'password is incorrect');
  assert.equal(secret.SECRET_TEXT.producerTitle, 'secret coin producer');
  assert.equal(secret.isSecretPasswordCorrect('incorrect'), true);
  assert.equal(secret.isSecretPasswordCorrect('  InCorrect '), true);
  for (const bad of ['', 'correct', 'incorrect!', 'in correct', null]) assert.equal(secret.isSecretPasswordCorrect(bad), false, String(bad));
  const html = read('public/game/index.html');
  assert.match(html, /id="secretPasswordInput"[^>]*|type="password" id="secretPasswordInput"/);
  assert.match(html, /<input type="password" id="secretPasswordInput"/);
  assert.match(html, /id="secretPasswordEntry" hidden/);
  const secretBlock = html.slice(html.indexOf('id="secretPasswordScreen"'), html.indexOf('<!-- ===== TIME ATTACK SETUP'));
  assert.doesNotMatch(secretBlock, /data-i18n/, 'secret screens never go through i18n');
  for (const file of ['src/game/i18n/locales/en.ts', 'src/game/i18n/locales/ko.ts']) assert.doesNotMatch(read(file), /password is incorrect|secret coin producer/i, file);
});
check('2.2.4 secret click counter: 5 clicks no, 6 clicks yes, reset and gap reset', () => {
  const c = new secret.SecretClickCounter();
  for (let i = 0; i < 5; i++) assert.equal(c.click(i * 100), false);
  assert.equal(c.click(600), true);
  for (let i = 0; i < 5; i++) c.click(1000 + i * 100); c.reset(); assert.equal(c.click(2000), false); assert.equal(c.value, 1);
  const g = new secret.SecretClickCounter(); for (let i = 0; i < 5; i++) g.click(i * 100); assert.equal(g.click(5000), false, 'a long pause restarts the sequence');
});
check('2.2.4 coin operations validate input and never go negative', () => {
  assert.deepEqual(secret.applyCoinOperation(500, 'add', 1000), { ok: true, before: 500, after: 1500 });
  assert.deepEqual(secret.applyCoinOperation(500, 'subtract', 200), { ok: true, before: 500, after: 300 });
  assert.equal(secret.applyCoinOperation(500, 'subtract', 501).ok, false);
  assert.deepEqual(secret.applyCoinOperation(500, 'set', 100000), { ok: true, before: 500, after: 100000 });
  assert.equal(secret.applyCoinOperation(secret.SECRET_MAX_COINS, 'add', 1).ok, false);
  for (const bad of ['-5', 'NaN', 'Infinity', '1e9', '12.5', 'abc', '', '9999999999999999999']) assert.equal(secret.parseCoinAmount(bad).ok, false, bad);
  assert.deepEqual(secret.parseCoinAmount('100,000'), { ok: true, value: 100000 });
  const engine = read('src/game/runtime/MainEngine.ts');
  assert.match(engine, /setCoins:value=>\{if\(!Number\.isSafeInteger\(value\)\|\|value<0\)return false;const before=JSON\.stringify\(economy\);economy\.coins=value;if\(!saveEconomy\(\)\)/);
});

// ---------- 2.2.5 GP race flow: notices, skip rule, classification, parc fermé ----------
const flow = await gameModule('systems/RaceFlow.js');
check('2.2.5 skip button: only after the player finished, 10 s waited, AI still racing, not finalised', () => {
  assert.equal(flow.GP_SKIP_DELAY_S, 10);
  const base = { playerFinished: true, waitSeconds: 10, unfinishedAi: 3, finalized: false };
  assert.equal(flow.skipButtonVisible(base), true);
  assert.equal(flow.skipButtonVisible({ ...base, waitSeconds: 9.99 }), false);
  assert.equal(flow.skipButtonVisible({ ...base, playerFinished: false }), false);
  assert.equal(flow.skipButtonVisible({ ...base, unfinishedAi: 0 }), false);
  assert.equal(flow.skipButtonVisible({ ...base, finalized: true }), false);
});
check('2.2.5 track notice: shown only in the lead-in window before a non-final checkpoint', () => {
  const trigger = 4536;
  assert.equal(flow.trackNoticePhase(trigger - flow.TRACK_NOTICE_LEAD_M - 1, trigger, false), 'none');
  assert.equal(flow.trackNoticePhase(trigger - flow.TRACK_NOTICE_LEAD_M + 1, trigger, false), 'ahead');
  assert.equal(flow.trackNoticePhase(trigger - 10, trigger, true), 'none');
  assert.ok(flow.TRACK_NOTICE_AHEAD_S >= 3 && flow.TRACK_NOTICE_CHANGED_S >= 3, 'notices stay long enough to read');
});
check('2.2.5 classification: finishers keep finish order, unfinished ranked by real progress, 26 unique', () => {
  const entries = [];
  for (let i = 0; i < 26; i++) entries.push({ id: `c${i}`, isPlayer: i === 0, name: `C${i}`, finished: i < 8, finishTime: i < 8 ? 300 + (7 - i) : null, courseDistance: i < 8 ? 20000 : 15000 + i * 37, trackIndex: i < 8 ? 3 : (i % 2 ? 3 : 2), speed: 50, bestLapTime: null, liveOrder: 25 - i });
  const rows = flow.classifyGrandPrix(entries);
  assert.equal(rows.length, 26);
  assert.equal(new Set(rows.map(r => r.position)).size, 26);
  assert.deepEqual(rows.slice(0, 8).map(r => r.id), ['c7', 'c6', 'c5', 'c4', 'c3', 'c2', 'c1', 'c0']);
  assert.ok(rows.slice(8).every(r => r.status === 'classified'));
  for (let i = 9; i < 26; i++) {
    const a = rows[i - 1], b = rows[i];
    assert.ok(a.trackIndex > b.trackIndex || (a.trackIndex === b.trackIndex && a.courseDistance >= b.courseDistance), `${a.id} before ${b.id}`);
  }
  assert.deepEqual(flow.classifyGrandPrix(entries).map(r => r.id), rows.map(r => r.id), 'deterministic (no randomness)');
  assert.throws(() => flow.classifyGrandPrix([...entries, entries[3]]), /Duplicate/);
});
check('2.2.5 parc fermé: 26 unique slots past the line, no overlap, stop law is monotone', () => {
  const slots = flow.parcLayout(26);
  assert.equal(slots.length, 26);
  assert.equal(new Set(slots.map(s => `${s.along}:${s.lane}`)).size, 26);
  for (const s of slots) assert.ok(s.along > 0, 'every slot is past the finish line');
  for (let i = 0; i < 26; i++) for (let j = i + 1; j < 26; j++) {
    const a = slots[i], b = slots[j];
    assert.ok(Math.abs(a.along - b.along) >= 9.9 || Math.abs(a.lane - b.lane) >= 8.3, `slots ${a.position}/${b.position} overlap`);
  }
  assert.equal(flow.parcTargetSpeed(0, 50), 0);
  assert.ok(flow.parcTargetSpeed(100, 80) > flow.parcTargetSpeed(10, 80));
  assert.equal(flow.parcTargetSpeed(1e6, 42), 42);
  assert.ok(flow.followSpeedLimit(-1, 20) < 20, 'an overlapping follower drops back');
  assert.equal(flow.followSpeedLimit(-1, 0), 0);
  assert.ok(flow.followSpeedLimit(10, 0) > flow.followSpeedLimit(1, 0));
  for (let i = 1; i < 26; i++) assert.ok(slots[i - 1].along - slots[i].along >= 11, 'neighbouring slots leave room to swap lanes (> two car lengths + margin)');
  assert.equal(flow.approachSpeed(10, 0, 0.5, 7, 4), 8);
  assert.equal(flow.approachSpeed(0, 10, 0.5, 7, 4), 3.5);
});
check('2.2.5 engine wiring: shared finish line, single finalisation, QA hooks gated by ?qa=1', () => {
  const engine = read('src/game/runtime/MainEngine.ts');
  assert.match(engine, /rival\.distance>=finishLineDistance\(\)/);
  assert.match(engine, /if\(gameMode!=='grandprix'\|\|raceFlow\.finalized\|\|!playerFinished\)return false;/);
  assert.match(engine, /get\('qa'\)==='1'/);
  assert.doesNotMatch(engine, /distanceAlong=raceStartDistance\+trackLength;speed=0;playerFinished=true/, 'the old hard stop at the finish is gone');
  const html = read('public/game/index.html');
  assert.match(html, /id="trackNotice"/);
  assert.match(html, /id="gpSkipBtn"[^>]*hidden/);
});

// The real scene builder uses this canvas shim in Node. Browser QA verifies the rendered pixels.
const { GrandPrixPodium, PODIUM_DURATION, PODIUM_EXIT_DURATION, PODIUM_RESULTS_HOLD } =
  await gameModule('rendering/GrandPrixPodium.js');
const points = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
function resultInput(playerPosition = 1, courseCount = 2) {
  const courseEnd = courseCount * 5000;
  const classification = Array.from({ length: 26 }, (_, index) => {
    const position = index + 1;
    const isPlayer = position === playerPosition;
    const id = isPlayer ? 'player' : 'rival-' + String(position - (position > playerPosition ? 1 : 0)).padStart(2, '0');
    const finished = position <= 3 || isPlayer;
    return { id, name: isPlayer ? 'Player' : id.toUpperCase(), isPlayer, position, finished,
      finishTime: finished ? 250 + index : null, courseDistance: finished ? courseEnd : courseEnd - index * 160,
      trackIndex: courseCount - 1 };
  });
  const splits = Array.from({ length: courseCount }, (_, index) => 115 - index * 3);
  return { classification, splits, courseCount, seams: Array.from({ length: courseCount - 1 }, (_, index) => (index + 1) * 5000),
    courseEnd, points, difficulty: 'Easy', reward: { paid: 363, placement: 180, top10: 25, roundBonus: 113, completion: 45,
      streak: 0, champion: 0, reason: 'Winner' }, balance: 563, nextRound: 2 };
}
const translate = (key, values) => [key, ...Object.values(values ?? {})].join(' ');
function withPodium(results, test, direct = false) {
  const text = [];
  const gradient = { addColorStop() {} };
  const context = { fillRect() {}, fillText(value) { text.push(value); }, createRadialGradient() { return gradient; } };
  const oldDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  let podium;
  const geometry = new THREE.BoxGeometry();
  const ghost = new THREE.MeshStandardMaterial({ transparent: true, opacity: .43 });
  const opaque = new THREE.MeshStandardMaterial();
  const model = new THREE.Group();
  const body = new THREE.Mesh(geometry, ghost);
  body.userData.urOriginalMaterial = opaque;
  model.add(body);
  try {
    podium = new GrandPrixPodium(THREE, [1, 2, 3].map(position => ({ position, color: 0xabcabc, model })), results,
      translate, 16 / 9, direct);
    const borrowed = podium.scene.children.filter(object => object.isGroup && object.children.some(child => child.material === opaque));
    assert.equal(borrowed.length, 3, 'the podium borrows all three live opaque vehicle materials');
    assert.equal(body.material, ghost, 'the race retains its Ghost material');
    test(podium, text);
  } finally {
    podium?.dispose();
    geometry.dispose(); ghost.dispose(); opaque.dispose();
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
  }
}
check('2.2.7 captures every classification row, real stage intervals, splits and the single posted reward', () => {
  const input = resultInput(21, 20);
  input.seams[18] = 98000;
  const dnf = input.classification[3];
  dnf.courseDistance = 98800;
  input.classification[25].courseDistance = NaN;
  input.splits[12] = undefined;
  const result = flow.snapshotGrandPrixResults(input);
  assert.deepEqual(result.rows.map(row => row.position), Array.from({ length: 26 }, (_, i) => i + 1));
  assert.equal(new Set(result.rows.map(row => row.id)).size, 26);
  assert.equal(result.position, 21);
  assert.equal(result.totalTime, 270);
  assert.deepEqual(result.rows.slice(0, 4).map(row => row.points), [25, 18, 15, 0]);
  assert.deepEqual([result.rows[3].stage, result.rows[3].progress], [20, 40]);
  assert.deepEqual([result.rows[25].stage, result.rows[25].progress], [null, null]);
  assert.equal(result.splits[12], null);
  assert.equal(result.best, 58);
  input.reward.paid = 0; input.classification[0].name = 'Changed';
  assert.equal(result.reward.paid, 363);
  assert.equal(result.balance, 563);
  assert.equal(result.rows[0].name, 'RIVAL-01');
  assert.ok(Object.isFrozen(result) && Object.isFrozen(result.reward) && result.rows.every(Object.isFrozen));
  assert.equal(flow.formatGrandPrixTime(59.9997), '01:00.000');
  assert.equal(flow.formatGrandPrixTime(null), '—');
});
check('2.2.7 billboard canvas contains the 26 named results, 20 courses and the reward data', () => {
  const snapshot = flow.snapshotGrandPrixResults(resultInput(21, 20));
  withPodium(snapshot, (podium, text) => {
    for (const row of snapshot.rows) {
      assert.ok(text.includes(String(row.position).padStart(2, '0')));
      assert.ok(text.includes(row.isPlayer ? 'finish.you' : row.name));
    }
    assert.ok(text.includes('finish.splitTrack 20'));
    assert.ok(text.includes('reward.balanceNext 563 2'));
    assert.ok(text.includes('reward.gpPaid 363 Winner'));
    assert.ok(text.includes('04:30.000'));
    assert.equal(podium.results, snapshot);
  });
});
check('2.2.7 normal ceremony reveals all rows before 60-second exit and keeps the final board', () => {
  withPodium(flow.snapshotGrandPrixResults(resultInput()), podium => {
    assert.ok(podium.skipAvailable);
    podium.update(7.01);
    assert.ok(podium.diagnostics().particles > 0);
    const cast = podium.diagnostics().people;
    const activeRig = podium.scene.children.filter(item => item.isInstancedMesh && item.instanceMatrix.usage === THREE.DynamicDrawUsage);
    let disposedRigParts = 0;
    for (const item of activeRig) item.geometry.addEventListener('dispose', () => disposedRigParts++);
    assert.ok(activeRig.length > 0);
    podium.update(31);
    const dropping = podium.diagnostics();
    assert.ok(dropping.board > 0 && dropping.board < 1);
    assert.equal(dropping.rowsRevealed, 0);
    assert.equal(dropping.people, cast);
    podium.update(6);
    assert.ok(podium.diagnostics().rowsRevealed > 0 && podium.diagnostics().rowsRevealed < 26);
    podium.update(5);
    assert.deepEqual([podium.diagnostics().rowsRevealed, podium.diagnostics().splits, podium.diagnostics().reward], [26, 1, 1]);
    podium.update(PODIUM_DURATION - podium.diagnostics().time - .01);
    assert.equal(podium.phase, 'show');
    podium.update(.02);
    assert.equal(podium.phase, 'exit');
    assert.ok(podium.diagnostics().people > 0);
    podium.update(PODIUM_EXIT_DURATION);
    assert.equal(podium.phase, 'aftermath');
    assert.equal(podium.diagnostics().people, 0);
    assert.equal(disposedRigParts, activeRig.length);
    assert.ok(activeRig.every(item => item.parent === null));
    podium.update(100);
    assert.equal(podium.update(1), false, 'settled results stop animating and rendering');
    assert.ok(podium.diagnostics().boardVisible);
    assert.equal(podium.diagnostics().rowsRevealed, 26);
  });
});
check('Early, mid-show and late skips share the full-show results scene without running another animation', () => {
  function finalState(podium) {
    const { board, boardVisible, people, particles, rowsRevealed, splits, reward } = podium.diagnostics();
    const visible = [];
    podium.scene.traverseVisible(node => {
      visible.push({ type: node.type, position: node.position.toArray(), rotation: node.quaternion.toArray(),
        scale: node.scale.toArray(), intensity: node.intensity });
    });
    return { board, boardVisible, people, particles, rowsRevealed, splits, reward, visible,
      camera: podium.camera.position.toArray(), angle: podium.camera.quaternion.toArray() };
  }
  for (const rank of [1, 2, 3]) {
    const snapshot = flow.snapshotGrandPrixResults(resultInput(rank));
    let full;
    withPodium(snapshot, podium => {
      podium.update(PODIUM_DURATION + PODIUM_EXIT_DURATION + .01);
      full = finalState(podium);
      assert.equal(podium.phase, 'aftermath');
    });
    for (const time of [0, 7, 23, 36, 51.2, 59.99]) withPodium(snapshot, podium => {
      podium.update(time);
      assert.ok(podium.skip());
      assert.ok(!podium.skip());
      assert.equal(podium.phase, 'aftermath');
      assert.ok(podium.update(0));
      assert.deepEqual(finalState(podium), full);
      assert.equal(podium.results, snapshot);
      assert.equal(podium.update(10), false);
      assert.equal(podium.presentationTime, time);
    });
  }
});
check('2.2.7 AI wait skip starts with 26 visible results and no invented cast', () => {
  withPodium(flow.snapshotGrandPrixResults(resultInput()), podium => {
    assert.equal(podium.phase, 'results');
    assert.ok(podium.diagnostics().boardVisible);
    assert.equal(podium.diagnostics().rowsRevealed, 26);
    assert.equal(podium.diagnostics().people, 0);
    assert.equal(podium.diagnostics().particles, 0);
    assert.ok(!podium.skip());
    podium.update(PODIUM_RESULTS_HOLD);
    assert.equal(podium.phase, 'aftermath');
    assert.equal(podium.diagnostics().board, 1);
    assert.ok(podium.diagnostics().aftermath);
  }, true);
});

for (const item of report) console.log(`${item.status.padEnd(4)} ${item.name}${item.message ? ` — ${item.message}` : ''}`);
const failed = report.filter(item => item.status === 'FAIL');
console.log(`\n${report.length - failed.length}/${report.length} migration checks passed.`);
if (failed.length) process.exitCode = 1;
