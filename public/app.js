import { projectOrbit, unprojectOrbit, cameraScale, roll, projectedGlobeRadius } from './orbit-camera.js';
import { sampleFlight, drawFlybys } from './starlight.js';
import { practiceCostume, drawPracticeCostume } from './ballet-costume.js';
import { planBallet, applyBallet, carryBallet } from './ballet-motion.js';
import { galaxyTheme, drawSky, drawPlanet, paintOrbit, paintDriftingDust } from './galaxy.js';
import { elementsAt, soundPoseAt, parseLRC, lyricAt, moodAt } from './sound-motion.js';

import { memoryPlan, assertPCMAllocation, pcmBytes, safeOffset, LatestRequest, MAX_FILE_BYTES, ANALYSIS_RATE, rhythmAt } from './rhythm-core.js';
// Local study derived from the captured public Groove Skater page. See ATTRIBUTION.md.
(() => {
'use strict';

/* ---------- Palette from tokens ---------- */
const rs = getComputedStyle(document.documentElement);
const tok = n => rs.getPropertyValue(n).trim();
const COL = {
  plinth: tok('--plinth'), plinthShadow: tok('--plinth-shadow'), panel: tok('--panel'),
  record: tok('--record'), groove: tok('--groove'), trail: tok('--trail'), ink: tok('--ink'), trailDeep: tok('--trail-deep'),
  // skater outfit, measured from the reference (median of the matching pixels over the whole video)
  hair: '#2D1D21', shirt: '#EE6C5E', pants: '#2D644C', skate: '#FFF9FF', wheel: '#E0484A', skin: '#F2B8A2', hand: '#F6B6A8',
  // props, measured
  coneLight: '#F5A8BB', coneDark: '#D05F7A', capsuleTop: '#CBE8DB', capsuleSide: '#95B9AA', button: '#F2607B', buttonOff: '#B9CDC4',
};
// record + trail colour combos. 'original' = the reference's own colours (measured) and is the default.
// The other six were checked so the trail stands out on the record (colour difference dE >= 78,
// luminance contrast >= 2) and label text is readable (contrast >= 6.5); uploaded songs pick one by mood.
const COMBOS = [
  { id: 'original', name: 'Original', record: '#FFEEF6', groove: '#D9BEC8', label: '#216954', labelInk: '#FBE6EE', trail: '#EE6C5E', trailDeep: '#C2483D', trailInk: '#0F2E25' },
  { id: 'lavender', name: 'Lavender', record: '#EAE4F6', groove: '#D2C8EA', label: '#2F4C93', labelInk: '#EAE4F6', trail: '#FF7F3F', trailDeep: '#D9502A', trailInk: '#1B2550' },
  { id: 'dawn',     name: 'Dawn',    record: '#1F2433', groove: '#2F3650', label: '#C9B8F0', labelInk: '#1F2433', trail: '#FFD35C', trailDeep: '#E0A82E', trailInk: '#1B2550' },
  { id: 'mint',     name: 'Mint',    record: '#DDF1EA', groove: '#BEDFD3', label: '#2B4F8A', labelInk: '#DDF1EA', trail: '#E8467C', trailDeep: '#C42E61', trailInk: '#1B2550' },
  { id: 'citrus',   name: 'Citrus', record: '#FFF1C9', groove: '#EEDB9E', label: '#2F4C93', labelInk: '#FFF1C9', trail: '#F23A5E', trailDeep: '#C92646', trailInk: '#1B2550' },
  { id: 'neon',     name: 'Neon',    record: '#16161D', groove: '#272736', label: '#FF7F3F', labelInk: '#16161D', trail: '#3EF0C6', trailDeep: '#22C9A1', trailInk: '#1B2550' },
  { id: 'sand',     name: 'Sand',    record: '#EFDDBB', groove: '#DCC497', label: '#3C2F5C', labelInk: '#EFDDBB', trail: '#2F6BFF', trailDeep: '#2152CC', trailInk: '#FFFFFF' },
];
let theme = galaxyTheme;
const SONG_FALLBACK_FONTS = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans", system-ui, sans-serif';
const COARSE = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);   // touch-first device
let moodInfo = null;                   // analysis of the uploaded song: { rmsDb, centroid, energy, bright, comboId, words }
// what the label shows: title, artist, and a sub line (album, year)
// roller: true for the default track, whose label is the original's ("ROLLER" / "Motiontober 2k26");
// uploaded songs print their own title and artist instead
// The original's music, from the artist (2026-10-15): the base track and an extended version. They play as the two
// sides of the record; side A (the short base track) is the default (user decision). seconds = measured length (ffprobe),
// bytes = file size, used for the download progress when the server doesn't send a length.
const TRACKS = [
  {side:'A',file:'pocket-groove.mp3',title:'Pocket Groove',version:'轻快律动',seconds:34.7857,bytes:1534112},
  {side:'B',file:'night-lines.mp3',title:'Night Lines',version:'慢拍夜游',seconds:40.5,bytes:1786094},
  {side:'C',cover:'./yong-album.png',album:'蛹·夏',file:'featured.mp3',title:'蛹',artist:'rain',version:'本地母带 · rain',seconds:93.912,bytes:3759490},
  {side:'D',cover:'./kieran-avatar-source.png',file:'goodbye-to-your-light.m4a',title:'Goodbye to Your Light',artist:'Kieran',version:'作词 / 作曲：Kieran',scene:'galaxy',seconds:297.773515,bytes:9692615,analysisFile:'goodbye-analysis.json'},
];
const DEFAULT_TRACK=3;
let trackIndex=DEFAULT_TRACK;
const galaxyScene = () => TRACKS[trackIndex]?.scene === 'galaxy';
const girlColors = {
  hair:'#735f86', shirt:'#fffefd', pants:'#e5e6ed', skate:'#f7ffff',
  wheel:'#77e5ff', skin:'#ffdbce', hand:'#ffdbc9'
};
let songMeta={title:TRACKS[DEFAULT_TRACK].title,artist:'Kieran',sub:TRACKS[DEFAULT_TRACK].version,roller:false};

/* ---------- Geometry (radii in units of the record radius R) ---------- */
const G = { disc: 1.0, leadOuter: 0.975, start: 0.93, end: 0.42, lock: 0.385, label: 0.35 };
const PHI = -23 * Math.PI / 180;     // measured from the reference: label major axis tilted 23 degrees
const TILT = 0.733;                  // measured minor/major ratio of the label ellipse
const M = { a: Math.cos(PHI), b: Math.sin(PHI), c: -TILT * Math.sin(PHI), d: TILT * Math.cos(PHI) };
const DET = M.a * M.d - M.b * M.c;
const RPM33 = 100 / 3;
const LEAD_SPEED = 0.02;
const TRAIL_LIFE = 1.7;             // about one revolution at 33 1/3 RPM, thinning to a hairline
const SHADOW_DIR = [0.93 * 1.35, 0.36 * 1.35];   // light from upper left: long shadows to the lower right
const SKATER_R = 0.115;              // trail geometry scale (foot spacing, landing strands), tuned against the reference trails
const SKATER_DRAW = 0.11;             // drawn skater height as a fraction of R: measured 44 px at R = 440 px

/* ---------- DOM ---------- */
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);
const statusEl = $('status'), timeEl = $('time'), metaEl = $('meta'), creditEl = $('creditSong'), creditHelpEl = $('creditHelp'), tipEl = $('tip'), toastEl = $('toast');
const btnSound = $('btnSound'), btnJump = $('btnJump'), btnTrail = $('btnTrail'), btnClear = $('btnClear'), btnTheme = $('btnTheme');
const fileInput = $('fileInput'), powerBtn = $('powerBtn'), rpmBtn = $('rpmBtn');
const sideStrip = $('sideStrip'), sideKicker = $('sideKicker'), sideTitle = $('sideTitle'), sideSub = $('sideSub'), sideBarFill = $('sideBarFill');

/* ---------- View ---------- */
let W = 0, H = 0, DPR = 1, Rpx = 100, cx = 0, cy = 0, skH = 40;
let frame = { x: 0, w: 0 };
let props = { dial: { x: 0, y: 0, r: 0 }, power: { x: 0, y: 0, r: 0 }, panelEdge: [0, 0, 0, 0], capsule: { x: 0, y: 0, br: 12 }, cones: [],
  picker: { x: 0, y: 0 }, sideKeys: [{ x: 0, y: 0, r: 0 }, { x: 0, y: 0, r: 0 }] };
let vinylTex = null, grainPatterns = [], sparkles = [];   // grainPatterns: the few grain frames that cycle

let ringPhase=0;
const ringY=()=>cy+Math.sin(ringPhase*2.7)*Math.min(3.2,Rpx*.007);
const toScreen = (x, y) => {
  if(galaxyScene()){const [px,py]=projectOrbit(x,y);return [cx+Rpx*px,ringY()+Rpx*py];}
  return [cx + Rpx * (M.a * x + M.c * y), cy + Rpx * (M.b * x + M.d * y)];
};
const toPlane = (sx, sy) => {
  const dx = (sx - cx) / Rpx, dy = (sy - cy) / Rpx;
  if(galaxyScene())return unprojectOrbit(dx,(sy-ringY())/Rpx);
  return [(M.d * dx - M.c * dy) / DET, (-M.b * dx + M.a * dy) / DET];
};

/* ---------- Simulation state ---------- */
const START_ANGLE = 52 * Math.PI / 180;   // measured: skater sits at the lower right of the record
const START_R = 0.8;
const sk = { x: START_R * Math.cos(START_ANGLE), y: START_R * Math.sin(START_ANGLE), z: 0, air: false, airT: 0,
  phase: 0, amp: 1, hx: 1, hy: 0, moveVX: 0, moveVY: 0, walkPhase: 0 };   // walkPhase: step cycle while walking off the record
let flight=sampleFlight(null,0,{stepIndex:-1,low:0}), skyTravel=0, mistTravel=0, orbitAngle=0, orbitSpeed=.13;
const surfaceAngle=()=>galaxyScene()?orbitAngle:angle;
let angle = 0, lastRev = 0;
let selectedRpm = RPM33, rpmTarget = RPM33, rpmNow = RPM33;
let pos = 0, target = null, pointer = null, zone = 'music', needleOn = false;
let scratching = false, scratchCalm = 0;   // scratching = needle being dragged across grooves (skipping)
let skipVel = 0, skipDir = 1;              // how fast the song position jumps from radial dragging, and which way
let grooveRate = 1;                        // record surface speed under the needle along the groove; 1 = normal 33 1/3, < 0 = backwards
let prevLocalAng = null;                   // needle angle in the record's own frame, last frame
let grooveR = null;                        // radius of the groove the needle sits in (song position comes from this)
const GROOVE_LOCK = 0.012;                 // sideways wobble (in R, ~5px) allowed while dragging before the needle jumps grooves
const TAU = Math.PI * 2, OMEGA33 = RPM33 / 60 * TAU;
const MAX_SONG_MIN = 15;                   // longest file accepted
const MEMORY_BUDGET = 150e6;               // bytes for decoded audio (forward + reversed copy)
let persistTrail = false;
// landing bundle strokes (measured: ~5 strands right after impact, ends staggered; a thin middle strand lasts ~0.4 s).
// lat: offset across the trail in skater heights (+ = toward center); start/end: seconds after landing; w: width in R
const LANDING_STROKES = [
  { lat: -0.22, start: 0.000, end: 0.12, w: 0.0075, shoot: 0.065 },
  { lat: 0.22, start: 0.000, end: 0.11, w: 0.0065, shoot: 0.045 },
  { lat: 0.0, start: 0.000, end: 0.25, w: 0.0045, shoot: 0.055 },
  // thin frayed strands that split off now and then while the lines are spread (measured ~1px)
  { lat: -0.34, start: 0.62, end: 0.78, w: 0.0026, shoot: 0 },
  { lat: 0.30, start: 1.12, end: 1.24, w: 0.0026, shoot: 0 },
  { lat: -0.30, start: 1.40, end: 1.58, w: 0.0026, shoot: 0 },
];
// measured: one frame after impact the strands are already long; they are shot out ahead of the feet
// faster than the record carries them. 'shoot' = how many seconds of trail appear at once (main lines below).
const MAIN_SHOOT = [0.075, 0.06];
const SHOW_AFTER = 0.03;            // strands appear on the frame after impact
const trails = [[], [], [], [], [], [], [], []]; // 0,1: one per skate; 2-7: LANDING_STROKES (bundle strands and frayed strands). {x, y, t, b, w} in record-local coords
let trailBreak = true;
const lineBreak = [true, true];   // per skate: its line restarts (a lifted foot leaves a gap)
const dots = [];                  // round dots on the trail from stomps and foot plants, record-local {x, y, t, r}
const pendingDots = [];           // dots to lay down on the next trail write, in plane coords [x, y]
const extraBreak = LANDING_STROKES.map(() => true);
let landT = -10;                  // when the skater last landed
const ripples = [];               // lit groove arcs after a landing, record-local
const bursts = [];                // star of spikes at the feet after a landing
const impactStars = [];
const starLifetime = .56;
let airbornePose = false;
function resetImpactStars() {
  impactStars.length = 0;
  airbornePose = false;
}
function markStarLanding(x,y) {
  if (!galaxyScene() || reducedMotion) return;
  const a=-surfaceAngle(), c=Math.cos(a), s=Math.sin(a);
  impactStars.push({x:c*x-s*y, y:s*x+c*y, t:clock});
}

const keys = new Set();
let clock = 0, interacted = false;

const songDuration = () => (AU.buffer ? AU.buffer.duration : TRACKS[Math.max(0, trackIndex)].seconds);
const posFromR = r => Math.min(songDuration(), Math.max(0, songDuration() * (G.start - r) / (G.start - G.end)));
const rFromPos = p => G.start - (p / songDuration()) * (G.start - G.end);
const zoneOf = r => r > G.disc ? 'off' : r > G.start ? 'leadin' : r >= G.end ? 'music' : r > G.label ? 'runout' : 'label';

/* ---------- Layout ---------- */
function layout() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  // 4:5 composition box, centered
  const fw = Math.min(W, H * 0.8), fx = (W - fw) / 2;
  frame = { x: fx, w: fw };
  const ex = Math.hypot(M.a, M.c);
  Rpx = Math.min(fw * 0.9, Math.max(fw * 0.62, H * 0.4));
  cx = fx + Math.min(fw * 0.41, fw - 0.88 * Rpx * ex);
  cy = H * (H / fw > 1.6 ? 0.6 : 0.63);
  if (H < 500 && W > H) cy = H * 0.48;          // sideways phone: lift the record above the slim control row
  skH = Math.max(26, Rpx * SKATER_DRAW);
  // corner panel edge: from (0.9 fw, 0) down to the left edge of the screen
  const slope = (0.3 * H) / (0.9 * fw);
  props.panelEdge = [fx + 0.9 * fw, 0, 0, 0.3 * H + fx * slope];
  placeDeckControls(fx, fw); placeCones(fx, fw);
  buildVinylTexture(); buildGrain(); buildSparkles(); placeHud();
}

// The original's props, measured in the reference frame (720 x 900, fw = 720) and placed the same way here.
// Capsule (top right of the body): a mint pill lying on the body plane with two pink buttons, used as the deck
// controls: left button = power, right button = speed (33/45). Sizes in units of the button radius br:
// half-length 3.6, half-width 1.88 (on the plane), buttons +-1.75 along the pill, side face 0.5 br tall.
const CAPSULE = { halfLen: 3.6, halfWid: 1.88, button: 1.75, side: 0.5 };
// Side picker (user request: a more visible track button next to power and speed, in the record's language).
// Like a turntable's row of speed keys and a jukebox's selection keys: a second, pale pill lying on the body plane just
// in front of the capsule, with two big round keys printed A and B, the record's two sides. The chosen side's key is
// pink and pressed down; the other stands up, pale. Units of the capsule's button radius br; dy = plane offset of the
// picker's centre from the capsule's centre (toward the viewer), key = key centres along the pill, keyR = key radius.
const PICKER = { dy: 4.6, halfLen: 3.25, halfWid: 1.62, key: 1.55, keyR: 1.18, side: 0.45, keyLift: 0.42 };
// Cones on the pale panel: base centre (x in fw, y in H from the top) and height (in fw), measured
const CONES = [{ x: 0.243, y: 0.160, h: 0.060 }, { x: 0.111, y: 0.236, h: 0.074 }, { x: 0.031, y: 0.253, h: 0.046 }];
// points around the pill's outline on the plane (units of br): two half circles joined by straight sides
function stadiumPoints(n, halfLen = CAPSULE.halfLen, halfWid = CAPSULE.halfWid) {
  const out = [], c = halfLen - halfWid, rw = halfWid;
  for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + k / n * Math.PI; out.push([c + Math.cos(a) * rw, Math.sin(a) * rw]); }
  for (let k = 0; k <= n; k++) { const a = Math.PI / 2 + k / n * Math.PI; out.push([-c + Math.cos(a) * rw, Math.sin(a) * rw]); }
  return out;
}
// plane offset (dx, dy) in units of k px -> screen offset, using the same camera as the record
const planeToScreen = (dx, dy, k) => [k * (M.a * dx + M.c * dy), k * (M.b * dx + M.d * dy)];

function placeDeckControls(fx, fw) {
  const card = document.getElementById('tribute').getBoundingClientRect();
  const hudTop = document.querySelector('.hud').getBoundingClientRect().top;
  const [edgeX, , , edgeY] = props.panelEdge;
  const panelBottomAt = x => (x >= edgeX ? -Infinity : edgeY * (1 - x / edgeX));   // y of the diagonal edge at screen x
  const onBody = ([x, y]) => {
    if (x < 8 || x > W - 8 || y < 8 || y > hudTop - 10) return false;           // inside the screen, above the bottom controls
    if (y < panelBottomAt(x) + 6) return false;                                  // not on the pale corner panel
    if (x > card.left - 8 && x < card.right + 8 && y > card.top - 8 && y < card.bottom + 8) return false;   // not on the credit card
    const q = toPlane(x, y); return Math.hypot(q[0], q[1]) > 1.06;                // not on the record
  };
  // outline of the capsule and the side picker in front of it (top faces lifted by their side height, plus the side
  // faces and shadows) around the capsule centre (x, y): both must sit on the green body
  const outline = (x, y, br) => {
    const pts = [], [pdx, pdy] = planeToScreen(0, PICKER.dy, br);
    for (const [px, py] of stadiumPoints(16)) {
      const [ox, oy] = planeToScreen(px, py, br);
      pts.push([x + ox, y + oy - CAPSULE.side * br], [x + ox + br * 0.6, y + oy + br * 0.5]);
    }
    for (const [px, py] of stadiumPoints(12, PICKER.halfLen, PICKER.halfWid)) {
      const [ox, oy] = planeToScreen(px, py, br);
      pts.push([x + pdx + ox, y + pdy + oy - (PICKER.side + PICKER.keyLift) * br], [x + pdx + ox + br * 0.6, y + pdy + oy + br * 0.5]);
    }
    return pts;
  };
  const prefX = fx + 0.837 * fw, prefY = Math.max(0.165 * H, 60);     // measured spot (top right of the body)
  const minBr = COARSE ? 15 : 12;                                        // keep the buttons big enough to press
  for (let scale = 1; scale >= 0.7; scale -= 0.1) {
    const br = Math.max(minBr, 0.022 * fw) * scale;
    let best = null, bestDist = Infinity;
    for (let y = 12; y < hudTop; y += 5) for (let x = 12; x < W; x += 5) {
      const dist = Math.hypot(x - prefX, y - prefY); if (dist >= bestDist) continue;
      if (outline(x, y, br).every(onBody)) { best = { x, y }; bestDist = dist; }
    }
    if (best) { setCapsule(best.x, best.y, br); return; }
  }
  setCapsule(W - 70, 50, 11);                                            // last resort: a very cramped window
}
// capsule centre (x, y) on the body and button radius br; the buttons' screen centres double as hit targets
function setCapsule(x, y, br) {
  props.capsule = { x, y, br };
  const lift = CAPSULE.side * br;
  const [bx, by] = planeToScreen(CAPSULE.button, 0, br);
  props.power = { x: x - bx, y: y - by - lift, r: br * 1.05 };
  props.dial = { x: x + bx, y: y + by - lift, r: br * 1.05 };
  // side picker: pill centre on the plane, and the two keys' screen centres (top faces) as hit targets
  const [pdx, pdy] = planeToScreen(0, PICKER.dy, br), [kx, ky] = planeToScreen(PICKER.key, 0, br);
  props.picker = { x: x + pdx, y: y + pdy };
  const keyTop = (PICKER.side + PICKER.keyLift) * br;
  props.sideKeys = [{ x: x + pdx - kx, y: y + pdy - ky - keyTop, r: br * PICKER.keyR * 1.05 }, { x: x + pdx + kx, y: y + pdy + ky - keyTop, r: br * PICKER.keyR * 1.05 }];
  placeSideStrip();
}
// the title strip sits to the left of the picker (it names the side that is playing); if that would cover the credit
// card or leave the screen, it goes under the picker instead
function placeSideStrip() {
  const br = props.capsule.br, pk = props.picker, keys = props.sideKeys;
  const w = sideStrip.offsetWidth, h = sideStrip.offsetHeight;
  const pillLeft = Math.min(keys[0].x, keys[1].x) - br * PICKER.keyR * 1.6, pillRight = Math.max(keys[0].x, keys[1].x) + br * PICKER.keyR * 1.6;
  const card = document.getElementById('tribute').getBoundingClientRect();
  let left = pillLeft - 10 - w, top = pk.y - br * 0.6 - h / 2;
  const hitsCard = left < card.right + 8 && top < card.bottom + 8;
  if (left < 8 || hitsCard) { left = Math.min(W - 8 - w, Math.max(8, pillRight - w)); top = pk.y + br * 2.4; }
  sideStrip.style.left = Math.round(left) + 'px'; sideStrip.style.top = Math.round(top) + 'px';
}
// cones that would sit under the credit card or across the panel edge are left out
function placeCones(fx, fw) {
  const card = document.getElementById('tribute').getBoundingClientRect();
  const [edgeX, , , edgeY] = props.panelEdge;
  const panelBottomAt = x => edgeY * (1 - x / edgeX);
  props.cones = [];
  for (const c of CONES) {
    const x = fx + c.x * fw, y = c.y * H, h = c.h * fw, half = h * 0.36;
    const box = [x - half - 6, y - h - 6, x + half + 6, y + half * 0.5 + 6];
    const underCard = box[2] > card.left && box[0] < card.right && box[3] > card.top && box[1] < card.bottom;
    if (underCard || y + half * 0.4 > panelBottomAt(x + half) - 2) continue;
    props.cones.push({ x, y, h });
  }
}

// phones: the round jump button sits just above the control bar (in the thumb zone); the toast sits above everything
function placeHud() {
  const bar = document.querySelector('.bar').getBoundingClientRect(), hudBox = document.querySelector('.hud').getBoundingClientRect();
  const jumpFloats = getComputedStyle(btnJump).position === 'fixed';
  if (jumpFloats) btnJump.style.bottom = (window.innerHeight - bar.top + 10) + 'px'; else btnJump.style.bottom = '';
  const jumpTop = jumpFloats ? btnJump.getBoundingClientRect().top : hudBox.top;
  toastEl.style.bottom = (window.innerHeight - Math.min(hudBox.top, jumpTop) + 10) + 'px';
}
function circlePath(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); }

function buildVinylTexture() {
  const N = Math.min(2048, Math.ceil(2 * Rpx * DPR));
  const t = document.createElement('canvas'); t.width = t.height = N;
  const g = t.getContext('2d'); const s = N / 2;
  g.translate(s, s);
  if (galaxyScene()) { paintOrbit(g,s,theme); vinylTex=t; return; }
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = theme.record; circlePath(g, 0, 0, G.disc * s); g.fill();
  // the silent bands, as on a real record: the lead-in at the edge and the run-out next to the label have no music
  // and only a few widely spaced grooves, so they look smoother and slightly different (user request: mark them)
  g.fillStyle = theme.groove; g.globalAlpha = 0.38;
  g.beginPath(); g.arc(0, 0, G.disc * s, 0, TAU); g.arc(0, 0, G.start * s, 0, TAU, true); g.fill();
  g.beginPath(); g.arc(0, 0, G.end * s, 0, TAU); g.arc(0, 0, G.label * s, 0, TAU, true); g.fill();
  g.globalAlpha = 1;
  // music grooves: dense and even. Measured in the reference: a darker line about every 1% of the radius
  // (light #FFF0F7, dark #E3CBD3), the dark line about a third of the period wide
  const step = Math.max(2.2, s * 0.0095);
  g.strokeStyle = theme.groove;
  for (let r = G.end * s; r <= G.start * s; r += step) {
    g.globalAlpha = 0.85 + rnd() * 0.15;
    g.lineWidth = Math.max(0.9, step * 0.3); circlePath(g, 0, 0, r); g.stroke();
  }
  // a few wide-pitch grooves in the silent bands (lead-in spiral, run-out spiral and the closed locked groove)
  g.globalAlpha = 0.75; g.lineWidth = Math.max(0.9, step * 0.3);
  for (let r = (G.start + 0.012) * s; r <= (G.disc - 0.006) * s; r += step * 3.2) { circlePath(g, 0, 0, r); g.stroke(); }
  for (let r = (G.end - 0.01) * s; r >= (G.lock + 0.004) * s; r -= step * 3.2) { circlePath(g, 0, 0, r); g.stroke(); }
  g.lineWidth = Math.max(1.2, step * 0.45); circlePath(g, 0, 0, G.lock * s); g.stroke();
  g.globalAlpha = 1;
  g.globalAlpha = 1;
  drawLabel(g, s);
  vinylTex = t;
}

// the centre label: always a flat disc in the combo's label colour with the song's details printed on it,
// like the plain printed label of the original (album art is deliberately not used; it clashed with the flat style).
// s = pixels per record radius in the texture; the label radius is G.label * s
function drawLabel(g, s) {
  const LR = G.label * s;
  g.fillStyle = theme.label; circlePath(g, 0, 0, LR); g.fill();
  const ink = theme.labelInk;
  g.strokeStyle = ink; g.globalAlpha = 0.55; g.lineWidth = Math.max(1, s * 0.0028);
  circlePath(g, 0, 0, LR * 0.88); g.stroke(); g.globalAlpha = 1;
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (songMeta.roller) { drawRollerLabel(g, s); return; }
  const maxW = s * 0.5;
  // fit text to a width by shrinking the font, then by cutting with an ellipsis
  const fitLine = (text, font, size, minSize) => {
    let px = size; g.font = font(px);
    while (g.measureText(text).width > maxW && px > minSize) { px -= 1; g.font = font(px); }
    let out = text;
    while (g.measureText(out).width > maxW && out.length > 2) out = out.slice(0, -1);
    return out === text ? out : out.trimEnd() + '…';
  };
  // Archivo expanded for the title, like the wide lettering of the original label; Korean/other scripts fall back to system fonts
  const titleFont = px => `800 expanded ${px}px "Archivo", ${SONG_FALLBACK_FONTS}`;
  const bodyFont = w => px => `${w} ${px}px "Archivo", ${SONG_FALLBACK_FONTS}`;
  const title = (songMeta.title || '').trim() || 'Untitled';
  // title above the spindle: the biggest size at which it fits on one line, or on two lines split at a word
  const wrapAt = (text, font) => {
    g.font = font; if (g.measureText(text).width <= maxW) return [text];
    const words = text.split(' '); if (words.length < 2) return null;
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
      const wide = Math.max(g.measureText(a).width, g.measureText(b).width);
      if (wide <= maxW && (!best || wide < best.wide)) best = { lines: [a, b], wide };
    }
    return best && best.lines;
  };
  let titleLines = null, titlePx = Math.round(s * 0.066);
  for (; titlePx >= Math.round(s * 0.034); titlePx--) { titleLines = wrapAt(title, titleFont(titlePx)); if (titleLines) break; }
  if (!titleLines) { titlePx = Math.round(s * 0.034); titleLines = [fitLine(title, titleFont, titlePx, titlePx)]; }
  g.font = titleFont(titlePx);
  const lineH = titlePx * 1.05, titleBottom = -s * 0.05;          // keep clear of the spindle band around the centre
  titleLines.forEach((line, i) => g.fillText(line, 0, titleBottom - (titleLines.length - 1 - i) * lineH - lineH / 2));
  // details below the spindle
  if (songMeta.artist) g.fillText(fitLine(songMeta.artist, bodyFont(600), Math.round(s * 0.032), Math.round(s * 0.022)), 0, s * 0.07);
  if (songMeta.sub) { g.globalAlpha = 0.8; g.fillText(fitLine(songMeta.sub, bodyFont(400), Math.round(s * 0.025), Math.round(s * 0.019)), 0, s * 0.108); g.globalAlpha = 1; }
  g.font = `600 semi-expanded ${Math.round(s * 0.021)}px "Archivo", sans-serif`; g.globalAlpha = 0.8;
  g.fillText((trackIndex>=0?'SIDE '+TRACKS[trackIndex].side:'LOCAL AUDIO')+'   33⅓ RPM   '+fmt(songDuration()),0,s*0.155);g.globalAlpha=1;
}

// the original label, measured: wide heavy "ROLLER" about 0.47 R across, its centre ~0.11 R from the spindle,
// and a small "Motiontober 2k26" (~0.30 R across) on the other side of the spindle
function drawRollerLabel(g, s) {
  const fitTo = (text, font, width) => { let px = Math.round(s * 0.2); g.font = font(px); while (g.measureText(text).width > width && px > 6) { px--; g.font = font(px); } return px; };
  fitTo('ROLLER', px => `800 expanded ${px}px "Archivo", sans-serif`, s * 0.47);
  g.fillText('ROLLER', 0, -s * 0.11);
  fitTo('Motiontober 2k26', px => `500 ${px}px "Archivo", sans-serif`, s * 0.30);
  g.globalAlpha = 0.9; g.fillText('Motiontober 2k26', 0, s * 0.085); g.globalAlpha = 1;
}

/* ---------- Combos and mood ---------- */
function applyTheme(combo) {
  const changedScene=document.documentElement.classList.contains('galaxy') !== galaxyScene();
  theme = combo;
  document.documentElement.classList.toggle('galaxy',galaxyScene());
  const root = document.documentElement.style;
  root.setProperty('--trail', combo.trail); root.setProperty('--trail-deep', combo.trailDeep); root.setProperty('--trail-ink', combo.trailInk);
  root.setProperty('--record', combo.record);
  if(changedScene)layout();else buildVinylTexture();
  syncButtons();
}
// radix-2 in-place FFT on (re, im), length a power of two
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {                 // bit-reversal permutation
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai; re[i + k] += ar; im[i + k] += ai;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
// mood = loudness (RMS) and brightness (spectral centroid) over 64 windows spread across the song.
// This is a rough heuristic from two measurements, not genre detection.
function analyzeMood(buf) {
  const WIN = 2048, COUNT = 64, sr = buf.sampleRate, n = buf.length, C = buf.numberOfChannels;
  const chans = []; for (let c = 0; c < C; c++) chans.push(buf.getChannelData(c));
  const re = new Float32Array(WIN), im = new Float32Array(WIN), hann = new Float32Array(WIN);
  for (let i = 0; i < WIN; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WIN - 1));
  const from = Math.floor(n * 0.05), span = Math.max(0, Math.floor(n * 0.9) - WIN);
  let rmsTotal = 0, used = 0, centroidWeighted = 0, weight = 0;
  for (let w = 0; w < COUNT; w++) {
    const off = from + Math.floor(span * w / (COUNT - 1));
    let sq = 0;
    for (let i = 0; i < WIN; i++) {
      let v = 0; for (let c = 0; c < C; c++) v += chans[c][off + i] || 0; v /= C;
      sq += v * v; re[i] = v * hann[i]; im[i] = 0;
    }
    const rms = Math.sqrt(sq / WIN); if (rms < 1e-4) continue;      // skip silence
    fft(re, im);
    let num = 0, den = 0;
    for (let k = 1; k < WIN / 2; k++) { const mag = Math.hypot(re[k], im[k]); num += k * sr / WIN * mag; den += mag; }
    if (den > 0) { centroidWeighted += (num / den) * rms; weight += rms; }
    rmsTotal += rms; used++;
  }
  if (!used || !weight) return { rmsDb: -60, centroid: 0, energy: 0, bright: 0, comboId: 'lavender', words: 'very quiet' };
  const rmsDb = 20 * Math.log10(rmsTotal / used), centroid = centroidWeighted / weight;
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const energy = clamp01((rmsDb + 26) / 14);          // -26 dBFS RMS -> 0, -12 dBFS -> 1
  const bright = clamp01((centroid - 1200) / 2300);   // 1200 Hz -> 0, 3500 Hz -> 1
  let comboId;
  if (energy >= 0.55) comboId = bright >= 0.5 ? 'citrus' : 'neon';
  else if (energy < 0.35) comboId = bright >= 0.45 ? 'mint' : 'dawn';
  else comboId = bright >= 0.5 ? 'sand' : 'lavender';
  const words = (energy >= 0.55 ? 'energetic, ' : energy < 0.35 ? 'calm, ' : '') + (bright >= 0.5 ? 'bright' : 'dark');
  return { rmsDb, centroid, energy, bright, comboId, words };
}

/* ---------- Song tags (ID3v2.3/2.4 and ID3v1) ---------- */
function readTags(arrayBuffer) {
  const b = new Uint8Array(arrayBuffer), tags = {};
  const syncsafe = o => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];
  const u32 = o => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
  // text in latin1 tags is often Korean EUC-KR; prefer that when it decodes cleanly into Hangul
  const latinOrKorean = bytes => {
    if (bytes.some(x => x >= 0x80)) {
      try { const k = new TextDecoder('euc-kr', { fatal: true }).decode(bytes); if (/[가-힣]/.test(k)) return k; } catch (e) {}
    }
    return new TextDecoder('latin1').decode(bytes);
  };
  const text = (bytes, enc) => {
    let s;
    if (enc === 1) s = new TextDecoder('utf-16').decode(bytes);
    else if (enc === 2) s = new TextDecoder('utf-16be').decode(bytes);
    else if (enc === 3) s = new TextDecoder('utf-8').decode(bytes);
    else s = latinOrKorean(bytes);
    return s.replace(/\u0000/g, ' ').replace(/\s+/g, ' ').trim();
  };
  if (b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 && (b[3] === 3 || b[3] === 4)) {   // "ID3"
    const ver = b[3], end = Math.min(b.length, 10 + syncsafe(6));
    let p = 10;
    if (b[5] & 0x40) p += ver === 4 ? syncsafe(10) : u32(10) + 4;      // skip the extended header
    while (p + 10 <= end) {
      const id = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const size = ver === 4 ? syncsafe(p + 4) : u32(p + 4), body = b.subarray(p + 10, p + 10 + size);
      p += 10 + size;
      if (!size) continue;
      if(id==='APIC' && !tags.art && size<=5*1024*1024){
        const endMime=body.indexOf(0,1);
        if(endMime>1 && endMime<40){
          const mime=String.fromCharCode(...body.subarray(1,endMime)).toLowerCase();
          const wide=body[0]===1||body[0]===2, stride=wide?2:1;
          let pos=endMime+2;
          while(pos<body.length && (body[pos]!==0 || (wide && body[pos+1]!==0)))pos+=stride;
          pos+=stride;
          if(pos<body.length && ['image/png','image/jpeg','image/webp'].includes(mime))tags.art=new Blob([body.subarray(pos)],{type:mime});
        }
      }
      if (id === 'TIT2') tags.title = text(body.subarray(1), body[0]);
      else if (id === 'TPE1') tags.artist = text(body.subarray(1), body[0]);
      else if (id === 'TALB') tags.album = text(body.subarray(1), body[0]);
      else if (id === 'TDRC' || id === 'TYER') tags.year = text(body.subarray(1), body[0]).slice(0, 4);
    }
  }
  if (!tags.title && b.length > 128) {                                       // ID3v1 at the end of the file
    const o = b.length - 128;
    if (b[o] === 0x54 && b[o + 1] === 0x41 && b[o + 2] === 0x47) {           // "TAG"
      const field = (a, len) => latinOrKorean(b.subarray(o + a, o + a + len)).replace(/\u0000/g, '').trim();
      tags.title = field(3, 30) || undefined; tags.artist = tags.artist || field(33, 30) || undefined;
      tags.album = tags.album || field(63, 30) || undefined; tags.year = tags.year || field(93, 4) || undefined;
    }
  }
  return tags;
}
// "Artist - Title.mp3" -> { artist, title }; otherwise the whole name is the title
function metaFromFilename(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const m = base.match(/^(.+?)\s+[-–]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: base };
}

// print grain, as measured in the reference: fine grey noise (brightness std ~2.7 on the pale panel, ~3.3 on the
// green body) that is not fixed but changes every 2-3 video frames, cycling through a few patterns (~12 per second)
const GRAIN_FRAMES = 4, GRAIN_FPS = 12, GRAIN_WHITE = 0.025, GRAIN_BLACK = 0.017;
function buildGrain() {
  grainPatterns = [];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd());
  for (let f = 0; f < GRAIN_FRAMES; f++) {
    const n = 192, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
    for (let i = 0; i < n * n; i++) {
      const v = gauss(), o = i * 4;           // per pixel: lighten or darken by a small random amount
      if (v > 0) { d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.min(255, v * GRAIN_WHITE * 255); }
      else { d[o] = d[o + 1] = d[o + 2] = 0; d[o + 3] = Math.min(255, -v * GRAIN_BLACK * 255); }
    }
    g.putImageData(img, 0, 0);
    grainPatterns.push(ctx.createPattern(c, 'repeat'));
  }
}

// small white specks on the green body (reference: about one per 18,000 px of body, 2-3 px across, static)
function buildSparkles() {
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  sparkles = [];
  const count = Math.round(W * H / 36000);   // about half the screen is body
  for (let i = 0; i < count; i++) sparkles.push({ x: rnd() * W, y: rnd() * H, r: 0.9 + rnd() * 0.8 });
}

function soundFollowing(){return !!(syncEnabled&&AU.analysis&&AU.enabled&&needleOn&&(zone==='music'||zone==='runout')&&!sk.onGreen);}
let jointSpeeds={};
function updateSoundPose(dt){
  if(!soundFollowing()||sk.air){renderedSoundPose=null;poseSourceTime=null;return;}
  const target=soundPoseAt(AU.analysis,soundTime,{reduced:reducedMotion,lyric:lyricAt(lyricLines,soundTime)});
  if(galaxyScene() && !lyricAt(lyricLines,soundTime))applyBallet(target,AU.analysis.ballet,soundTime,reducedMotion);
  if(!renderedSoundPose||poseSourceTime===null||Math.abs(soundTime-poseSourceTime)>.20){renderedSoundPose=target;jointSpeeds={};}
  else if(galaxyScene())renderedSoundPose=carryBallet(renderedSoundPose,target,jointSpeeds,dt);
  else {
    const from=renderedSoundPose,k=1-Math.exp(-dt/.045),blend=(a,b)=>a+(b-a)*k;
    // Unwrap the final turn so a landing never spins the body backward.
    target.yaw-=TAU*Math.round((target.yaw-from.yaw)/TAU);
    for(const key of ['lean','hip','neck','head','hipLat','torsoLat','yaw','headYaw','kneesForward','rise'])target[key]=blend(from[key]||0,target[key]||0);
    for(const part of ['feet','hands','elbows'])target[part]=target[part].map((p,i)=>Object.fromEntries(Object.entries(p).map(([key,v])=>[key,blend(from[part]?.[i]?.[key]||0,v)])));
    target.contact=target.feet.map(f=>f.lift+target.rise<.018);renderedSoundPose=target;
  }poseSourceTime=soundTime;
}
function audiblePosition(){
  if(!AU.src||scratching)return pos;
  const now=AU.ctx.currentTime,stamp=AU.ctx.getOutputTimestamp?.();let lag=AU.ctx.outputLatency||0;
  if(stamp?.contextTime>0&&stamp.performanceTime>0)lag=Math.max(0,Math.min(.3,now-(stamp.contextTime+(performance.now()-stamp.performanceTime)/1000)));
  return Math.max(0,Math.min(songDuration(),AU.srcPos+(now-AU.audioLast-lag)*grooveRate+syncOffset));
}
async function loadFeaturedCues(id,index){
  if(index!==2)return;
  try{const r=await fetch('./featured-cues.json');if(!r.ok)return;const v=await r.json();if(!owner.current(id)||trackIndex!==2)return;lyricLines=v.cues||[];lyricSource=v.source||'local';}catch{}
}
/* ---------- Audio: forward and reversed song buffers, groove-speed playback, skip grains, surface noise ---------- */
const AU={ctx:null,master:null,musicGate:null,noiseGain:null,buffer:null,revBuffer:null,src:null,srcGain:null,srcPos:0,srcDir:1,clickBuf:null,thumpBuf:null,lastGrain:0,enabled:false,muted:false,loadError:false,loading:false,notice:null,analysis:null,audioLast:0};
const reducedMedia=matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion=reducedMedia.matches,syncEnabled=true,transportPaused=false;
let soundTime=0,elementState=elementsAt(null,0),lyricLines=[],lyricSource='none',renderedSoundPose=null,poseSourceTime=null,lastContact=[true,true],syncOffset=0;
let beatState=rhythmAt(null,0),lastBeat=-1,beatEvents=0,beatDots=0,lastPhrase=-1,lastMoveBeat=-1;
const owner=new LatestRequest();let loadQueue=Promise.resolve(),activeWorker=null,workerCancel=null,pendingTrack=null,loadFailure=null;
const trackBytes=[],trackProgress=[0,0,0],trackDownloading=[false,false,false];let trackDecoding=false,trackLoad=0;
const storedBytes=()=>pcmBytes(AU.buffer)+pcmBytes(AU.revBuffer);
function makeReversed(buf){
  assertPCMAllocation(buf,storedBytes());
  const out=AU.ctx.createBuffer(buf.numberOfChannels,buf.length,buf.sampleRate);
  for(let c=0;c<buf.numberOfChannels;c++){const a=buf.getChannelData(c),b=out.getChannelData(c);for(let i=0;i<a.length;i++)b[a.length-1-i]=a[i];}
  return out;
}
function probeDuration(file){return new Promise(resolve=>{
  const audio=new Audio(),url=URL.createObjectURL(file);let done=false,timer;
  const finish=value=>{if(done)return;done=true;clearTimeout(timer);audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url);resolve(value);};
  audio.onloadedmetadata=()=>finish(Number.isFinite(audio.duration)?audio.duration:null);audio.onerror=()=>finish(null);timer=setTimeout(()=>finish(null),6000);audio.preload='metadata';audio.src=url;
});}
const decode=(c,ab)=>new Promise((res,rej)=>{const p=c.decodeAudioData(ab,res,rej);if(p?.then)p.then(res,rej);});
async function decodeWithPlan(ab,plan){
  const OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!OAC)throw Error('当前浏览器不支持安全音频解码，请使用新版 Chrome 或 Safari');
  const context=new OAC(1,1,plan.rate);return decode(context,ab.slice(0));
}
function notify(text,seconds=6){AU.notice={text,until:clock+seconds};toastEl.textContent=text;toastEl.hidden=false;placeHud();}
async function fetchTrack(i){
  if(trackBytes[i])return trackBytes[i];trackDownloading[i]=true;trackProgress[i]=0;
  const pending=(async()=>{const r=await fetch(TRACKS[i].file);if(!r.ok){const detail=await r.json().catch(()=>null);throw Error(detail?.error||'歌曲暂不可用，请重试或导入音频');}const bytes=await r.arrayBuffer();trackProgress[i]=1;return bytes;})();
  trackBytes[i]=pending;
  try{return await pending;}catch(e){trackBytes[i]=null;throw e;}finally{trackDownloading[i]=false;}
}
function analyzeBuffer(buf,id){return new Promise((resolve,reject)=>{
  const sr=Math.min(ANALYSIS_RATE,buf.sampleRate),n=Math.ceil(buf.duration*sr),mono=new Float32Array(n),channels=buf.numberOfChannels;
  for(let c=0;c<channels;c++){const data=buf.getChannelData(c);for(let i=0;i<n;i++){const start=Math.floor(i*buf.sampleRate/sr),end=Math.min(data.length,Math.max(start+1,Math.floor((i+1)*buf.sampleRate/sr)));let sum=0;for(let j=start;j<end;j++)sum+=data[j];mono[i]+=sum/Math.max(1,end-start)/channels;}}
  const worker=new Worker(new URL('./rhythm-worker.js',import.meta.url),{type:'module'});activeWorker=worker;
  const cleanup=()=>{worker.terminate();if(activeWorker===worker){activeWorker=null;workerCancel=null;}};
  workerCancel=()=>{cleanup();reject(new DOMException('Replaced','AbortError'));};
  worker.onmessage=({data})=>{cleanup();data.error?reject(Error(data.error)):resolve(data.analysis);};worker.onerror=e=>{cleanup();reject(Error(e.message||'节奏分析失败'));};
  worker.postMessage({id,samples:mono.buffer,sampleRate:sr},[mono.buffer]);
});}
function beginSongLoad(kind,index,file){
  const id=owner.begin();trackLoad=id;if(workerCancel)workerCancel();
  pendingTrack={kind,index,name:kind==='file'?file.name:TRACKS[index].title};loadFailure=null;AU.loading=true;AU.notice=null;toastEl.hidden=true;syncSideStrip();
  loadQueue=loadQueue.catch(()=>{}).then(async()=>{
    if(!owner.current(id))return;
    try{
      await enableAudio(false);if(!owner.current(id))return;
      let bytes,seconds,tags={},meta;
      if(kind==='file'){
        if(file.size>MAX_FILE_BYTES)throw Error('请选择小于 40 MB 的音频文件');
        seconds=await probeDuration(file);if(!seconds)throw Error('无法读取音频时长，请换一个 MP3、M4A 或 WAV 文件');
        memoryPlan(seconds,storedBytes());if(!owner.current(id))return;
        bytes=await file.arrayBuffer();tags=readTags(bytes);const name=metaFromFilename(file.name);
        meta={title:tags.title||name.title,artist:tags.artist||name.artist,sub:[tags.album,tags.year].filter(Boolean).join(', '),roller:false};
      }else{
        seconds=TRACKS[index].seconds;bytes=await fetchTrack(index);meta={title:TRACKS[index].title,artist:TRACKS[index].artist||'Groove Studio',sub:TRACKS[index].version,roller:false};
      }
      if(!owner.current(id))return;
      trackDecoding=true;syncSideStrip();const plan=memoryPlan(seconds,storedBytes());const buf=await decodeWithPlan(bytes,plan);
      if(!owner.current(id))return;
      assertPCMAllocation(buf,storedBytes(),Math.ceil(buf.duration*Math.min(ANALYSIS_RATE,buf.sampleRate))*4);
      let analysis;
      if(kind==='track'&&TRACKS[index].analysisFile){try{
        const r=await fetch('./'+TRACKS[index].analysisFile);if(r.ok){const v=await r.json(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
          if(v.master_sha256===hash&&Math.abs(v.duration-buf.duration)<.08){analysis=v.analysis;analysis.prepared=true;}}
      }catch{ /* Local PCM analysis remains available if preparation cannot load. */ }}
      if(!owner.current(id))return;
      if(!analysis)analysis=await analyzeBuffer(buf,id);if(!owner.current(id))return;
      if(kind==='track'&&index===2){try{
        const r=await fetch('./featured-analysis.json');if(r.ok){const v=await r.json(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
          if(v.master_sha256===hash&&Math.abs(v.duration-buf.duration)<.03){analysis.elements=v.elements;analysis.mood=v.mood;analysis.separation=v.separation;}}
      }catch{ /* Generic PCM analysis remains usable if optional preparation is missing. */ }}
      if(!owner.current(id))return;
      const rev=makeReversed(buf);if(!owner.current(id))return;
      const hadBuffer=!!AU.buffer;stopSource(0.015);AU.buffer=buf;AU.revBuffer=rev;AU.analysis=analysis;lyricLines=[];lyricSource='none';renderedSoundPose=null;poseSourceTime=null;lastContact=[true,true];loadFeaturedCues(id,index);AU.loadError=false;
      if(localArtUrl)URL.revokeObjectURL(localArtUrl);
      localArtUrl=tags.art?URL.createObjectURL(tags.art):null;
      trackIndex=kind==='file'?-1:index;
      if(galaxyScene()){analysis.ballet=planBallet(analysis);ringPhase=skyTravel=mistTravel=orbitAngle=0;orbitSpeed=.13;}
      ripples.length=0;bursts.length=0;resetImpactStars();
      songMeta=meta;moodInfo=analyzeMood(buf);beatEvents=0;beatDots=0;lastBeat=-1;lastPhrase=-1;
      if(kind==='file')applyTheme(COMBOS.find(c=>c.id===moodInfo.comboId)||COMBOS[0]);else applyTheme(galaxyScene()?galaxyTheme:COMBOS[index===0?0:1]);
      creditEl.textContent=kind==='file'?'你的音乐只在这台设备播放与分析':index===DEFAULT_TRACK?'Goodbye to Your Light · Kieran · 作词 / 作曲：Kieran':index===2?'《蛹》 · 原创歌手 rain · 专辑《蛹·夏》':'演示音乐为程序生成，可随时换成你的歌曲';
      if(kind==='file'||!hadBuffer){resetToLeadIn();const r=G.start-0.0003;sk.x=r*Math.cos(START_ANGLE);sk.y=r*Math.sin(START_ANGLE);grooveR=r;pos=0;}
      prevLocalAng=null;trails.forEach(t=>t.length=0);dots.length=0;trailBreak=true;renderWaveform();
      if(plan.rate<24000)notify('为这首长音频降低了解码采样率，减少内存占用');
    }catch(e){if(owner.current(id)){loadFailure={kind,index,file,name:pendingTrack?.name};AU.loadError=!AU.buffer;notify(e.message==='Failed to fetch'?'歌曲加载失败，点击“重试加载”再试一次':e.message);}}
    finally{if(owner.current(id)){AU.loading=false;pendingTrack=null;trackDecoding=false;syncSideStrip();syncButtons();}}
  });return loadQueue;
}
function makeBuffers(c) {
  const sr = c.sampleRate;
  const n = Math.floor(sr * 3), nb = c.createBuffer(1, n, sr), d = nb.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.08; d[i] = lp * 0.22; }
  for (let k = 0; k < 42; k++) {
    const p0 = Math.floor(Math.random() * (n - sr * 0.01)), amp = (0.15 + Math.random() * 0.6) * (Math.random() < 0.5 ? -1 : 1);
    const len = Math.floor(sr * (0.001 + Math.random() * 0.003));
    for (let j = 0; j < len; j++) d[p0 + j] += amp * Math.exp(-j / (sr * 0.0005)) * (Math.random() * 2 - 1);
  }
  const cl = Math.floor(sr * 0.04), cb = c.createBuffer(1, cl, sr), cd = cb.getChannelData(0);
  for (let i = 0; i < cl; i++) { const t = i / sr; cd[i] = (Math.random() * 2 - 1) * Math.exp(-t / 0.0025) * 0.9 + Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-t / 0.005) * 0.25; }
  const tl = Math.floor(sr * 0.3), tb = c.createBuffer(1, tl, sr), td = tb.getChannelData(0);
  for (let i = 0; i < tl; i++) { const t = i / sr; td[i] = Math.sin(2 * Math.PI * 52 * t) * Math.exp(-t / 0.07) * 0.9 + (Math.random() * 2 - 1) * Math.exp(-t / 0.012) * 0.35; }
  AU.clickBuf = cb; AU.thumpBuf = tb;
  return nb;
}

let enabling=null;
async function enableAudio(loadInitial=true){
  if(!AU.ctx){
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC){notify('当前浏览器不支持音频播放');throw Error('浏览器不支持音频');}
    const c=new AC();AU.ctx=c;AU.master=c.createGain();AU.master.gain.value=0.9;AU.master.connect(c.destination);
    AU.musicGate=c.createGain();AU.musicGate.gain.value=0;AU.musicGate.connect(AU.master);AU.noiseGain=c.createGain();AU.noiseGain.gain.value=0;AU.noiseGain.connect(AU.master);
    const noise=c.createBufferSource();noise.buffer=makeBuffers(c);noise.loop=true;noise.connect(AU.noiseGain);noise.start();AU.enabled=true;
  }
  if(!transportPaused&&AU.ctx.state==='suspended')await AU.ctx.resume();
  if(loadInitial&&!AU.buffer&&!AU.loading)await selectTrack(trackIndex<0?0:trackIndex);
  syncButtons();
}

function oneShot(buf, vol) { if (!AU.ctx || !buf) return; const s = AU.ctx.createBufferSource(), g = AU.ctx.createGain(); s.buffer = buf; g.gain.value = vol; s.connect(g).connect(AU.master); s.start(); }
function stopSource(fade = 0.02) {
  if (!AU.src) return;
  const now = AU.ctx.currentTime, s = AU.src, g = AU.srcGain;
  g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.linearRampToValueAtTime(0, now + fade);
  try { s.stop(now + fade + 0.01); } catch (e) {}
  AU.src = null; AU.srcGain = null;
}
// dir 1 plays the song forward from 'offset'; dir -1 plays the reversed copy, i.e. backwards from 'offset'
function startSource(offset, dir, speed) {
  const buf = dir > 0 ? AU.buffer : AU.revBuffer; if (!buf) return;
  const c = AU.ctx, now = c.currentTime; stopSource(0.012);
  const s = c.createBufferSource(), g = c.createGain(), d = buf.duration;
  s.buffer = buf; s.playbackRate.value = Math.max(0.0001, speed);
  g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + 0.01);
  s.connect(g).connect(AU.musicGate);
  s.start(now, safeOffset(dir > 0 ? offset : d - offset, d));
  s.onended = () => { if (AU.src === s) { AU.src = null; AU.srcGain = null; } };
  AU.src = s; AU.srcGain = g; AU.srcPos = offset; AU.srcDir = dir; AU.audioLast = now;
}
function playGrain(offset, speed, dir) {
  const buf = dir > 0 ? AU.buffer : AU.revBuffer; if (!buf) return;
  const c = AU.ctx, now = c.currentTime, s = c.createBufferSource(), g = c.createGain(), d = buf.duration;
  s.buffer = buf; s.playbackRate.value = speed;
  g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.85, now + 0.006); g.gain.linearRampToValueAtTime(0, now + 0.075);
  s.connect(g).connect(AU.master); s.start(now, safeOffset(dir > 0 ? offset : d - offset, d, 0.1), Math.min(0.09, d));
}
function audioFrame(dt) {
  if (!AU.enabled || !AU.ctx) return;
  const c = AU.ctx, now = c.currentTime, rate = grooveRate, speed = Math.abs(rate);
  AU.master.gain.setTargetAtTime(AU.muted ? 0 : 0.9, now, 0.02);
  if (AU.src) AU.srcPos += rate * Math.max(0, now - AU.audioLast); AU.audioLast = now;
  // keep the current direction while the speed hovers near zero, so tiny jitters don't flip sources back and forth
  const dir = rate > 0.05 ? 1 : rate < -0.05 ? -1 : AU.srcDir;
  const musicOn = needleOn && zone === 'music' && AU.buffer && !scratching;
  AU.musicGate.gain.setTargetAtTime(musicOn ? Math.min(1, speed / 0.12) : 0, now, 0.008);
  if (musicOn) {
    const atEdge = dir > 0 ? pos > AU.buffer.duration - 0.06 : pos < 0.06;
    if ((!AU.src || AU.srcDir !== dir || Math.abs(pos - AU.srcPos) > 0.18) && !atEdge) startSource(pos, dir, speed);
    else if (AU.src) AU.src.playbackRate.setTargetAtTime(Math.max(0.0001, speed), now, 0.01);
  } else if (AU.src) stopSource(0.02);
  // dragged across grooves: short real snippets from each position passed, backwards when dragged back
  if (scratching && needleOn && zone === 'music' && AU.buffer && now - AU.lastGrain > 0.045) {
    playGrain(pos, Math.min(2.2, Math.max(0.5, 0.6 + skipVel * 0.12)), skipDir); AU.lastGrain = now;
  }
  let nz = 0;
  if (needleOn) nz = (zone === 'music' ? (scratching ? 0.5 : 0.14) : 0.6) * Math.min(1, speed);
  AU.noiseGain.gain.setTargetAtTime(nz * 0.5, now, 0.02);
}

/* ---------- Actions ---------- */
function jump() { if (sk.air) return; resetImpactStars(); sk.air = true; sk.airT = 0; if (AU.enabled && needleOn) oneShot(AU.clickBuf, 0.35); }
function setRadius(r) { const cur = Math.hypot(sk.x, sk.y) || 1e-6; sk.x *= r / cur; sk.y *= r / cur; }
// a new song starts at the lead-in groove, at the visible start spot (the old angle could be off-screen at the bottom)
function resetToLeadIn() {
  if (AU.ctx) stopSource(0.02);
  pos = 0; target = null;
  sk.x = G.leadOuter * Math.cos(START_ANGLE); sk.y = G.leadOuter * Math.sin(START_ANGLE);
  grooveR = G.leadOuter; prevLocalAng = null; trailBreak = true;
}
// play side i of the record (0 = A, 1 = B). The skater stays where it is: the needle simply reads the same spot of the
// other side (the song position follows the groove radius). Coming back from an uploaded song restores the original
// colours and the ROLLER label.
function selectTrack(i){if(!TRACKS[i])return Promise.resolve();return beginSongLoad('track',i,null);}
let localArtUrl=null;
function syncSongCard(index, pendingFile) {
  const track=TRACKS[index], card=document.querySelector('.default-selection');
  const title=track?.title || (pendingFile?metaFromFilename(pendingFile).title:songMeta.title);
  const artist=track?.artist || (track?'Groove Studio':pendingFile?'':songMeta.artist);
  const album=track?.album || (!track && !pendingFile?songMeta.sub:'');
  card.querySelector('.artist-head strong').textContent=title;
  card.querySelector('.artist-head p').textContent=artist || '本地音乐';
  const frame=card.querySelector('.artist-avatar'), image=frame.querySelector('img');
  const src=track?.cover || (!track&&!pendingFile?localArtUrl:null);
  frame.dataset.side=track?.side||'local';
  image.hidden=!src;
  if(src){if(image.getAttribute('src')!==src)image.src=src;}
  else image.removeAttribute('src');
  image.alt=track?.scene==='galaxy'?'Kieran 的头像':(album||title)+' 封面';
  const credits=card.querySelector('.song-credit');
  const rows=track?.scene==='galaxy'?[['作曲','Kieran'],['作词','Kieran']]:album?[['所属专辑',album]]:[];
  credits.replaceChildren(...rows.map(([label,value])=>{
    const span=document.createElement('span'),bold=document.createElement('b');
    bold.textContent=value;span.append(label+' ',bold);return span;
  }));
  credits.hidden=!rows.length;
  card.querySelector('#btnFeatured').disabled=AU.loading;
}
function syncSideStrip(){
  const t=TRACKS[trackIndex];sideKicker.textContent=t?'唱片 '+t.side:'你的音乐';sideTitle.textContent=t?t.title:songMeta.title;
  const selected=pendingTrack?(pendingTrack.kind==='file'?-1:pendingTrack.index):trackIndex;
  document.querySelector('#trackPicker').value=String(selected);
  syncSongCard(selected,pendingTrack?.kind==='file'?pendingTrack.name:null);
  sideSub.textContent=AU.loading?'正在准备 '+(pendingTrack?.name||'音乐')+'…':loadFailure?'加载失败 · 可重试':t?t.version+' / '+fmt(t.seconds):'本地文件 · 点击回到 A 面';
  sideStrip.classList.toggle('loading',AU.loading);sideStrip.setAttribute('aria-busy',String(AU.loading));sideBarFill.style.width=trackDecoding?'80%':'35%';
  sideStrip.setAttribute('aria-label',loadFailure?'重试加载':'当前 '+(t?'唱片'+t.side:'本地歌曲')+'，点击切换唱片');
  const retry=document.querySelector('#btnRetry');if(retry)retry.hidden=!loadFailure;
  placeSideStrip();
}
function togglePower() { enableAudio(); rpmTarget = rpmTarget > 0 ? 0 : selectedRpm; syncButtons(); }
function toggleSpeed() { selectedRpm = selectedRpm === RPM33 ? 45 : RPM33; if (rpmTarget > 0) rpmTarget = selectedRpm; syncButtons(); }

/* ---------- Simulation ---------- */
function update(dt) {
  clock += dt;
  if (rpmNow < rpmTarget) rpmNow = Math.min(rpmTarget, rpmNow + dt * 45);
  else if (rpmNow > rpmTarget) rpmNow = Math.max(rpmTarget, rpmNow - dt * 22);
  const omega = rpmNow / 60 * Math.PI * 2;
  angle -= omega * dt;                                  // counter-clockwise on screen, as in the reference

  if (keys.size) {
    let kx = 0, ky = 0;
    if (keys.has('ArrowLeft')) kx -= 1; if (keys.has('ArrowRight')) kx += 1;
    if (keys.has('ArrowUp')) ky -= 1; if (keys.has('ArrowDown')) ky += 1;
    const [sx, sy] = toScreen(sk.x, sk.y), sp = Rpx * 2.7 * dt;
    const [tx, ty] = toPlane(sx + kx * sp, sy + ky * sp); target = { x: tx, y: ty };
  }
  if (sk.air) {
    sk.airT += dt; const T = 0.52, u = Math.min(1, sk.airT / T);   // measured: about half a second in the air
    sk.z = 4 * u * (1 - u) * skH * 0.36;              // measured: head rises ~0.36 of body height
    if (u >= 1) {
      sk.air = false; sk.z = 0;
      const lz = zoneOf(Math.hypot(sk.x, sk.y));
      if (lz !== 'off') {
        markStarLanding(sk.x, sk.y);
        landT = clock; trailBreak = true; extraBreak.fill(true);
        bursts.push({ t: clock, x: sk.x, y: sk.y, hx: sk.hx, hy: sk.hy });
        if (lz !== 'label') {
          if (!galaxyScene()) shootStrands();
          if (AU.enabled) oneShot(AU.thumpBuf, 0.7);
        }
        try { if (COARSE && navigator.vibrate) navigator.vibrate(18); } catch (e) {}   // haptic tap on landing (Android)
      }
    }
  }
  while (ripples.length && clock - ripples[0].t > 0.5) ripples.shift();
  while (impactStars.length && clock-impactStars[0].t >= starLifetime) impactStars.shift();
  while (bursts.length && clock - bursts[0].t > 0.2) bursts.shift();

  const prevPos = pos, steering = !!target;
  if (steering) {
    const tr = Math.hypot(target.x, target.y); if (tr > 1.32) { target.x *= 1.32 / tr; target.y *= 1.32 / tr; }
    const k = 1 - Math.exp(-dt * 11);
    let nx, ny;
    // follow in polar terms (radius and angle separately) so circling stays on the circle instead of cutting
    // inside it, which would read as jumping grooves; big angle changes (across the center) go straight
    const skR = Math.hypot(sk.x, sk.y), skA = Math.atan2(sk.y, sk.x), tgR = Math.hypot(target.x, target.y), tgA = Math.atan2(target.y, target.x);
    const dA = ((tgA - skA + Math.PI) % TAU + TAU) % TAU - Math.PI;
    if (skR > 0.2 && tgR > 0.2 && Math.abs(dA) < Math.PI / 2) {
      const nr = skR + (tgR - skR) * k, na = skA + dA * k;
      nx = nr * Math.cos(na); ny = nr * Math.sin(na);
    } else { nx = sk.x + (target.x - sk.x) * k; ny = sk.y + (target.y - sk.y) * k; }
    const mx = nx - sk.x, my = ny - sk.y, dist = Math.hypot(mx, my), maxStep = 6.5 * dt;   // fast enough to outrun the spin for backwards scratches
    if (dist > maxStep) { nx = sk.x + mx / dist * maxStep; ny = sk.y + my / dist * maxStep; }
    sk.moveVX = (nx - sk.x) / dt; sk.moveVY = (ny - sk.y) / dt; sk.x = nx; sk.y = ny;
    if (!pointer && !keys.size && Math.hypot(target.x - sk.x, target.y - sk.y) < 0.003) target = null;
  } else { sk.moveVX *= 0.8; sk.moveVY *= 0.8; }

  // groove speed under the needle: the record's spin minus the skater's own motion along the groove.
  // Standing still gives 1 (normal play); skating with the spin slows it; outrunning the spin plays it backwards.
  const localAng = Math.atan2(sk.y, sk.x) - angle;
  if (prevLocalAng === null) prevLocalAng = localAng;
  let dAng = localAng - prevLocalAng; dAng = ((dAng + Math.PI) % TAU + TAU) % TAU - Math.PI; prevLocalAng = localAng;
  const rawRate = Math.max(-4, Math.min(4, dAng / dt / OMEGA33));
  grooveRate += (rawRate - grooveRate) * (1 - Math.exp(-dt * 40));

  let r = Math.hypot(sk.x, sk.y);
  // the needle stays in its groove through small sideways wobble while dragging; in the air it follows freely
  if (grooveR === null || sk.air) grooveR = r;
  else if (steering) {
    if (r - grooveR > GROOVE_LOCK) grooveR = r - GROOVE_LOCK;
    else if (grooveR - r > GROOVE_LOCK) grooveR = r + GROOVE_LOCK;
  } else if (Math.abs(grooveR - r) > 1e-4) {          // after letting go, the skater settles onto the needle's groove
    r += (grooveR - r) * (1 - Math.exp(-dt * 12)); setRadius(r);
  }
  zone = zoneOf(grooveR);
  needleOn = !sk.air && Math.abs(grooveRate) > 0.04 && (zone === 'leadin' || zone === 'music' || zone === 'runout');

  // the spiral groove carries the needle: playing forward pulls it inward, playing backwards lets it out
  if (needleOn && AU.enabled) {
    let dr = 0;
    if (zone === 'leadin') dr = -LEAD_SPEED * grooveRate * dt;
    else if (zone === 'music') dr = -grooveRate * dt * (G.start - G.end) / songDuration();
    else if (zone === 'runout' && grooveR > G.lock) dr = -LEAD_SPEED * 1.6 * Math.max(0, grooveRate) * dt;
    if (dr) {
      grooveR = Math.max(0.001, grooveR + dr);
      setRadius(Math.max(0.001, r + dr));
      if (target) { const tr2 = Math.hypot(target.x, target.y) || 1e-6, nr = Math.max(0.001, tr2 + dr); target.x *= nr / tr2; target.y *= nr / tr2; }
      r = Math.hypot(sk.x, sk.y); zone = zoneOf(grooveR);
    }
  }
  // the song position is read straight off the needle's groove radius
  r = grooveR;
  if (zone === 'music') pos = posFromR(r);
  else if (zone === 'leadin') pos = 0;
  else if (zone === 'off' && steering && r > G.start) pos = 0;
  else if (zone === 'runout' || zone === 'label') pos = songDuration();

  // skipping across grooves = song position moving faster than the groove speed explains
  const unexplained = steering && zone === 'music' ? ((pos - prevPos) - grooveRate * dt) / dt : 0;
  if (Math.abs(unexplained) > 0.5) skipDir = unexplained > 0 ? 1 : -1;
  skipVel += (Math.abs(unexplained) - skipVel) * (1 - Math.exp(-dt * 18));
  if (!scratching && steering && skipVel > 2.6) scratching = true;
  if (scratching) { scratchCalm = skipVel < 1.2 ? scratchCalm + dt : 0; if (scratchCalm > 0.12 || !steering) { scratching = false; scratchCalm = 0; } }

  const rev = Math.floor(-angle / (Math.PI * 2));
  if (rev !== lastRev) { lastRev = rev; if (AU.enabled && needleOn && zone === 'runout') oneShot(AU.clickBuf, 0.8); }

  // heading: always against the record's spin, whatever the player is doing. Measured in every frame of the
  // reference: the skater faces the way the surface comes from (lower left there) and skates on the spot, which is
  // the only way to stay put on a spinning record; the trail runs out behind. Around the spindle the last heading is kept.
  // Three grounds (user request): the grooves (skating), the centre label (turns with the record: when the skater is not
  // walking it is carried around, heading and all) and off the record (still ground). Both non-groove grounds are walked on.
  if (Math.hypot(sk.x, sk.y) < G.label && !steering && !sk.air) {
    const turn = -omega * dt, ct = Math.cos(turn), st = Math.sin(turn);   // the same rotation the record makes this frame
    const x = sk.x * ct - sk.y * st; sk.y = sk.x * st + sk.y * ct; sk.x = x;
    const hx0 = sk.hx * ct - sk.hy * st; sk.hy = sk.hx * st + sk.hy * ct; sk.hx = hx0;
  }
  // 已离开唱片 there is no moving surface: the skater walks, facing the way it goes (user request).
  const moveSp = Math.hypot(sk.moveVX, sk.moveVY), skR = Math.hypot(sk.x, sk.y);
  // walking ground: off the record, and on the centre label (no grooves there to skate on, user request)
  const walkGround = skR > G.disc + 0.01 || skR < G.label;
  sk.onGreen = walkGround;                      // the body and the label are both green
  let hx, hy;
  if (walkGround) { if (moveSp > 0.15) { hx = sk.moveVX / moveSp; hy = sk.moveVY / moveSp; } }   // standing still keeps its heading
  else if (skR > 0.04) { hx = -sk.y / skR; hy = sk.x / skR; }    // opposite to the surface motion at this spot
  if (hx !== undefined) {
    const kk = 1 - Math.exp(-dt * 12);
    sk.hx += (hx - sk.hx) * kk; sk.hy += (hy - sk.hy) * kk;
    const n = Math.hypot(sk.hx, sk.hy) || 1; sk.hx /= n; sk.hy /= n;
  }
  const onRecord = zone !== 'off';
  const walking = walkGround && !sk.air && moveSp > 0.15;
  const skating = !sk.air && !walkGround && (omega > 0.2 || moveSp > 0.35);
  // walking cadence follows the speed: about 1.6 steps a second at a stroll, up to 3.2 when hurried
  if (walking) sk.walkPhase += dt * Math.PI * Math.min(3.2, 1.6 + moveSp * 1.5);
  const previousSoundTime=poseSourceTime;
  soundTime=audiblePosition();beatState=rhythmAt(AU.analysis,soundTime);elementState=elementsAt(AU.analysis,soundTime);updateSoundPose(dt);
  if(galaxyScene()) {
    const active=soundFollowing() && Math.abs(grooveRate)>.015 && !transportPaused;
    const continuous = active && !sk.air && !scratching && grooveRate>0 &&
      previousSoundTime!==null && soundTime>=previousSoundTime-.015 && soundTime-previousSoundTime<=.20;
    if (!continuous || reducedMotion) airbornePose=false;
    else if (renderedSoundPose) {
      const pose=renderedSoundPose;
      if (pose.rise>.08 && pose.feet.every(foot=>foot.lift+pose.rise>.06)) airbornePose=true;
      if (airbornePose && pose.rise<.018 && pose.contact.some(Boolean)) {
        const foot=footPositions()[pose.contact.indexOf(true)];
        markStarLanding(foot[0],foot[1]);
        airbornePose=false;
      }
    }
    flight=sampleFlight(active?AU.analysis:null,soundTime,active?elementState:{stepIndex:-1,low:0});
    const smoothing=1-Math.exp(-dt/.22);
    orbitSpeed+=(flight.speed-orbitSpeed)*smoothing;
    orbitAngle-=omega*dt*orbitSpeed*(reducedMotion?.18:1);
    if(!reducedMotion){ringPhase+=dt*(rpmNow/RPM33)*(.105+.036*Math.min(1,orbitSpeed));skyTravel+=dt*orbitSpeed;mistTravel+=dt*flight.mist;}
  }
  updateMoves(dt, skating && onRecord && omega > 0.2, !skating && !walking && !sk.air, walking);
  const relaxed = move.type === 'coast';                 // relaxed riding: smaller, slower strides
  const striding = skating && (move.type === 'push' || relaxed);
  sk.amp += ((striding ? (relaxed ? 0.55 : 1) : 0) - sk.amp) * (1 - Math.exp(-dt * 8));
  if(soundFollowing())sk.phase=0;
  else sk.phase += dt * (skating ? (relaxed ? 4.4 : 6.6) : 0);   // about 0.95 s per left-right stride pair (1.4 s when relaxed)

  // trails, written into the record's own frame. Each point keeps the width it was laid down with.
  const heard = needleOn && AU.enabled && !transportPaused;
  const since = clock - landT;
  // measured: after a landing the two lines spread apart and thicken for ~2.1 s, then ease back over ~0.6 s
  const spread = since < 0 ? 0 : since < 2.1 ? 1 : Math.max(0, 1 - (since - 2.1) / 0.6);
  if (heard && !sk.air) {
    const ca = Math.cos(-surfaceAngle()), sa = Math.sin(-surfaceAngle());
    const toLocal = (fx, fy) => [fx * ca - fy * sa, fx * sa + fy * ca];
    const feet = footPositions(spread);
    for (let i = 0; i < 2; i++) {
      // a skate leaves a line only while it is on the ground (one-foot moves lift the free foot; taps and stomps touch down)
      const noFreeLine = i !== MOVE_SUPPORT && MOVE_DEFS[move.type].freeLine === false && trickWeight() > 0.5;   // stomps leave a dot only
      if (feet[i][3] > 0.02 || noFreeLine) { lineBreak[i] = true; continue; }
      const [lx, ly] = toLocal(feet[i][0], feet[i][1]);
      // i = 0 is the outer line (larger radius), which is the thicker one after a landing.
      // One-foot glides: a single line of ~5 px (0.0115 R) measured; the free foot's touches and the spin are thinner.
      let w = i === 0 ? 0.011 + 0.0075 * spread : 0.0078 + 0.0042 * spread;
      const tw = MOVE_DEFS[move.type].twoFoot ? 0 : trickWeight();
      if (tw > 0) {
        const single = i === MOVE_SUPPORT ? 0.0115 : (move.type === 'spin' ? 0.004 : 0.0085);
        w += (single - w) * tw;
      }
      if(syncEnabled&&AU.analysis)w *= 0.5+elementState.low*.35+elementState.lowHit*1.0+elementState.airHit*.18;
      trails[i].push({ x: lx, y: ly, t: clock, b: trailBreak || lineBreak[i], w });
      lineBreak[i] = false;
    }
    // stomps and foot plants leave a round dot on the trail that rides away with the record (measured ~8 px across)
    while (pendingDots.length) { const [fx, fy] = pendingDots.shift(), [lx, ly] = toLocal(fx, fy); dots.push({ x: lx, y: ly, t: clock, r: 0.0105 }); }
    trailBreak = false;
    // landing bundle: extra strokes in the first moments, starting a frame or two apart so their ends stagger
    const px = -sk.hy, py = sk.hx;          // points toward the record center
    if (!galaxyScene()) LANDING_STROKES.forEach((st, j) => {
      if (since >= st.start && since < st.end) {
        const lat = st.lat * SKATER_R, [lx, ly] = toLocal(sk.x + px * lat, sk.y + py * lat);
        const fade = st.start === 0 && st.end > 0.2 && since > 0.12 ? 1 - (since - 0.12) / (st.end - 0.12) : 1;
        trails[2 + j].push({ x: lx, y: ly, t: clock, b: extraBreak[j], w: st.w * Math.max(0.3, fade) });
        extraBreak[j] = false;
      } else extraBreak[j] = true;
    });
  } else { trailBreak = true; extraBreak.fill(true); pendingDots.length = 0; }
  if (!persistTrail) while (dots.length && clock - dots[0].t > TRAIL_LIFE) dots.shift();
  if(dots.length>3000)dots.splice(0,dots.length-3000);
  for (const tr of trails) {
    if (!persistTrail) { while (tr.length && clock - tr[0].t > (galaxyScene() ? .92 : TRAIL_LIFE)) tr.shift(); if (tr.length) tr[0].b = true; }
    else if (tr.length > 10000) { tr.splice(0, tr.length - 10000); tr[0].b = true; }
  }
}

/* landing: lay down strands as if they had been drawn over the last 'shoot' seconds, so they appear long at once.
   A point laid at an earlier time sits further along the direction the record moves. Hidden until SHOW_AFTER. */
function shootStrands() {
  const omega = rpmNow / 60 * Math.PI * 2 * (galaxyScene()?orbitSpeed*(reducedMotion?.18:1):1), dtk = 1 / 60, px = -sk.hy, py = sk.hx;
  const lay = (arr, wx, wy, seconds, w) => {
    const n = Math.max(2, Math.round(seconds / dtk));
    for (let k = n; k >= 0; k--) {
      const a = -(surfaceAngle() + omega * k * dtk), ca = Math.cos(a), sa = Math.sin(a);
      arr.push({ x: wx * ca - wy * sa, y: wx * sa + wy * ca, t: clock - k * dtk * 0.25, b: k === n, w, hide: clock + SHOW_AFTER });
    }
  };
  const feet = footPositions(1);
  MAIN_SHOOT.forEach((s, i) => lay(trails[i], feet[i][0], feet[i][1], s, i === 0 ? 0.0185 : 0.012));
  LANDING_STROKES.forEach((st, j) => {
    if (!st.shoot) return;
    const lat = st.lat * SKATER_R;
    lay(trails[2 + j], sk.x + px * lat, sk.y + py * lat, st.shoot, st.w);
    extraBreak[j] = false;
  });
  trailBreak = false;
  // groove arcs start at the leading end of the shot-out strands
  const a = -(surfaceAngle() + omega * MAIN_SHOOT[0]), ca = Math.cos(a), sa = Math.sin(a);
  // measured: 7-9 thin, broken arc pieces of random length, scattered mostly ahead of the strands' leading end
  let seed = (Math.random() * 2147483646 | 0) + 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pieces = [];
  for (let k = -4; k <= 4; k++) {
    if (rnd() < 0.15) continue;                       // a groove or two stays dark
    const count = rnd() < 0.35 ? 2 : 1;
    for (let j = 0; j < count; j++) pieces.push({ k: k + (rnd() - 0.5) * 0.35, u0: -0.9 + rnd() * 1.1, len: 0.5 + rnd() * 0.7 });
  }
  ripples.push({ x: sk.x * ca - sk.y * sa, y: sk.x * sa + sk.y * ca, t: clock, pieces });
}

/* foot ground positions in plane coords (R units): [x, y, stride sine, lift]. The pushing stride uses the measured
   trail spacing (lines nearly touching, about a line-width apart after a landing); one-foot moves use their pose. */
function footPositions(spread = 0) {
  if(soundFollowing()&&!sk.air){const p=currentPoseSpec(),u=skH/Rpx,yc=Math.cos(p.yaw),ys=Math.sin(p.yaw),fx=sk.hx*yc-sk.hy*ys,fy=sk.hx*ys+sk.hy*yc;return p.feet.map(f=>[sk.x+(fx*f.al-fy*f.lat)*u,sk.y+(fy*f.al+fx*f.lat)*u,0,f.lift+(p.rise||0)]); }
  const u = SKATER_R, px = -sk.hy, py = sk.hx, out = [];
  const tw = trickWeight(), spec = tw > 0 ? currentPoseSpec() : null;
  const yc = spec ? Math.cos(spec.yaw) : 1, ys = spec ? Math.sin(spec.yaw) : 0;
  const fx = sk.hx * yc - sk.hy * ys, fy = sk.hx * ys + sk.hy * yc, qx = -fy, qy = fx;   // heading turned by the spin
  for (let i = 0; i < 2; i++) {
    const s = Math.sin(sk.phase + i * Math.PI), push = Math.max(0, s) * sk.amp;
    const along = (0.05 - 0.2 * push) * u, lat = (i ? 1 : -1) * (0.05 + 0.02 * push + 0.075 * spread) * u;
    let x = sk.x + sk.hx * along + px * lat, y = sk.y + sk.hy * along + py * lat, lift = 0;
    if (spec) {
      const f = spec.feet[i], tx = sk.x + (fx * f.al + qx * f.lat) * u, ty = sk.y + (fy * f.al + qy * f.lat) * u;
      x += (tx - x) * tw; y += (ty - y) * tw; lift = (f.lift + (spec.rise || 0)) * tw;   // in a spin's hop both skates leave the ground
    }
    out.push([x, y, s, lift]);
  }
  return out;
}

/* ---------- Moves: the pushing stride and the reference's one-foot tricks ---------- */
// Measured frame by frame from the reference (docs/reference-analysis.md 7 and 7-1). They only change the pose and
// the trail: the skater's position, the needle's groove and the music are never touched.
// Pose units are skater heights: al = along the heading (+ forward), lat = sideways (+ toward the record centre),
// lift = height off the ground. feet[0] = outer skate, feet[1] = inner skate. hands[0] = the balance arm, reaching
// toward the centre (screen left in the reference); hands[1] = the arm kept near the body on the outer side.
const MOVE_SUPPORT = 0;          // the skate that carries the one-foot moves; its line is the single trail line
const MOVE_DEFS = {
  push:      { dur: [2.5, 7.5] },                                          // plain riding, long and varied (user request)
  coast:     { dur: [2.0, 5.0], twoFoot: true },
  walk:      { dur: [1e9, 1e9], twoFoot: true },                            // off the record, walking where it is dragged                           // gliding on both skates, arms loose, enjoying the ride
  frontLeg:  { dur: [0.75, 0.85], away: true, blendIn: 0.1 },              // 5.0-5.8 s, done facing away (turned round at 4.93-5.03 s)
  upright:   { dur: [1.4, 1.7], tapEvery: 0.5, tapLen: 0.14, away: true, blendIn: 0.1 },  // 7.0-8.63 s, facing away, free foot taps
  arabesque: { dur: [1.9, 2.3], plantAt: 0.06 },                           // 11.3-13.4 s: free leg high behind, arm up-left
  crouch:    { dur: [1.8, 2.2], stomps: [0.22, 0.6, 0.95, 1.75], stompLen: 0.1, freeLine: false },// 15.9-18.0 s: deep crouch, stomping (dots laid ~16.1, 16.5, 16.85, 17.65 s)
  spin:      { dur: [1.2, 1.2], keepsFacing: true, blendIn: 0.12 },      // crouch, pause, full turn in a hop, land (user request: slower, natural)
  spinUp:    { dur: [1.0, 1.0], blendIn: 0.12 },                           // crouch, pause, half turn in a hop from facing away to the front
};
const TRICKS = ['frontLeg', 'upright', 'arabesque', 'crouch'];
// standing still (off the record, or the record stopped): a breathing base loop with fidgets at random intervals.
// Following common game idle practice: a living base loop, variations at random gaps between a minimum and a
// maximum, never the same fidget twice in a row (AnimSchool, "Breathing Life into Idle Animations"; DEV, "Programming
// natural idle character animations"). Fidgets from familiar game idles: look at the sky, look around, scratch the
// head, cough, stretch, tap a foot.
const FIDGETS = { lookUp: 2.6, lookAround: 3.0, scratchHead: 2.4, cough: 1.6, stretch: 2.8, tapFoot: 2.4 };   // seconds each
const STAND_GAP = [3, 8];        // seconds of plain standing between fidgets
Object.keys(FIDGETS).forEach(k => { MOVE_DEFS[k] = { dur: [FIDGETS[k], FIDGETS[k]], twoFoot: true, stand: true }; });
MOVE_DEFS.stand = { dur: STAND_GAP, twoFoot: true, stand: true };
const IDLE_AFTER = 2.5;          // seconds without input before the skater starts its own moves
const BLEND_TIME = 0.22;         // seconds to ease from one pose into the next
let lastInputT = -100;           // clock time of the last pointer or key input (page load counts as idle)
const move = { type: 'push', t: 0, dur: 4, from: null, fromPush: true, blendT: BLEND_TIME, lastTrick: '', lastFidget: '', fired: 0, forced: null, wasIdle: false };
let moveSeed = 12345; const moveRnd = () => (moveSeed = (moveSeed * 16807) % 2147483647) / 2147483647;
const moveBlend = () => Math.min(1, move.blendT / (move.blendDur || BLEND_TIME));
const smooth01 = k => k * k * (3 - 2 * k);
// how far the current pose is from the plain stride: 0 = pushing, 1 = fully in a one-foot move
const trickWeight = () => move.type !== 'push' ? (move.fromPush ? smooth01(moveBlend()) : 1) : (move.fromPush ? 0 : 1 - smooth01(moveBlend()));
function startMove(type, dur) {
  move.from = currentPoseSpec();               // freeze the pose being left, then ease out of it
  move.fromPush = move.type === 'push';
  // facing: the reference does some tricks facing away (turned round, frames 150-259); a full spin keeps the facing,
  // the half-turn spin (spinUp) brings the skater back to the front. baseYaw = pi while facing away.
  const def = MOVE_DEFS[type], wasAway = !!move.away;
  move.away = def.away ? true : def.keepsFacing ? wasAway : false;
  move.baseYaw = move.away ? Math.PI : 0;
  move.type = type; move.t = 0; move.blendT = 0; move.fired = 0; move.blendDur = def.blendIn || BLEND_TIME;
  const d = def.dur; move.dur = dur || d[0] + moveRnd() * (d[1] - d[0]);
}
function updateMoves(dt,canTrick,standing,walking){
  move.blendT+=dt;
  if(walking){if(move.type!=='walk')startMove('walk');move.t+=dt;return;}
  const following=syncEnabled&&AU.analysis&&AU.enabled&&!transportPaused&&needleOn&&zone==='music';
  if(!following||standing){if(move.type!=='push'&&move.type!=='stand')startMove(standing?'stand':'push');move.t+=dt;return;}
  // No bar-modulo trick schedule. The pose is a composition of actual sound events.
  move.type='push';move.from=null;move.blendT=BLEND_TIME;move.t=0;
  const p=currentPoseSpec(),e=elementState;
  if(e.stepIndex!==lastBeat){const was=lastBeat;lastBeat=e.stepIndex;if(was>=0&&e.stepIndex>=0&&Math.abs(e.stepIndex-was)<=2)beatEvents++;}
  const feet=footPositions(0),ca=Math.cos(-surfaceAngle()),sa=Math.sin(-surfaceAngle());
  for(let i=0;i<2;i++){
    if(p.contact[i]&&!lastContact[i]){dots.push({x:feet[i][0]*ca-feet[i][1]*sa,y:feet[i][0]*sa+feet[i][1]*ca,t:clock,r:.008+e.lowHit*.01});beatDots++;
      if(p.accent&&!reducedMotion)ripples.push({x:sk.x*ca-sk.y*sa,y:sk.x*sa+sk.y*ca,t:clock,pieces:[{k:-1,u0:-.4,len:.7},{k:1,u0:0,len:.6}]});}
  }lastContact=p.contact.slice();

}
// the pose of a move at time t (seconds into it)
function poseSpecFor(type, t) {
  const amp = sk.amp, ph = sk.phase, def = MOVE_DEFS[type];
  const F = (al, lat, lift, bend = 1) => ({ al, lat, lift, bend }), Hd = (al, lat, lift) => ({ al, lat, lift });
  if (type === 'push') {
    // measured frame by frame (0-1 s, 2.8-3.8 s, 9.2-10.2 s): leaning far forward, so from above the head hides most of
    // the torso; both knees bent toward the front-left (a "4" shape), not splayed apart; arms close to the body,
    // spread out to both sides only for the ~2 s after a landing
    const lean = 0.12 + 0.04 * amp, feet = [];
    for (let i = 0; i < 2; i++) {
      const s = Math.sin(ph + i * Math.PI), push = Math.max(0, s) * amp, rec = Math.max(0, -s) * amp;
      feet.push(F(0.1 - 0.2 * push, (i ? 1 : -1) * (0.045 + 0.08 * push), 0.05 * rec, 1));
    }
    const since = clock - landT, spread = since < 0 ? 0 : since < 2.1 ? 1 : Math.max(0, 1 - (since - 2.1) / 0.6);
    const swing = Math.sin(ph) * 0.06 * amp;
    // arms out after a landing: level to screen left and screen right (screen left = 0.4 forward + 1.0 toward the centre)
    let hands = [Hd(0.06 + 0.08 * spread + swing, 0.24 + 0.2 * spread, 0.44 + 0.06 * spread), Hd(0.12 - 0.28 * spread - swing, -0.12 - 0.3 * spread, 0.38 + 0.12 * spread)];
    if (sk.air) {                                          // measured in the jump: arms spread level, one knee tucked high
      feet[0] = F(-0.05, -0.07, 0.1); feet[1] = F(0.1, 0.07, 0.24);
      hands = [Hd(0.1, 0.4, 0.6), Hd(0.1, -0.4, 0.58)];
    }
    return { lean, hip: 0.31, neck: 0.57, head: 0.75, feet, hands, yaw: 0, kneesForward: sk.air ? 0 : 1 };
  }
  if (type === 'walk') {                                 // upright walk: alternating steps, feet lift on the swing, arms swing opposite
    const wp = sk.walkPhase, feet = [], hands = [];
    for (let i = 0; i < 2; i++) {
      const s = Math.sin(wp + i * Math.PI), c = Math.cos(wp + i * Math.PI);
      feet.push(F(0.18 * s, (i ? 1 : -1) * 0.06, 0.08 * Math.max(0, c), 0.35));
      hands.push(Hd(-0.17 * s + 0.03, (i ? -1 : 1) * 0.19, 0.33));   // hands[0] is on the inner (feet[1]) side
    }
    return { lean: 0.05, hip: 0.41, neck: 0.66, head: 0.82, feet, hands, yaw: 0, kneesForward: 0 };
  }
  if (type === 'coast') {
    // relaxed riding: the same stride, slower and smaller (see update), a little more upright with loose arms
    // swaying; it always keeps moving (a frozen crouch read as standing still, user feedback)
    const p = poseSpecFor('push', t), sway = Math.sin(clock * TAU / 2.6);
    p.lean -= 0.03; p.hip += 0.02; p.neck += 0.02; p.head += 0.02;
    p.hands = [Hd(0.08 + 0.04 * sway, 0.26, 0.42), Hd(0.1 - 0.04 * sway, -0.17, 0.38)];
    return p;
  }
  if (def.stand) return standPose(type, t, F, Hd);
  // measured 5.0-5.85 s: crouched low on one skate, the free leg reaching forward close to the ground,
  // one arm curled up over the head, the other close to the body
  // done facing away (yaw = pi): on screen the free leg still reaches to the lower left, which is behind the skater now
  // low crouch (head big over a hidden torso, frames 151-175) with the curled arm high in front, i.e. up-right of the head
  // facing away, so the skater's lat+ side is the screen right: the curled arm goes up and to the screen right
  if (type === 'frontLeg') return { lean: 0.04, hip: 0.24, neck: 0.38, head: 0.56, yaw: Math.PI, kneesForward: 1,
    feet: [F(0.02, 0.03, 0, 1), F(-0.42, -0.07, 0.04, 0.2)], hands: [Hd(0.16, 0.34, 0.72), Hd(0.1, -0.12, 0.32)] };
  if (type === 'upright') {
    const tap = syncEnabled&&AU.analysis ? beatState.pulse>0.35 : t > 0.3 && (t % def.tapEvery) < def.tapLen;
    // done facing away (yaw = pi); the long arm still reaches to the screen left, which is the skater's left side now
    return { lean: 0.02, hip: 0.38, neck: 0.63, head: 0.79, yaw: Math.PI,
      feet: [F(0.0, 0.03, 0, 0.4), F(tap ? 0.03 : 0.06, -0.07, tap ? 0 : 0.07, 0.5)], hands: [Hd(0.08, 0.12, 0.45), Hd(-0.14, -0.43, 0.55)] };
  }
  if (type === 'arabesque') return { lean: 0.16, hip: 0.33, neck: 0.55, head: 0.7, yaw: 0,
    feet: [F(0.02, -0.02, 0), F(-0.52, -0.04, 0.4, 0.2)], hands: [Hd(-0.14, 0.5, 0.78), Hd(0.3, -0.1, 0.45)] };
  if (type === 'crouch') {
    const stomp = syncEnabled&&AU.analysis ? beatState.pulse>0.35 : def.stomps.some(st => t >= st && t < st + def.stompLen);
    return { lean: 0.12, hip: 0.26, neck: 0.5, head: 0.66, yaw: 0,
      feet: [F(0.0, -0.06, 0, 1.4), F(0.14, 0.16, stomp ? 0 : 0.08, 1.4)], hands: [Hd(0.08, 0.6, 0.36), Hd(0.15, -0.12, 0.32)] };
  }
  // The two spins, choreographed to read naturally (user request 2026-10-15 06:20): crouch, a short pause, spring up
  // and turn in the air, land with bent knees, rise back into the ride. The reference's own spins are much faster
  // (0.1-0.2 s, docs/reference-analysis.md 7-2) and read as a twitch on screen, so their timing is no longer copied.
  // k = 0..1 over the move, eased between keys. rise = the whole body lifted off the ground (skater heights); the
  // needle and the music are not affected (pose only).
  // Keys: K(at, lean, hip, neck, head, yaw, kneesForward, faceUp, feet, hands, rise).
  const k = Math.min(1, t / (type === move.type ? move.dur : def.dur[1])), base = type === move.type ? move.baseYaw || 0 : 0;
  const K = (at, lean, hip, neck, head, yaw, kf, up, feet, hands, rise = 0) => ({ at, lean, hip, neck, head, yaw, kneesForward: kf, faceUp: up, feet, hands, rise });
  // shared poses: riding, crouched before the jump, tucked in the air, legs reaching down to land
  const RIDE_FEET = [F(0.06, 0.05, 0, 0.9), F(0.04, -0.05, 0, 0.9)], CROUCH_FEET = [F(0.04, 0.06, 0, 1.25), F(0.04, -0.06, 0, 1.25)];
  const TUCK_FEET = [F(0.06, 0.05, 0.06, 1.2), F(0.06, -0.05, 0.06, 1.2)], REACH_FEET = [F(0.02, 0.06, 0, 0.35), F(0.02, -0.06, 0, 0.35)];
  // arms: low while riding, gathered in front before the jump, pulled in tight while turning, wide for balance on landing
  const ARMS_LOW = [Hd(0.08, 0.3, 0.45), Hd(0.1, -0.2, 0.42)], ARMS_GATHER = [Hd(0.2, 0.12, 0.36), Hd(0.2, -0.12, 0.36)];
  const ARMS_TUCK = [Hd(0.12, 0.08, 0.6), Hd(0.12, -0.08, 0.6)], ARMS_WIDE = [Hd(0.06, 0.46, 0.55), Hd(0.04, -0.44, 0.58)];
  if (type === 'spinUp') {
    // facing away, then a half turn in the air, landing facing the front (1.0 s)
    const A = Math.PI;
    return keyed([
      K(0.0, 0.02, 0.38, 0.63, 0.79, A, 0.2, 0, [F(0, 0.03, 0, 0.4), F(0.06, -0.07, 0.04, 0.5)], [Hd(0.08, 0.12, 0.45), Hd(-0.14, -0.43, 0.55)]),
      K(0.22, 0.1, 0.22, 0.4, 0.57, A - 0.2, 1, 0, CROUCH_FEET, ARMS_GATHER),           // sink down, winding up the other way
      K(0.36, 0.1, 0.21, 0.39, 0.56, A - 0.22, 1, 0, CROUCH_FEET, ARMS_GATHER),         // a short pause at the bottom
      K(0.48, 0.03, 0.42, 0.68, 0.84, A + 0.5, 0, 0.1, REACH_FEET, ARMS_TUCK, 0.1),     // spring up, the turn starts
      K(0.6, 0.02, 0.38, 0.63, 0.79, A + 1.6, 0.6, 0.15, TUCK_FEET, ARMS_TUCK, 0.3),    // top of the hop, knees tucked
      K(0.72, 0.02, 0.4, 0.66, 0.82, A + 2.7, 0.2, 0.2, REACH_FEET, ARMS_WIDE, 0.16),   // coming down, legs reaching
      K(0.82, 0.1, 0.25, 0.43, 0.61, TAU, 1, 0.2, CROUCH_FEET, ARMS_WIDE),              // land facing the front, knees soak it up
      K(0.92, 0.1, 0.3, 0.53, 0.7, TAU, 0.9, 0.1, RIDE_FEET, ARMS_WIDE),
      K(1.0, 0.12, 0.31, 0.57, 0.75, TAU, 1, 0, RIDE_FEET, ARMS_LOW),                   // back into the ride
    ], k);
  }
  // spin: a full turn in the air (1.2 s). The facing it had (front or away) is kept.
  return keyed([
    K(0.0, 0.1, 0.32, 0.57, 0.75, base, 0.9, 0, RIDE_FEET, ARMS_LOW),
    K(0.2, 0.1, 0.22, 0.4, 0.57, base - 0.25, 1, 0, CROUCH_FEET, ARMS_GATHER),         // sink down, winding up the other way
    K(0.33, 0.1, 0.21, 0.39, 0.56, base - 0.28, 1, 0, CROUCH_FEET, ARMS_GATHER),       // a short pause at the bottom
    K(0.45, 0.03, 0.42, 0.68, 0.84, base + 0.6, 0, 0, REACH_FEET, ARMS_TUCK, 0.1),     // spring up, the turn starts
    K(0.55, 0.02, 0.38, 0.63, 0.79, base + 2.4, 0.6, 0, TUCK_FEET, ARMS_TUCK, 0.3),    // high, knees tucked, turning
    K(0.65, 0.02, 0.38, 0.63, 0.79, base + 4.4, 0.6, 0, TUCK_FEET, ARMS_TUCK, 0.28),
    K(0.75, 0.02, 0.4, 0.66, 0.82, base + 5.9, 0.2, 0, REACH_FEET, ARMS_WIDE, 0.08),   // coming down, arms opening
    K(0.83, 0.1, 0.25, 0.43, 0.61, base + TAU, 1, 0, CROUCH_FEET, ARMS_WIDE),          // land, knees soak it up
    K(0.93, 0.1, 0.3, 0.53, 0.7, base + TAU, 0.9, 0, RIDE_FEET, ARMS_WIDE),
    K(1.0, 0.12, 0.31, 0.57, 0.75, base + TAU, 1, 0, RIDE_FEET, ARMS_LOW),             // back into the ride
  ], k);
}
// interpolate between keyed poses: eased between keys, or linear when the keys are one per video frame
function keyed(keys, k, linear) {
  let i = 0; while (i < keys.length - 2 && k > keys[i + 1].at) i++;
  const a = keys[i], b = keys[i + 1], raw = Math.max(0, Math.min(1, (k - a.at) / (b.at - a.at))), u = linear ? raw : smooth01(raw);
  const o = {};
  for (const f of ['lean', 'hip', 'neck', 'head', 'yaw', 'kneesForward', 'faceUp', 'rise']) o[f] = lerpN(a[f] || 0, b[f] || 0, u);
  o.feet = b.feet.map((f, j) => lerpPt(a.feet[j], f, u)); o.hands = b.hands.map((h, j) => lerpPt(a.hands[j], h, u));
  return o;
}
// standing pose: breathing (~3.4 s) and a slow weight shift (~6.5 s), then the fidget eased in and out over 0.35 s
function standPose(type, t, F, Hd) {
  const breathe = Math.sin(clock * TAU / 3.4), sway = Math.sin(clock * TAU / 6.5);
  const base = { lean: 0.02 + 0.006 * breathe, hip: 0.4 + 0.004 * breathe, neck: 0.65 + 0.009 * breathe, head: 0.81 + 0.009 * breathe,
    yaw: 0, headYaw: 0, faceUp: 0, headAl: 0,
    feet: [F(0.0, -0.07 + 0.012 * sway, 0, 0.3), F(0.02, 0.07 + 0.012 * sway, 0, 0.3)],
    hands: [Hd(0.03, 0.19 + 0.01 * sway, 0.3), Hd(0.03, -0.19 + 0.01 * sway, 0.3)] };
  if (type === 'stand') return base;
  const dur = FIDGETS[type], e = smooth01(Math.min(1, t / 0.35, Math.max(0, (dur - t) / 0.35)));   // in, hold, out
  const f = JSON.parse(JSON.stringify(base)), onHips = [Hd(-0.03, 0.21, 0.42), Hd(-0.03, -0.21, 0.42)];
  if (type === 'lookUp') { f.faceUp = 1; f.headAl = -0.05; f.hands = onHips; }                       // gazing at the sky
  if (type === 'lookAround') { f.headYaw = 0.95 * Math.sin(t / dur * TAU); f.hands = onHips; }      // left, then right
  if (type === 'scratchHead') { f.hands[0] = Hd(0.0, 0.07 + 0.025 * Math.sin(t * TAU * 5), base.head + 0.06); f.faceUp = 0.25; }
  if (type === 'cough') {                                                                           // hand to mouth, two little jerks
    f.hands[1] = Hd(0.17, -0.03, 0.66);
    f.lean += 0.07 * (Math.max(0, Math.sin((t - 0.45) * TAU * 2.2)) * (t > 0.45 && t < 1.35 ? 1 : 0));
  }
  if (type === 'stretch') { f.hands = [Hd(0.0, 0.12, 1.1), Hd(0.0, -0.12, 1.1)]; f.hip += 0.03; f.neck += 0.05; f.head += 0.04; f.faceUp = 0.45; }
  if (type === 'tapFoot') { f.feet[1] = F(0.06, 0.08, 0.05 * Math.max(0, Math.sin(t * TAU * 2.4)), 0.4); f.hands = onHips; }
  const mix = (a, b) => a + (b - a) * e;
  return { lean: mix(base.lean, f.lean), hip: mix(base.hip, f.hip), neck: mix(base.neck, f.neck), head: mix(base.head, f.head), yaw: 0,
    headYaw: mix(0, f.headYaw), faceUp: mix(0, f.faceUp), headAl: mix(0, f.headAl),
    feet: base.feet.map((b, i) => lerpPt(b, f.feet[i], e)), hands: base.hands.map((b, i) => lerpPt(b, f.hands[i], e)) };
}
const lerpN = (a, b, k) => a + (b - a) * k;
const lerpPt = (a, b, k) => { const o = {}; for (const key in b) o[key] = lerpN(a[key] ?? b[key], b[key], k); return o; };
function currentPoseSpec() {
  if(soundFollowing()&&!sk.air)return renderedSoundPose||soundPoseAt(AU.analysis,soundTime,{reduced:reducedMotion,lyric:lyricAt(lyricLines,soundTime)});
  const target = poseSpecFor(move.type, move.t), from = move.from, k = smooth01(moveBlend());

  if (!from || k >= 1) return target;
  const fromYaw = from.yaw - TAU * Math.round((from.yaw - target.yaw) / TAU);   // never unwind a finished spin
  const out = { yaw: lerpN(fromYaw, target.yaw, k) };
  for (const key of ['lean', 'hip', 'neck', 'head', 'headYaw', 'faceUp', 'headAl', 'kneesForward', 'rise']) out[key] = lerpN(from[key] || 0, target[key] || 0, k);
  out.feet = target.feet.map((f, i) => lerpPt(from.feet[i], f, k)); out.hands = target.hands.map((h, i) => lerpPt(from.hands[i], h, k));
  return out;
}

/* ---------- Drawing ---------- */
function setPlane(ox = 0, oy = 0) { ctx.setTransform(DPR * Rpx * M.a, DPR * Rpx * M.b, DPR * Rpx * M.c, DPR * Rpx * M.d, DPR * (cx + ox), DPR * (cy + oy)); }
function screenSpace() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }

// measured: width holds for the first stretch behind the feet, then thins continuously to a hairline
const ageTaper = f => f < 0.2 ? 1 : Math.max(0, Math.pow(1 - (f - 0.2) / 0.8, 1.6));
function drawTrails(ctx) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = theme.trail;
  // batch segments by (rounded) width to keep stroke calls few
  const batches = new Map();
  for (const tr of trails) {
    for (let i = 1; i < tr.length; i++) {
      const p = tr[i]; if (p.b || (p.hide && clock < p.hide)) continue;
      const tp = persistTrail ? 1 : ageTaper((clock - p.t) / TRAIL_LIFE);
      if (tp <= 0) continue;
      const w = Math.max(0.0012, p.w * tp), key = Math.round(w * 4000);
      let path = batches.get(key); if (!path) { path = new Path2D(); batches.set(key, path); }
      const q = tr[i - 1]; path.moveTo(q.x, q.y); path.lineTo(p.x, p.y);
    }
  }
  if (galaxyScene()) {
    ctx.globalAlpha=.11 + (reducedMotion?0:flight.impact*.32);
    batches.forEach((path,key)=>{ctx.lineWidth=key/4000+.006+(reducedMotion?0:flight.drive*.013);ctx.stroke(path);});
    ctx.globalAlpha=1;
  }
  batches.forEach((path, key) => { ctx.lineWidth = key / 4000; ctx.stroke(path); });
  // round dots from stomps and foot plants: they thin away with the trail
  ctx.fillStyle = theme.trail;
  for (const d of dots) {
    const tp = persistTrail ? 1 : ageTaper((clock - d.t) / TRAIL_LIFE);
    if (tp > 0) { circlePath(ctx, d.x, d.y, Math.max(0.0012, d.r * Math.sqrt(tp))); ctx.fill(); }
  }

  // groove arcs at the strands' leading end (measured): thin, darker, semi-transparent broken pieces that
  // appear ~0.06 s after impact, spread wider and drift ahead, and fade out by ~0.45 s
  ctx.lineCap = 'butt'; ctx.strokeStyle = theme.trailDeep;
  for (const rp of ripples) {
    const age = clock - rp.t; if (age < 0.06) continue;
    const grow = Math.min(1, (age - 0.06) / 0.22), fade = age > 0.22 ? Math.max(0, 1 - (age - 0.22) / 0.22) : 1;
    if (fade <= 0) continue;
    const r0 = Math.hypot(rp.x, rp.y), a0 = Math.atan2(rp.y, rp.x);
    const spacing = 0.014 + 0.01 * grow, L = 0.06 + 0.03 * grow, drift = 0.25 * grow;
    ctx.globalAlpha = 0.72 * fade; ctx.lineWidth = 0.0036 * (1 - 0.3 * grow);
    for (const pc of rp.pieces) {
      const rk = r0 + pc.k * spacing;
      if (rk <= G.label + 0.01 || rk >= G.disc - 0.005) continue;
      // positive u = ahead of the leading end, i.e. further along the direction the record carries it (smaller local angle)
      const u0 = pc.u0 + drift, u1 = u0 + pc.len;
      ctx.beginPath(); ctx.arc(0, 0, rk, a0 - u1 * L / rk, a0 - u0 * L / rk); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1; ctx.lineCap = 'round'; ctx.strokeStyle = theme.trail;
}

function drawSpindle() {
  const [sx, sy] = toScreen(0, 0), w = Rpx * 0.026, h = Rpx * 0.055;
  screenSpace();
  // long shadow
  ctx.fillStyle = 'rgba(15,42,33,.38)';
  ctx.beginPath(); ctx.moveTo(sx - w / 2, sy); ctx.lineTo(sx + w / 2, sy);
  ctx.lineTo(sx + w / 2 + h * SHADOW_DIR[0], sy + h * SHADOW_DIR[1]); ctx.lineTo(sx - w / 2 + h * SHADOW_DIR[0], sy + h * SHADOW_DIR[1]); ctx.closePath(); ctx.fill();
  // pill standing upright
  ctx.fillStyle = '#FDFBFC';   // white spindle (measured)
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(sx - w / 2, sy - h, w, h + w * 0.3, w / 2) : ctx.rect(sx - w / 2, sy - h, w, h); ctx.fill();
  ctx.fillStyle = 'rgba(15,42,33,.14)'; ctx.fillRect(sx + w * 0.1, sy - h + w * 0.4, w * 0.4, h - w * 0.2);
}

function drawProps() {
  if (!galaxyScene()) drawCornerProps();
  drawDeckKeys();
}
function drawCornerProps() {
  screenSpace();
  // corner panel
  const [x0, y0, x1, y1] = props.panelEdge;
  ctx.fillStyle = COL.panel; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(x0, y0); ctx.lineTo(x1, y1); ctx.closePath(); ctx.fill();
  // cones on the panel (measured): two-tone, light face on the left, with a flat shadow to the right, kept on the panel
  ctx.save(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(x0, y0); ctx.lineTo(x1, y1); ctx.closePath(); ctx.clip();
  for (const c of props.cones) {
    const hw = c.h * 0.36, ry = hw * TILT * 0.75;                // base half-width and the base ellipse's half-height
    ctx.fillStyle = 'rgba(208,95,122,.28)';                       // shadow: measured ~0.75 h long, mostly to the right
    ctx.beginPath(); ctx.moveTo(c.x - hw * 0.2, c.y - ry * 0.6); ctx.lineTo(c.x + c.h * 0.78, c.y + c.h * 0.16); ctx.lineTo(c.x + hw * 0.1, c.y + ry); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COL.coneDark;                                 // whole cone in the dark tone
    ctx.beginPath(); ctx.moveTo(c.x, c.y - c.h); ctx.lineTo(c.x + hw, c.y); ctx.ellipse(c.x, c.y, hw, ry, 0, 0, Math.PI); ctx.lineTo(c.x - hw, c.y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COL.coneLight;                                // lit face: from the left edge to just right of the front
    const split = Math.PI * 0.42;
    ctx.beginPath(); ctx.moveTo(c.x, c.y - c.h); ctx.lineTo(c.x - hw, c.y); ctx.ellipse(c.x, c.y, hw, ry, 0, Math.PI, split, true); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function drawDeckKeys() {
  const colors = galaxyScene() ? {capsuleSide:'#393251',capsuleTop:'#887aab',button:'#645289',buttonOff:'#48445d'} : COL;
  // capsule on the body: shadow, mint side face, mint top face, then the two pink buttons (power, speed)
  const cp = props.capsule, br = cp.br, lift = CAPSULE.side * br;
  const outline = stadiumPoints(18).map(([px, py]) => { const [ox, oy] = planeToScreen(px, py, br); return [cp.x + ox, cp.y + oy]; });
  const fillOutline = (dx, dy) => { ctx.beginPath(); outline.forEach(([x, y], i) => i ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy)); ctx.closePath(); ctx.fill(); };
  ctx.fillStyle = 'rgba(15,42,33,.38)'; fillOutline(br * 0.55, br * 0.45);
  ctx.fillStyle = colors.capsuleSide; for (let d = 0; d < lift; d += 0.75) fillOutline(0, -d);
  ctx.fillStyle = colors.capsuleTop; fillOutline(0, -lift);
  const powered = rpmTarget > 0, on45 = selectedRpm === 45;
  for (const [btn, color] of [[props.power, powered ? colors.button : colors.buttonOff], [props.dial, colors.button]]) {
    ctx.setTransform(DPR * br * M.a, DPR * br * M.b, DPR * br * M.c, DPR * br * M.d, DPR * btn.x, DPR * btn.y);
    ctx.fillStyle = color; circlePath(ctx, 0, 0, 1); ctx.fill();
  }
  // small white marks so the buttons can be told apart: a power symbol, and the current speed. They are printed on
  // the button faces, so they use the same tilted plane as the buttons (20 units = one button radius)
  const onButton = btn => { const k = br / 20; ctx.setTransform(DPR * k * M.a, DPR * k * M.b, DPR * k * M.c, DPR * k * M.d, DPR * btn.x, DPR * btn.y); };
  ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.lineCap = 'round';
  onButton(props.power); ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.arc(0, 1, 8.5, -Math.PI / 2 + 0.75, -Math.PI / 2 - 0.75 + TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, -0.5); ctx.stroke();
  onButton(props.dial);
  ctx.font = '800 expanded 17px "Archivo", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(on45 ? '45' : '33', 0, 1);
  screenSpace();
  drawSidePicker(br);
}
// the side picker: pale pill (shadow, side face, top), then the two keys. A key that stands up shows its darker side
// below its top face; the chosen side's key is pressed down (pink, its top nearly level with the pill).
const PICKER_COL = { top: '#F8E3E8', side: '#D7B7C3', key: '#FFF7FA', keySide: '#CFAEBB', ink: '#216954', onSide: '#B8405A' };
function drawSidePicker(br) {
  const colors = galaxyScene() ? {top:'#686586',side:'#302b48',key:'#e1d6f3',keySide:'#9990b0',ink:'#32294d',onSide:'#61558a'} : PICKER_COL;
  const pk = props.picker, lift = PICKER.side * br;
  const outline = stadiumPoints(18, PICKER.halfLen, PICKER.halfWid).map(([px, py]) => { const [ox, oy] = planeToScreen(px, py, br); return [pk.x + ox, pk.y + oy]; });
  const fillOutline = (dx, dy) => { ctx.beginPath(); outline.forEach(([x, y], i) => i ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy)); ctx.closePath(); ctx.fill(); };
  ctx.fillStyle = 'rgba(15,42,33,.38)'; fillOutline(br * 0.55, br * 0.45);
  ctx.fillStyle = colors.side; for (let d = 0; d < lift; d += 0.75) fillOutline(0, -d);
  ctx.fillStyle = colors.top; fillOutline(0, -lift);
  const kr = br * PICKER.keyR, upLift = PICKER.keyLift * br, downLift = 0.1 * br;
  props.sideKeys.forEach((key, i) => {
    const chosen = i === trackIndex, keyLift = chosen ? downLift : upLift;
    const baseY = key.y + upLift;                       // where the key meets the pill (key.y is the raised top)
    const disc = (y, col) => { ctx.setTransform(DPR * kr * M.a, DPR * kr * M.b, DPR * kr * M.c, DPR * kr * M.d, DPR * key.x, DPR * y); ctx.fillStyle = col; circlePath(ctx, 0, 0, 1); ctx.fill(); };
    for (let d = 0; d < keyLift; d += 0.75) disc(baseY - d, chosen ? colors.onSide : colors.keySide);
    disc(baseY - keyLift, chosen ? COL.button : colors.key);
    const k = kr / 20; ctx.setTransform(DPR * k * M.a, DPR * k * M.b, DPR * k * M.c, DPR * k * M.d, DPR * key.x, DPR * (baseY - keyLift));
    ctx.fillStyle = chosen ? '#FFFFFF' : colors.ink;
    ctx.font = '800 expanded 22px "Archivo", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TRACKS[i].side, 0, 1.5);
  });
  screenSpace();
}
function longShadowCircle(x, y, r, len) {
  const dx = SHADOW_DIR[0] * len, dy = SHADOW_DIR[1] * len, n = Math.hypot(dx, dy), ux = -dy / n * r, uy = dx / n * r;
  ctx.beginPath(); ctx.moveTo(x + ux, y + uy); ctx.lineTo(x + ux + dx, y + uy + dy);
  ctx.arc(x + dx, y + dy, r, Math.atan2(uy, ux), Math.atan2(uy, ux) + Math.PI);
  ctx.lineTo(x - ux, y - uy); ctx.arc(x, y, r, Math.atan2(-uy, -ux), Math.atan2(-uy, -ux) + Math.PI); ctx.fill();
}

/* the skater: a high-angle figure seen mostly from behind, posed on the ground plane.
   Look measured from the reference (docs/reference-analysis.md 4-1): big round dark hair, coral long-sleeved top,
   dark green trousers, white quad skates with red wheels. */
const shadowCanvas = document.createElement('canvas'); const sctx = shadowCanvas.getContext('2d');
function buildPose(spec = currentPoseSpec()) {
  const u = skH*(galaxyScene()?cameraScale(sk.y):1), [gx, gy] = toScreen(sk.x, sk.y);
  // heading turned by the spin (yaw), and the sideways direction (toward the record centre when yaw = 0)
  const yc = Math.cos(spec.yaw), ys = Math.sin(spec.yaw);
  const fx = sk.hx * yc - sk.hy * ys, fy = sk.hx * ys + sk.hy * yc, qx = -fy, qy = fx;
  // plane offset (along heading, sideways, height) in skater heights -> screen px, plus the jump height
  const P = (al, lat, lift) => {
    if(galaxyScene()){
      const x=sk.x+(fx*al+qx*lat)*skH/Rpx,y=sk.y+(fy*al+qy*lat)*skH/Rpx;
      const [px,py]=projectOrbit(x,y,((lift+(spec.rise||0))*skH+sk.z)/Rpx);
      const [,groundY]=toScreen(x,y);
      return [cx+Rpx*px,groundY,groundY-(ringY()+Rpx*py),cameraScale(y,((lift+(spec.rise||0))*skH+sk.z)/Rpx)];
    }
    const ox = (fx * al + qx * lat) * u, oy = (fy * al + qy * lat) * u;
    return [gx + M.a * ox + M.c * oy, gy + M.b * ox + M.d * oy, (lift + (spec.rise || 0)) * u + sk.z];   // rise: a spin's hop
  };
  const lean = spec.lean;
  const hip = P(-0.01, spec.hipLat||0, spec.hip), neck = P(lean, spec.torsoLat||0, spec.neck), head = P(lean + 0.02 + (spec.headAl || 0), spec.torsoLat||0, spec.head);
  const shoulders = [P(lean, -.11+(spec.torsoLat||0), spec.neck-.02), P(lean, .11+(spec.torsoLat||0), spec.neck-.02)];
  const hips = [P(0, -.06+(spec.hipLat||0), spec.hip), P(0, .06+(spec.hipLat||0), spec.hip)];
  const legs = spec.feet.map((f, i) => {
    const foot = P(f.al, f.lat, f.lift + 0.05);
    // the knee pushes forward and out by how bent the leg is (straight for a leg reaching out)
    // measured: in the crouched push the knees splay out wide (trousers ~0.45 of the height across)
    // knees bend forward, like a real body: in the skating crouch the thigh reaches forward almost level with the hip
    // and the shin drops to the skate. The camera projection then shows them correctly from every side (from the
    // reference's spot they appear to the screen left, as measured; seen from the front they come toward the viewer).
    // Standing and walking poses keep a small forward bend with a slight outward splay.
    const kf = spec.kneesForward || 0, side = i ? 1 : -1;
    const kneeAl = f.al * 0.5 + (0.1 * (1 - kf) + 0.24 * kf) * f.bend;
    const kneeLat = f.lat * 0.6 + side * (0.14 * (1 - kf) + 0.04 * kf) * f.bend;
    const kneeLift = ((f.lift + spec.hip) / 2 + 0.02 * f.bend) * (1 - kf) + (f.lift + (spec.hip - f.lift) * (1 - 0.06 * f.bend)) * kf;
    const knee = P(kneeAl, kneeLat, kneeLift);
    return { hip: hips[i], knee, foot, skate: [P(f.al + 0.09, f.lat, f.lift+(f.toe||0)), P(f.al - 0.08, f.lat, f.lift)] };
  });
  // hands[0] reaches toward the centre, hands[1] stays on the outer side; shoulders are matched to the hand's side
  const hands = spec.hands.map(h => P(h.al, h.lat, h.lift));
  const armShoulders = [shoulders[1], shoulders[0]];
  // where the face points: the heading, turned by a head turn (look around)
  const hyc = Math.cos(spec.headYaw || 0), hys = Math.sin(spec.headYaw || 0);
  return { garment:galaxyScene()?practiceCostume(P,spec):null, elbows:spec.elbows?.map(h=>P(h.al,h.lat,h.lift)),legs, hip, hips, neck, head, shoulders: armShoulders, hands, u, ground: [gx, gy], face: [fx * hyc - fy * hys, fx * hys + fy * hyc], faceUp: spec.faceUp || 0 };
}
function drawPose(g, pose, map, flat) {
  const girl = galaxyScene(), colors = girl ? girlColors : COL;
  const u = pose.u, pt = q => map(q);
  const line = (pts, w, col) => { g.strokeStyle = flat || col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); pts.forEach((q, i) => { const [x, y] = pt(q); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); };
  // quad skates: white boot plate with a red wheel at each end
  pose.legs.forEach(l => line(l.skate, u * 0.09, colors.skate));
  if (!flat) pose.legs.forEach(l => l.skate.forEach(q => { const [x, y] = pt(q); g.fillStyle = colors.wheel; circlePath(g, x, y + u * 0.016, u * 0.022); g.fill(); }));
  // legs
  // on the green body or the green label the green trousers would vanish, so they get a thin darker edge there
  // (the reference only skates on the pink grooves, where no edge is needed)
  // legs bend in a smooth curve through the knee (the reference's knees are round, not a sharp corner):
  // a quadratic curve whose control point is placed so the curve passes through the knee at its middle;
  // the thigh is drawn a little thicker than the shin, as in the reference
  const leg = (l, wThigh, wShin, col) => {
    const [h0, h1] = pt(l.hip), [k0, k1] = pt(l.knee), [f0, f1] = pt(l.foot);
    const c0 = 2 * k0 - (h0 + f0) / 2, c1 = 2 * k1 - (h1 + f1) / 2;
    g.strokeStyle = flat || col; g.lineCap = 'round';
    const at = t => [(1 - t) * (1 - t) * h0 + 2 * (1 - t) * t * c0 + t * t * f0, (1 - t) * (1 - t) * h1 + 2 * (1 - t) * t * c1 + t * t * f1];
    for (let k = 0; k < 6; k++) {                    // short pieces so the width can taper from thigh to shin
      const [ax, ay] = at(k / 6), [bx, by] = at((k + 1) / 6);
      g.lineWidth = wThigh + (wShin - wThigh) * (k + 0.5) / 6;
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    }
  };
  if (!flat && !girl && sk.onGreen) pose.legs.forEach(l => leg(l, u * 0.15, u * 0.12, '#0E2E24'));
  pose.legs.forEach(l => leg(l, u * 0.105, u * 0.08, colors.pants));
  const drawArm = i => {
    const shoulder = pose.shoulders[i], hand = pose.hands[i], elbow = pose.elbows?.[i];
    if (girl && elbow) {
      const [sx,sy]=pt(shoulder),[ex,ey]=pt(elbow),[hx,hy]=pt(hand);
      g.strokeStyle=flat||colors.skin;g.lineWidth=u*.055;g.lineCap='round';
      g.beginPath();g.moveTo(sx,sy);
      g.lineTo(ex+(sx-ex)*.22,ey+(sy-ey)*.22);
      g.quadraticCurveTo(ex,ey,ex+(hx-ex)*.22,ey+(hy-ey)*.22);
      g.lineTo(hx,hy);g.stroke();
    } else line(elbow ? [shoulder,elbow,hand] : [shoulder,hand],u*(girl?.055:.072),girl?colors.skin:colors.shirt);
    if (girl) {
      const next = elbow || hand;
      const cuff = shoulder.map((v,j) => v + (next[j]-v)*(elbow ? .24 : .12));
      line([shoulder,cuff],u*.072,colors.shirt);
    }
    if (!flat) {
      const [x,y]=pt(hand);
      g.fillStyle=colors.hand; circlePath(g,x,y,u*.04); g.fill();
    }
  };
  if (girl) {
    const far = pose.shoulders[0][3] <= pose.shoulders[1][3] ? 0 : 1;
    drawArm(far);
    drawPracticeCostume(g,pose.garment,pt,flat);
    drawArm(1-far);
  } else {
    line([pose.hip,pose.neck],u*.25,colors.shirt);
    pose.hands.forEach((_,i)=>drawArm(i));
  }
  // head: a round head under a big dark bob of hair. The face is drawn on a sphere and projected with the same camera
  // as everything else, so it shows correctly from every side (user request: think of a real person seen from 8 sides).
  // Measured on the reference (frames 15, 100, 266, 280 at 8x): riding toward the lower left, the face shows under the
  // front edge of the hair at the lower left of the head (an eye and the mouth); turned to the camera (frame 266) the
  // hair caps the top and the face fills the lower part with two eyes and a mouth; facing away only hair shows.
  const [hx, hy] = pt(pose.head), hr = u * (girl ? .157 : .18);      // measured: hair ~16 px across on a 44 px figure
  if(girl){
    const back=sphereOffset([-pose.face[0],-pose.face[1],.6],hr*.8);
    g.fillStyle=flat||colors.hair;circlePath(g,hx+back[0],hy+back[1],hr*.42);g.fill();
  }
  g.fillStyle = flat || colors.hair; circlePath(g, hx, hy, hr); g.fill();
  if (!flat) drawFace(g, hx, hy, hr, pose.face, pose.faceUp,colors);

}
// unit vector toward the viewer in plane coordinates (x, y on the record plane, z up): the direction the camera
// projection flattens to a point. Screen = (a x + c y, b x + d y - z), so it is the cross product of those two rows.
const VIEW_DIR = (() => { const v = [-M.c, M.a, M.a * M.d - M.b * M.c], n = Math.hypot(...v); return v.map(x => x / n); })();
// screen offset of a point on a sphere of radius r (n = unit normal in plane coordinates)
const sphereOffset = (n, r) => [(M.a * n[0] + M.c * n[1]) * r, (M.b * n[0] + M.d * n[1] - n[2]) * r];
const facing = n => n[0] * VIEW_DIR[0] + n[1] * VIEW_DIR[1] + n[2] * VIEW_DIR[2];   // > 0: on the side we see
function drawFace(g, hx, hy, hr, face, faceUp, colors) {
  const fl = Math.hypot(face[0], face[1]) || 1, fx = face[0] / fl, fy = face[1] / fl;   // where the face points (plane)
  const sx = -fy, sy = fx;                                                              // the head's sideways axis
  // tufts at the back of the head (the reference's hair edge is slightly ragged), opposite the face on screen
  const back = sphereOffset([-fx, -fy, 0], 1), ba = Math.atan2(back[1], back[0]);
  g.fillStyle = colors.hair;
  if(!galaxyScene())for (let k = -1; k <= 1; k++) { const a = ba + k * 0.7; circlePath(g, hx + Math.cos(a) * hr * 0.82, hy + Math.sin(a) * hr * 0.82, hr * 0.32); g.fill(); }
  // the face centre points a little downward, or up toward the sky when looking up
  const pitch = -0.28 + faceUp * 1.25, cp = Math.cos(pitch), spp = Math.sin(pitch);
  const dir = (side, down) => {                 // a direction on the head: side and down are angles from the face centre
    const c1 = Math.cos(side), s1 = Math.sin(side), p = pitch - down, c2 = Math.cos(p), s2 = Math.sin(p);
    return [(fx * c1 + sx * s1) * c2, (fy * c1 + sy * s1) * c2, s2];
  };
  // the face: a cap of the sphere 62 degrees around the face centre. Only its visible part is filled: the cap's edge
  // where it faces us, plus the stretch of the head's outline (the limb) that lies inside the cap. Both point sets
  // bound one convex patch, so they are joined in angle order around their centre.
  const CAP = 62 * Math.PI / 180, cosCap = Math.cos(CAP), sinCap = Math.sin(CAP), ux = [fx * cp, fy * cp, spp];
  const vx = [-fx * spp, -fy * spp, cp];        // up on the face (perpendicular to the face centre)
  const side3 = [sx, sy, 0], dot3 = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const patch = [];
  for (let k = 0; k < 32; k++) {               // cap edge = centre*cos(CAP) + (side*cos a + up*sin a)*sin(CAP)
    const a = k / 32 * TAU, n = [0, 1, 2].map(i => ux[i] * cosCap + (side3[i] * Math.cos(a) + vx[i] * Math.sin(a)) * sinCap);
    if (facing(n) >= 0) patch.push(sphereOffset(n, hr));
  }
  // the limb: unit normals square to the view direction (two axes p1, p2 spanning that circle)
  const V = VIEW_DIR, p1n = Math.hypot(V[1], V[0]), p1 = [V[1] / p1n, -V[0] / p1n, 0];
  const p2 = [V[1] * p1[2] - V[2] * p1[1], V[2] * p1[0] - V[0] * p1[2], V[0] * p1[1] - V[1] * p1[0]];
  for (let k = 0; k < 48; k++) {
    const a = k / 48 * TAU, n = [0, 1, 2].map(i => p1[i] * Math.cos(a) + p2[i] * Math.sin(a));
    if (dot3(n, ux) > cosCap) patch.push(sphereOffset(n, hr));
  }
  if (patch.length < 3) return;                // facing away: only the hair shows
  const mx = patch.reduce((s, p) => s + p[0], 0) / patch.length, my = patch.reduce((s, p) => s + p[1], 0) / patch.length;
  patch.sort((p, q) => Math.atan2(p[1] - my, p[0] - mx) - Math.atan2(q[1] - my, q[0] - mx));
  g.save(); circlePath(g, hx, hy, hr); g.clip();
  g.fillStyle = colors.skin; g.beginPath(); patch.forEach(([x, y], i) => i ? g.lineTo(hx + x, hy + y) : g.moveTo(hx + x, hy + y)); g.closePath(); g.fill();
  // the hair's front edge (fringe) over the top of the face, so the face reads as sitting under the hair
  const fringe = sphereOffset(dir(0, -0.95), hr);
  if (facing(dir(0, -0.95)) > -0.2) { g.fillStyle = colors.hair; circlePath(g, hx + fringe[0], hy + fringe[1], hr * 0.55); g.fill(); }
  g.restore();
  // two eyes and a mouth, drawn only where they face us, foreshortened as they turn away
  const dot = (n, r, col) => { const f = facing(n); if (f < 0.12) return; const o = sphereOffset(n, hr * 0.97);
    g.fillStyle = col; g.beginPath(); g.ellipse(hx + o[0], hy + o[1], Math.max(0.5, r * (0.45 + 0.55 * f)), Math.max(0.5, r), 0, 0, TAU); g.fill(); };
  const eyeR = hr * (galaxyScene() ? .115 : .085);
  if(galaxyScene()) {
    dot(dir(-.68,.14),hr*.12,'#f59aaa');dot(dir(.68,.14),hr*.12,'#f59aaa');
  }
  dot(dir(-0.42, -0.08), eyeR, colors.hair); dot(dir(0.42, -0.08), eyeR, colors.hair);
  dot(dir(0, 0.38), eyeR * 0.9, '#B2394A');      // mouth (the reference shows a small dark red mouth)
}
function drawSkater() {
  const pose = buildPose(), u = pose.u, [gx, gy] = pose.ground;
  // silhouette shadow: each joint is pushed along the light direction by its height
  const pad = u * 3, sw = Math.ceil(u * 5.5), sh = Math.ceil(u * 3.2);
  if (shadowCanvas.width !== Math.ceil(sw * DPR)) { shadowCanvas.width = Math.ceil(sw * DPR); shadowCanvas.height = Math.ceil(sh * DPR); }
  sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, shadowCanvas.width, shadowCanvas.height);
  const ox = gx - u * 0.8, oy = gy - u * 0.8;
  sctx.setTransform(DPR, 0, 0, DPR, -ox * DPR, -oy * DPR);
  // measured: the shadow is a dusky pink (#D7A5B1) on the record, i.e. it darkens what it falls on rather than
  // painting grey over it, so it is multiplied onto the scene (on the green body it reads as darker green)
  drawPose(sctx, pose, q => [q[0] + q[2] * SHADOW_DIR[0], q[1] + q[2] * SHADOW_DIR[1]], '#D8B0BB');
  screenSpace();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(shadowCanvas, ox, oy, shadowCanvas.width / DPR, shadowCanvas.height / DPR);
  ctx.globalCompositeOperation = 'source-over';
  // landing burst (measured): a full star of spikes on the impact frame, plus one long spike along the trail;
  // from the next frame the spikes break into short fragments that fly outward and vanish by ~0.18 s
  if (!galaxyScene()) for (const bs of bursts) {
    const age = clock - bs.t, [bx, by] = toScreen(bs.x, bs.y);
    const ground = (ca, sa, rr) => galaxyScene()?toScreen(bs.x+ca*rr/Rpx,bs.y+sa*rr/Rpx):[bx + (M.a * ca + M.c * sa) * rr, by + (M.b * ca + M.d * sa) * rr];
    ctx.strokeStyle = theme.trail; ctx.lineCap = 'round';
    for (let k = 0; k < 11; k++) {
      const a = k / 11 * Math.PI * 2 + ((k * 7) % 5) * 0.06, ca = Math.cos(a), sa = Math.sin(a);
      const len = k % 3 === 0 ? 0.85 : 0.62;
      let r1, r2, w;
      if (age < 0.03) { r1 = 0.18 * u; r2 = len * 0.62 * u; w = 0.055 * u; }
      else { const t2 = Math.min(1, (age - 0.03) / 0.15); r1 = (0.42 + 0.35 * t2) * len * u; r2 = r1 + 0.11 * u * (1 - t2); w = 0.045 * u * (1 - t2); }
      if (w <= 0.2 || r2 <= r1) continue;
      const p1 = ground(ca, sa, r1), p2 = ground(ca, sa, r2);
      ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    }
    if (age < 0.03) {                         // long spike shooting back along the trail
      const p1 = ground(-bs.hx, -bs.hy, 0.15 * u), p2 = ground(-bs.hx, -bs.hy, 0.85 * u);
      ctx.lineWidth = 0.055 * u; ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    }
  }
  drawPose(ctx, pose, q => [q[0], q[1] - q[2]], null);
}

// Draw the static transparent annuli and moving lanes on either side of
// the planet. The trail is projected from the skates' actual contact samples.
function renderRingHalf(near) {
  ctx.save();ctx.translate(cx,ringY());ctx.rotate(roll);
  ctx.beginPath();ctx.rect(-Rpx*1.05,near?0:-Rpx,Rpx*2.1,Rpx);ctx.clip();ctx.rotate(-roll);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(vinylTex,-Rpx,-Rpx,2*Rpx,2*Rpx);
  paintDriftingDust(ctx,Rpx,ringPhase,near);
  const ca=Math.cos(orbitAngle),sa=Math.sin(orbitAngle);
  // Draw connected contact strokes. Flush on lift or a jump in position, so
  // crossovers and transport changes never leave a diagonal join across a gap.
  const paths=new Map();
  for (const trail of trails.slice(0,2)) {
    let previous=null, previousBand=-1;
    for (const point of trail) {
      const [x,y]=projectOrbit(ca*point.x-sa*point.y,sa*point.x+ca*point.y);
      const age=clock-point.t;
      const fade=Math.max(0,1-age/.92);
      const opacity=persistTrail ? .23+.77*fade*fade : fade*fade;
      const band=Math.round(opacity*24);
      const gap=previous && (Math.hypot(x-previous.x,y-previous.y)>.08 || point.t-previous.t>.085);
      if (previous && band && !gap && !point.b) {
        if (!paths.has(band)) paths.set(band,new Path2D());
        const path=paths.get(band);
        if (previousBand!==band) path.moveTo(previous.x*Rpx,previous.y*Rpx);
        path.lineTo(x*Rpx,y*Rpx);
        previousBand=band;
      } else previousBand=-1;
      previous={x,y,t:point.t};
    }
  }
  ctx.lineCap='round';ctx.lineJoin='round';
  for (const [band,path] of paths) {
    const strength=band/24;
    ctx.strokeStyle='rgba(223,231,244,'+(.67*strength)+')';
    ctx.lineWidth=Math.max(.58,Math.min(1.6,Rpx*.0026))*(.65+.35*strength);
    ctx.stroke(path);
  }
  if (!reducedMotion) for (const impact of impactStars) {
    const progress=Math.min(1,(clock-impact.t)/starLifetime);
    const reach=.004+.046*(1-(1-progress)**2);
    for (let j=0;j<6;j++) {
      const direction=j*2.39996+impact.t;
      const radius=reach*(.62+.38*Math.cos(j*3)**2);
      const x=impact.x+radius*Math.cos(direction), y=impact.y+radius*Math.sin(direction);
      const [px,py]=projectOrbit(ca*x-sa*y,sa*x+ca*y);
      ctx.fillStyle='rgba(239,235,229,'+(.86*(1-progress)**1.6)+')';
      circlePath(ctx,px*Rpx,py*Rpx,Math.max(.8,Rpx*.0027)*(1-progress*.58));
      ctx.fill();
    }
  }
  ctx.restore();
}
function drawGalaxyDancer(){
  if(!reducedMotion){
    screenSpace();const [x,y]=toScreen(sk.x,sk.y),u=skH*cameraScale(sk.y);
    drawFlybys(ctx,x,y-u*.5-sk.z,u,flight);
  }
  drawSkater();
}
function draw() {
  screenSpace();
  const galaxy=galaxyScene();
  if(galaxy) {
    drawSky(ctx,W,H,skyTravel,mistTravel);
  } else {
    ctx.fillStyle = COL.plinth; ctx.fillRect(0,0,W,H);
    ctx.fillStyle = '#FFFFFF'; ctx.globalAlpha=.9;
    for (const s of sparkles) { circlePath(ctx,s.x,s.y,s.r);ctx.fill(); }
    ctx.globalAlpha=1;
  }
  drawProps();
  if(galaxy) {
    screenSpace();
    renderRingHalf(false);
    if(sk.y<0)drawGalaxyDancer();
    screenSpace();drawPlanet(ctx,cx,cy,Rpx*projectedGlobeRadius);
    renderRingHalf(true);
    if(sk.y>=0)drawGalaxyDancer();
    if(target&&pointer){screenSpace();const [x,y]=toScreen(target.x,target.y);ctx.strokeStyle=theme.trail;ctx.lineWidth=1.6;circlePath(ctx,x,y,Rpx*.023);ctx.stroke();}
    return;
  }
  setPlane(Rpx*.02,Rpx*.028);ctx.fillStyle=COL.plinthShadow;circlePath(ctx,0,0,G.disc);ctx.fill();
  setPlane();ctx.save();ctx.rotate(angle);
  if(vinylTex)ctx.drawImage(vinylTex,-1,-1,2,2);
  drawTrails(ctx);ctx.restore();drawSpindle();
  if(target&&pointer){setPlane();ctx.strokeStyle=theme.trail;ctx.globalAlpha=.7;ctx.lineWidth=.005;circlePath(ctx,target.x,target.y,.03);ctx.stroke();ctx.globalAlpha=1;}
  drawSkater();
  // print grain over everything
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = grainPatterns[reducedMotion?0:Math.floor(clock * GRAIN_FPS) % GRAIN_FRAMES]; ctx.fillRect(0, 0, canvas.width, canvas.height);
}

/* ---------- HUD ---------- */
const fmt = s => { s = Math.max(0, s); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
let lastStatus = '', lastTime = '';
const steering_like = () => !!target;
function statusInfo() {
  if(AU.loading)return ['准备 '+(pendingTrack?.name||'音乐')+'…','idle'];
  if(loadFailure)return ['加载失败 · 当前歌曲保留','warn'];
  if(transportPaused)return ['已暂停','idle'];
  if (AU.loadError && !AU.buffer) return ["Couldn't load the music. Try your own song", 'warn'];
  if (!AU.enabled) return ['点击播放，听见节奏', 'idle'];
  if (!AU.buffer) return ['Loading music', 'idle'];
  if (rpmTarget === 0 && rpmNow < 1 && !needleOn) return ['唱片已停转', 'idle'];
  if (rpmTarget === 0 && rpmNow < 1 && zone === 'music') return [(grooveRate < 0 ? 'Hand-spun, reverse ' : 'Hand-spun ') + Math.abs(grooveRate).toFixed(1) + '×', 'live'];
  if (sk.air) return ['跳跃 · 唱针抬起', 'idle'];
  if (zone === 'off') return ['已离开唱片', 'idle'];
  if (zone === 'label') return ['唱片中心', 'idle'];
  if (zone === 'leadin') return ['进入唱沟', 'warn'];
  if (zone === 'runout') return ['播放结束', 'warn'];
  if (scratching) return ['跨沟刮擦', 'live'];
  if (grooveRate < -0.05) return ['倒放', 'live'];
  if (steering_like() && Math.abs(grooveRate - rpmNow / RPM33) > 0.25) return ['Scratch ' + grooveRate.toFixed(1) + '×', 'live'];
  return [rpmTarget === 0 ? '正在停转' : syncEnabled?'跟随音乐':'自由滑行', 'live'];
}
function hud() {
  if (AU.notice && clock >= AU.notice.until) { AU.notice = null; toastEl.hidden = true; }
  const [text, state] = statusInfo();
  if (text !== lastStatus) { statusEl.textContent = text; metaEl.dataset.state = state; lastStatus = text; }
  updateRhythmHUD();
  const tt = fmt(AU.buffer?pos:0) + ' / ' + fmt(songDuration());
  if (tt !== lastTime) { timeEl.textContent = tt; lastTime = tt; }
  if (!interacted) {
    const [sx, sy] = toScreen(sk.x, sk.y), half = tipEl.offsetWidth / 2;
    tipEl.style.left = Math.min(W - half - 10, Math.max(half + 10, sx)) + 'px'; tipEl.style.top = (sy - skH * 1.35) + 'px';
  }
}
function syncButtons() {
  btnSound.setAttribute('aria-pressed', String(AU.enabled && !transportPaused));
  btnSound.querySelector('.lbl').textContent = !AU.enabled ? '播放音乐' : transportPaused ? '继续播放' : '暂停音乐';
  document.querySelector('#btnFeatured').textContent=!AU.enabled?'播放这首':transportPaused?'继续播放':'暂停这首';
  btnTrail.setAttribute('aria-pressed', String(persistTrail));
  powerBtn.setAttribute('aria-pressed', String(rpmTarget > 0));
  rpmBtn.textContent = 'Speed ' + (selectedRpm === 45 ? '45' : '33⅓') + ' RPM (press to switch)';
  btnTheme.querySelector('.lbl').textContent = theme.name;
  btnTheme.setAttribute('aria-label', 'Record colour: ' + theme.name + '. Press for the next one');
}
function markInteracted() { lastInputT = clock; if (!interacted) { interacted = true; tipEl.classList.add('gone'); } }

/* ---------- Input ---------- */
function skaterHit(px, py) {
  const [sx, sy] = toScreen(sk.x, sk.y), h = skH, reach = Math.max(COARSE ? 36 : 26, h * (COARSE ? 0.95 : 0.7));
  return Math.abs(px - sx) < reach && py > sy - sk.z - h * 1.25 && py < sy - sk.z + reach * 0.6;
}
const inCircle = (px, py, c, pad = 6) => Math.hypot(px - c.x, py - c.y) < c.r + pad;
canvas.addEventListener('pointerdown', e => {
  const rect = canvas.getBoundingClientRect(), px = e.clientX - rect.left, py = e.clientY - rect.top;
  if (inCircle(px, py, props.power, COARSE ? 12 : 6)) { togglePower(); return; }   // fingers get a wider ring around the small button
  if (inCircle(px, py, props.dial, 10)) { enableAudio(); toggleSpeed(); return; }
  for (let i = 0; i < 2; i++) if (inCircle(px, py, props.sideKeys[i], COARSE ? 10 : 6)) { enableAudio(); if (i !== trackIndex || loadFailure?.index===i) selectTrack(i); return; }
  enableAudio(); markInteracted();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  const onSkater = skaterHit(px, py), [sx, sy] = toScreen(sk.x, sk.y);
  pointer = { id: e.pointerId, x0: px, y0: py, t0: performance.now(), onSkater, moved: false, off: onSkater ? [px - sx, py - sy] : [0, 0] };
  const [tx, ty] = onSkater ? [sk.x, sk.y] : toPlane(px, py);
  target = { x: tx, y: ty }; canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove', e => {
  const rect = canvas.getBoundingClientRect(), px = e.clientX - rect.left, py = e.clientY - rect.top;
  if (!pointer) { canvas.style.cursor = (inCircle(px, py, props.power) || inCircle(px, py, props.dial, 10) || props.sideKeys.some(k => inCircle(px, py, k))) ? 'pointer' : ''; return; }
  if (e.pointerId !== pointer.id) return;
  if (Math.hypot(px - pointer.x0, py - pointer.y0) > 6) pointer.moved = true;
  if (pointer.onSkater && !pointer.moved) return;
  const [tx, ty] = toPlane(px - pointer.off[0], py - pointer.off[1]); target = { x: tx, y: ty };
});
const endPointer = e => {
  if (!pointer || e.pointerId !== pointer.id) return;
  if (pointer.onSkater && !pointer.moved && performance.now() - pointer.t0 < 350) { jump(); target = null; }
  pointer = null; canvas.classList.remove('dragging');
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
// movement keys by physical position (e.code), so WASD also works while a Korean input mode is on
const MOVE_KEYS = { ArrowLeft: 'ArrowLeft', KeyA: 'ArrowLeft', ArrowRight: 'ArrowRight', KeyD: 'ArrowRight',
  ArrowUp: 'ArrowUp', KeyW: 'ArrowUp', ArrowDown: 'ArrowDown', KeyS: 'ArrowDown' };
const heldMoveKeys = new Set();     // physical keys currently held
function syncMoveKeys() { keys.clear(); heldMoveKeys.forEach(code => keys.add(MOVE_KEYS[code])); }
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const onControl = e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLLabelElement;
  if (e.code === 'Space' && !onControl) { e.preventDefault(); if (!e.repeat) { enableAudio(); markInteracted(); jump(); } }
  if (MOVE_KEYS[e.code]) { e.preventDefault(); enableAudio(); markInteracted(); heldMoveKeys.add(e.code); syncMoveKeys(); }
});
window.addEventListener('keyup', e => { if (MOVE_KEYS[e.code]) { heldMoveKeys.delete(e.code); syncMoveKeys(); } });
window.addEventListener('blur', () => { heldMoveKeys.clear(); keys.clear(); });
// screens larger than a phone show the keyboard: the WASD chip in the controls (CSS), the Space key on the Jump button,
// and the hint bubble mentions the keys. Same breakpoint as the phone layout in the stylesheet.
const PHONE_LAYOUT = window.matchMedia ? matchMedia('(max-width:640px),(pointer:coarse) and (max-width:900px)') : { matches: false };
creditHelpEl.textContent += ' Keyboard: WASD or arrows to move, Space to jump.';
const syncTipText = () => { tipEl.textContent = PHONE_LAYOUT.matches ? '拖动小人变速，点一下跳跃' : '拖动小人变速 · 方向键移动 · 空格跳跃'; };
syncTipText(); if (PHONE_LAYOUT.addEventListener) PHONE_LAYOUT.addEventListener('change', syncTipText);
document.querySelectorAll('.bar button').forEach(b => b.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') setTimeout(() => b.blur(), 0); }));
btnSound.addEventListener('click',async()=>{
  if(!AU.enabled){transportPaused=false;await enableAudio();}
  else{transportPaused=!transportPaused;if(transportPaused){await AU.ctx.suspend();}else{AU.audioLast=AU.ctx.currentTime;await AU.ctx.resume();}}
  markInteracted();syncButtons();
});
powerBtn.addEventListener('click',togglePower);
sideStrip.addEventListener('click',()=>{if(loadFailure)retryLoad();else selectTrack(trackIndex===0?1:0);});
rpmBtn.addEventListener('click',()=>{enableAudio();toggleSpeed();});
btnJump.addEventListener('click',()=>{enableAudio();markInteracted();jump();});
btnTrail.addEventListener('click',()=>{persistTrail=!persistTrail;syncButtons();});
btnTheme.addEventListener('click',()=>{
  const choices = galaxyScene() ? [galaxyTheme,...COMBOS] : COMBOS;
  applyTheme(choices[(choices.indexOf(theme)+1)%choices.length]);
});
btnClear.addEventListener('click',()=>{trails.forEach(t=>t.length=0);dots.length=0;resetImpactStars();ripples.length=0;trailBreak=true;extraBreak.fill(true);draw();});
fileInput.addEventListener('change',()=>{const file=fileInput.files?.[0];fileInput.value='';if(file)beginSongLoad('file',-1,file);});
function retryLoad(){const f=loadFailure;if(f)beginSongLoad(f.kind,f.index,f.file);}
document.querySelector('#btnRetry').addEventListener('click',retryLoad);
document.querySelector('#btnFeatured').addEventListener('click',()=>btnSound.click());
document.querySelector('#trackPicker').addEventListener('change',e=>selectTrack(Number(e.target.value)));
document.querySelector('#btnSync').addEventListener('click',e=>{syncEnabled=!syncEnabled;e.currentTarget.setAttribute('aria-pressed',String(syncEnabled));e.currentTarget.textContent=syncEnabled?'声音驱动':'自由滑行';lastBeat=-1;});
document.querySelector('#btnMotion').addEventListener('click',e=>{reducedMotion=!reducedMotion;e.currentTarget.setAttribute('aria-pressed',String(reducedMotion));e.currentTarget.textContent=reducedMotion?'轻动效':'完整动效';});
reducedMedia.addEventListener('change',e=>{reducedMotion=e.matches;document.querySelector('#btnMotion').setAttribute('aria-pressed',String(reducedMotion));document.querySelector('#btnMotion').textContent=reducedMotion?'轻动效':'完整动效';});
const seek=document.querySelector('#seek');
seek.addEventListener('input',()=>{if(!AU.buffer)return;const t=Number(seek.value)/1000*AU.buffer.duration;const r=rFromPos(t);stopSource(0.01);grooveR=r;setRadius(r);pos=t;resetImpactStars();target=null;prevLocalAng=null;lastBeat=-1;poseSourceTime=null;trails.forEach(a=>a.length=0);dots.length=0;audioFrame(0);draw();hud();});
document.querySelector('#btnReplay').addEventListener('click',()=>{resetImpactStars();if(!AU.buffer){enableAudio();return;}stopSource(0.01);const r=G.start-0.0003;grooveR=r;setRadius(r);pos=0;target=null;prevLocalAng=null;lastBeat=-1;if(transportPaused){transportPaused=false;AU.ctx.resume();syncButtons();}});
document.querySelector('#lyricInput').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;const generation=owner.generation;try{if(file.size>200000)throw Error('歌词文件过大');const lines=parseLRC(await file.text());if(generation!==owner.generation)return;lyricLines=lines;lyricSource='user-lrc';notify('已按 LRC 时间载入歌词与动作意图');}catch(err){notify(err.message);}finally{e.target.value='';}});
document.querySelector('#syncOffset').addEventListener('input',e=>{syncOffset=Number(e.target.value)/1000;document.querySelector('#syncOffsetValue').textContent=(syncOffset>=0?'+':'')+Math.round(syncOffset*1000)+' ms';});
function renderWaveform(){const el=document.querySelector('#waveform');el.replaceChildren();const wave=AU.analysis?.waveform||Array(100).fill(0.1);for(const value of wave){const bar=document.createElement('i');bar.style.height=Math.max(3,value*24)+'px';el.append(bar);}}
function updateRhythmHUD(){
  const a=AU.analysis,r=beatState;
  document.querySelector('#bpmValue').textContent=a?.bpm?String(Math.round(a.bpm)):'—';
  document.querySelector('#bpmCaption').textContent=!a?'播放后识别节奏':a.mode==='beat'?'估计拍速 / BPM':a.mode==='onset'?'跟随明显起音':'这段音乐很安静';
  document.querySelector('#motionName').textContent=soundFollowing()?currentPoseSpec().intent:transportPaused?'已暂停':!AU.enabled?'等音乐开始':({push:'交替推步',coast:'平稳滑行',spin:'重拍旋转',spinUp:'转身',arabesque:'单脚平衡',crouch:'屈膝律动',walk:'自由走动',stand:'站立'})[move.type]||'跟随音乐';
  document.querySelector('#rhythmMode').textContent=!syncEnabled?'自由模式':a?.separation?'四轨分离驱动 · 无固定轮换':a?'分频驱动 · 无固定轮换':'等待音乐';
  document.querySelector('#energyFill').style.width=(r.energy*100)+'%';
  const sounding=AU.enabled&&!transportPaused;
  for(const [name,value]of [['low',elementState.lowHit],['body',elementState.bodyHit],['air',elementState.airHit],['sustain',elementState.sustain]])document.querySelector('#meter-'+name).style.transform='scaleX('+(sounding?value:0)+')';
  const mood=moodAt(AU.analysis,soundTime);document.querySelector('#moodName').textContent=mood.estimated?'气质估计 · '+mood.label:'随音乐呼吸';
  const line=lyricAt(lyricLines,soundTime);document.querySelector('#lyricStatus').textContent=lyricLines.length?(line?line.text:'歌词已对时 · 等待人声'):(trackIndex===2?'部分歌词按词意驱动':'可导入 LRC，按词意动作');
  document.querySelector('#intentLabel').textContent=line?.intents.length?'词意：'+line.intents.map(x=>({spin:'旋转',jump:'跳跃',reach:'伸手',hold:'合手',gaze:'相望',heart:'心动',release:'舒展',sink:'下沉',still:'收住'})[x]).join(' / '):'声音决定落点与力度';
  const points=document.querySelectorAll('.beat-lights i');points.forEach((p,i)=>{p.classList.toggle('on',AU.enabled&&!transportPaused&&i===((r.index-(a?.downbeat||0))%4+4)%4);p.style.opacity=AU.enabled&&!transportPaused?String(0.35+r.pulse*0.65):'0.3';});
  if(AU.buffer&&document.activeElement!==seek)seek.value=String(pos/AU.buffer.duration*1000);
  document.querySelector('#progressFill').style.width=(AU.buffer?pos/AU.buffer.duration*100:0)+'%';
}
document.querySelector('#btnMotion').setAttribute('aria-pressed',String(reducedMotion));
document.querySelector('#btnMotion').textContent=reducedMotion?'轻动效':'完整动效';
renderWaveform();syncSideStrip();
let hiddenWasPlaying=false;
document.addEventListener('visibilitychange',async()=>{
  if(!AU.ctx)return;
  if(document.hidden){hiddenWasPlaying=AU.ctx.state==='running'&&!transportPaused;await AU.ctx.suspend();}
  else if(hiddenWasPlaying&&!transportPaused){AU.audioLast=AU.ctx.currentTime;lastT=performance.now();await AU.ctx.resume();hiddenWasPlaying=false;}
});

const MOTION_CATALOG={push:'交替推步',coast:'双脚滑行',walk:'自由走动',frontLeg:'前抬腿低滑',upright:'直立轻点脚',arabesque:'单脚燕式平衡',crouch:'深蹲踏步',spin:'腾空整圈旋转',spinUp:'腾空半圈转身',stand:'站立呼吸',lookUp:'抬头望天',lookAround:'左右环顾',scratchHead:'挠头',cough:'掩口轻咳',stretch:'伸展双臂',tapFoot:'站立点脚'};
const motionLibrary=document.querySelector('#motionLibrary'),motionGrid=document.querySelector('#motionGrid');
for(const [type,name]of Object.entries(MOTION_CATALOG)){const card=document.createElement('article');card.className='motion-card';const c=document.createElement('canvas');c.dataset.motion=type;c.setAttribute('aria-label',name);const p=document.createElement('p');p.textContent=name;const small=document.createElement('small');small.textContent=(MOVE_DEFS[type].stand?'站立小动作':'滑行动作')+' / '+type;card.append(c,p,small);motionGrid.append(card);}
document.querySelector('#btnLibrary').addEventListener('click',()=>{motionLibrary.showModal();drawMotionLibrary(performance.now()/1000);});
document.querySelector('#closeLibrary').addEventListener('click',()=>motionLibrary.close());
function drawMotionLibrary(now){
 for(const c of motionGrid.querySelectorAll('canvas')){
  const width=c.clientWidth,height=c.clientHeight;if(!width||!height)continue;const scaleD=Math.min(2,devicePixelRatio||1);if(c.width!==Math.round(width*scaleD)){c.width=Math.round(width*scaleD);c.height=Math.round(height*scaleD);}
  const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,c.width,c.height);
  const saved=[sk.phase,sk.walkPhase,sk.amp,sk.z],type=c.dataset.motion,dur=MOVE_DEFS[type].dur[0],t=reducedMotion?dur*.55:now%Math.min(8,dur);
  sk.phase=now*6.6;sk.walkPhase=now*5;sk.amp=1;sk.z=0;const spec=poseSpecFor(type,t),pose=buildPose(spec);[sk.phase,sk.walkPhase,sk.amp,sk.z]=saved;
  const [gx,gy]=pose.ground,k=Math.min(height*.70/pose.u,width*.57/pose.u);g.setTransform(scaleD*k,0,0,scaleD*k,scaleD*(width*.5-gx*k),scaleD*(height*.88-gy*k));
  drawPose(g,pose,q=>[q[0]+q[2]*.7,q[1]+q[2]*.3],'#dcbcc7');drawPose(g,pose,q=>[q[0],q[1]-q[2]],null);
 }
}
/* ---------- Loop ---------- */
let lastT=performance.now(),lastDraw=0,paused=false,clockRecoveries=0;
function loop(t){
  // RAF timestamps can predate a main-thread stall; sample real time on entry.
  const entered=performance.now();const raw=Math.max(0,(entered-lastT)/1000);lastT=entered;
  const active=!paused&&!document.hidden&&!transportPaused&&(!reducedMotion||AU.enabled);
  if(active){
    let recovered=false;
    if(raw>0.25&&AU.src&&AU.ctx.state==='running'){
      const actual=AU.srcPos+grooveRate*(AU.ctx.currentTime-AU.audioLast);pos=Math.max(0,Math.min(songDuration(),actual));grooveR=rFromPos(pos);setRadius(grooveR);AU.srcPos=pos;AU.audioLast=AU.ctx.currentTime;
      // The source clock already includes the gap. Do not integrate it twice.
      angle-=rpmNow/60*TAU*Math.max(0,raw-0.001);clock+=Math.max(0,raw-0.001);prevLocalAng=null;recovered=true;clockRecoveries++;
    }
    let remaining=recovered?0.001:Math.min(raw,0.25);while(remaining>0){const dt=Math.min(0.025,remaining);update(dt);remaining-=dt;}audioFrame(raw);
  }
  if(t-lastDraw>(reducedMotion?65:12)){draw();hud();if(motionLibrary.open)drawMotionLibrary(entered/1000);lastDraw=t;}
  requestAnimationFrame(loop);
}
window.addEventListener('resize', layout);
if (window.ResizeObserver) new ResizeObserver(() => placeHud()).observe(document.querySelector('.hud'));
document.documentElement.classList.add('galaxy');layout(); applyTheme(galaxyTheme);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);   // credit width changes once fonts load
requestAnimationFrame(loop);

window.__groove = { flight:()=>galaxyScene()?{landingBursts:impactStars.length,speed:orbitSpeed,near:flight.flybys.length,impact:flight.impact,ringPhase,ringOffset:ringY()-cy,skyTravel,mistTravel}:null, catalogue:()=>Object.keys(MOTION_CATALOG), motion:()=>({time:soundTime,elements:elementState,pose:currentPoseSpec(),feet:footPositions(),lyric:lyricAt(lyricLines,soundTime),lyricSource}),analysis:()=>AU.analysis, rhythm:()=>({analysis:AU.analysis?{bpm:AU.analysis.bpm,confidence:AU.analysis.confidence,mode:AU.analysis.mode,beats:AU.analysis.beats.length,onsets:AU.analysis.onsets.length}:null,sample:beatState,events:beatEvents,dots:beatDots,move:move.type,phase:sk.phase,sync:syncEnabled,reduced:reducedMotion,paused:transportPaused}), resources:()=>({contextTime:AU.ctx?.currentTime||0,clockRecoveries,pcmBytes:storedBytes(),budget:MEMORY_BUDGET,generation:owner.generation,pending:pendingTrack?.name||null,failure:loadFailure?.name||null,context:AU.ctx?.state}), get state() { return { zone, needleOn, pos, r: Math.hypot(sk.x, sk.y), scratching, air: sk.air, rpmNow, trail: trails[0].length, src: !!AU.src, buffer: !!AU.buffer, enabled: AU.enabled }; },
  toScreen, toPlane, skScreen: () => [...toScreen(sk.x, sk.y), skH], props: () => props,
  // frame-stepping for side-by-side checks against the reference video
  pause: v => { paused = v; }, step: (n, dt) => { for (let i = 0; i < n; i++) update(dt); draw(); hud(); }, jump, landT: () => landT, clock: () => clock, place: (x, y) => { sk.x = x; sk.y = y; grooveR = null; }, audio: () => ({ rate: grooveRate, dir: AU.srcDir, src: !!AU.src, rev: !!AU.revBuffer, revCh: AU.revBuffer && AU.revBuffer.numberOfChannels, sr: AU.buffer && AU.buffer.sampleRate, ch: AU.buffer && AU.buffer.numberOfChannels, dur: AU.buffer && AU.buffer.duration, skipping: scratching, notice: AU.notice && AU.notice.text }), theme: () => theme.id, track: () => ({ index: trackIndex, loading: !!AU.loading, dur: AU.buffer && AU.buffer.duration, progress: trackProgress.slice(), requested: TRACKS.map((_, i) => !!trackBytes[i]) }), selectTrack, meta: () => ({ title: songMeta.title, artist: songMeta.artist, sub: songMeta.sub, roller: !!songMeta.roller }), mood: () => moodInfo,
  move: () => ({ type: move.type, t: move.t, heading: [sk.hx, sk.hy], pos: [sk.x, sk.y], dots: dots.length }), forceMove: (type, dur) => { move.forced = type || null; move.forcedDur = dur; }, recentLines: sec => trails.slice(0, 2).map(tr => tr.filter(q => clock - q.t < sec).length), input: () => { lastInputT = clock; } };
})();
