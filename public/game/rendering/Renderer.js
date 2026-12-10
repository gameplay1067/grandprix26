import { TRACK_SCENERY } from '../tracks/TrackData.js';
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
export function buildTrackScenery(THREE, options) {
    const { themeId, theme, length, roadWidth, groundY, centerline, frameAt } = options;
    const profile = TRACK_SCENERY[themeId];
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
        // The entire sweep is accounted for by footprint(), including the outermost position.
        const wave = Math.sin(elapsed * .85 + (part.motion === 'rise' ? x + y * .12 : x * .18));
        object.position.set(x, y + (part.motion === 'rise' ? 2.4 * wave : 0), z + (part.motion === 'flow' ? 2.8 * wave : 0));
        object.rotation.set(0, part.yaw, part.roll + (part.motion === 'roll' ? elapsed * .62 : part.motion === 'sway' ? .15 * wave : 0));
        object.scale.set(...part.size);
        object.updateMatrix();
    }
    function footprint(items) {
        let radius = 0;
        for (const part of items) {
            const { min, max } = geometry(part.shape).boundingBox;
            if (part.motion === 'roll' || part.motion === 'sway') {
                const extents = part.size.map((scale, axis) => scale * Math.max(Math.abs(min.getComponent(axis)), Math.abs(max.getComponent(axis))));
                radius = Math.max(radius, Math.hypot(part.at[0], part.at[2]) + Math.hypot(...extents));
                continue;
            }
            compose(part, 0);
            for (const x of [min.x, max.x])
                for (const y of [min.y, max.y])
                    for (const z of [min.z, max.z]) {
                        sample.set(x, y, z).applyMatrix4(object.matrix);
                        // For flow, cover the full z translation even if compose() sampled a different phase.
                        const reachZ = part.motion === 'flow' ? Math.abs(sample.z - object.position.z + part.at[2]) + 2.8 : Math.abs(sample.z);
                        radius = Math.max(radius, Math.hypot(sample.x, reachZ));
                    }
        }
        return radius;
    }
    function place(kind, fraction, preferredSide, draw) {
        const items = [];
        draw((shape, at, size, tint, roll = 0, yaw = 0, motion) => items.push({ shape, at, size, color: tint, roll, yaw, motion }));
        const radius = footprint(items);
        // Include barriers, gate foundations, every chase camera, and extra space
        // for the view through a bend. The largest silhouettes sit further back.
        const margin = roadWidth / 2 + (kind === 'landmark' ? 60 : kind === 'grandstand' ? 43 : 35);
        const distance = length * fraction;
        const frame = frameAt(distance);
        const overlook = frameAt(distance - 185);
        const offsets = kind === 'landmark' ? [28, 58, 112, 190, 340, 600] : [5, 23, 52, 105, 178, 300];
        let site, yaw = 0;
        let alternate;
        for (const gap of offsets) {
            for (const side of [preferredSide, -preferredSide]) {
                const center = frame.p.clone().addScaledVector(frame.right, side * (radius + margin + gap));
                center.y = groundY;
                if (sites.some(other => other.center.distanceToSquared(center) < (other.radius + radius + 11) ** 2))
                    continue;
                const clearance = distanceToTrack(center, centerline) - radius;
                if (clearance < margin)
                    continue;
                const candidate = { kind, center, distance, radius, clearance };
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
        if (!site && alternate)
            ({ site, yaw } = alternate);
        if (!site)
            return;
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
    const active = [];
    const batches = [];
    for (const instances of collections.values()) {
        const { shape, motion } = instances[0].part, meshGeometry = geometry(shape);
        const mesh = new THREE.InstancedMesh(meshGeometry, shape === 'light' ? luminous : standard, instances.length);
        mesh.name = shape + (motion ? '-moving' : '-static');
        mesh.castShadow = mesh.receiveShadow = false;
        for (const [index, instance] of instances.entries()) {
            compose(instance.part, 0);
            mesh.setMatrixAt(index, matrix.multiplyMatrices(instance.rootMatrix, object.matrix));
            mesh.setColorAt(index, color.setHex(instance.part.color));
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor)
            mesh.instanceColor.needsUpdate = true;
        batches.push({ mesh, instances });
        if (motion) {
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            // Moving batches are small, and their positions already have a checked sweep.
            mesh.frustumCulled = false;
            active.push({ mesh, instances });
        }
        else
            mesh.computeBoundingSphere();
        triangles += (meshGeometry.index?.count ?? meshGeometry.getAttribute('position').count) / 3 * instances.length;
        root.add(mesh);
    }
    // A rejected site can leave a primitive or a material unused by any batch.
    const used = new Set(root.children.map(mesh => mesh.geometry));
    for (const geo of geometries.values())
        if (!used.has(geo))
            geo.dispose();
    if (!root.children.some(mesh => mesh.material === standard))
        standard.dispose();
    if (!root.children.some(mesh => mesh.material === luminous))
        luminous.dispose();
    let elapsed = 0, lastStep = 0;
    return {
        root, sites,
        metrics: { landmark: profile.landmark, parts, animatedParts, triangles, batches: root.children.length },
        update(dt) {
            elapsed += dt;
            if (elapsed - lastStep < 1 / 24)
                return;
            lastStep = elapsed;
            for (const { mesh, instances } of active) {
                for (const [index, instance] of instances.entries()) {
                    compose(instance.part, elapsed);
                    mesh.setMatrixAt(index, matrix.multiplyMatrices(instance.rootMatrix, object.matrix));
                }
                mesh.instanceMatrix.needsUpdate = true;
            }
        },
        /** Check the live instance matrices against the authored safety envelopes. */
        audit() {
            let escaped = 0;
            for (const { mesh, instances } of batches) {
                const { min, max } = mesh.geometry.boundingBox;
                for (const [index, { site }] of instances.entries()) {
                    mesh.getMatrixAt(index, matrix);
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
            for (const site of sites)
                counts[site.kind]++;
            return { counts, escaped, minClearance: Math.min(...sites.map(site => site.clearance)) };
        },
    };
}
//# sourceMappingURL=Renderer.js.map