/*
 * What a visitor sets in the Tweak panel. It is kept in this browser and used by both demos: the panel writes it, and
 * the pages in site/ read it, also while they are open in another tab.
 */
const KEY = 'depth-map-transition-demo';

export function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
    // the default from 0.7.7 to 0.8.1, saved along with other changes. Newer saves have a version, so there it was chosen
    if (!saved.v && saved.settings?.seconds === 2.14) delete saved.settings.seconds;
    return saved;
  } catch { return {}; }
}

export function write(settings, mark, logo) {
  const keep = (extra) => localStorage.setItem(KEY, JSON.stringify({ v: 2, settings, mark, ...extra }));
  try { keep(logo && { logo: logo.src ?? logo.toDataURL() }); } catch { try { keep(); } catch { /* private window */ } }
}

/** Put saved tweaks on a transition. Resolves with the mark and, if there is one, the visitor's logo. */
export async function apply(stage, { settings = {}, mark, logo } = read()) {
  try { stage.set(settings); } catch { /* an old or broken save: keep the defaults */ }
  let image = null;
  if (/^data:image\//.test(logo ?? '')) {
    image = new Image();
    image.src = logo;
    try { await image.decode(); } catch { image = null; }
  }
  const known = mark === 'logo' ? (image ? 'logo' : 'bar') : ['dot', 'plus'].includes(mark) ? mark : 'bar';
  stage.setMark(known === 'logo' ? image : known);
  return { mark: known, logo: image };
}

/** Follow changes that are made in another tab. */
export function follow(stage) { addEventListener('storage', (event) => { if (event.key === KEY || event.key === null) void apply(stage, { ...read() }); }); }
