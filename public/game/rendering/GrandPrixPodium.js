import { clamp, lerp, smoothStep01 } from '../utils/math.js';
import { PodiumPeople, turnToward } from './PodiumPeople.js';
import { BILLBOARD_BOTTOM, BILLBOARD_HEIGHT, BILLBOARD_WIDTH, BILLBOARD_Z, GrandPrixBillboard } from './GrandPrixBillboard.js';
export const PODIUM_DURATION = 60;
export const PODIUM_SKIP_DELAY = 5;
export const PODIUM_EXIT_DURATION = 4.8;
export const PODIUM_RESULTS_HOLD = 4.2;
export const PODIUM_AFTERGLOW_DURATION = 4.5;
const TROPHY_APPEARS_AT = 10.7;
const TROPHY_HANDOFF_AT = 13.25;
const CROWD_CHEER_AT = 21.9;
const RANK_SOUND_TIMES = [0, TROPHY_HANDOFF_AT, CROWD_CHEER_AT];
/** Original synthesized cues routed through the game's existing effects mixer. */
export class PodiumAudio {
    context;
    bus;
    nextCue = 0;
    active = null;
    constructor(context, bus) {
        this.context = context;
        this.bus = bus;
    }
    update(time, audible) {
        if (!audible)
            this.stop();
        while (this.nextCue < RANK_SOUND_TIMES.length && time >= RANK_SOUND_TIMES[this.nextCue]) {
            const cue = this.nextCue++;
            if (audible && time - RANK_SOUND_TIMES[cue] < .65)
                this.play(cue);
        }
    }
    stop() {
        const source = this.active;
        if (!source)
            return;
        this.active = null;
        source.onended = null;
        source.stop();
        source.disconnect();
    }
    play(cue) {
        this.stop();
        const rate = this.context.sampleRate;
        const duration = [2.45, 2.15, 4.25][cue];
        const buffer = this.context.createBuffer(2, Math.round(rate * duration), rate);
        const chord = cue === 0 ? [392, 494, 587, 784, 988] : [523.25, 659.25, 783.99, 1046.5];
        const clappers = Array.from({ length: 10 }, (_, index) => ({
            delay: index * .046 + Math.random() * .09, period: .27 + Math.random() * .22,
            pan: index / 9, strength: .045 + Math.random() * .038,
        }));
        for (let channel = 0; channel < 2; channel++) {
            const output = buffer.getChannelData(channel);
            let lastNoise = 0, lowNoise = 0, voicePhase = 0;
            for (let i = 0; i < output.length; i++) {
                const time = i / rate, noise = Math.random() * 2 - 1;
                let value = 0;
                if (cue < 2) {
                    for (let note = 0; note < chord.length; note++) {
                        const age = time - note * (cue === 0 ? .19 : .11);
                        if (age < 0)
                            break;
                        const phase = age * chord[note] * Math.PI * 2;
                        const envelope = Math.min(1, age / .035) * Math.exp(-age * (cue === 0 ? 3.3 : 2.65));
                        value += (Math.sin(phase) + Math.sin(phase * (cue === 0 ? 2 : 2.76)) * .23) * envelope * .15;
                    }
                    if (cue === 0)
                        value += (noise - lastNoise) * Math.exp(-((time - .95) ** 2) * 19) * .031;
                }
                else {
                    // Stagger independent hands across stereo. A slower filtered crowd
                    // swell and rising calls sit behind the short, bright clap transients.
                    for (const hand of clappers) {
                        const age = time - hand.delay;
                        if (age < 0)
                            continue;
                        const clap = age % hand.period;
                        const pan = channel === 0 ? 1 - hand.pan : hand.pan;
                        value += (noise - lastNoise) * Math.min(1, clap * 1000) * Math.exp(-clap * 85) * hand.strength * (.4 + pan * .6);
                    }
                    lowNoise += (noise - lowNoise) * .12;
                    voicePhase += (245 + channel * 34 + 99 * Math.sin(time * 2.2)) * Math.PI * 2 / rate;
                    const swell = scale01(time, .17, 1.15) * (1 - scale01(time, 2.1, 4.2));
                    value += swell * (lowNoise * .36 + Math.sin(voicePhase) * Math.sin(time * 13 + channel) * .031);
                }
                lastNoise = noise;
                output[i] = value * (1 - scale01(time, duration - .4, duration));
            }
        }
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.connect(this.bus);
        source.onended = () => {
            source.disconnect();
            if (this.active === source)
                this.active = null;
        };
        this.active = source;
        source.start();
    }
}
export const podiumSkipAvailable = (phase, time) => phase === 'show' && time >= PODIUM_SKIP_DELAY && time < PODIUM_DURATION;
const RANK_X = [0, -11, 11];
const RANK_Y = [1.08, .68, .42];
const RANK_COLOR = [0xffce72, 0x85d4fc, 0xff9972];
const RANK_CSS = ['#ffce72', '#a2dfff', '#ffad8c'];
const BOARD_Y = BILLBOARD_BOTTOM + BILLBOARD_HEIGHT / 2;
const BOARD_Z = BILLBOARD_Z;
const BOARD_TRAVEL = 12;
const ROW_REVEAL_START = 40;
const ROW_REVEAL_END = 47;
const POINT_POOL = 544;
const SPRAY_FIRST = 5.4;
const FIREWORKS = [
    { at: 49.7, x: -24.1, z: -6.0, color: 0x81d9ff, side: -1 },
    { at: 50.6, x: 24.4, z: -6.8, color: 0xffb556, side: 1 },
    { at: 52.15, x: -25.2, z: -8.5, color: 0xdd96ff, side: -1 },
    { at: 53.5, x: 25.7, z: -7.7, color: 0xff797e, side: 1 },
    { at: 55.0, x: -24.2, z: -6.6, color: 0xffe3a0, side: -1 },
    { at: 55.7, x: 25.2, z: -6.3, color: 0x64dcf2, side: 1 },
];
const CAMERA_SHOTS = [
    [0, -5.3, 8.3, 37, 0, 3.3, -1],
    [4.8, 2.8, 6.25, 28.7, 0, 2.5, -.6],
    [9.8, 2.8, 6.0, 28.7, -.35, 2.5, -.5],
    [14.2, -6.8, 6.5, 29, -7.1, 2.45, -.45],
    [19, -6.4, 6.4, 31, -5.6, 2.9, -.5],
    [23.9, 6.2, 6.5, 30, 6.1, 2.45, -.45],
    [29, 3.3, 7.65, 35, .4, 3.6, -1.6],
    [35.8, -3.9, 7.1, 38, 0, 6.6, -1.3],
    [43.4, -.8, 8.0, 37, 0, 5.6, -1.55],
    [49, 2.1, 8.4, 38, 0, 5.85, -2.45],
    [56, 1.2, 10.9, 41, 0, 5.5, -1.8],
    [60, 0, 11.5, 42, 0, 5.1, -1.6],
];
const scale01 = (time, start, end) => smoothStep01((time - start) / (end - start));
const hash = (value) => {
    const wave = Math.sin(value * 127.1 + 311.7) * 43758.5453;
    return wave - Math.floor(wave);
};
const facing = (dx, dz) => Math.atan2(-dx, -dz);
/**
 * Self-contained scene rendered by the race renderer during the ceremony.
 * The three race models are borrowed clones. Only resources created here are disposed here.
 */
export class GrandPrixPodium {
    THREE;
    results;
    translate;
    direct;
    scene;
    camera;
    billboard;
    boards = new Map();
    gantry;
    cameraEye;
    cameraAim;
    placedBottle;
    resources = new Set();
    stage;
    board;
    quietProps;
    people;
    performers = [];
    halls;
    lamps;
    ambient;
    trophy;
    bottles;
    launchers = [];
    particles;
    positionData = new Float32Array(POINT_POOL * 3);
    colorData = new Float32Array(POINT_POOL * 3);
    alphaData = new Float32Array(POINT_POOL);
    pointTint;
    aim;
    target;
    sprayDirection;
    handoffs;
    sprayOrigins;
    exitEye;
    exitAim;
    spill;
    shadowMaterial;
    stageBox;
    deck;
    metal;
    ink;
    warm;
    light;
    bottleGreen;
    bottleFoil;
    elapsed = 0;
    phaseTime = 0;
    exitAt = 0;
    state = 'show';
    pointCount = 0;
    boardProgress = 0;
    rowsRevealed = 0;
    splitReveal = 0;
    rewardReveal = 0;
    dirty = true;
    revealStart = 0;
    boardStart = 0;
    splitsStart = 0;
    rewardStart = 0;
    constructor(THREE, entries, results, translate, aspect, direct) {
        this.THREE = THREE;
        this.results = results;
        this.translate = translate;
        this.direct = direct;
        if (entries.length !== 3 || entries.some((entry, index) => entry.position !== index + 1)) {
            throw new Error('A finalized top three is required for the Grand Prix podium.');
        }
        if (direct)
            this.state = 'results';
        this.billboard = this.boardFace(aspect < .82);
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0a1428);
        this.scene.fog = new THREE.FogExp2(0x131e36, .009);
        this.camera = new THREE.PerspectiveCamera(38, aspect, .55, 185);
        this.aim = new THREE.Vector3();
        this.target = new THREE.Vector3();
        this.sprayDirection = new THREE.Vector3();
        this.exitEye = new THREE.Vector3();
        this.cameraEye = new THREE.Vector3();
        this.cameraAim = new THREE.Vector3();
        this.placedBottle = new THREE.Vector3();
        this.sprayOrigins = [new THREE.Vector3(), new THREE.Vector3()];
        this.exitAim = new THREE.Vector3();
        this.handoffs = Array.from({ length: 2 }, () => new THREE.Vector3());
        this.pointTint = new THREE.Color();
        this.stage = new THREE.Group();
        this.quietProps = new THREE.Group();
        this.board = new THREE.Group();
        this.gantry = new THREE.Group();
        this.stage.add(this.gantry);
        this.scene.add(this.stage, this.quietProps, this.board);
        this.stageBox = this.track(new THREE.BoxGeometry(1, 1, 1));
        this.deck = this.material(0x283d4f, .42, .48);
        this.metal = this.material(0x344b60, .50, .38);
        this.ink = this.material(0x0a1521, .27, .62);
        this.warm = this.basic(0xffc58b);
        this.shadowMaterial = this.textPanel(64, 64, (ctx, w, h) => {
            const shade = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
            shade.addColorStop(0, '#001021b8');
            shade.addColorStop(.63, '#0010217a');
            shade.addColorStop(1, '#00102100');
            ctx.fillStyle = shade;
            ctx.fillRect(0, 0, w, h);
        });
        this.shadowMaterial.transparent = true;
        this.shadowMaterial.depthWrite = false;
        this.light = this.basic(0x79dffe);
        this.bottleGreen = this.material(0x224e3a, .29, .24);
        this.bottleFoil = this.material(0xe9bd75, .60, .29);
        this.spill = this.material(0xab7838, .38, .14);
        this.ambient = new THREE.HemisphereLight(0xdceaff, 0x627082, 2.75);
        this.scene.add(this.ambient);
        this.lamps = [
            this.addLamp(0xffdfb6, 3.15, -8, 11, 6),
            this.addLamp(0x8fcaff, 1.75, 12, 9, -8),
            this.addLamp(0xffa86e, 1.1, -12, 5, -10),
        ];
        this.makeArena();
        this.makeBoard();
        this.people = direct ? null : new PodiumPeople(THREE, this.scene, 64);
        this.halls = entries.map((entry, index) => this.makeHall(entry, index));
        if (!direct)
            this.makeSpectators();
        this.trophy = direct ? null : this.makeTrophy();
        this.bottles = direct ? [] : [this.makeBottle(), this.makeBottle()];
        if (this.trophy)
            this.scene.add(this.trophy, ...this.bottles);
        this.makeAftermath();
        this.batchStageBoxes();
        this.particles = this.makeParticles();
        this.scene.add(this.particles);
        this.resize(aspect);
        this.update(0);
    }
    track(resource) {
        this.resources.add(resource);
        return resource;
    }
    material(color, metalness = 0, roughness = .7) {
        return this.track(new this.THREE.MeshStandardMaterial({ color, metalness, roughness }));
    }
    basic(color) {
        return this.track(new this.THREE.MeshBasicMaterial({ color }));
    }
    mesh(parent, geometry, material, x, y, z) {
        const item = new this.THREE.Mesh(geometry, material);
        item.position.set(x, y, z);
        parent.add(item);
        return item;
    }
    box(parent, material, x, y, z, w, h, d) {
        const item = this.mesh(parent, this.stageBox, material, x, y, z);
        item.scale.set(w, h, d);
        return item;
    }
    batchStageBoxes() {
        const grouped = new Map();
        for (const child of this.stage.children) {
            const mesh = child;
            if (!mesh.isMesh || mesh.geometry !== this.stageBox || Array.isArray(mesh.material))
                continue;
            const list = grouped.get(mesh.material) ?? [];
            if (!list.length)
                grouped.set(mesh.material, list);
            list.push(mesh);
        }
        for (const [material, members] of grouped) {
            if (members.length < 2)
                continue;
            const batch = this.track(new this.THREE.InstancedMesh(this.stageBox, material, members.length));
            members.forEach((member, index) => {
                member.updateMatrix();
                batch.setMatrixAt(index, member.matrix);
                this.stage.remove(member);
            });
            this.stage.add(batch);
        }
    }
    addLamp(color, level, x, y, z) {
        const lamp = new this.THREE.DirectionalLight(color, level);
        lamp.position.set(x, y, z);
        this.scene.add(lamp);
        return lamp;
    }
    makeArena() {
        const { stage, deck, ink, light, metal, warm } = this;
        this.box(stage, this.material(0x182538, .15, .75), 0, -.25, 0, 130, .5, 90);
        this.box(stage, deck, 0, .06, -1, 34, .12, 19);
        this.box(stage, ink, 0, .14, 7.8, 34, .045, .52);
        this.box(stage, light, 0, .17, 7.85, 34, .024, .035);
        for (const side of [-1, 1]) {
            const x = side * 22;
            for (let row = 0; row < 3; row++) {
                const h = .28 + row * .34;
                this.box(stage, metal, x, h / 2, 2 - row * 2.1, 8.8, h, 2.1);
                this.box(stage, row % 2 ? warm : light, x, h - .04, 3.03 - row * 2.1, 8.8, .035, .026);
            }
            // Low rails frame the stands. Their top stays below the scoreboard sight line.
            for (const z of [3.5, -3.8]) {
                this.box(stage, metal, x, .88, z, 9.4, .05, .054);
                for (const dx of [-4.7, -2.3, 0, 2.3, 4.7])
                    this.box(stage, metal, x + dx, .43, z, .055, .9, .055);
            }
            this.box(stage, ink, side * 22.4, 3.55, -10.8, .44, 7.1, .48);
            this.box(stage, metal, side * 22.4, 3.55, -10.54, .085, 7.1, .035);
            this.box(stage, light, side * 22.4, 7.0, -10.5, 1.32, .16, .12);
            this.box(stage, ink, side * 14.5, 2, -11.0, 5.6, 4, .22);
            for (let slat = 0; slat < 5; slat++) {
                this.box(stage, metal, side * 14.5, .48 + slat * .72, -10.87, 5.2, .035, .025);
            }
            this.box(stage, ink, side * 27, 1.9, -7, 5.6, 3.8, .3);
        }
        // The wide gantry stands behind the display, leaving the podium and exits unobstructed.
        const gantryY = BOARD_Y + BILLBOARD_HEIGHT / 2 + BOARD_TRAVEL + .8;
        for (const side of [-1, 1]) {
            const x = side * (BILLBOARD_WIDTH / 2 + .75);
            this.box(this.gantry, metal, x, gantryY / 2, BOARD_Z - .65, .55, gantryY, .75);
            this.box(this.gantry, light, x, 3.35, BOARD_Z - .25, .12, 4, .05);
            this.box(this.gantry, ink, x, .24, BOARD_Z - .65, 2.4, .48, 2);
        }
        this.box(this.gantry, metal, 0, gantryY, BOARD_Z - .65, BILLBOARD_WIDTH + 2.3, .6, .72);
        this.box(stage, ink, 0, .174, 9.45, 34, .034, .38);
        for (const x of [-13.5, -9, -4.5, 0, 4.5, 9, 13.5]) {
            this.box(stage, metal, x, .19, 9.45, 2.05, .018, .039);
        }
        // Distant architecture and sparse practicals add parallax without skybox textures.
        const backdrop = this.material(0x1c2d49);
        for (let i = 0; i < 15; i++) {
            const x = (i - 7) * 6.1;
            const h = 1.9 + hash(i) * 6.3;
            const z = -23 - hash(i * 9) * 9;
            this.box(stage, backdrop, x, h / 2, z, 4.9, h, 5.3);
            this.box(stage, ink, x, h + .035, z + 2.6, 5.05, .1, .26);
            for (let j = 0; j < 2; j++) {
                this.box(stage, j === 0 ? warm : light, x + (j ? .37 : -.78), h - .67, z + 2.66, .23, .10, .025);
            }
        }
    }
    textPanel(width, height, draw) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            throw new Error('The Grand Prix scoreboard could not create a 2D drawing context.');
        draw(ctx, width, height);
        const texture = this.track(new this.THREE.CanvasTexture(canvas));
        texture.colorSpace = this.THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        return this.track(new this.THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    }
    boardFace(portrait) {
        const cached = this.boards.get(portrait);
        if (cached)
            return cached;
        const face = this.track(new GrandPrixBillboard(this.THREE, this.results, this.translate, portrait));
        this.boards.set(portrait, face);
        return face;
    }
    get boardY() { return BILLBOARD_BOTTOM + this.billboard.height / 2; }
    makeBoard() {
        const { board, ink, metal, warm, light } = this;
        const w = BILLBOARD_WIDTH, h = BILLBOARD_HEIGHT;
        this.box(board, metal, 0, 0, 0, w + 1.15, h + .94, .7);
        this.box(board, ink, 0, 0, .351, w + .47, h + .48, .06);
        this.box(board, warm, 0, h / 2 + .29, .405, w + .56, .055, .055);
        this.box(board, light, 0, -h / 2 - .29, .405, w + .56, .055, .055);
        for (const side of [-1, 1]) {
            this.box(board, metal, side * (w / 2 + .49), 0, .03, .23, h + 1, .45);
            this.box(board, light, side * (w / 2 + .44), .17, .40, .044, h * .86, .038);
            this.box(board, metal, side * 14, h / 2 + .62, -.2, .16, .55, .16);
        }
        board.add(this.billboard.face);
    }
    rampHeight(top, z) {
        return lerp(top, .12, clamp((z - 5.3) / 2.65, 0, 1));
    }
    performer(spec, origin, enterAt, cueAt, elevated, side) {
        const p = this.people.add(spec);
        const mark = { x: spec.x, y: spec.y, z: spec.z, heading: spec.facing ?? Math.PI };
        const performer = { person: p, origin, mark, enterAt, cueAt, elevated, exitSide: side };
        this.performers.push(performer);
        return performer;
    }
    makeHall(entry, index) {
        const x = RANK_X[index], top = RANK_Y[index], tint = RANK_COLOR[index];
        const side = index === 1 ? -1 : 1;
        const rankMaterial = this.basic(tint);
        this.box(this.stage, this.ink, x, (top - .07) / 2, -1.8, 10.1, top - .07, 14.2);
        this.box(this.stage, this.deck, x, top - .035, -1.8, 10.0, .07, 14.16);
        const rise = top - .12;
        const ramp = this.box(this.stage, this.deck, x, .12 + rise / 2 - .025, 6.59, 6.45, .08, Math.hypot(rise, 2.65));
        ramp.rotation.x = Math.atan2(rise, 2.65);
        this.box(this.stage, rankMaterial, x, top - .065, 5.31, 9.99, .038, .035);
        this.box(this.stage, rankMaterial, x + 4.86, top + .008, -1.75, .028, .018, 13.65);
        this.box(this.stage, rankMaterial, x - 4.86, top + .008, -1.75, .028, .018, 13.65);
        // Rear passage covers the last steps of each exit and is placed outside the car envelope.
        for (const edge of [-1, 1]) {
            const wing = x + edge * 3.85;
            this.box(this.stage, this.ink, wing, top + 1.13, -7.75, 2.82, 2.26, .26);
            this.box(this.stage, this.metal, wing, top + 2.25, -7.58, 2.94, .075, .10);
            for (const post of [-1, 1]) {
                this.box(this.stage, this.metal, wing + post * 1.37, top + 1.15, -7.58, .12, 2.3, .13);
                this.box(this.stage, rankMaterial, wing + post * 1.32, top + 1.20, -7.50, .028, 1.87, .026);
            }
        }
        const placard = this.textPanel(256, 72, (ctx, w, h) => {
            ctx.fillStyle = '#112131';
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = RANK_CSS[index];
            ctx.font = '900 55px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(entry.position).padStart(2, '0'), w / 2, h / 2 + 2);
        });
        this.mesh(this.stage, this.track(new this.THREE.PlaneGeometry(1.54, .433)), placard, x, top + .019, 4.75).rotation.x = -Math.PI / 2;
        const sources = [];
        entry.model.traverse(node => sources.push(node));
        const car = entry.model.clone(true);
        car.visible = true;
        car.rotation.set(0, Math.PI, 0);
        const wheels = [];
        let nodeIndex = 0;
        car.traverse(object => {
            const source = sources[nodeIndex++];
            const item = object;
            // Object3D.clone serializes userData. Borrow the live material from its source mesh.
            const opaque = source.userData.urOriginalMaterial;
            if (item.isMesh && opaque) {
                item.material = opaque;
                item.renderOrder = 0;
                delete item.userData.urOriginalMaterial;
            }
            if (object.isLight)
                item.visible = false;
            if (object.name === 'podiumWheel')
                wheels.push(object);
        });
        this.scene.add(car);
        const door = new this.THREE.Group();
        const painted = this.material(entry.color, .38, .34);
        const doorShell = this.box(door, painted, 0, -.13, -.55, .11, .43, 1.09);
        doorShell.rotation.z = .07 * side;
        this.box(door, this.ink, 0, .17, -.55, .067, .075, 1.1);
        this.box(door, this.metal, side * .066, -.065, -.82, .022, .046, .15);
        door.visible = false;
        this.scene.add(door);
        const bounds = new this.THREE.Box3().setFromObject(car).getSize(this.target);
        const shadow = this.mesh(this.scene, this.track(new this.THREE.PlaneGeometry(bounds.x * 1.55, bounds.z * 1.20)), this.shadowMaterial, x, top + .014, 0);
        shadow.rotation.x = -Math.PI / 2;
        const offset = Math.max(1.26, bounds.x * .5);
        if (this.direct)
            return { rank: entry.position, x, top, tint, car, shadow, wheels, door, driver: null, team: [] };
        const firstX = x + side * (offset + .20);
        const markX = x + side * 1.48;
        const driverGesture = index === 0 ? 'bottle' : index === 1 ? 'trophy' : 'clap';
        const driver = this.performer({ x: markX, y: top, z: 3.36, color: entry.color, role: 'driver', gesture: driverGesture, seed: 3 + index * 9, facing: facing(-side * .74, 1) }, { x: firstX, y: top, z: .22, heading: facing(side, .2) }, 2.3 + .25 * index, [4.6, TROPHY_HANDOFF_AT, CROWD_CHEER_AT][index], true, side);
        door.position.set(x + side * (offset - .05), top + 1.07, .75);
        const gestures = [
            ['bottle', 'point', 'pump', 'cheer'], ['present', 'clap', 'cheer', 'clap'], ['cheer', 'clap', 'cheer', 'clap'],
        ];
        const team = gestures[index].map((gesture, member) => {
            const dx = [side * (index === 0 ? 3.0 : 2.42), -side * 2.65, side * 4.05, -side * 4.12][member];
            const z = [index === 0 ? 3.62 : 3.05, 3.45, 2.45, 4.48][member];
            return this.performer({ x: x + dx, y: top, z, color: member === 0 && index === 1 ? 0x5b8498 : entry.color, role: 'crew', gesture, seed: 10 + index * 11 + member, facing: facing(markX - x - dx, 1.5) }, { x: x + dx * 1.10, y: top, z: z + .52, heading: facing(-dx, -.5) }, [3.4, 8.9, 16][index] + .19 * member, [4.8, 11.6, CROWD_CHEER_AT][index] + .23 * member, true, side);
        });
        return { rank: entry.position, x, top, tint, car, shadow, wheels, door, driver, team };
    }
    makeSpectators() {
        const palette = [0x4a899c, 0xad614f, 0x657690, 0x5d8890, 0x9c814e, 0x566b95, 0x9a6975, 0x667d68];
        const gestures = ['clap', 'wave', 'cheer', 'pump', 'point', 'cheer'];
        for (const side of [-1, 1]) {
            for (let row = 0; row < 3; row++)
                for (let col = 0; col < 6; col++) {
                    const seed = 11 + row * 14 + col + (side + 1) * 20;
                    const x = side * (18.3 + col * 1.43 + row * .13);
                    const y = .28 + row * .34;
                    const z = 2.3 - row * 2.05 + .22 * hash(seed);
                    const heading = facing(-side, -.15);
                    this.performer({ x, y, z, facing: heading, role: 'guest', color: palette[seed % palette.length],
                        gesture: gestures[(row * 5 + col * 2 + (side === 1 ? row + 1 : 0)) % gestures.length], seed }, { x, y, z, heading }, 0, 1.2 + 6.5 * hash(seed * 2), false, side);
                }
            const x = side * 15.8;
            this.performer({ x, y: .12, z: -6.85, facing: Math.PI, role: 'marshal', color: 0xc98443, gesture: 'point', seed: 94 + side }, { x, y: .12, z: -6.85, heading: Math.PI }, 0, 34.4, false, side);
            const launcher = new this.THREE.Group();
            const tube = this.mesh(launcher, this.track(new this.THREE.CylinderGeometry(.052, .058, .45, 8)), this.ink, 0, .22, 0);
            this.mesh(launcher, this.track(new this.THREE.CylinderGeometry(.056, .056, .042, 8)), this.warm, 0, tube.position.y + .18, 0);
            this.scene.add(launcher);
            this.launchers.push(launcher);
        }
    }
    makeBottle() {
        const bottle = new this.THREE.Group();
        const profile = [[0, 0], [.089, 0], [.100, .032], [.097, .27], [.077, .32], [.038, .392], [.038, .493], [.048, .510], [.047, .541], [0, .541]];
        this.mesh(bottle, this.track(new this.THREE.LatheGeometry(profile.map(([x, y]) => new this.THREE.Vector2(x, y)), 12)), this.bottleGreen, 0, 0, 0);
        this.mesh(bottle, this.track(new this.THREE.CylinderGeometry(.097, .098, .116, 12)), this.bottleFoil, 0, .185, 0);
        this.mesh(bottle, this.track(new this.THREE.CylinderGeometry(.04, .04, .106, 12)), this.bottleFoil, 0, .461, 0);
        return bottle;
    }
    makeTrophy() {
        const trophy = new this.THREE.Group();
        const gold = this.material(0xe7b862, .58, .27);
        const inside = this.material(0x9d7443, .37, .34);
        const profile = [[.013, .13], [.05, .15], [.10, .21], [.14, .31], [.142, .335], [.127, .335], [.124, .31], [.084, .242], [.025, .19], [0, .19]];
        this.mesh(trophy, this.track(new this.THREE.LatheGeometry(profile.map(([x, y]) => new this.THREE.Vector2(x, y)), 18)), gold, 0, 0, 0);
        this.mesh(trophy, this.track(new this.THREE.CylinderGeometry(.036, .058, .13, 12)), inside, 0, .092, 0);
        this.mesh(trophy, this.track(new this.THREE.CylinderGeometry(.096, .105, .037, 12)), gold, 0, .025, 0);
        const handle = this.track(new this.THREE.TorusGeometry(.084, .012, 5, 10));
        for (const side of [-1, 1])
            this.mesh(trophy, handle, gold, side * .14, .235, 0).scale.y = .76;
        return trophy;
    }
    makeAftermath() {
        const color = this.track(new this.THREE.MeshStandardMaterial({ roughness: .65, side: this.THREE.DoubleSide }));
        const geo = this.track(new this.THREE.PlaneGeometry(1, 1));
        const confetti = this.track(new this.THREE.InstancedMesh(geo, color, 174));
        const fragment = new this.THREE.Object3D();
        const paper = [0xd8ba6d, 0x479ac0, 0xb6cde8, 0xc66b7f, 0x7f97a2];
        for (let i = 0; i < confetti.count; i++) {
            const rank = i % 3;
            const x = RANK_X[rank] + (hash(i * 5) - .5) * 9;
            const z = 2.6 + hash(i * 9 + 6) * 5.15;
            const y = Math.max(.12, this.rampHeight(RANK_Y[rank], z));
            fragment.position.set(x, y + .016, z);
            fragment.rotation.set(-Math.PI / 2, .03 * (i % 3), i * 2.41);
            fragment.scale.set(.046 + hash(i * 3) * .102, .032 + hash(i) * .069, 1);
            fragment.updateMatrix();
            confetti.setMatrixAt(i, fragment.matrix);
            confetti.setColorAt(i, this.pointTint.setHex(paper[i % paper.length]));
        }
        this.quietProps.add(confetti);
        for (const [x, y, z, fallen] of [[.72, 1.08, 3.48, 1], [-2.28, 1.08, 4.36, 0], [-10.4, .68, 4.62, 1]]) {
            const bottle = this.makeBottle();
            bottle.position.set(x, y + (fallen ? .104 : 0), z);
            if (fallen)
                bottle.rotation.set(.12, .6, Math.PI / 2 - .06);
            this.quietProps.add(bottle);
        }
        const liquid = this.mesh(this.quietProps, this.track(new this.THREE.SphereGeometry(1, 16, 7)), this.spill, 1.27, 1.084, 3.63);
        liquid.scale.set(.62, .009, .24);
        liquid.rotation.y = .36;
        const droplets = this.track(new this.THREE.SphereGeometry(1, 10, 6));
        for (const [x, z, size] of [[1.79, 3.7, .11], [1.91, 3.55, .074], [1.54, 3.97, .071], [.84, 3.77, .063]]) {
            this.mesh(this.quietProps, droplets, this.spill, x, 1.085, z).scale.set(size, .006, size * .55);
        }
        const glass = this.track(new this.THREE.MeshPhysicalMaterial({ color: 0xcce3e9, roughness: .12, metalness: .08, transparent: true, opacity: .43, depthWrite: false }));
        const glassProfile = [[0, 0], [.064, 0], [.065, .015], [.021, .025], [.016, .135], [.059, .17], [.065, .275], [.059, .275], [.052, .177], [.019, .157], [0, .155]];
        const glassGeo = this.track(new this.THREE.LatheGeometry(glassProfile.map(([x, y]) => new this.THREE.Vector2(x, y)), 12));
        this.mesh(this.quietProps, glassGeo, glass, -1.86, 1.086, 4.36);
        this.mesh(this.quietProps, glassGeo, glass, -1.65, 1.086, 4.46);
        const spent = this.track(new this.THREE.CylinderGeometry(.056, .066, .44, 9));
        const foil = this.track(new this.THREE.CylinderGeometry(.063, .063, .046, 9));
        for (const [i, side] of [-1, 1].entries()) {
            const tool = new this.THREE.Group();
            this.mesh(tool, spent, this.ink, 0, .22, 0);
            this.mesh(tool, foil, this.warm, 0, .37, 0);
            tool.rotation.z = Math.PI * .5 - .04;
            tool.rotation.y = side * .6;
            tool.position.set(side * 14.2, RANK_Y[i === 0 ? 1 : 2] + .067, -2.4);
            this.quietProps.add(tool);
            const ribbon = this.mesh(this.quietProps, geo, color, side * 13.3, RANK_Y[i === 0 ? 1 : 2] + .021, 3.8);
            ribbon.rotation.set(-Math.PI / 2, 0, side * .5);
            ribbon.scale.set(.51, .095, 1);
        }
        this.quietProps.visible = false;
    }
    makeParticles() {
        const geometry = this.track(new this.THREE.BufferGeometry());
        for (const [name, data, size] of [
            ['position', this.positionData, 3], ['tint', this.colorData, 3], ['alpha', this.alphaData, 1],
        ])
            geometry.setAttribute(name, new this.THREE.BufferAttribute(data, size).setUsage(this.THREE.DynamicDrawUsage));
        const material = this.track(new this.THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: this.THREE.AdditiveBlending,
            vertexShader: `
        attribute vec3 tint;
        attribute float alpha;
        varying vec3 vTint;
        varying float vAlpha;
        void main() {
          vec4 cameraPoint = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * cameraPoint;
          gl_PointSize = clamp(103.0 / -cameraPoint.z, 1.25, 6.0);
          vTint = tint;
          vAlpha = alpha;
        }`,
            fragmentShader: `
        varying vec3 vTint;
        varying float vAlpha;
        void main() {
          float radius = length(gl_PointCoord - vec2(.5));
          gl_FragColor = vec4(vTint, vAlpha * (1.0 - smoothstep(.08, .5, radius)));
          #include <colorspace_fragment>
        }`,
        }));
        const points = new this.THREE.Points(geometry, material);
        points.frustumCulled = false;
        return points;
    }
    point(x, y, z, color, alpha) {
        if (this.pointCount >= POINT_POOL || alpha <= 0)
            return;
        const index = this.pointCount++;
        const offset = index * 3;
        this.positionData[offset] = x;
        this.positionData[offset + 1] = y;
        this.positionData[offset + 2] = z;
        this.pointTint.setHex(color).toArray(this.colorData, offset);
        this.alphaData[index] = alpha;
    }
    updateEffects() {
        this.pointCount = 0;
        const time = this.elapsed;
        const until = this.state === 'show' ? time : this.exitAt;
        const champagne = !this.direct && (this.state === 'show' || this.elapsed - this.exitAt < 2.25);
        if (champagne) {
            for (const [index, bottle] of this.bottles.entries()) {
                const origin = this.state === 'show' ? bottle.position : this.sprayOrigins[index];
                const intervals = index === 0 ? [[SPRAY_FIRST, 12.15], [27.4, 32.3], [49.9, 55.6]] : [[7.0, 11.8], [28.4, 33], [50.7, 55.1]];
                for (let i = 0; i < 114; i++) {
                    const life = .63 + hash(i * 29) * .7;
                    const last = Math.floor((time - i * .0275 - index * .33) / 1.36);
                    const birth = last * 1.36 + i * .0275 + index * .33;
                    const age = time - birth;
                    if (age > life || birth > until || !intervals.some(([from, to]) => birth >= from && birth < to))
                        continue;
                    const velocity = 3.7 + hash(i * 13) * 4.4;
                    const angle = i * 2.399;
                    const cone = .55 + 1.9 * hash(i * 3);
                    const x = origin.x + (index === 0 ? -.85 : .77) * (age * velocity + .52) + Math.cos(angle) * cone * age;
                    const y = origin.y + .39 + age * velocity * .81 - 4.25 * age * age;
                    const z = origin.z + .51 * age * velocity + Math.sin(angle) * cone * age;
                    if (y > this.halls[0].top + .04)
                        this.point(x, y, z, i % 7 ? 0xffe0a3 : 0xffffff, .84 * (1 - age / life));
                }
            }
            for (const effect of FIREWORKS) {
                const age = time - effect.at;
                if (age < 0 || age > 2.25 || effect.at > until)
                    continue;
                const height = 12.85;
                if (age < .64) {
                    const origin = this.launchers[effect.side === -1 ? 0 : 1].position;
                    for (let i = 0; i < 14; i++) {
                        const trail = Math.max(0, age - .012 * i) / .64;
                        this.point(lerp(origin.x, effect.x, trail), lerp(origin.y + .45, height, trail), lerp(origin.z, effect.z, trail), effect.color, .93 - i / 18);
                    }
                    continue;
                }
                const blast = age - .64;
                for (let i = 0; i < 84; i++) {
                    const step = 1 - 2 * (i + .5) / 84;
                    const phi = i * 2.399;
                    const r = Math.sqrt(1 - step * step);
                    const distance = (2.1 + hash(i * 16) * 2.9) * (1 - Math.exp(-blast * 1.75));
                    const x = effect.x + Math.cos(phi) * r * distance;
                    const y = height + step * distance - 1.35 * blast * blast;
                    const z = effect.z + Math.sin(phi) * r * distance;
                    const intersectsText = this.board.visible && Math.abs(x) < BILLBOARD_WIDTH * .52 && y > BILLBOARD_BOTTOM + 1 && z > BOARD_Z;
                    if (!intersectsText)
                        this.point(x, y, z, effect.color, (1 - blast / 1.62) * (.69 + .25 * Math.sin(i + blast * 20)));
                }
            }
        }
        if (this.state === 'aftermath' && !this.direct && this.phaseTime < PODIUM_AFTERGLOW_DURATION) {
            for (let i = 0; i < 35; i++) {
                const haze = hash(i);
                this.point((hash(i * 7) - .5) * 26 + this.phaseTime * .18, 2.1 + 2.3 * haze + this.phaseTime * .35, -5.5 - hash(i * 27) * 6, 0x98adb0, .27 * (1 - this.phaseTime / PODIUM_AFTERGLOW_DURATION) * haze);
            }
        }
        this.particles.geometry.setDrawRange(0, this.pointCount);
        for (const name of ['position', 'tint', 'alpha'])
            this.particles.geometry.getAttribute(name).needsUpdate = true;
    }
    setWalk(p, x, y, z, heading, amount, distance) {
        p.x = x;
        p.y = y;
        p.z = z;
        p.heading = heading;
        p.walk = amount;
        p.stride = distance * 6.5 + p.seed;
        p.lookX = x - Math.sin(heading) * 3;
        p.lookY = y + 1.7;
        p.lookZ = z - Math.cos(heading) * 3;
    }
    performersAt(time) {
        const lookUp = scale01(time, 32.8, 37.5) * (1 - scale01(time, 46, 50));
        const champagneLift = scale01(time, 4.9, 6.4) * (1 - scale01(time, 10.8, 13.2)) * .18;
        const revealLift = scale01(time, 39, 44) * (1 - scale01(time, 48.3, 51.5)) * .25;
        const thirdPlaceCheer = scale01(time, CROWD_CHEER_AT, 23) * (1 - scale01(time, 26, 28));
        const finale = scale01(time, 48, 50.7) * (1 - scale01(time, 56, 60)) * .36;
        const cheer = scale01(time, 27, 30) * .19 + champagneLift + revealLift + finale;
        for (const actor of this.performers) {
            const { person: p, mark, origin, enterAt, cueAt } = actor;
            p.rightTarget = undefined;
            const driver = p.role === 'driver';
            p.visible = !driver || time >= enterAt;
            if (!p.visible)
                continue;
            const progress = scale01(time, enterAt, enterAt + (driver ? 2.8 : 1.8));
            const dx = mark.x - origin.x;
            const dz = mark.z - origin.z;
            const walkHeading = dx || dz ? facing(dx, dz) : mark.heading;
            const walk = smoothStep01(progress / .16) * smoothStep01((1 - progress) / .24);
            let x = lerp(origin.x, mark.x, progress);
            let z = lerp(origin.z, mark.z, progress);
            if (p.role === 'marshal') {
                const clear = scale01(time, 38, 43.4);
                x += actor.exitSide * 4.7 * clear;
                z += clear * .22;
                this.setWalk(p, x, mark.y, z, turnToward(mark.heading, facing(actor.exitSide, .2), scale01(time, 37.6, 39.1)), scale01(time, 38, 38.8) * (1 - scale01(time, 42.6, 43.4)), clear * 4.7);
            }
            else {
                const path = dx || dz ? turnToward(walkHeading, mark.heading, scale01(progress, .58, 1)) : mark.heading;
                this.setWalk(p, x, mark.y, z, path, walk, Math.hypot(dx, dz) * progress);
            }
            const variation = .61 + .28 * Math.sin(time * .83 + p.seed);
            p.cue = scale01(time, cueAt, cueAt + .9) * clamp(variation + cheer, 0, 1);
            if (p.role === 'guest' && (p.gesture === 'clap' || p.gesture === 'cheer'))
                p.cue = Math.max(p.cue, thirdPlaceCheer * .95);
            if (p.gesture === 'bottle' || p.gesture === 'trophy')
                p.cue = Math.max(p.cue, scale01(time, cueAt, cueAt + 1.1) * .86);
            const watcher = p.seed % 5 !== 0;
            const fireworks = scale01(time, 49.9, 51.6) * (1 - scale01(time, 55.8, 58.7));
            const peak = watcher ? Math.max(lookUp * (.50 + hash(p.seed) * .50), fireworks * (p.seed % 3 ? .83 : .30)) : .15 * lookUp;
            const lookX = p.role === 'guest' ? (fireworks > .3 ? actor.exitSide * 15 : actor.exitSide * 3.5) : x * .62;
            p.lookX = lerp(p.lookX + 1.05 * Math.sin(time * .47 + p.seed) * (1 - p.walk), lookX, peak);
            p.lookY = lerp(p.lookY, fireworks > .3 ? 12.3 : 10.2, peak);
            p.lookZ = lerp(p.lookZ, BOARD_Z, peak);
        }
        const second = this.halls[1];
        this.pairHands(second.driver.person, second.team[0].person, time, TROPHY_HANDOFF_AT);
    }
    pairHands(first, second, time, at) {
        const raise = scale01(time, at - .9, at);
        const lower = 1 - scale01(time, at + .40, at + 1.5);
        const meet = raise * lower;
        if (meet <= 0)
            return;
        const middle = (first.x + second.x) * .5;
        const z = (first.z + second.z) * .5;
        // Each hand pauses on its own side for the wind-up, joining at the sync point.
        for (const [index, p] of [first, second].entries()) {
            const hand = this.handoffs[index];
            hand.set(lerp(p.x + Math.sign(middle - p.x) * .29, middle, meet), p.y + lerp(1.07, 1.36, meet), lerp(p.z - .18, z, meet));
            p.rightTarget = hand;
            p.heading = turnToward(p.heading, facing(middle - p.x, z - p.z), meet);
        }
    }
    exitPerformers(time) {
        for (const actor of this.performers) {
            const { person: p, exit, elevated, exitSide: side } = actor;
            if (!exit)
                continue;
            p.rightTarget = undefined;
            const step = scale01(time, .15, .62) * (1 - scale01(time, 4.52, PODIUM_EXIT_DURATION));
            if (elevated) {
                const hall = this.halls.find(candidate => Math.abs(candidate.x - actor.mark.x) < 5);
                if (!hall)
                    continue;
                const wingSide = Math.sign(actor.mark.x - hall.x) || side;
                const position = (p.seed % 4) * .32 - .48;
                const aisleX = hall.x + wingSide * (3.66 + position);
                const entry = scale01(time, 0, 1.24);
                const departure = scale01(time, .68 + .07 * (p.seed % 4), PODIUM_EXIT_DURATION);
                const x = lerp(exit.x, aisleX, entry);
                const z = lerp(exit.z, -9.24 + position * .25, departure);
                const heading = turnToward(exit.heading, facing((aisleX - exit.x) * (1 - entry), -.4 - 2 * departure), scale01(time, 0, .74));
                this.setWalk(p, x, exit.y, z, heading, step, Math.hypot(x - exit.x, z - exit.z));
            }
            else {
                const leave = scale01(time, .18, PODIUM_EXIT_DURATION);
                const walk = leave * (p.role === 'marshal' ? 19.5 : 17.4);
                const x = exit.x + side * walk;
                this.setWalk(p, x, exit.y, exit.z - .8 * leave, turnToward(exit.heading, facing(side, -.12), scale01(time, 0, .78)), step, walk);
            }
            p.cue = (1 - step) * (1 - scale01(time, 0, .47)) * .4;
            p.visible = time < PODIUM_EXIT_DURATION;
        }
    }
    updateProps() {
        const time = this.elapsed;
        const show = this.state === 'show';
        for (const [index, hall] of this.halls.entries()) {
            const shift = this.direct ? 1 : scale01(time, 0, 2.15 - index * .11);
            const travel = lerp(-4.35, .18, shift);
            hall.car.position.set(hall.x, hall.top, travel);
            hall.shadow.position.z = travel;
            for (const wheel of hall.wheels)
                wheel.rotation.x = -(travel + 4.35) / .47;
            if (!hall.driver)
                continue;
            const open = scale01(time, hall.driver.enterAt - .29, hall.driver.enterAt + .36) *
                (1 - scale01(time, hall.driver.enterAt + 1, hall.driver.enterAt + 1.85));
            hall.door.visible = show && open > .02;
            hall.door.rotation.y = open * (index === 1 ? .91 : -.91);
        }
        if (!this.trophy)
            return;
        const winner = this.halls[0];
        for (const [index, bottle] of this.bottles.entries()) {
            const position = index === 0 ? winner.driver.person.rightHand : winner.team[0].person.rightHand;
            if (show) {
                bottle.position.copy(position);
                bottle.position.y -= .139;
                this.sprayDirection.set(index === 0 ? -.60 : .54, .98 + .14 * Math.sin(time * 3.1), .33 + .08 * Math.cos(time * 2.8)).normalize();
                this.aim.set(0, 1, 0);
                bottle.quaternion.setFromUnitVectors(this.aim, this.sprayDirection);
                bottle.scale.setScalar(scale01(time, 4.45 + index * .36, 5.0 + index * .36));
            }
            bottle.visible = (show ? time : this.exitAt) >= 4.45 + index * .36;
            if (this.state === 'results' && !this.direct) {
                bottle.position.copy(position);
                bottle.position.y -= .14;
            }
            if (this.state === 'exit') {
                bottle.position.copy(position);
                bottle.position.y -= .14;
                if (index === 0) {
                    const lower = scale01(this.phaseTime, .12, 1.02);
                    bottle.position.lerp(this.placedBottle, lower);
                    bottle.rotation.z = lerp(bottle.rotation.z, Math.PI * .51, lower);
                }
            }
            if (this.state === 'aftermath') {
                bottle.visible = index === 0;
                if (bottle.visible) {
                    bottle.position.copy(this.placedBottle);
                    bottle.rotation.set(.11, .45, Math.PI * .51);
                }
            }
        }
        const second = this.halls[1];
        const storyTime = show ? time : this.exitAt;
        const holder = storyTime < TROPHY_HANDOFF_AT + .18 ? second.team[0].person : second.driver.person;
        this.trophy.visible = storyTime >= TROPHY_APPEARS_AT && this.state !== 'aftermath';
        this.trophy.position.copy(holder.rightHand);
        this.trophy.position.y -= .08;
        this.trophy.rotation.y = holder.heading;
        this.trophy.scale.setScalar(1.5 * scale01(storyTime, TROPHY_APPEARS_AT, TROPHY_APPEARS_AT + .6));
        if (show) {
            this.launchers.forEach((launcher, index) => {
                const side = index === 0 ? -1 : 1;
                const marshal = this.performers.find(actor => actor.person.role === 'marshal' && actor.exitSide === side)?.person;
                if (marshal)
                    launcher.position.copy(marshal.rightHand);
                launcher.rotation.z = side * .16;
                launcher.visible = time >= 48.2 && time < 57.2;
            });
        }
        else
            for (const launcher of this.launchers)
                launcher.visible = false;
    }
    updateBoard() {
        if (this.state === 'show') {
            this.boardProgress = scale01(this.elapsed, 34.4, 42.0);
            this.rowsRevealed = this.results.rows.length * clamp((this.elapsed - ROW_REVEAL_START) / (ROW_REVEAL_END - ROW_REVEAL_START), 0, 1);
            this.splitReveal = scale01(this.elapsed, 46.5, 47.65);
            this.rewardReveal = scale01(this.elapsed, 47.65, 48.8);
        }
        else if (this.state === 'results' && !this.direct) {
            this.boardProgress = lerp(this.boardStart, 1, scale01(this.phaseTime, 0, .9));
            this.rowsRevealed = lerp(this.revealStart, this.results.rows.length, scale01(this.phaseTime, .18, 1.16));
            this.splitReveal = lerp(this.splitsStart, 1, scale01(this.phaseTime, .55, 1.16));
            this.rewardReveal = lerp(this.rewardStart, 1, scale01(this.phaseTime, .63, 1.16));
        }
        else {
            this.boardProgress = 1;
            this.rowsRevealed = this.results.rows.length;
            this.splitReveal = 1;
            this.rewardReveal = 1;
        }
        this.board.position.set(0, lerp(this.boardY + BOARD_TRAVEL, this.boardY, this.boardProgress), BOARD_Z);
        this.board.visible = this.state !== 'show' || this.boardProgress > .005;
        this.billboard.reveal(this.rowsRevealed, this.splitReveal, this.rewardReveal);
    }
    shot(x, y, z, ax, ay, az) {
        const vertical = Math.tan(this.THREE.MathUtils.degToRad(this.camera.fov / 2));
        const widthDistance = 17.4 / (vertical * this.camera.aspect);
        const narrow = Math.max(0, widthDistance - 31);
        this.camera.position.set(x, y + Math.min(21, narrow * .20), z + narrow);
        this.aim.set(ax, ay, az);
    }
    resultsShot(wide = 0) {
        const vertical = Math.tan(this.THREE.MathUtils.degToRad(this.camera.fov / 2));
        const portrait = this.camera.aspect < .82;
        const w = this.billboard.width, h = this.billboard.height;
        const distance = Math.max((w * .565) / (vertical * this.camera.aspect), (h * .50 + 5.6) / vertical);
        const boardLift = this.state === 'show' ? (1 - this.boardProgress) * BOARD_TRAVEL * .54 : 0;
        this.cameraEye.set(1.3 + wide, this.boardY - (portrait ? 9 : 5.6) + boardLift, BOARD_Z + distance * (1 + wide * .15));
        this.cameraAim.set(0, this.boardY - 2.45 + boardLift, BOARD_Z);
    }
    updateCamera() {
        const t = this.elapsed;
        if (this.state === 'show') {
            const index = Math.max(1, CAMERA_SHOTS.findIndex(shot => shot[0] >= t));
            const previous = CAMERA_SHOTS[index - 1];
            const next = CAMERA_SHOTS[index];
            const blend = scale01(t, previous[0], next[0]);
            this.shot(lerp(previous[1], next[1], blend), lerp(previous[2], next[2], blend), lerp(previous[3], next[3], blend), lerp(previous[4], next[4], blend), lerp(previous[5], next[5], blend), lerp(previous[6], next[6], blend));
            const boardFrame = scale01(t, 34, 42);
            this.resultsShot(scale01(t, 49, 50.5));
            this.camera.position.lerp(this.cameraEye, boardFrame);
            this.aim.lerp(this.cameraAim, boardFrame);
        }
        else {
            const enteringResults = this.state === 'results' && !this.direct;
            const blend = enteringResults ? scale01(this.phaseTime, 0, 1.05) : 1;
            // Keep the established finale framing through the exit and results screen.
            this.resultsShot(this.direct ? 0 : scale01(this.exitAt, 49, 50.5));
            this.camera.position.copy(this.cameraEye).lerp(this.exitEye, 1 - blend);
            this.aim.copy(this.cameraAim).lerp(this.exitAim, 1 - blend);
        }
        this.camera.lookAt(this.aim);
    }
    get phase() { return this.state; }
    get presentationTime() { return this.elapsed; }
    get boardVisible() { return this.board.visible; }
    get skipAvailable() { return podiumSkipAvailable(this.state, this.elapsed); }
    skip() {
        if (!this.skipAvailable)
            return false;
        this.exitAt = this.elapsed;
        this.phaseTime = 0;
        this.exitEye.copy(this.camera.position);
        this.exitAim.copy(this.aim);
        this.revealStart = this.rowsRevealed;
        this.boardStart = this.boardProgress;
        this.splitsStart = this.splitReveal;
        this.rewardStart = this.rewardReveal;
        this.freezeSprayOrigins();
        for (const actor of this.performers) {
            const { cue, walk, lookX, lookY, lookZ } = actor.person;
            actor.settle = { cue, walk, lookX, lookY, lookZ };
        }
        this.state = 'results';
        return true;
    }
    settlePerformers() {
        const settle = scale01(this.phaseTime, 0, .93);
        for (const actor of this.performers) {
            if (!actor.settle)
                continue;
            const { person, settle: from } = actor;
            person.walk = lerp(from.walk, 0, settle);
            person.cue = lerp(from.cue, .10, settle);
            person.lookX = lerp(from.lookX, person.x * .31, settle);
            person.lookY = lerp(from.lookY, this.boardY * .83, settle);
            person.lookZ = lerp(from.lookZ, BOARD_Z, settle);
        }
    }
    freezeSprayOrigins() {
        this.bottles.forEach((bottle, index) => this.sprayOrigins[index].copy(bottle.position));
    }
    beginExit() {
        for (const actor of this.performers) {
            const { x, y, z, heading } = actor.person;
            actor.exit = { x, y, z, heading };
        }
        if (this.bottles.length) {
            const origin = this.bottles[0].position;
            this.placedBottle.set(origin.x + .22, this.halls[0].top + .105, origin.z - .38);
        }
        this.state = 'exit';
    }
    beginAftermath() {
        this.state = 'aftermath';
        if (this.direct)
            this.phaseTime = PODIUM_AFTERGLOW_DURATION;
        for (const actor of this.performers)
            actor.person.visible = false;
        this.people?.dispose();
        this.people = null;
    }
    resize(aspect) {
        this.camera.aspect = aspect;
        this.camera.fov = aspect < 1 ? 52 : 37;
        this.camera.far = aspect < .4 ? 245 : 185;
        const face = this.boardFace(aspect < .82);
        if (face !== this.billboard) {
            this.billboard.face.removeFromParent();
            this.billboard = face;
            this.board.add(face.face);
        }
        this.board.scale.set(face.width / BILLBOARD_WIDTH, face.height / BILLBOARD_HEIGHT, 1);
        this.gantry.scale.set(face.width / BILLBOARD_WIDTH, (BILLBOARD_BOTTOM + face.height + BOARD_TRAVEL + .8) / (BILLBOARD_BOTTOM + BILLBOARD_HEIGHT + BOARD_TRAVEL + .8), 1);
        this.camera.updateProjectionMatrix();
        this.dirty = true;
    }
    update(deltaSeconds) {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0)
            return false;
        if (this.state === 'aftermath' && this.phaseTime >= PODIUM_AFTERGLOW_DURATION && !this.dirty)
            return false;
        this.dirty = false;
        this.elapsed += deltaSeconds;
        this.phaseTime += deltaSeconds;
        if (this.state === 'show' && this.elapsed >= PODIUM_DURATION) {
            this.exitAt = PODIUM_DURATION;
            this.phaseTime = this.elapsed - PODIUM_DURATION;
            this.performersAt(PODIUM_DURATION);
            this.freezeSprayOrigins();
            this.beginExit();
        }
        if (this.state === 'results' && this.phaseTime >= PODIUM_RESULTS_HOLD) {
            this.phaseTime -= PODIUM_RESULTS_HOLD;
            if (this.direct)
                this.beginAftermath();
            else
                this.beginExit();
        }
        if (this.state === 'exit' && this.phaseTime >= PODIUM_EXIT_DURATION) {
            this.phaseTime -= PODIUM_EXIT_DURATION;
            this.beginAftermath();
        }
        if (this.state === 'show')
            this.performersAt(this.elapsed);
        else if (this.state === 'results')
            this.settlePerformers();
        else if (this.state === 'exit')
            this.exitPerformers(this.phaseTime);
        this.people?.update(this.elapsed);
        this.updateProps();
        this.updateBoard();
        this.updateEffects();
        const cooling = this.state === 'aftermath' ? 1 :
            this.state === 'exit' ? scale01(this.phaseTime, .9, PODIUM_EXIT_DURATION) : this.direct ? .75 : 0;
        this.ambient.intensity = lerp(2.75, 1.65, cooling);
        this.lamps[0].intensity = lerp(3.15, 1.9, cooling);
        this.lamps[1].intensity = lerp(1.75, 1.05, cooling);
        this.lamps[2].intensity = lerp(1.1, .55, cooling);
        this.quietProps.visible = this.state === 'aftermath' || this.state === 'exit' && this.phaseTime > 2.7;
        this.updateCamera();
        return true;
    }
    diagnostics() {
        return {
            phase: this.state, time: this.elapsed, phaseTime: this.phaseTime, skipAvailable: this.skipAvailable, direct: this.direct,
            results: this.results, board: this.boardProgress, boardVisible: this.board.visible && this.board.parent === this.scene,
            rowsRevealed: Math.floor(this.rowsRevealed), splits: this.splitReveal, reward: this.rewardReveal,
            people: this.performers.filter(actor => actor.person.visible).length,
            particles: this.pointCount, aftermath: this.quietProps.visible,
            gestures: this.halls.map(hall => hall.driver?.person.gesture ?? null),
            trophyRank: this.trophy?.visible ? this.halls[1].rank : null,
            camera: this.camera.position.toArray(),
        };
    }
    dispose() {
        this.people?.dispose();
        for (const resource of this.resources)
            resource.dispose();
        this.resources.clear();
        this.scene.clear();
    }
}
//# sourceMappingURL=GrandPrixPodium.js.map