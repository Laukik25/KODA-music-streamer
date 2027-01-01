export const modes = ['Normal', 'Driving', 'Gym', 'Study', 'Sleep', 'Party', 'Family'] as const;
export const skins = ['Midnight', 'Aurora', 'Vinyl', 'Minimal', 'Immersive', 'Retro'] as const;
export const actions = [
  'Off',
  'Like',
  'Play / pause',
  'Next',
  'Previous',
  'Forward 10s',
  'Back 10s',
  'Queue',
  'Lyrics',
  'Minimize',
  'Tools',
] as const;
export const languages = [
  'Hindi',
  'Marathi',
  'English',
  'Punjabi',
  'Tamil',
  'Telugu',
  'Bengali',
  'Gujarati',
  'Kannada',
  'Malayalam',
];
export const patterns: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Bollywood: [3, 3, 2, 0, -1, 2, 3, 1, 2, 2],
  Acoustic: [1, 2, 2, 0, 0, 1, 2, 3, 2, 0],
  Rock: [4, 3, 1, 0, -1, 0, 2, 3, 4, 4],
  EDM: [5, 4, 2, 0, -2, -1, 1, 2, 4, 3],
  Vocal: [-2, -2, -1, 0, 2, 4, 3, 2, 1, 0],
};
export const accents = ['#FF5779', '#82E6B3', '#AD9BFF', '#FFBE6B', '#72CEFF', '#FFFFFF'];
export const outputs = ['Speaker', 'Wired', 'Bluetooth'] as const;
export type Output = (typeof outputs)[number];
export type Mode = (typeof modes)[number];
export type Action = (typeof actions)[number];
export const gestureLabels = {
  left: 'Swipe left',
  right: 'Swipe right',
  up: 'Swipe up',
  down: 'Swipe down',
  pair: 'Two fingers vertically',
  tapLeft: 'Double tap left',
  tapMiddle: 'Double tap centre',
  tapRight: 'Double tap right',
  hold: 'Hold artwork',
  shake: 'Shake while open',
};
export type Gesture = keyof typeof gestureLabels;
const gestures: Record<Gesture, Action> = {
  left: 'Next',
  right: 'Previous',
  up: 'Queue',
  down: 'Minimize',
  pair: 'Play / pause',
  tapLeft: 'Back 10s',
  tapMiddle: 'Like',
  tapRight: 'Forward 10s',
  hold: 'Tools',
  shake: 'Off',
};
export type Profile = { bands: number[]; bass: number; level: boolean };
const profile = (): Profile => ({ bands: [...patterns.Flat], bass: 0, level: false });
const profiles: Record<Output, Profile> = { Speaker: profile(), Wired: profile(), Bluetooth: profile() };
export const defaults = {
  mode: 'Normal' as Mode,
  skin: 'Midnight' as (typeof skins)[number],
  accent: accents[0],
  dynamic: false,
  reduce: false,
  compact: false,
  visualizer: false,
  art: 100,
  gestures,
  haptic: true,
  edge: true,
  swipeQueue: true,
  profiles,
  fade: 0,
  sleepFade: 15,
  speed: 1,
  smart: true,
  avoid: true,
  discovery: 40,
  languages: [] as string[],
  blocked: [] as string[],
  artists: [] as string[],
  followed: [] as { id: string; name: string; image: string }[],
  releaseAlerts: false,
  familyFilter: false,
  dataSaver: false,
  lowMemory: false,
  batterySaver: false,
  autoBattery: true,
  adaptive: true,
  quality: 0,
  cacheMB: 100,
  preload: true,
  recovery: true,
  privateMode: false,
  lock: false,
  resume: true,
  night: false,
  car: false,
  offer: true,
  protect: true,
  autoBackup: true,
  favourite: 'liked',
  lyricSize: 30,
  lyricShift: 0,
  words: true,
  offsets: {} as Record<string, number>,
  workout: 30,
  focus: 25,
  breaks: 5,
};
export type Prefs = typeof defaults;
const ranges: Record<string, [number, number]> = {
  art: [60, 100],
  fade: [0, 8],
  sleepFade: [0, 60],
  speed: [0.5, 2],
  discovery: [0, 100],
  quality: [0, 512],
  cacheMB: [10, 2048],
  lyricSize: [18, 44],
  lyricShift: [-10, 10],
  workout: [5, 180],
  focus: [5, 90],
  breaks: [1, 30],
};
export function preferences(value: unknown): Prefs {
  const out = {
    ...defaults,
    gestures: { ...gestures },
    profiles: { ...profiles },
    offsets: {} as Record<string, number>,
  };
  if (!value || typeof value !== 'object') return out;
  const raw = value as Record<string, any>;
  for (const [key, fallback] of Object.entries(defaults)) {
    const v = raw[key];
    if (typeof fallback === 'boolean' && typeof v === 'boolean') Object.assign(out, { [key]: v });
    if (typeof fallback === 'number' && Number.isFinite(v)) {
      const [min, max] = ranges[key];
      Object.assign(out, { [key]: Math.max(min, Math.min(max, v)) });
    }
  }
  if (Array.isArray(raw.followed)) {
    const seen = new Set<string>();
    out.followed = raw.followed.slice(0, 300).flatMap((a: any) => {
      if (
        !a ||
        typeof a.name !== 'string' ||
        !a.name.trim() ||
        typeof a.id !== 'string' ||
        !/^([a-z0-9_-]{1,100})?$/i.test(a.id)
      )
        return [];
      const key = a.id || a.name.toLowerCase();
      if (seen.has(key)) return [];
      seen.add(key);
      return [
        {
          id: a.id,
          name: a.name.slice(0, 160),
          image: typeof a.image === 'string' && /^https:\/\//i.test(a.image) ? a.image.slice(0, 1024) : '',
        },
      ];
    });
  }
  if (modes.includes(raw.mode)) out.mode = raw.mode;
  if (skins.includes(raw.skin)) out.skin = raw.skin;
  if (accents.includes(raw.accent)) out.accent = raw.accent;
  if (typeof raw.favourite === 'string') out.favourite = raw.favourite.slice(0, 150);
  for (const key of Object.keys(gestures) as Gesture[]) {
    const action = raw.gestures?.[key];
    if (actions.includes(action)) out.gestures[key] = action;
  }
  for (const key of ['languages', 'blocked', 'artists'] as const) {
    if (Array.isArray(raw[key]))
      out[key] = [
        ...new Set<string>(
          raw[key]
            .slice(0, 1000)
            .filter(
              (v: unknown) =>
                typeof v === 'string' &&
                v &&
                v.length <= 300 &&
                (key !== 'languages' || languages.includes(v))
            )
        ),
      ];
  }
  for (const [id, offset] of Object.entries(
    raw.offsets && typeof raw.offsets === 'object' && !Array.isArray(raw.offsets) ? raw.offsets : {}
  ).slice(-500)) {
    if (typeof offset === 'number' && Number.isFinite(offset) && id.length < 200 && id !== '__proto__')
      out.offsets[id] = Math.max(-10, Math.min(10, offset));
  }
  for (const route of outputs) {
    const p = raw.profiles?.[route];
    if (Array.isArray(p?.bands) && p.bands.length === 10 && p.bands.every(Number.isFinite)) {
      out.profiles[route] = {
        bands: p.bands.map((v: number) => Math.max(-9, Math.min(9, v))),
        level: p.level === true,
        bass: Number.isFinite(p.bass) ? Math.max(0, Math.min(6, p.bass)) : 0,
      };
    }
  }
  return out;
}
export function policy(p: Prefs, battery: number, metered: boolean) {
  const saving = p.batterySaver || (p.autoBattery && battery >= 0 && battery <= 15);
  const lean = saving || p.lowMemory || p.dataSaver;
  const quality = p.dataSaver ? 96 : p.adaptive && metered ? 128 : p.quality;
  return {
    saving,
    lean,
    ahead: !p.preload ? 1 : lean ? 4 : 25,
    bitrate: p.quality && quality ? Math.min(p.quality, quality) : quality,
    fade: lean || p.mode === 'Sleep' ? 0 : p.mode === 'Party' ? p.fade || 4 : p.fade,
    motion: !p.reduce && !lean && !['Driving', 'Sleep'].includes(p.mode),
  };
}
