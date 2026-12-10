import { TRACK_SCENERY, TRACK_WORLDS } from '../tracks/TrackData.js';
import { distanceToTrack } from '../tracks/TrackManager.js';
/** Computes the pixel ratio used by the main renderer without changing game physics. */
export function getRendererPixelRatio(quality, devicePixelRatio, renderScale = 1) {
    const safeDeviceRatio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
    const ceiling = quality === 'high' ? 1.8 : quality === 'low' ? 1 : 1.45;
    const safeScale = Number.isFinite(renderScale) ? Math.max(0.25, Math.min(1.5, renderScale)) : 1;
    return Math.min(safeDeviceRatio, ceiling) * safeScale;
}
const DARK = 0x26303c;
const WHITE = 0xe6e9df;
const FOLIAGE = 0x386542;
const WATER = 0x3d9caf;
function building(add, x, height, width, z, p, depth = 15) {
    add('box', [x, height / 2, z], [width, height, depth], p.base);
    add('box', [x, height + 1, z], [width * .82, 2, depth * .9], p.trim);
    for (let y = 5; y < height - 2; y += 6) {
        add('box', [x, y, z + depth / 2 + .2], [width * .78, 1.5, .5], p.trim);
        if (y % 12 === 5)
            add('light', [x - width * .16, y, z + depth / 2 + .48], [width * .45, .45, .12], p.accent);
    }
}
function mast(add, x, height, z, p) {
    add('cylinder', [x, height / 2, z], [.46, height, .46], p.trim);
    add('box', [x + 1.25, height - 1.4, z], [2.4, 1.55, .15], p.accent, .08, 0, 'sway');
}
function tree(add, x, z, height, color, palm = false) {
    add('cylinder', [x, height * .42, z], [height * .08, height * .84, height * .08], 0x6c4e35, palm ? -.15 : 0);
    if (palm) {
        for (let leaf = 0; leaf < 5; leaf++) {
            const a = leaf * Math.PI * 2 / 5;
            add('cone', [x + Math.cos(a) * 2, height * .89, z + Math.sin(a) * 2], [2.4, 5.8, 1.6], color, 1.22, -a);
        }
    }
    else {
        add('cone', [x, height * .57, z], [height * .44, height * .70, height * .44], color);
        add('cone', [x, height * .78, z], [height * .30, height * .57, height * .30], color);
    }
}
function basin(add, width, depth, z) {
    add('box', [0, .24, z], [width, .48, depth], 0x296879);
    for (let i = 0; i < 4; i++) {
        add('light', [(i - 1.5) * width * .19, .51, z + (i % 2 - .5) * depth * .5], [width * .16, .045, .7], WATER, 0, i % 2 ? .1 : -.1, 'flow');
    }
}
function windmill(add, x, z, height, p) {
    add('cylinder', [x, height / 2, z], [6, height, 6], p.base);
    add('cone', [x, height + 1.5, z], [8, 4, 8], p.trim);
    add('orb', [x, height - 1, z + 3.7], [2.8, 2.8, 2.8], p.trim);
    for (const angle of [.25, .25 + Math.PI / 2]) {
        add('box', [x, height - 1, z + 4.8], [1.85, height * 1.05, .36], WHITE, angle, 0, 'roll');
    }
}
const LANDMARKS = {
    city(add, p) {
        building(add, -32, 41, 22, -13, p);
        building(add, 0, 87, 33, -16, p, 28);
        building(add, 31, 54, 19, -7, p, 19);
        add('ring', [0, 92, -16], [24, 24, 24], p.accent, 0, 0, 'roll');
        add('light', [0, 31, 4], [32, 6, .6], p.edge);
        for (const x of [-11, 0, 11])
            add('light', [x, 3, 9], [4, .4, 12], p.accent);
    },
    coast(add, p) {
        basin(add, 91, 44, -5);
        add('box', [0, 2, 5], [69, 1, 8], 0x977351);
        for (let x = -32; x <= 32; x += 8)
            add('cylinder', [x, 1.2, 7], [.55, 2.4, .55], p.trim);
        add('cylinder', [-24, 14, -9], [9, 28, 9], p.base);
        for (const y of [8, 18, 26])
            add('cylinder', [-24, y, -9], [9.4, 2.4, 9.4], 0xb55342);
        add('cylinder', [-24, 30, -9], [8, 4, 8], p.trim);
        add('light', [-24, 30, -4.5], [5, 1.9, .5], 0xffdfa0, 0, 0, 'sway');
        add('cone', [-24, 34, -9], [11, 6, 11], p.trim);
        for (const x of [7, 28, 40])
            tree(add, x, 21, 13, FOLIAGE, true);
    },
    desert(add, p) {
        for (const [x, y, z] of [[-37, 24, -12], [-16, 18, 3], [6, 42, -16], [29, 29, -2], [44, 15, -14]]) {
            add('rock', [x, y * .76, z], [15, y * 1.54, 17], p.base, .17, x * .07);
            add('rock', [x, y * .50, z + 1], [16, 2.9, 18], p.trim, .16);
            add('rock', [x, y * .21, z + 3], [21, 7, 19], 0x98603e, -.1);
        }
        add('box', [0, 1, 19], [54, 2, 4], 0x9b6944);
        mast(add, 20, 8, 19, p);
    },
    snow(add, p) {
        add('box', [0, 6, -3], [55, 12, 31], p.base);
        add('box', [0, 14.2, -10], [57, 1.8, 20], p.trim, .27, Math.PI / 2);
        add('box', [0, 14.3, 5], [57, 1.8, 20], p.trim, -.27, Math.PI / 2);
        for (const x of [-19, -8, 8, 19])
            add('light', [x, 6, 13], [5, 3, .5], 0xf1b369);
        for (const x of [-34, 34]) {
            add('box', [x, 16, -8], [1.8, 32, 1.8], p.trim);
            add('box', [x, 32, -8], [10, 1.5, 2.2], p.trim);
        }
        add('box', [0, 33, -8], [70, .26, .26], DARK);
        add('orb', [15, 29, -8], [10, 5, 6], 0xdb7a49, 0, 0, 'sway');
    },
    jungle(add, p) {
        basin(add, 67, 29, 1);
        for (const [x, y, z] of [[-34, 31, -16], [-17, 44, -20], [3, 39, -24], [22, 27, -17], [38, 21, -11]]) {
            add('rock', [x, y * .42, z], [24, y, 23], p.base, x * .005);
            add('cone', [x, y * .90, z], [17, 13, 14], p.trim);
        }
        add('box', [-10, 18, -9], [12, 31, 2.4], WATER);
        for (const y of [8, 14, 20, 26])
            add('light', [-10, y, -7.6], [10, .6, .4], 0x99dfe1, 0, 0, 'rise');
        for (const x of [-35, -21, 20, 35])
            tree(add, x, 17, 17, p.trim, true);
    },
    volcano(add, p) {
        add('cone', [0, 28, -15], [102, 56, 75], p.base);
        add('cylinder', [0, 42, -15], [23, 5, 22], p.trim);
        add('light', [0, 45, -15], [19, 1.8, 7], 0xf88940);
        for (const x of [-18, -6, 11, 23])
            add('rock', [x, 2.6, 13], [15, 6, 10], p.trim, x * .02);
        for (const x of [-11, 0, 10])
            add('light', [x, .5, 23], [4, .3, 18], 0xef6b30, 0, .12 * x, 'flow');
        for (const [x, y] of [[1, 51], [6, 57], [-4, 65]])
            add('orb', [x, y, -15], [9, 7, 8], 0x665761, 0, 0, 'rise');
    },
    airport(add, p) {
        for (const x of [-30, 29]) {
            add('box', [x, 7, -5], [33, 14, 29], p.base);
            add('box', [x, 15, -5], [35, 2, 31], p.trim);
            for (const door of [-7, 7])
                add('box', [x + door, 6, 10], [11, 10, .4], DARK);
        }
        add('cylinder', [0, 18, -14], [7, 36, 7], p.trim);
        add('cylinder', [0, 36, -14], [23, 6, 16], DARK);
        add('light', [0, 36, -5.4], [13, 1.8, .4], 0xaee5fe);
        add('box', [0, 42, -14], [14, 1, 2], p.accent, .1, 0, 'roll');
        for (let x = -36; x <= 36; x += 12)
            add('light', [x, .28, 20], [1.8, .5, 1.8], p.accent);
    },
    harbor(add, p) {
        basin(add, 96, 43, -18);
        add('box', [0, 2.5, 11], [96, 5, 26], p.base);
        for (let i = 0; i < 12; i++) {
            add('box', [(i % 6 - 2.5) * 10, 6.6 + Math.floor(i / 6) * 3.1, 12], [9.3, 3, 6], [p.trim, p.edge, p.base][i % 3]);
        }
        for (const x of [-35, 37]) {
            add('box', [x, 19, 2], [4, 29, 4], p.trim);
            add('box', [x, 34, -10], [4, 3.1, 41], p.trim, .17);
            add('box', [x, 20, -27], [.5, 25, .5], DARK);
            add('box', [x, 8, -27], [3, 1.6, 4], p.accent, 0, 0, 'rise');
        }
    },
    forest(add, p) {
        for (const x of [-12, 12])
            for (const z of [-10, 8]) {
                add('box', [x, 19, z], [2.3, 38, 2.3], p.base, x * .005);
                add('box', [x, 16, z], [1.2, 27, 1.2], p.trim, -.65, Math.PI / 2);
            }
        add('box', [0, 37, -1], [30, 4, 24], p.base);
        add('box', [0, 43, -1], [21, 9, 14], p.base);
        add('cone', [0, 50, -1], [30, 9, 24], p.trim, 0, Math.PI / 4);
        for (const x of [-38, -25, 24, 39])
            tree(add, x, x / 4, 22, FOLIAGE);
        mast(add, 7, 58, -1, p);
    },
    industrial(add, p) {
        for (const x of [-34, 0, 34]) {
            add('cylinder', [x, 12, -5], [25, 24, 23], p.base);
            add('cylinder', [x, 23.1, -5], [25.4, 1.7, 23.4], p.trim);
            add('cylinder', [x, 31, -13], [4.4, 28, 4.4], p.base);
            add('cylinder', [x, 42, -13], [4.7, 2.5, 4.7], p.accent);
            add('orb', [x, 47, -13], [6, 8, 6], 0x81848c, 0, 0, 'rise');
        }
        add('cylinder', [0, 7, 13], [3.5, 93, 3.5], p.trim, Math.PI / 2);
        for (const x of [-39, -12, 12, 39])
            add('box', [x, 4, 13], [1.6, 8, 2], p.base);
    },
    skyway(add, p) {
        for (const x of [-36, -17, 18, 36])
            add('box', [x, 24, -7], [6, 48, 7], p.base, x * .004);
        add('box', [0, 47, -6], [89, 5, 28], p.trim);
        add('light', [0, 47, 8.3], [90, 1.2, .38], p.accent);
        add('orb', [0, 57, -8], [36, 22, 27], p.base);
        add('ring', [0, 59, -8], [39, 39, 39], p.edge, .25, 1.1, 'roll');
        for (const x of [-37, 37])
            add('light', [x, 53, -6], [3, 4, 3], p.edge);
    },
    countryside(add, p) {
        windmill(add, -33, -8, 28, p);
        windmill(add, 33, -22, 35, p);
        add('box', [0, 5.5, -3], [32, 11, 24], p.base);
        add('cone', [0, 14, -3], [47, 9.7, 35], p.trim, 0, Math.PI / 4);
        add('box', [0, 4, 9.3], [11, 8, .8], 0x624336);
        for (const x of [-21, -14, 15, 22])
            add('cylinder', [x, 2.2, 15], [4.2, 5.6, 4.2], 0xd7a651, Math.PI / 2);
    },
    raincity(add, p) {
        for (const x of [-33, 0, 33]) {
            building(add, x, 23 + Math.abs(x) / 3, 29, -10, p);
            add('box', [x, 5.5, 1.4], [27, .7, 8.3], x ? p.trim : p.base, .12);
            for (const shift of [-8, 0, 8])
                add('light', [x + shift, 4, 5], [3.6, .45, .5], x ? p.edge : p.accent);
        }
        add('light', [0, 16, 0], [17, 3.1, .5], p.edge, 0, 0, 'sway');
        for (const x of [-29, -10, 13, 29])
            add('box', [x, .15, 11], [10, .2, 3.7], 0x3d6977, 0, x / 200);
    },
    glacier(add, p) {
        for (const [x, y, z] of [[-42, 29, -1], [-26, 37, -11], [-11, 50, -20], [7, 60, -17], [27, 44, -10], [45, 27, 1]]) {
            add('rock', [x, y * .43, z], [25, y, 22], p.base, x * .008);
            add('cone', [x + 4, y * .65, z + 3], [17, y * .83, 15], p.trim, -.17, x);
            add('light', [x + 2, y * .29, z + 12], [2.3, y * .38, .6], p.accent, x * .008);
        }
        for (const x of [-18, 8, 21])
            add('orb', [x, 3.3, 19], [11, 3, 5], 0xb5d8e7, 0, 0, 'flow');
    },
    cliffs(add, p) {
        basin(add, 127, 47, -11);
        for (const x of [-49, -26, 0, 25, 48])
            add('rock', [x, 9, -3], [21, 22, 20], p.base, .16, x * .10);
        for (const x of [-44, -22, 0, 22, 44])
            add('box', [x, 13.7, -6], [3.5, 26, 5], p.trim);
        add('box', [0, 27, -6], [108, 2.6, 8.1], p.trim);
        add('box', [0, 29, -2.1], [108, 1.7, .7], p.base);
        for (const x of [-40, 0, 40])
            mast(add, x, 34, -6, p);
    },
    ruins(add, p) {
        for (let i = 0; i < 4; i++)
            add('box', [0, i + .5, -4], [78 - i * 6, 1.05, 39 - i * 4], p.base);
        for (const x of [-26, -17, -8, 8, 17, 26]) {
            add('cylinder', [x, 11.5, 5], [3.8, 15, 3.8], p.trim, x > 20 ? .14 : 0);
            add('box', [x, 19.5, 5], [5.7, 2, 6], p.base);
        }
        add('box', [0, 21, 5], [62, 2, 9], p.trim);
        add('cone', [0, 26, 5], [56, 10, 16], p.base, 0, Math.PI / 4);
        for (const x of [-32, 32]) {
            add('cylinder', [x, 4, 17], [1.1, 8, 1.1], p.base);
            add('orb', [x, 8.8, 17], [2.3, 3.1, 2.3], p.edge, 0, 0, 'rise');
        }
    },
    desertnight(add, p) {
        add('cylinder', [-13, 8, -9], [39, 16, 33], p.base);
        add('orb', [-13, 17, -9], [38, 21, 34], p.trim);
        add('box', [-13, 18, 4], [5, 10, 7], DARK, -.55);
        add('cylinder', [23, 9, -1], [4, 18, 4], p.base);
        add('orb', [23, 19, -1], [25, 6, 17], p.trim, -.44);
        add('box', [23, 24, 1], [1.4, 10, 1.4], p.accent, .38, 0, 'sway');
        for (const x of [-34, -21, 8, 18, 35])
            add('light', [x, .6, 15], [2, .4, .8], p.accent);
    },
    resort(add, p) {
        basin(add, 78, 33, -7);
        add('box', [0, 2.1, 11], [66, 4, 14], p.base);
        for (const x of [-22, 0, 22]) {
            for (const offset of [-6, 6])
                add('box', [x + offset, 7, 11], [.8, 9, .8], p.trim);
            add('cone', [x, 13, 11], [21, 6, 14], x ? 0xe6b35b : p.trim, 0, Math.PI / 4);
            tree(add, x + 3, -19, 16, FOLIAGE, true);
        }
        mast(add, 0, 16, 23, p);
    },
    highland(add, p) {
        basin(add, 112, 52, -12);
        add('box', [0, 12, -4], [110, 24, 8], p.base);
        add('box', [0, 25, -4], [115, 2, 11], p.trim);
        for (const x of [-41, -20, 0, 20, 41]) {
            add('box', [x, 12, .5], [13.4, 17, .9], DARK);
            add('box', [x - 8, 11, 2.5], [3.1, 22, 4.7], p.trim);
            add('box', [x, 9, 1.1], [11.5, 11, .85], WATER);
            add('light', [x, 8, 1.7], [11, .55, .3], 0xa6ebf1, 0, 0, 'rise');
        }
        for (const x of [-43, 43])
            add('box', [x, 30, -5], [12, 8, 12], p.base);
    },
    expressway(add, p) {
        for (const x of [-31, 0, 31]) {
            add('box', [x, 7, -8], [26, 14, 28], p.base);
            add('box', [x, 16, 1], [27, 2.4, 31], p.trim);
            add('light', [x, 15, 17], [22, .8, .55], x ? p.accent : p.edge);
            for (const bay of [-8, 8]) {
                add('box', [x + bay, 5, 13], [2.1, 10, 2.4], p.trim);
                add('light', [x + bay, 7, 14.5], [1, 1.3, .25], p.accent);
            }
        }
        add('box', [0, 17, -15], [3.1, 34, 3.1], p.trim);
        add('light', [0, 35, -15], [20, 4.6, 1], p.edge, 0, 0, 'sway');
    },
};
function roadsideSet(add, p, type, variation) {
    switch (type) {
        case 'city':
            building(add, -9, 23 + variation * 9, 11, -1, p);
            building(add, 7, 17 + (2 - variation) * 6, 14, -7, p);
            add('light', [0, 4, 8], [12, .4, .6], p.edge);
            break;
        case 'coastal':
            if (variation === 1)
                basin(add, 24, 18, -4);
            for (const x of [-10, 0, 11])
                tree(add, x, -2 + x * .3, 9 + variation * 2, FOLIAGE, true);
            add('box', [0, 1, 7], [25, 2, 3], p.base);
            break;
        case 'desert':
            for (const x of [-11, 0, 11]) {
                add('rock', [x, 3 + variation, -3], [8, 8 + variation * 2, 10], x ? p.base : p.trim, x * .015);
                add('cone', [x + 3, 1.3, 4], [2.6, 3, 2], 0x797e49, .23);
            }
            break;
        case 'alpine':
            for (const x of [-13, -6, 3, 11])
                tree(add, x, -4 + Math.cos(x) * 5, 10 + variation * 3, p.trim);
            add('rock', [0, 2.4, 5], [9, 5.6, 5], p.base, -.20);
            break;
        case 'jungle':
            for (const x of [-14, -7, 5, 13]) {
                tree(add, x, -3, 13 + variation * 2, p.trim, true);
                add('orb', [x + 1, 1, 3], [5.5, 3.5, 6], FOLIAGE);
            }
            break;
        case 'works':
            for (const x of [-10, 0, 10]) {
                add(variation === 2 ? 'cylinder' : 'box', [x, 2.1, -1], [8.7, 4.2, 9.6], x ? p.base : p.trim);
                add('box', [x - 3.2, 2.1, 3.9], [.45, 3.3, .15], p.accent);
            }
            add('light', [0, 4.55, -1], [2, .55, 2], p.edge);
            break;
        case 'country':
            add('box', [0, 3, -3], [14, 6, 11], p.base);
            add('cone', [0, 7.7, -3], [20, 5, 17], p.trim, 0, Math.PI / 4);
            for (const x of [-11, 9, 13])
                add('cylinder', [x, 1.2, 6], [2.5, 3, 2.5], 0xc89845, Math.PI / 2);
            break;
        case 'ruins':
            for (const x of [-12, -3, 5, 12])
                add('cylinder', [x, 2.9 + variation, x % 4], [2.3, 5.8 + variation * 2, 2.3], p.base, x * .012);
            add('box', [0, .5, 3], [34, 1, 9], p.trim);
            break;
    }
}
function grandstand(add, p, roof, wide) {
    const width = wide ? 40 : 26;
    for (let row = 0; row < 3; row++) {
        const z = 5 - row * 3, base = 1.15 + row * 1.65;
        add('box', [0, base / 2, z], [width, base, 3.1], row % 2 ? p.base : p.trim);
        add('box', [0, base + .19, z - .8], [width - 1.2, .38, .6], p.edge);
        for (let seat = 0; seat < (wide ? 9 : 6); seat++) {
            if ((seat + row * 2) % 7 === 1)
                continue;
            const x = (seat - (wide ? 4 : 2.5)) * (wide ? 4.1 : 3.7), clothes = [p.accent, p.trim, WHITE, 0xb45954][(seat + row) % 4];
            add('box', [x, base + .65, z + .26], [.72, 1.04, .54], clothes);
            add('orb', [x, base + 1.35, z + .26], [.53, .58, .52], (seat + row) % 3 ? 0xb47d5d : 0xe6bd93);
        }
    }
    for (const x of [-width / 2 + 1, width / 2 - 1]) {
        add('box', [x, 1.65, 7.5], [.42, 3.3, .42], p.base);
        if (roof)
            add('box', [x, 5, -3.6], [.65, 10, .65], p.base);
        mast(add, x, roof ? 13 : 9, -3.6, p);
    }
    add('box', [0, 1.45, 7.5], [width, .23, .24], p.base);
    if (roof) {
        add('box', [0, 10.2, .4], [width + 2, .78, 10], p.trim);
        add('light', [0, 10.12, 5.6], [width, .33, .45], p.accent);
    }
}
function roadsideFlags(add, p, height) {
    for (const x of [-10, -5, 0, 5, 10])
        add('box', [x, .9, 0], [.34, 1.8, .35], p.base);
    add('box', [0, 1.27, 0], [22, .18, .16], p.trim);
    add('box', [0, .62, 0], [22, .16, .16], p.trim);
    mast(add, -8, height, -1, p);
    add('box', [1.6, 3.15, -1], [7.6, 2.7, .62], p.base);
    add('light', [1.6, 3.75, -.65], [6.9, .42, .14], p.edge);
    for (const x of [-1, .7, 2.4, 4.1])
        add('light', [x, 2.84, -.65], [.84, .43, .16], p.accent, -.25);
}
function varied(seed) {
    const value = Math.sin(seed * 91.731 + 23.73) * 47453.5361;
    return value - Math.floor(value);
}
function elm(add, x, z, h, colors, seed) {
    add('cylinder', [x, h * .45, z], [.75, h * .9, .75], 0x655344, .08);
    for (let k = 0; k < 3; k++) {
        add('orb', [x + (k - 1) * h * .18, h * (.75 + .12 * varied(seed + k)), z + (k - 1) * 1.1], [h * .53, h * .53, h * .47], colors[k % colors.length], .1 * k, seed);
    }
}
function seat(add, x, z, color) {
    add('box', [x, .75, z], [3.25, .18, .81], color);
    add('box', [x, 1.18, z - .37], [3.25, .58, .17], color);
    for (const leg of [-1.22, 1.22])
        add('box', [x + leg, .34, z], [.19, .68, .66], DARK);
}
function parkedCar(add, x, z, color, yaw) {
    add('box', [x, .79, z], [2.35, .78, 4.9], color, 0, yaw);
    add('box', [x, 1.46, z - .25], [1.83, .77, 2.55], 0x485767, 0, yaw);
    for (const wheel of [-1, 1])
        for (const axle of [-1, 1]) {
            add('cylinder', [x + wheel * 1.15, .48, z + axle * 1.48], [1.03, .27, 1.03], DARK, Math.PI / 2);
        }
}
function exhibit(add, p, style, index) {
    if (style === 'shops' || style === 'promenade') {
        add('box', [0, .25, 0], [36, .48, 12], p.trim);
        for (const x of [-12, 0, 12]) {
            seat(add, x, 4, style === 'promenade' ? 0xb7966e : p.base);
            add('cylinder', [x + 3.8, .67, 4], [1.25, 1.3, 1.25], p.base);
            add('orb', [x + 3.8, 1.43, 4], [1.35, 1.15, 1.35], FOLIAGE);
        }
        if (style === 'promenade') {
            for (const x of [-12, 0, 12]) {
                add('cylinder', [x, 2.2, -2], [.17, 4.4, .17], p.base);
                add('cone', [x, 4.57, -2], [6.2, 1.36, 6.2], x === 0 ? p.edge : p.accent, 0, index);
            }
        }
        else {
            for (const x of [-9, 9]) {
                add('box', [x, 2.55, -3.5], [10, 5.1, 6], p.base);
                add('box', [x, 4.95, -3.5], [11, .54, 7.2], p.trim);
                add('light', [x, 3.62, -.41], [5.7, .88, .2], x === 9 ? p.edge : p.accent);
                add('box', [x, 1.64, -.43], [6.6, 1.8, .22], 0x85a5b1);
            }
        }
    }
    else if (style === 'service') {
        add('box', [0, .19, 0], [37, .32, 14], p.base);
        if (index % 3 === 0) {
            parkedCar(add, -9, 1, p.accent, 0);
            parkedCar(add, 8, -2, p.trim, 0);
        }
        else {
            for (const x of [-13, -7, 8, 14]) {
                add('box', [x, 1.25, -3], [4.5, 2.5, 4], x < 0 ? p.trim : p.base);
                add('cylinder', [x - 1, .8, 3.3], [1.2, 1.6, 1.2], p.edge);
                add('box', [x + 1.4, .48, 3], [2, .96, 2], 0x9a8063);
            }
        }
        for (const x of [-17, 17])
            add('cylinder', [x, 1.4, 5], [.47, 2.8, .47], p.accent);
    }
    else if (style === 'winter' || style === 'trail' || style === 'farm') {
        const winter = style === 'winter', plant = winter ? [0x89b3b9, 0xcbdee4, 0x5d8589] : [0x4e7645, 0x71934e, FOLIAGE];
        for (let k = 0; k < 6; k++) {
            const x = (k - 2.5) * 6.7, z = -4 - varied(index + k) * 6, h = 4.5 + varied(index * 2 + k) * 6;
            if (winter || k % 2)
                tree(add, x, z, h, plant[k % 3]);
            else
                elm(add, x, z, h, plant, index + k);
            add('orb', [x + .5, .55, 2.2 + z * .15], [2.6, 1.35, 2.1], plant[(k + 1) % 3]);
            add('rock', [x - 1.2, .35, 4.8], [1.6, 1.4, 1.2], winter ? 0xd8e7e8 : p.trim, .29, k);
        }
        if (style === 'farm') {
            for (const x of [-13, -5, 4, 12])
                add('box', [x, 1.15, 6], [.32, 2.3, .46], 0x8f6a40);
            add('box', [0, 1.36, 6], [27.5, .22, .28], 0xa28756);
        }
        else {
            seat(add, 0, 6, winter ? p.trim : 0x98714d);
        }
    }
    else {
        for (let k = 0; k < 7; k++) {
            const x = (k - 3) * 5.2, z = -1.3 - varied(k + index) * 7, h = 1.8 + varied(index + k * 5) * 4.2;
            add('rock', [x, h * .38, z], [3.4 + h * .5, h, 3.2], k % 3 ? p.base : p.trim, .17, k);
            if (style === 'heritage')
                add('box', [x + 1.8, .8, 3.8], [2.2, 1.6, 1.2], p.trim, .15, .1 * k);
            else if (k % 2) {
                add('cylinder', [x + 1.8, 1.6, 4.5], [.64, 3.2, .64], 0x567449);
                add('cylinder', [x + 2.35, 1.67, 4.5], [.43, 1.6, .43], 0x789053, -.73);
            }
            else
                add('orb', [x + 1.8, .35, 4], [2.2, .95, 1.9], 0x948259);
        }
    }
    if (index % 4 === 0)
        mast(add, -16, 7.4, 5, p);
}
function smallVerge(add, p, style, index) {
    if (style === 'shops' || style === 'promenade' || style === 'service') {
        seat(add, 0, 1.8, p.trim);
        add('box', [0, 2.9, -1], [4.4, 1.85, .29], p.base);
        add('light', [0, 3.15, -.81], [3.45, .43, .14], p.accent);
        mast(add, -3.6, 5.3, -1, p);
    }
    else {
        for (const x of [-3.3, 0, 3.3]) {
            add('rock', [x, .86, -1], [2.5, 2.42, 2.65], p.trim, .16, x + index);
            add('orb', [x + .6, .7, 1.4], [1.8, 1.5, 1.9], style === 'winter' ? 0xbfd5dc : 0x748345, .12, index);
        }
    }
}
function pavilion(add, p, style, count, seed) {
    const width = count * 2.15 + 5, floor = style === 'timber' ? 0x886c4e : p.base;
    add('box', [0, .3, -1], [width + 5, .6, 26], floor);
    for (let row = 0; row < 5; row++) {
        const z = 5 - row * 2.65, level = .85 + row * 1.34;
        add('box', [0, level * .5 + .2, z], [width, level, 2.77], row % 2 ? p.trim : floor);
        for (let i = 0; i < count; i++) {
            if ((row + i + seed) % 9 === 0)
                continue;
            const x = (i - (count - 1) * .5) * 2.12, shirt = [p.accent, p.edge, WHITE, 0xbb664c, 0x376780][(i * 3 + row + seed) % 5];
            const y = level + 1, skin = [0xd3a179, 0xa37554, 0xe5c6a4][(i + row) % 3];
            add('box', [x, y, z], [.61, .90, .48], shirt);
            add('orb', [x, y + .68, z], [.51, .59, .48], skin);
            if ((row * 2 + i + seed) % 7 === 0) {
                add('box', [x - .42, y + .3, z + .08], [.22, .77, .26], shirt, .43, 0, 'cheer');
                add('box', [x + .42, y + .28, z + .1], [.22, .72, .24], shirt, -.38, 0, 'cheer');
            }
        }
    }
    for (const x of [-width * .42, 0, width * .42]) {
        if (style !== 'terrace')
            add('cylinder', [x, 5.55, -9], [.64, 11.1, .64], p.base);
        mast(add, x, 11.7, -10, p);
    }
    if (style === 'canopy') {
        add('box', [0, 10.4, -3.7], [width + 4, .52, 15], p.trim);
        add('light', [0, 10.3, 3.9], [width - 2, .39, .26], p.accent);
    }
    if (style === 'timber' || style === 'paddock') {
        for (const x of [-width * .30, width * .30]) {
            add('cone', [x, 12.4, -5.7], [width * .63, 4.2, 15.7], p.trim, 0, Math.PI / 4);
        }
    }
    const sign = style === 'paddock' ? 16 : 12;
    add('box', [0, 10.2, -10.1], [sign, 4.3, .58], DARK);
    for (let led = -2; led <= 2; led++)
        add('light', [led * (sign * .16), 10.2, -9.76], [1.36, .68, .12], led % 2 ? p.edge : p.accent, 0, 0, 'pulse');
}
function facade(add, x, z, w, h, p, tier) {
    add('box', [x, h / 2, z], [w, h, w * .8], tier % 2 ? p.trim : p.base);
    add('box', [x, h + 1, z], [w * .82, 2, w * .66], p.trim);
    for (let y = 5; y < h - 2; y += 6.7) {
        add('box', [x, y, z + w * .405], [w * .81, 1.65, .42], 0x758f9e);
        if ((Math.round(y) + tier) % 3 === 0)
            add('light', [x + .3, y + .2, z + w * .405 + .24], [w * .48, .5, .12], p.accent);
        for (const divider of [-1, 1])
            add('box', [x + divider * w * .19, y, z + w * .405 + .26], [.35, 2.1, .19], p.base);
    }
}
function hut(add, x, z, w, h, p, winter = false) {
    add('box', [x, h * .5, z], [w, h, w * .72], p.base);
    add('cone', [x, h * 1.19, z], [w * 1.44, h * .72, w * 1.08], winter ? 0xd0e2ef : p.trim, 0, Math.PI / 4);
    add('box', [x - w * .18, h * .38, z + w * .37], [w * .16, h * .52, .2], DARK);
    for (const window of [-.02, .25])
        add('light', [x + window * w, h * .52, z + w * .373], [w * .14, h * .20, .14], winter ? 0xffcd7a : p.edge);
    add('box', [x + w * .28, h * 1.1, z - 1], [w * .10, h * .58, w * .10], p.trim);
}
function workerTents(add, x, z, p) {
    for (const local of [-7, 7]) {
        for (const leg of [-4.1, 4.1]) {
            add('cylinder', [x + local + leg, 2.05, z + 3], [.28, 4.1, .28], DARK);
            add('cylinder', [x + local + leg, 2.05, z - 3], [.28, 4.1, .28], DARK);
        }
        add('cone', [x + local, 5.1, z], [13, 3.4, 11], local === 7 ? p.edge : p.accent, 0, Math.PI / 4);
        add('box', [x + local, 1.14, z - 1.9], [6.6, 2.2, .62], p.trim);
    }
}
function district(add, p, style, seed) {
    const scale = .82 + varied(seed) * .40;
    if (style === 'blocks' || style === 'market' || style === 'hotel' || style === 'transit') {
        for (let i = 0; i < 4; i++) {
            const x = (i - 1.5) * 21, z = -7 - varied(seed + i) * 18;
            const h = (style === 'blocks' ? 37 : style === 'market' ? 13 : 24) + varied(seed + 8 + i) * (style === 'blocks' ? 26 : 16);
            facade(add, x, z, 14 + varied(seed + i * 2) * 4.8, h, p, i);
            if (style === 'market' || style === 'hotel')
                add('box', [x, 5.1, z + 10], [14, .65, 6], i % 2 ? p.edge : p.trim, .15, Math.PI / 2);
            if (style === 'transit')
                add('box', [x, 3, 9], [1.8, 6, 3.6], p.trim);
        }
        if (style === 'transit') {
            add('box', [0, 6.7, 9], [60, 1.35, 8.6], p.base);
            add('box', [0, 9.1, 9], [15, 3.25, 3.85], p.trim, 0, 0, 'glide');
        }
        else {
            for (const x of [-25, -8, 8, 25]) {
                elm(add, x, 9, 7, [0x497354, 0x6b8e63, 0x726d55], seed + x);
                seat(add, x, 14, p.trim);
            }
        }
    }
    else if (style === 'lodge' || style === 'village' || style === 'lumber' || style === 'motorcourt') {
        for (const x of [-27, -9, 9, 27]) {
            const w = 10.5 + varied(seed + x) * 5.6;
            hut(add, x, -6 + varied(seed + x * 2) * 9, w, (style === 'lodge' ? 9 : 6.8) * scale, p, style === 'lodge');
            if (style === 'lumber')
                for (let j = 0; j < 4; j++)
                    add('cylinder', [x + j * 1.28 - 2, .75, 10], [1.27, 5.7, 1.27], 0x795640, Math.PI / 2);
            else if (style === 'motorcourt')
                parkedCar(add, x, 13, x < 0 ? p.accent : p.edge, 0);
            else
                tree(add, x + 5, 12, 9 * scale, style === 'lodge' ? 0xb9d1d9 : FOLIAGE);
        }
        if (style === 'motorcourt')
            workerTents(add, 0, -20, p);
        if (style === 'village' && seed % 3 === 0)
            windmill(add, -15, -24, 18, p);
    }
    else if (style === 'marina' || style === 'reservoir' || style === 'headland') {
        basin(add, 77, 37, -6);
        add('box', [0, 1.3, 13], [75, 1.65, 5], p.trim);
        for (const x of [-28, -14, 0, 14, 28]) {
            add('cylinder', [x, 1.62, 15], [.72, 2.45, .72], p.base);
            if (style === 'marina') {
                add('box', [x, 1.15, -6], [4.65, 1.9, 11], p.edge, 0, 0, 'drift');
                add('box', [x, 2.63, -5], [3.65, 1.42, 4.8], p.trim, 0, 0, 'drift');
            }
            else if (style === 'reservoir') {
                add('box', [x, 8.2, -10], [12, 16, 7], p.base);
                add('light', [x, 4.8, -6.3], [7.4, 4.1, .42], WATER, 0, 0, 'rise');
            }
            else {
                add('rock', [x, 8.1, -3], [17, 20, 15], p.base, .16, x);
                add('box', [x, 15.5, -2.5], [11, 1, 5], p.trim);
            }
        }
    }
    else if (style === 'power' || style === 'freight' || style === 'airfield' || style === 'geothermal') {
        for (const x of [-24, 0, 24]) {
            if (style === 'power') {
                add('cylinder', [x, 10, -3], [16, 20, 16], p.base);
                add('cylinder', [x, 21, -3], [15.5, 2.1, 15.5], p.trim);
                add('cylinder', [x - 2, 26, -9], [3.1, 20, 3.1], p.trim);
                add('orb', [x - 2, 38, -9], [8, 8, 8], 0x9da3a8, 0, 0, 'plume');
            }
            else if (style === 'freight') {
                for (let i = 0; i < 6; i++) {
                    add('box', [x + (i % 2 - .5) * 8, 1.6 + (i >> 1) * 3.15, -6 + (i % 2 - .5) * 2], [7.6, 2.95, 10.3], [p.base, p.trim, p.edge][(i + seed) % 3]);
                    add('box', [x + (i % 2 - .5) * 8, 1.6 + (i >> 1) * 3.15, -.7 + (i % 2 - .5) * 2], [.45, 2.35, .17], 0xd4b991);
                }
            }
            else if (style === 'airfield') {
                hut(add, x, -7, 19, 8.1, p);
                add('box', [x, 6.7, .1], [11, 9.8, .27], 0x596774);
            }
            else {
                add('rock', [x, 7.1, -5], [22, 19, 23], p.base, .23, x);
                add('light', [x, .44, 8], [9, .45, 10], 0xec7050, 0, .05 * x, 'flow');
                add('orb', [x, 18, -5], [8, 9, 8], 0x776872, 0, 0, 'plume');
            }
        }
        if (style === 'airfield' && seed % 3 === 0) {
            add('cylinder', [0, 48, -23], [2.9, 28, 2.9], WHITE, Math.PI / 2, Math.PI / 2, 'glide');
            add('box', [0, 48, -23], [29, .48, 5.8], p.trim, .10, 0, 'glide');
            add('box', [0, 50, -32], [1.25, 4.2, 4.5], p.accent, 0, 0, 'glide');
        }
    }
    else {
        for (let i = 0; i < 6; i++) {
            const x = (i - 2.5) * 13, z = -5 - varied(seed + i) * 15;
            const h = (9 + varied(seed + i * 11) * 14) * scale;
            if (style === 'gardens') {
                elm(add, x, z, h, [0x366743, 0x769753, 0x527644], seed + i);
                add('orb', [x, 1.24, 6], [7, 2.65, 5], i % 3 ? 0x6a974f : p.accent);
                add('box', [x, .15, 9.5], [11, .30, 3.6], p.trim);
            }
            else if (style === 'icefield') {
                add('rock', [x, h * .34, z], [16, h, 15], p.base, .28, i);
                add('cone', [x + 2, h * .72, z + 1], [9, h * 1.14, 10], p.trim, -.2, i);
            }
            else if (style === 'observatory') {
                add('cylinder', [x, h * .36, z], [10.4, h * .72, 10.4], p.base);
                add('orb', [x, h * .8, z], [11.5, h * .45, 10.9], p.trim);
                if (i % 2)
                    add('box', [x, h, z + .2], [5.6, 1.1, .71], p.accent, .26, 0, 'turn');
            }
            else {
                add('cylinder', [x, h * .52, z], [3.1, h * 1.04, 3.1], p.base, i % 5 ? 0 : -.13);
                add('box', [x, h, z], [5.7, 1.8, 6], p.trim);
                add('rock', [x, 1.24, 7], [7.6, 3.4, 6], p.trim, -.3, i);
                if (i % 2)
                    add('box', [x - 6.5, h - 1, z - 3], [12, 3.25, 6.5], style === 'arches' ? p.base : p.trim, .14);
            }
        }
    }
}
const HORIZONS = {
    metropolis: { shape: 'box', height: 174, width: 53, crown: 'box', color: 0x25314d, crest: 0x6285ae },
    islands: { shape: 'rock', height: 48, width: 108, crown: 'orb', color: 0x417d85, crest: 0x72a9a5 },
    mesas: { shape: 'cylinder', height: 88, width: 97, crown: 'rock', color: 0xaa6f47, crest: 0xd99d68 },
    snowcaps: { shape: 'cone', height: 221, width: 158, crown: 'cone', color: 0x647d98, crest: 0xe7edf5 },
    canopy: { shape: 'orb', height: 107, width: 130, crown: 'orb', color: 0x2d564b, crest: 0x548054 },
    caldera: { shape: 'cone', height: 143, width: 168, crown: 'cylinder', color: 0x4b3643, crest: 0x835550 },
    lowlands: { shape: 'orb', height: 36, width: 115, crown: 'box', color: 0x75878e, crest: 0x9dacab },
    harbor: { shape: 'box', height: 66, width: 78, crown: 'box', color: 0x3f566a, crest: 0xc29055 },
    ridges: { shape: 'cone', height: 162, width: 140, crown: 'cone', color: 0x395762, crest: 0x618272 },
    plants: { shape: 'cylinder', height: 92, width: 71, crown: 'box', color: 0x495564, crest: 0xa37763 },
    arcology: { shape: 'box', height: 228, width: 60, crown: 'orb', color: 0x414d76, crest: 0x88abcd },
    fields: { shape: 'orb', height: 60, width: 137, crown: 'cone', color: 0x687d58, crest: 0x91a377 },
    downtown: { shape: 'box', height: 127, width: 42, crown: 'box', color: 0x3a4760, crest: 0x7a89a3 },
    glacier: { shape: 'rock', height: 164, width: 117, crown: 'cone', color: 0x779cbd, crest: 0xc8e8f3 },
    bluffs: { shape: 'rock', height: 126, width: 130, crown: 'orb', color: 0x7b8087, crest: 0xb6ab93 },
    pillars: { shape: 'cylinder', height: 85, width: 66, crown: 'box', color: 0x8e7c61, crest: 0xc4a477 },
    dunes: { shape: 'orb', height: 57, width: 128, crown: 'orb', color: 0x66586a, crest: 0xa17b64 },
    lagoon: { shape: 'orb', height: 54, width: 128, crown: 'orb', color: 0x479394, crest: 0x99b98e },
    basin: { shape: 'rock', height: 126, width: 138, crown: 'cone', color: 0x667c80, crest: 0x93a392 },
    corridor: { shape: 'box', height: 102, width: 59, crown: 'box', color: 0x263955, crest: 0x65768d },
};
function horizon(add, p, style, seed) {
    const form = HORIZONS[style], spacing = form.width * .72;
    for (let i = 0; i < 7; i++) {
        const x = spacing * (i - 3), z = -varied(seed * 4 + i) * spacing * 1.1;
        const h = form.height * (.52 + varied(seed + i * 9) * .70), w = form.width * (.64 + varied(seed + i * 4) * .46);
        add(form.shape, [x, h * .41, z], [w, h, w * .91], form.color, form.shape === 'rock' ? -.13 + varied(seed + i) * .26 : 0, i * .36);
        add(form.crown, [x, h * .79, z - w * .10], [w * .56, h * .30, w * .59], form.crest, 0, i * .31);
        if (form.shape === 'box') {
            for (let floor = h * .22; floor < h * .83; floor += h * .17) {
                add('box', [x, floor, z + w * .39], [w * .65, 1.4, 1.3], p.trim, 0, i * .36);
            }
        }
        else if (form.shape === 'cylinder') {
            add('cylinder', [x, h * .31, z], [w * 1.04, h * .075, w * .946], form.crest, 0, i * .36);
        }
        else {
            add(form.shape, [x + w * .42, h * .19, z + w * .30], [w * .71, h * .48, w * .83], form.color, 0, i * .40);
        }
    }
}
const DISCOVERY_DISTANCE = { original: Infinity, near: 640, mid: 1270, far: 4300 };
const MOTION_REACH = {
    flow: [0, 2.8], glide: [28, 0], drift: [0, 4.8], plume: [2.2, 1.35],
};
const ROTATING = new Set(['roll', 'sway', 'cheer', 'turn']);
export function buildTrackScenery(THREE, options) {
    const { themeId, theme, length, roadWidth, groundY, centerline, frameAt } = options;
    const profile = TRACK_SCENERY[themeId];
    const world = TRACK_WORLDS[themeId];
    const palette = { base: profile.base, trim: profile.trim, accent: theme.accent, edge: theme.edgeB };
    const root = new THREE.Group();
    root.name = 'track-environment';
    const geometries = new Map();
    const standard = new THREE.MeshStandardMaterial({ roughness: .88, flatShading: true });
    const luminous = new THREE.MeshBasicMaterial();
    const sites = [];
    const collections = new Map();
    const object = new THREE.Object3D();
    const sample = new THREE.Vector3();
    const color = new THREE.Color();
    const matrix = new THREE.Matrix4();
    let animatedParts = 0, parts = 0, triangles = 0;
    let legacy = [];
    function geometry(shape) {
        const cached = geometries.get(shape);
        if (cached)
            return cached;
        const created = {
            box: () => new THREE.BoxGeometry(1, 1, 1),
            light: () => new THREE.BoxGeometry(1, 1, 1),
            cylinder: () => new THREE.CylinderGeometry(.5, .5, 1, 8),
            cone: () => new THREE.ConeGeometry(.5, 1, 6),
            rock: () => new THREE.DodecahedronGeometry(.62, 0),
            orb: () => new THREE.IcosahedronGeometry(.5, 0),
            ring: () => new THREE.TorusGeometry(.5, .045, 4, 20),
        }[shape]();
        created.computeBoundingBox();
        geometries.set(shape, created);
        return created;
    }
    function compose(part, elapsed) {
        const [x, y, z] = part.at;
        const motion = elapsed === undefined ? undefined : part.motion, time = elapsed ?? 0;
        const slow = Math.sin(time * .58 + x * .061), wave = Math.sin(time * .85 + x * .18);
        const reach = motion ? MOTION_REACH[motion] : undefined;
        const height = motion === 'rise' ? 2.4 * wave : motion === 'plume' ? 4.6 * (wave + 1) : 0;
        const spin = motion === 'roll' ? time * .62 : motion === 'sway' ? .15 * wave :
            motion === 'cheer' ? .49 * Math.sin(time * 3.6 + x * .38) : 0;
        const size = motion === 'pulse' ? .84 + .16 * wave : motion === 'plume' ? .79 + .21 * wave : 1;
        // Bounded movement keeps the animated part inside its reserved footprint.
        object.position.set(x + (reach?.[0] ?? 0) * slow, y + height, z + (reach?.[1] ?? 0) * wave);
        object.rotation.set(0, part.yaw + (motion === 'turn' ? time * .67 : 0), part.roll + spin);
        object.scale.set(part.size[0] * size, part.size[1] * size, part.size[2] * size);
        object.updateMatrix();
    }
    function footprint(items) {
        let radius = 0;
        for (const part of items) {
            const { min, max } = geometry(part.shape).boundingBox;
            if (part.motion && ROTATING.has(part.motion)) {
                const extents = part.size.map((scale, axis) => scale * Math.max(Math.abs(min.getComponent(axis)), Math.abs(max.getComponent(axis))));
                radius = Math.max(radius, Math.hypot(part.at[0], part.at[2]) + Math.hypot(...extents));
                continue;
            }
            compose(part);
            const reach = part.motion ? MOTION_REACH[part.motion] : undefined;
            for (const x of [min.x, max.x])
                for (const y of [min.y, max.y])
                    for (const z of [min.z, max.z]) {
                        sample.set(x, y, z).applyMatrix4(object.matrix);
                        radius = Math.max(radius, Math.hypot(Math.abs(sample.x) + (reach?.[0] ?? 0), Math.abs(sample.z) + (reach?.[1] ?? 0)));
                    }
        }
        return radius;
    }
    function overlaps(center, radius, obstacles, gap) {
        return obstacles.some(other => (other.center.x - center.x) ** 2 + (other.center.z - center.z) ** 2 <
            (other.radius + radius + gap) ** 2);
    }
    function place(kind, fraction, preferredSide, draw, layer = 'original') {
        const items = [];
        draw((shape, at, size, tint, roll = 0, yaw = 0, motion) => items.push({ shape, at, size, color: tint, roll, yaw, motion }));
        const radius = footprint(items);
        // Include barriers, gate foundations, every chase camera, and extra space
        // for the view through a bend. The largest silhouettes sit further back.
        const margin = roadWidth / 2 + (kind === 'landmark' ? 60 : kind === 'grandstand' ? 43 : 35);
        const anchor = length * fraction;
        const overlook = frameAt(anchor - 185);
        const offsets = layer === 'near' ? [3, 12, 24, 40, 62, 87, 130] :
            layer === 'mid' ? [82, 118, 169, 235, 330, 460, 650] :
                layer === 'far' ? [495, 645, 815, 1010, 1260, 1580, 1960, 2500, 3100] :
                    kind === 'landmark' ? [28, 58, 112, 190, 340, 600] : [5, 23, 52, 105, 178, 300];
        let site, yaw = 0;
        let alternate;
        const shifts = layer === 'near' ? [0, -world.frontage * .23, world.frontage * .23] : [0];
        for (const gap of offsets) {
            for (const shift of shifts) {
                const distance = (anchor + shift + length) % length, frame = frameAt(distance);
                for (const side of [preferredSide, -preferredSide]) {
                    const center = frame.p.clone().addScaledVector(frame.right, side * (radius + margin + gap));
                    center.y = groundY;
                    if (overlaps(center, radius, sites, layer === 'original' ? 11 : 7))
                        continue;
                    if (layer !== 'original' && overlaps(center, radius, legacy, 6))
                        continue;
                    const clearance = distanceToTrack(center, centerline) - radius;
                    if (clearance < margin)
                        continue;
                    const candidate = { kind, layer, center, distance, radius, clearance };
                    const heading = Math.atan2(-frame.tangent.x, -frame.tangent.z) - side * Math.PI / 2;
                    if (kind === 'landmark') {
                        // Favor the side visible to an approaching chase camera; a tight
                        // Grand Prix seam may need the first safe site instead.
                        alternate ??= { site: candidate, yaw: heading };
                        sample.copy(center).sub(overlook.p);
                        if (sample.dot(overlook.tangent) < Math.abs(sample.dot(overlook.right)) * 1.25)
                            continue;
                    }
                    site = candidate;
                    yaw = heading;
                    break;
                }
                if (site)
                    break;
            }
            if (site)
                break;
        }
        if (!site && alternate)
            ({ site, yaw } = alternate);
        if (!site)
            return false;
        sites.push(site);
        const rootMatrix = new THREE.Matrix4().makeRotationY(yaw).setPosition(site.center);
        for (const part of items) {
            const key = part.shape + (part.motion ? ':moving' : '');
            if (!collections.has(key))
                collections.set(key, []);
            collections.get(key).push({ part, site, rootMatrix });
            parts++;
            if (part.motion)
                animatedParts++;
        }
        return true;
    }
    const oppositeSide = profile.side === 1 ? -1 : 1;
    place('landmark', profile.at, profile.side, add => LANDMARKS[themeId](add, palette));
    place('grandstand', .071, profile.side, add => grandstand(add, palette, profile.standRoof, true));
    place('grandstand', .65 + (profile.at % .08), oppositeSide, add => grandstand(add, palette, profile.standRoof && themeId !== 'airport', false));
    for (let i = 0; i < 9; i++) {
        const side = i % 2 ? profile.side : oppositeSide;
        place('background', .12 + i * .080 + (profile.at % .017), side, add => roadsideSet(add, palette, profile.support, i % 3));
    }
    for (let i = 0; i < 6; i++) {
        const side = i % 2 ? oppositeSide : profile.side;
        place('roadside', .102 + i * .129, side, add => roadsideFlags(add, palette, 6.7 + i % 3));
    }
    // Keep the existing map dressing in its original spots, then find space
    // for the new lots using the footprints returned by the legacy builder.
    legacy = options.reserveLegacy?.(sites) ?? [];
    for (const [index, fraction] of [.030, .38, .77, .943].entries()) {
        place('grandstand', fraction, index % 2 ? profile.side : oppositeSide, add => pavilion(add, palette, world.venue, 13 + ((index + Math.round(profile.at * 100)) % 4), index), 'near');
    }
    const frontage = Math.round(length / world.frontage);
    for (let i = 0; i < frontage; i++) {
        const side = i % 2 ? profile.side : oppositeSide;
        const fraction = (i + .46 + varied(i) * .16) / frontage;
        const style = world.roadside[(i + Math.floor(i / 4)) % world.roadside.length];
        if (!place('roadside', fraction, side, add => exhibit(add, palette, style, i), 'near')) {
            place('roadside', fraction, side, add => smallVerge(add, palette, style, i), 'near');
        }
    }
    const blocks = Math.round(length / (world.frontage * 2.04));
    for (let i = 0; i < blocks; i++) {
        const side = i % 2 ? profile.side : oppositeSide;
        const style = world.districts[(i + (i >> 2)) % world.districts.length];
        place('background', (i + .55 + varied(i + 12) * .20) / blocks, side, add => district(add, palette, style, i), 'mid');
    }
    const panoramas = Math.round(length / (world.frontage * 5.2));
    for (let i = 0; i < panoramas; i++) {
        for (const side of [profile.side, oppositeSide]) {
            place('background', (i + (side === profile.side ? .22 : .68)) / panoramas, side, add => horizon(add, palette, world.horizon, i * 3 + side + 1), 'far');
        }
    }
    const batches = [];
    let visibleParts = 0, visibleTriangles = 0;
    const distances = new Map();
    for (const instances of collections.values()) {
        const { shape, motion } = instances[0].part, meshGeometry = geometry(shape);
        const mesh = new THREE.InstancedMesh(meshGeometry, shape === 'light' ? luminous : standard, instances.length);
        mesh.name = shape + (motion ? '-moving' : '-static');
        mesh.castShadow = mesh.receiveShadow = false;
        // The submitted instance range changes as the camera approaches a district.
        mesh.frustumCulled = false;
        for (const [index, instance] of instances.entries()) {
            compose(instance.part, 0);
            mesh.setMatrixAt(index, matrix.multiplyMatrices(instance.rootMatrix, object.matrix));
            mesh.setColorAt(index, color.setHex(instance.part.color));
        }
        const sourceMatrices = mesh.instanceMatrix.array.slice();
        const sourceColors = mesh.instanceColor.array.slice();
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        batches.push({ mesh, instances, shown: [], moving: !!motion, sourceMatrices, sourceColors });
        triangles += (meshGeometry.index?.count ?? meshGeometry.getAttribute('position').count) / 3 * instances.length;
        root.add(mesh);
    }
    // A rejected site can leave a primitive unused by any batch.
    const used = new Set(root.children.map(mesh => mesh.geometry));
    for (const geo of geometries.values())
        if (!used.has(geo))
            geo.dispose();
    if (!root.children.some(mesh => mesh.material === standard))
        standard.dispose();
    if (!root.children.some(mesh => mesh.material === luminous))
        luminous.dispose();
    const observer = frameAt(0).p.clone();
    const facing = new THREE.Vector3();
    function showWithinRange(at, direction) {
        observer.copy(at);
        if (direction)
            facing.copy(direction);
        visibleParts = visibleTriangles = 0;
        for (const site of sites) {
            const range = DISCOVERY_DISTANCE[site.layer] + site.radius + (distances.get(site) ? 88 : 0);
            const dx = site.center.x - at.x, dz = site.center.z - at.z;
            const distance = Math.hypot(dx, dz);
            // Reject lots behind the camera. The buffer covers camera movement and
            // rotation until the next repack, so the view cannot expose a rejected lot.
            const facingRoad = site.layer === 'original' ||
                dx * facing.x + dz * facing.z >= -(site.radius + 56 + distance * .36);
            distances.set(site, distance <= range && facingRoad);
        }
        for (const { mesh, instances, sourceMatrices, sourceColors, shown } of batches) {
            shown.length = 0;
            mesh.count = 0;
            const matrices = mesh.instanceMatrix.array, colors = mesh.instanceColor.array;
            for (const [index, { site }] of instances.entries()) {
                if (!distances.get(site))
                    continue;
                const activeIndex = mesh.count++;
                shown.push(index);
                for (let k = 0; k < 16; k++)
                    matrices[activeIndex * 16 + k] = sourceMatrices[index * 16 + k];
                for (let k = 0; k < 3; k++)
                    colors[activeIndex * 3 + k] = sourceColors[index * 3 + k];
            }
            mesh.visible = mesh.count > 0;
            if (!mesh.visible)
                continue;
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor.needsUpdate = true;
            visibleParts += mesh.count;
            visibleTriangles += mesh.count * (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
        }
    }
    showWithinRange(observer);
    let elapsed = 0, lastStep = 0, updated = 0;
    return {
        root, sites,
        metrics: { landmark: profile.landmark, parts, animatedParts, triangles, batches: root.children.length },
        update(dt, at = observer, animate = true, direction) {
            if ((at.x - observer.x) ** 2 + (at.z - observer.z) ** 2 > 54 ** 2 ||
                (direction && facing.dot(direction) < .94))
                showWithinRange(at, direction);
            if (!animate)
                return;
            elapsed += dt;
            if (elapsed - lastStep < 1 / 24)
                return;
            lastStep = elapsed;
            updated = 0;
            for (const { mesh, instances, shown, moving } of batches) {
                if (!moving || !shown.length)
                    continue;
                let changed = false;
                for (const [packed, index] of shown.entries()) {
                    const instance = instances[index], center = instance.site.center;
                    if (instance.site.layer !== 'original' &&
                        (center.x - observer.x) ** 2 + (center.z - observer.z) ** 2 > (920 + instance.site.radius) ** 2)
                        continue;
                    compose(instance.part, elapsed);
                    mesh.setMatrixAt(packed, matrix.multiplyMatrices(instance.rootMatrix, object.matrix));
                    changed = true;
                    updated++;
                }
                if (changed)
                    mesh.instanceMatrix.needsUpdate = true;
            }
        },
        /** Check live transforms and the stored poses of out-of-range instances. */
        audit() {
            let escaped = 0;
            for (const { mesh, instances, sourceMatrices, shown } of batches) {
                const { min, max } = mesh.geometry.boundingBox;
                let packed = 0;
                for (const [index, { site }] of instances.entries()) {
                    if (index === shown[packed])
                        mesh.getMatrixAt(packed++, matrix);
                    else
                        matrix.fromArray(sourceMatrices, index * 16);
                    let maxReach = 0;
                    for (const x of [min.x, max.x])
                        for (const y of [min.y, max.y])
                            for (const z of [min.z, max.z]) {
                                sample.set(x, y, z).applyMatrix4(matrix).sub(site.center);
                                maxReach = Math.max(maxReach, Math.hypot(sample.x, sample.z));
                            }
                    if (maxReach > site.radius + .02)
                        escaped++;
                }
            }
            const counts = { landmark: 0, grandstand: 0, roadside: 0, background: 0 };
            const layers = { original: 0, near: 0, mid: 0, far: 0 };
            for (const site of sites) {
                counts[site.kind]++;
                layers[site.layer]++;
            }
            const coverage = Array.from({ length: 12 }, (_, sector) => sites.filter(site => site.layer !== 'original' && Math.floor(site.distance / length * 12) === sector).length);
            return { counts, layerSites: layers, coverage, escaped, visibleParts, visibleTriangles, updated,
                minClearance: Math.min(...sites.map(site => site.clearance)) };
        },
    };
}
//# sourceMappingURL=Renderer.js.map