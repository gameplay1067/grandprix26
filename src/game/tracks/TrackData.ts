import type { TrackDefinition, TrackThemeDefinition, TrackThemeId } from '../types/TrackTypes.js';

export const TRACKS: readonly TrackDefinition[] =[
  {name:'NEON METROPOLIS',kr:'네온 메트로폴리스',environment:'네온 시티',theme:'city',type:'balanced',typeLabel:'밸런스형',desc:'고속 직선과 연속 코너가 섞인 도심 서킷.',seed:11,minutes:'01:00'},
  {name:'COASTAL HIGHWAY',kr:'코스탈 하이웨이',environment:'해안 고속도로',theme:'coast',type:'speed',typeLabel:'직선 중심',desc:'바다를 따라 길게 뻗은 고속 구간과 넓은 U턴.',seed:23,minutes:'01:00'},
  {name:'DESERT CANYON',kr:'데저트 캐니언',environment:'사막 협곡',theme:'desert',type:'drift',typeLabel:'코너 중심',desc:'협곡 사이의 연속 S코너와 헤어핀을 공략하는 코스.',seed:37,minutes:'01:00'},
  {name:'ALPINE SNOW',kr:'알파인 스노우',environment:'설산',theme:'snow',type:'drift',typeLabel:'코너 중심',desc:'고도 변화가 많은 산악 헤어핀과 빠른 연속 코너.',seed:41,minutes:'01:00'},
  {name:'TROPICAL JUNGLE',kr:'트로피컬 정글',environment:'열대 우림',theme:'jungle',type:'balanced',typeLabel:'밸런스형',desc:'숲길의 완만한 커브와 기술적인 중속 코너.',seed:53,minutes:'01:00'},
  {name:'VOLCANO CIRCUIT',kr:'볼케이노 서킷',environment:'화산 지대',theme:'volcano',type:'drift',typeLabel:'코너 중심',desc:'용암 지대 주변의 급격한 방향 전환과 고저차.',seed:67,minutes:'01:00'},
  {name:'INTERNATIONAL AIRPORT',kr:'인터내셔널 에어포트',environment:'국제공항',theme:'airport',type:'speed',typeLabel:'직선 중심',desc:'활주로를 활용한 긴 풀스로틀 구간과 넓은 코너.',seed:71,minutes:'01:00'},
  {name:'HARBOR DISTRICT',kr:'하버 디스트릭트',environment:'항구 산업 지대',theme:'harbor',type:'balanced',typeLabel:'밸런스형',desc:'컨테이너 터미널을 감아 도는 직선과 테크니컬 코너.',seed:83,minutes:'01:00'},
  {name:'MOUNTAIN FOREST',kr:'마운틴 포레스트',environment:'산악 숲길',theme:'forest',type:'drift',typeLabel:'코너 중심',desc:'좁은 산길과 잦은 코너로 드리프트가 중요한 코스.',seed:97,minutes:'01:00'},
  {name:'INDUSTRIAL NIGHT',kr:'인더스트리얼 나이트',environment:'야간 공업 지대',theme:'industrial',type:'speed',typeLabel:'직선 중심',desc:'공장 지대를 가로지르는 긴 직선과 고속 진입 코너.',seed:101,minutes:'01:00'},
  {name:'SKYWAY CITY',kr:'스카이웨이 시티',environment:'고가 미래 도시',theme:'skyway',type:'speed',typeLabel:'직선 중심',desc:'고가도로를 질주하는 초고속 구간과 넓은 연결 램프.',seed:113,minutes:'01:00'},
  {name:'COUNTRYSIDE RUN',kr:'컨트리사이드 런',environment:'전원 도로',theme:'countryside',type:'balanced',typeLabel:'밸런스형',desc:'전원 도로의 완만한 굴곡과 짧은 가속 직선.',seed:127,minutes:'01:00'},
  {name:'RAINY DOWNTOWN',kr:'레이니 다운타운',environment:'비 내리는 도심',theme:'raincity',type:'drift',typeLabel:'코너 중심',desc:'젖은 노면을 가정한 네온 도심 연속 코너 코스.',seed:131,minutes:'01:00'},
  {name:'GLACIER TUNNEL',kr:'글레이셔 터널',environment:'빙하 터널',theme:'glacier',type:'balanced',typeLabel:'밸런스형',desc:'얼음 터널의 긴 직선과 터널 출구의 빠른 코너.',seed:149,minutes:'01:00'},
  {name:'SEASIDE CLIFFS',kr:'씨사이드 클리프',environment:'해안 절벽',theme:'cliffs',type:'drift',typeLabel:'코너 중심',desc:'절벽 가장자리를 따라 이어지는 연속 헤어핀.',seed:157,minutes:'01:00'},
  {name:'ANCIENT RUINS',kr:'에인션트 루인즈',environment:'고대 유적',theme:'ruins',type:'balanced',typeLabel:'밸런스형',desc:'유적 사이의 S자 구간과 중간 길이 직선이 균형을 이룸.',seed:163,minutes:'01:00'},
  {name:'DESERT NIGHT',kr:'데저트 나이트',environment:'야간 사막',theme:'desertnight',type:'speed',typeLabel:'직선 중심',desc:'사막 고속도로를 길게 달리고 넓은 코너에서 감속하는 코스.',seed:179,minutes:'01:00'},
  {name:'TROPICAL RESORT',kr:'트로피컬 리조트',environment:'열대 리조트',theme:'resort',type:'balanced',typeLabel:'밸런스형',desc:'해변 리조트를 감싸는 중속 코너와 해안 직선.',seed:191,minutes:'01:00'},
  {name:'HIGHLAND DAM',kr:'하이랜드 댐',environment:'고원 댐',theme:'highland',type:'drift',typeLabel:'코너 중심',desc:'댐과 협곡을 연결하는 고저차 및 연속 방향 전환.',seed:199,minutes:'01:00'},
  {name:'MIDNIGHT EXPRESSWAY',kr:'미드나이트 익스프레스웨이',environment:'심야 고속도로',theme:'expressway',type:'speed',typeLabel:'직선 중심',desc:'20개 트랙 중 직선 비중이 가장 높은 최고속도 코스.',seed:211,minutes:'01:00'}
];

export const TRACK_THEMES: Readonly<Record<TrackThemeId, TrackThemeDefinition>> ={
  city:{sky:0x070c19,fog:0x101c31,ground:0x0b111c,edgeA:0x28dfff,edgeB:0xff318d,rail:0x4c6076,prop:'city',accent:0x35dfff},
  coast:{sky:0x9ac7d9,fog:0x91bacb,ground:0x9b9d82,edgeA:0x42e7ff,edgeB:0xf1f0cf,rail:0x607b8a,prop:'tree',accent:0x35cfff},
  desert:{sky:0xd5a36d,fog:0xc18a59,ground:0x9a6947,edgeA:0xffc36b,edgeB:0xe76c45,rail:0x76604e,prop:'rock',accent:0xffb45d},
  snow:{sky:0x9db8d0,fog:0x9db8d0,ground:0x8ba3b8,edgeA:0x8beaff,edgeB:0xffffff,rail:0x607f9b,prop:'mountain',accent:0x9eeeff},
  jungle:{sky:0x24433c,fog:0x294a3e,ground:0x244333,edgeA:0x70ffc1,edgeB:0xe5dc7a,rail:0x5b785b,prop:'tree',accent:0x67eaa0},
  volcano:{sky:0x1a1118,fog:0x29171b,ground:0x211b1d,edgeA:0xff783e,edgeB:0xffcb65,rail:0x62515a,prop:'rock',accent:0xff7040},
  airport:{sky:0x71879a,fog:0x8297a8,ground:0x555e67,edgeA:0xffef9a,edgeB:0xffffff,rail:0x778b9d,prop:'airport',accent:0xffe78a},
  harbor:{sky:0x3d6674,fog:0x446c79,ground:0x424d53,edgeA:0x4ce5ff,edgeB:0xffb15d,rail:0x687b80,prop:'port',accent:0x48dfff},
  forest:{sky:0x29433b,fog:0x344e43,ground:0x263d30,edgeA:0x8ff0a2,edgeB:0xe8cf79,rail:0x536c58,prop:'tree',accent:0x8be79b},
  industrial:{sky:0x151d2b,fog:0x202a38,ground:0x252b32,edgeA:0xff9b56,edgeB:0x5bdfff,rail:0x69717b,prop:'industrial',accent:0xffa25e},
  skyway:{sky:0x111f3e,fog:0x263a63,ground:0x26334a,edgeA:0x49dfff,edgeB:0xff70c6,rail:0x536d89,prop:'sky',accent:0x45dfff},
  countryside:{sky:0x8eb6a0,fog:0x95b49b,ground:0x4d754d,edgeA:0xf6e9ac,edgeB:0x83e6d0,rail:0x647a69,prop:'tree',accent:0x9de7a5},
  raincity:{sky:0x101827,fog:0x222b3b,ground:0x18212c,edgeA:0x4bdfff,edgeB:0xe75cff,rail:0x5b6e85,prop:'city',accent:0x4bdfff},
  glacier:{sky:0x92b6cf,fog:0x9bbdd4,ground:0x7d97aa,edgeA:0x9bf3ff,edgeB:0xf8ffff,rail:0x6989a1,prop:'mountain',accent:0xa2f3ff},
  cliffs:{sky:0x6a9eaf,fog:0x6a9eaf,ground:0x77675b,edgeA:0x4be8ff,edgeB:0xffd17c,rail:0x647884,prop:'rock',accent:0x4be8ff},
  ruins:{sky:0x9a896c,fog:0x958268,ground:0x71634c,edgeA:0xf0cf83,edgeB:0x68d8da,rail:0x81745d,prop:'ruin',accent:0xeac87c},
  desertnight:{sky:0x11152a,fog:0x20233b,ground:0x514337,edgeA:0xffa45e,edgeB:0x65dfff,rail:0x665f5b,prop:'rock',accent:0xffa45e},
  resort:{sky:0x73b6c3,fog:0x84c3c5,ground:0x71865d,edgeA:0x4ce9ff,edgeB:0xffd77e,rail:0x6b8b80,prop:'tree',accent:0x48e3dd},
  highland:{sky:0x7893a0,fog:0x849eaa,ground:0x52604f,edgeA:0xffb367,edgeB:0x66e2ef,rail:0x687873,prop:'mountain',accent:0xffb367},
  expressway:{sky:0x080f22,fog:0x15223a,ground:0x111a26,edgeA:0x47dcff,edgeB:0xff4b9b,rail:0x526981,prop:'sky',accent:0x47dcff}
};

export interface TrackSceneryProfile {
  readonly landmark: string;
  readonly at: number;
  readonly side: -1 | 1;
  readonly support: 'city' | 'coastal' | 'desert' | 'alpine' | 'jungle' | 'works' | 'country' | 'ruins';
  readonly base: number;
  readonly trim: number;
  readonly standRoof: boolean;
}

/** Landmark sites follow a theme's rhythm and leave the busy start and finish approaches open. */
export const TRACK_SCENERY: Readonly<Record<TrackThemeId, TrackSceneryProfile>> = {
  city:         { landmark: 'Neon exchange',       at: .20, side: -1, support: 'city',    base: 0x25334c, trim: 0x496489, standRoof: true },
  coast:        { landmark: 'Lighthouse pier',     at: .39, side:  1, support: 'coastal', base: 0xf0ddbc, trim: 0x3b7a87, standRoof: false },
  desert:       { landmark: 'Sandstone needles',   at: .27, side:  1, support: 'desert',  base: 0xb37344, trim: 0xe7ae6a, standRoof: false },
  snow:         { landmark: 'Ski station',         at: .31, side: -1, support: 'alpine',  base: 0x6c493c, trim: 0xe7f5ff, standRoof: true },
  jungle:       { landmark: 'Rainforest cascade',  at: .44, side: -1, support: 'jungle',  base: 0x345138, trim: 0x588b44, standRoof: false },
  volcano:      { landmark: 'Volcanic vent',       at: .25, side:  1, support: 'works',   base: 0x392c35, trim: 0x664537, standRoof: false },
  airport:      { landmark: 'Control tower',       at: .19, side:  1, support: 'works',   base: 0x617382, trim: 0xcbd8dc, standRoof: true },
  harbor:       { landmark: 'Container terminal',  at: .29, side: -1, support: 'works',   base: 0x4b626e, trim: 0xc98845, standRoof: true },
  forest:       { landmark: 'Fire lookout',        at: .42, side:  1, support: 'alpine',  base: 0x5c4533, trim: 0x8eaa70, standRoof: false },
  industrial:   { landmark: 'Refinery',            at: .33, side:  1, support: 'works',   base: 0x4b515a, trim: 0xb67b4b, standRoof: true },
  skyway:       { landmark: 'Sky observatory',     at: .23, side: -1, support: 'city',    base: 0x455d8a, trim: 0x8d9fc9, standRoof: true },
  countryside:  { landmark: 'Windmill farm',       at: .37, side: -1, support: 'country', base: 0xa26141, trim: 0xf2dfab, standRoof: false },
  raincity:     { landmark: 'Market arcade',        at: .16, side:  1, support: 'city',    base: 0x384959, trim: 0x74619b, standRoof: true },
  glacier:      { landmark: 'Glacial moraine',      at: .35, side:  1, support: 'alpine',  base: 0x83abc5, trim: 0xc9f4fa, standRoof: false },
  cliffs:       { landmark: 'Clifftop viaduct',     at: .29, side: -1, support: 'coastal', base: 0x817567, trim: 0xd8c1a0, standRoof: false },
  ruins:        { landmark: 'Temple terrace',      at: .40, side:  1, support: 'ruins',   base: 0xbd9a65, trim: 0xe6c487, standRoof: false },
  desertnight:  { landmark: 'Desert observatory',  at: .38, side: -1, support: 'desert',  base: 0x65566d, trim: 0xba9469, standRoof: false },
  resort:       { landmark: 'Beach pavilion',      at: .23, side:  1, support: 'coastal', base: 0xeacda1, trim: 0x398b83, standRoof: false },
  highland:     { landmark: 'Spillway and gates',  at: .32, side: -1, support: 'works',   base: 0x859492, trim: 0xd1c8a5, standRoof: true },
  expressway:   { landmark: 'Service interchange', at: .24, side:  1, support: 'city',    base: 0x343d55, trim: 0x60748c, standRoof: true },
};

export type RoadsideStyle = 'shops' | 'promenade' | 'scrub' | 'winter' | 'trail' | 'service' | 'farm' | 'heritage';
export type DistrictStyle = 'blocks' | 'marina' | 'arches' | 'lodge' | 'gardens' | 'geothermal' | 'airfield'
  | 'freight' | 'lumber' | 'power' | 'transit' | 'village' | 'market' | 'icefield' | 'headland'
  | 'temple' | 'observatory' | 'hotel' | 'reservoir' | 'motorcourt';
export type HorizonStyle = 'metropolis' | 'islands' | 'mesas' | 'snowcaps' | 'canopy' | 'caldera' | 'lowlands'
  | 'harbor' | 'ridges' | 'plants' | 'arcology' | 'fields' | 'downtown' | 'glacier' | 'bluffs'
  | 'pillars' | 'dunes' | 'lagoon' | 'basin' | 'corridor';
export type VenueStyle = 'canopy' | 'terrace' | 'timber' | 'paddock';

export interface TrackWorldProfile {
  readonly roadside: readonly [RoadsideStyle, RoadsideStyle];
  readonly districts: readonly [DistrictStyle, DistrictStyle, DistrictStyle];
  readonly horizon: HorizonStyle;
  readonly venue: VenueStyle;
  /** Approximate frontage interval in metres; the circuit length determines how many plots fit. */
  readonly frontage: number;
}

export const TRACK_WORLDS: Readonly<Record<TrackThemeId, TrackWorldProfile>> = {
  city: {roadside:['shops','service'], districts:['blocks','market','transit'], horizon:'metropolis', venue:'canopy', frontage:80},
  coast: {roadside:['promenade','shops'], districts:['marina','hotel','headland'], horizon:'islands', venue:'terrace', frontage:94},
  desert: {roadside:['scrub','heritage'], districts:['arches','motorcourt','observatory'], horizon:'mesas', venue:'terrace', frontage:112},
  snow: {roadside:['winter','trail'], districts:['lodge','village','icefield'], horizon:'snowcaps', venue:'timber', frontage:94},
  jungle: {roadside:['trail','heritage'], districts:['gardens','lumber','temple'], horizon:'canopy', venue:'timber', frontage:83},
  volcano: {roadside:['scrub','service'], districts:['geothermal','power','arches'], horizon:'caldera', venue:'paddock', frontage:108},
  airport: {roadside:['service','shops'], districts:['airfield','freight','motorcourt'], horizon:'lowlands', venue:'paddock', frontage:101},
  harbor: {roadside:['service','promenade'], districts:['freight','marina','power'], horizon:'harbor', venue:'paddock', frontage:85},
  forest: {roadside:['trail','farm'], districts:['lumber','lodge','gardens'], horizon:'ridges', venue:'timber', frontage:95},
  industrial: {roadside:['service','service'], districts:['power','freight','geothermal'], horizon:'plants', venue:'paddock', frontage:91},
  skyway: {roadside:['shops','promenade'], districts:['transit','blocks','observatory'], horizon:'arcology', venue:'canopy', frontage:87},
  countryside: {roadside:['farm','trail'], districts:['village','lumber','motorcourt'], horizon:'fields', venue:'timber', frontage:103},
  raincity: {roadside:['shops','shops'], districts:['market','blocks','hotel'], horizon:'downtown', venue:'canopy', frontage:77},
  glacier: {roadside:['winter','scrub'], districts:['icefield','lodge','reservoir'], horizon:'glacier', venue:'terrace', frontage:107},
  cliffs: {roadside:['promenade','heritage'], districts:['headland','marina','arches'], horizon:'bluffs', venue:'terrace', frontage:106},
  ruins: {roadside:['heritage','scrub'], districts:['temple','village','arches'], horizon:'pillars', venue:'terrace', frontage:100},
  desertnight: {roadside:['scrub','service'], districts:['observatory','motorcourt','power'], horizon:'dunes', venue:'paddock', frontage:102},
  resort: {roadside:['promenade','shops'], districts:['hotel','gardens','marina'], horizon:'lagoon', venue:'canopy', frontage:86},
  highland: {roadside:['service','trail'], districts:['reservoir','power','lodge'], horizon:'basin', venue:'timber', frontage:101},
  expressway: {roadside:['service','shops'], districts:['motorcourt','transit','freight'], horizon:'corridor', venue:'canopy', frontage:90},
};

type BridgeStyle = 'girder' | 'stay' | 'arch' | 'trestle' | 'truss' | 'buttress';

export interface RoadProfile {
  readonly bridge: BridgeStyle;
  readonly span: number;
  readonly concrete: number;
  readonly steel: number;
  readonly route: string;
  readonly lights: number;
  readonly tunnel?: readonly [fraction: number, length: number];
  readonly interchange?: readonly [fraction: number, side: -1 | 1, width: number];
}

export const TRACK_ROADS: Readonly<Record<TrackThemeId, RoadProfile>> = {
  city:         {bridge:'girder', span:42, concrete:0x5b687d, steel:0x354d69, route:'M-26 METRO',     lights:76, interchange:[.47,1,1.12]},
  coast:        {bridge:'stay', span:62, concrete:0xd4d5be, steel:0x4d8297, route:'C-01 SEAFRONT',   lights:114, tunnel:[.67,94]},
  desert:       {bridge:'arch', span:42, concrete:0xae7754, steel:0x744531, route:'D-08 CANYON',     lights:137},
  snow:         {bridge:'truss', span:44, concrete:0xa9bec6, steel:0x426787, route:'A-12 SNOW PASS',  lights:105, tunnel:[.56,108]},
  jungle:       {bridge:'trestle', span:32, concrete:0x625b43, steel:0x67583c, route:'J-07 CANOPY',   lights:131},
  volcano:      {bridge:'truss', span:46, concrete:0x674e49, steel:0x58434a, route:'V-06 CALDERA',    lights:89},
  airport:      {bridge:'girder', span:55, concrete:0xb7bdc2, steel:0x626e75, route:'A-04 AIRPORT',   lights:119},
  harbor:       {bridge:'truss', span:51, concrete:0x7d8f95, steel:0x377387, route:'H-09 FREIGHT',    lights:98},
  forest:       {bridge:'trestle', span:36, concrete:0x686849, steel:0x6d523b, route:'F-03 LOOKOUT',  lights:123, tunnel:[.56,100]},
  industrial:   {bridge:'truss', span:46, concrete:0x777c83, steel:0x6a5149, route:'I-11 REFINERY',   lights:87},
  skyway:       {bridge:'stay', span:54, concrete:0x6688ab, steel:0x405974, route:'S-02 SKYWAY',      lights:71, interchange:[.48,1,1.12]},
  countryside:  {bridge:'trestle', span:30, concrete:0x95846e, steel:0x846043, route:'R-05 MEADOW',   lights:152},
  raincity:     {bridge:'girder', span:39, concrete:0x696478, steel:0x4b5474, route:'R-14 MARKET',    lights:67},
  glacier:      {bridge:'truss', span:43, concrete:0xa8cedd, steel:0x4b7b94, route:'G-18 ICE PASS',   lights:97, tunnel:[.56,128]},
  cliffs:       {bridge:'buttress', span:41, concrete:0x929084, steel:0x506778, route:'C-15 CLIFF',  lights:111, tunnel:[.56,98]},
  ruins:        {bridge:'arch', span:37, concrete:0x9c8467, steel:0x71634e, route:'A-16 TEMPLE',      lights:145},
  desertnight:  {bridge:'arch', span:51, concrete:0x8d6a61, steel:0x66556e, route:'D-17 DUNES',       lights:94},
  resort:       {bridge:'stay', span:57, concrete:0xe9d0aa, steel:0x53968d, route:'T-10 LAGOON',      lights:126},
  highland:     {bridge:'buttress', span:47, concrete:0x859998, steel:0x4d676e, route:'H-19 SPILLWAY',lights:107, tunnel:[.56,112]},
  expressway:   {bridge:'girder', span:49, concrete:0x526781, steel:0x3f586e, route:'M-20 EXPRESS',   lights:73, interchange:[.44,1,1.12]},
};
