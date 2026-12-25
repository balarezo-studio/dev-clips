// The one update window of every Balarezo Studio app for Windows: the same steps, words and look in each.
// Plain JavaScript in a shadow root, so the styles of the app and these never touch. How to connect it: ../README.md
const TEXTS = {
  en: {
    checking: 'Checking for updates…', close: 'Close', cancel: 'Cancel', done: 'Done', retry: 'Try again', back: 'Back',
    latest: 'You have the latest version', latestDetail: '{app} {v} is up to date.',
    available: 'Version {v} is available', availableDetail: 'You have {app} {old}. Download: {size}.', whatsNew: 'What’s new', install: 'Install',
    changed: 'The terms changed. Read them before you install.', same: 'The terms you accepted still apply.',
    agree: 'I accept the {terms} and the {privacy}.', terms: 'terms and conditions', privacy: 'privacy policy', legalTitle: 'Terms and privacy', termsTab: 'Terms', privacyTab: 'Privacy',
    installing: 'Installing version {v}', progress: '{done} of {total}', checkingFiles: 'Checking the files…', keepUsing: 'Your files are not touched.',
    ready: 'Restart to finish', readyDetail: 'Version {v} is ready. If you choose later, it starts the next time you open {app}.', now: 'Restart now', later: 'Later',
    restarting: 'Restarting…', updated: '{app} is now version {v}', scheduled: 'The update enters when you close {app}',
    welcome: 'Before you start', accept: 'Accept', decline: 'Exit', download: 'Open download page',
    failed: 'Could not update', kept: ' Your version still works.',
    errors: {
      offline: 'There is no connection to the internet. Check it and try again.', server: 'The update page did not answer as expected. Try again later.',
      damaged: 'The download was not complete or was changed, so it was not installed. Try again.', disk: 'There is not enough space on the disk. Free some space and try again.',
      denied: 'Windows did not give permission to change the app folder.', busy: 'The files of the app are in use. Close its other windows and try again.', failed: 'Something went wrong. The details are in the update log.',
    },
  },
  es: {
    checking: 'Buscando actualizaciones…', close: 'Cerrar', cancel: 'Cancelar', done: 'Listo', retry: 'Reintentar', back: 'Volver',
    latest: 'Tienes la última versión', latestDetail: '{app} {v} está al día.',
    available: 'La versión {v} está disponible', availableDetail: 'Tienes {app} {old}. Descarga: {size}.', whatsNew: 'Novedades', install: 'Instalar',
    changed: 'Los términos cambiaron. Léelos antes de instalar.', same: 'Siguen valiendo los términos que aceptaste.',
    agree: 'Acepto los {terms} y la {privacy}.', terms: 'términos y condiciones', privacy: 'política de privacidad', legalTitle: 'Términos y privacidad', termsTab: 'Términos', privacyTab: 'Privacidad',
    installing: 'Instalando la versión {v}', progress: '{done} de {total}', checkingFiles: 'Revisando los archivos…', keepUsing: 'Tus archivos no se tocan.',
    ready: 'Reinicia para terminar', readyDetail: 'La versión {v} está lista. Si eliges después, empieza la próxima vez que abras {app}.', now: 'Reiniciar ahora', later: 'Después',
    restarting: 'Reiniciando…', updated: '{app} ahora es la versión {v}', scheduled: 'La actualización entra cuando cierres {app}',
    welcome: 'Antes de empezar', accept: 'Aceptar', decline: 'Salir', download: 'Abrir la página de descarga',
    failed: 'No se pudo actualizar', kept: ' Tu versión sigue funcionando.',
    errors: {
      offline: 'No hay conexión a internet. Revísala e inténtalo de nuevo.', server: 'La página de actualizaciones no respondió como se esperaba. Inténtalo más tarde.',
      damaged: 'La descarga llegó incompleta o cambiada, así que no se instaló. Inténtalo de nuevo.', disk: 'No hay espacio suficiente en el disco. Libera espacio e inténtalo de nuevo.',
      denied: 'Windows no dio permiso para cambiar la carpeta de la app.', busy: 'Los archivos de la app están en uso. Cierra sus otras ventanas e inténtalo de nuevo.', failed: 'Algo salió mal. El detalle está en el registro de actualizaciones.',
    },
  },
};

const STYLE = `
:host { --text: #1d1d1f; --muted: #5f5d64; --sheet: linear-gradient(180deg, rgba(255,255,255,.96), rgba(250,244,245,.93)); --field: rgba(120,120,128,.12); --edge: rgba(255,255,255,.95); --line: rgba(0,0,0,.10); --bevel: inset 0 1px 0 #fff; --glyph: #a82020; --error: #c00012; --good: #248a3d; --veil: rgba(40,20,26,.30); --button: rgba(255,255,255,.9); }
:host([theme=dark]) { color-scheme: dark; --text: #f5f5f7; --muted: #b4b2ba; --sheet: linear-gradient(180deg, rgba(66,58,72,.96), rgba(42,36,48,.96)); --field: rgba(255,255,255,.10); --edge: rgba(255,255,255,.20); --line: rgba(255,255,255,.12); --bevel: inset 0 1px 0 rgba(255,255,255,.22); --glyph: #ff7a72; --error: #ff8f88; --good: #4cd471; --veil: rgba(8,5,10,.55); --button: rgba(255,255,255,.12); }
* { box-sizing: border-box; margin: 0; padding: 0; }
dialog { position: fixed; inset: 0; margin: auto; width: min(460px, calc(100vw - 32px)); max-height: calc(100vh / var(--zoom, 1) - 32px); zoom: var(--zoom, 1); border: 1px solid var(--edge); border-radius: 18px; padding: 24px; color: var(--text); background: var(--sheet); backdrop-filter: blur(30px) saturate(180%); box-shadow: var(--bevel), 0 22px 50px rgba(0,0,0,.30), 0 4px 12px rgba(0,0,0,.12); font: 14px/20px Inter, 'Segoe UI Variable', 'Segoe UI', sans-serif; letter-spacing: -.01em; user-select: none; overflow: hidden; }
dialog[open] { display: flex; flex-direction: column; gap: 16px; animation: arrive .22s ease-out; }
dialog.wide { width: min(620px, calc(100vw - 32px)); }
dialog::backdrop { background: var(--veil); animation: fade .2s; }
h1 { font-size: 20px; line-height: 26px; letter-spacing: -.02em; } h2 { font-size: 13px; line-height: 18px; } p, li { color: var(--muted); } .head { display: flex; gap: 14px; align-items: center; } .head p { margin-top: 2px; }
.body { display: flex; flex-direction: column; gap: 16px; min-height: 0; overflow-y: auto; margin: -4px; padding: 4px; } .body > * { flex: none; } .body > .box { flex: 0 1 auto; min-height: min(96px, 40vh); } .body > .box:not(.legal) { max-height: 46vh; }
.sign { flex: none; width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; background: var(--field); color: var(--glyph); } .sign.good { color: var(--good); } .sign.bad { color: var(--error); }
svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.spin { animation: turn .9s linear infinite; }
.box { background: var(--field); border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; min-height: 0; overflow-y: auto; } .box:focus-visible { outline-offset: -2px; } .box ul { padding-left: 18px; display: grid; gap: 4px; } .box li { color: var(--text); }
.legal { height: clamp(320px, 46vh, 560px); user-select: text; } .legal h2:not(:first-child) { margin-top: 10px; }
.tabs { display: flex; align-self: flex-start; background: var(--field); border-radius: 99px; padding: 3px; } .tabs button { height: 28px; padding: 0 16px; color: var(--muted); } .tabs [aria-selected=true] { background: var(--button); color: var(--text); font-weight: 600; box-shadow: 0 1px 4px rgba(0,0,0,.18); }
.agree { display: flex; gap: 10px; align-items: flex-start; } .agree input { flex: none; width: 18px; height: 18px; margin-top: 1px; accent-color: #a82020; } .agree span { color: var(--text); }
button { font: inherit; letter-spacing: inherit; color: inherit; background: none; border: 0; border-radius: 99px; cursor: pointer; } .link { color: var(--glyph); text-decoration: underline; text-underline-offset: 2px; border-radius: 4px; text-align: left; }
.head, .buttons { flex: none; } .buttons { display: flex; flex-wrap: wrap-reverse; justify-content: flex-end; gap: 10px; } .buttons button { height: 40px; white-space: nowrap; padding: 0 20px; font-weight: 600; background: var(--button); border: 1px solid var(--edge); box-shadow: var(--bevel), 0 2px 6px rgba(0,0,0,.12); transition: filter .1s, transform .1s; } .buttons button:enabled:hover { filter: brightness(1.06); } .buttons button:enabled:active { transform: scale(.98); }
.buttons .primary { color: #fff; background: linear-gradient(180deg, #d23a3a, #a82020); border-color: rgba(255,255,255,.28); box-shadow: inset 0 1px 0 rgba(255,255,255,.45), 0 6px 18px rgba(168,32,32,.38); } button:disabled { opacity: .4; cursor: default; }
:focus-visible { outline: 3px solid rgba(210,58,58,.45); outline-offset: 2px; }
.bar { height: 8px; border-radius: 4px; background: var(--field); overflow: hidden; } .bar i { display: block; height: 100%; width: 0; border-radius: 4px; background: linear-gradient(90deg, #a82020, #e0504c); transition: width .15s linear; } .count { display: flex; justify-content: space-between; gap: 12px; font-variant-numeric: tabular-nums; color: var(--muted); font-size: 12.5px; line-height: 17px; }
.toast { zoom: var(--zoom, 1); position: fixed; z-index: 2147483000; right: 20px; bottom: 20px; max-width: min(380px, calc(100vw - 40px)); display: flex; align-items: center; gap: 12px; padding: 12px 18px 12px 12px; border-radius: 18px; border: 1px solid var(--edge); background: var(--sheet); color: var(--text); box-shadow: var(--bevel), 0 8px 24px rgba(0,0,0,.24); font: 600 14px/20px Inter, 'Segoe UI Variable', 'Segoe UI', sans-serif; animation: arrive .22s ease-out; } .toast .sign { width: 32px; height: 32px; border-radius: 10px; }
/* A small window keeps the title and the buttons in sight and scrolls the middle. A big one makes everything a bit larger. */
@media (max-width: 440px) { .buttons button { flex: 1 1 auto; } }
@media (max-height: 440px) { dialog { padding: 14px 16px; max-height: calc(100vh - 16px); } dialog[open], .body { gap: 10px; } h1 { font-size: 17px; line-height: 22px; } .sign { width: 34px; height: 34px; border-radius: 10px; } .head { gap: 10px; } .box { padding: 10px 12px; } .buttons button { height: 34px; } }
@media (min-width: 1900px) and (min-height: 1000px) { :host { --zoom: 1.15; } }
@media (min-width: 2500px) and (min-height: 1300px) { :host { --zoom: 1.3; } }
@keyframes arrive { from { opacity: 0; transform: translateY(8px); } } @keyframes fade { from { opacity: 0; } } @keyframes turn { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { * { animation-duration: .01ms !important; transition: none !important; } .spin { animation: none; } }
`;

const ICONS = {
  wait: '<path d="M12 3a9 9 0 1 0 9 9"/>', good: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', down: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.500M5 20h14"/>',
  bad: '<path d="M12 8v5m0 3.500v.01M10.3 4 2.8 17.200A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.800L13.7 4a2 2 0 0 0-3.4 0Z"/>', restart: '<path d="M20 12a8 8 0 1 1-2.5-5.800M20 3v4.500h-4.5"/>', page: '<path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 0v5h5M9 13h6m-6 4h6"/>',
};

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');

/** Text from outside always enters as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const { class: name, attrs = {}, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (name) node.className = name;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}
function sign(icon, tone = '') {
  const box = el('span', { class: `sign ${tone}`, attrs: { 'aria-hidden': 'true' } });
  box.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" ${icon === 'wait' ? 'class="spin"' : ''}>${ICONS[icon]}</svg>`;
  return box;
}

/**
 * host: what each app provides. See updates.d.ts.
 */
export function createUpdates(host) {
  const lang = () => (TEXTS[host.lang?.()] ? host.lang() : 'en');
  const t = (key, values) => fill(TEXTS[lang()][key], { app: host.app, ...values });
  const size = (bytes) => `${new Intl.NumberFormat(lang(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.max(bytes / 1e6, bytes ? 0.1 : 0))} MB`;
  const root = el('div'), shadow = root.attachShadow({ mode: 'open' });
  shadow.append(el('style', { textContent: STYLE }));
  let dialog = null, onEscape = null, running = null, toastTimer = 0;

  const mount = () => {
    if (!root.isConnected) document.body.append(root);
    root.setAttribute('theme', host.theme?.() ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  };
  function close() { dialog?.remove(); dialog = null; }

  /** One window that changes its content. The first button is the least important and the last one is the main one. */
  function show({ icon, tone, title, detail, body = [], buttons = [], escape, wide }) {
    mount();
    if (!dialog) {
      dialog = el('dialog', { attrs: { 'aria-labelledby': 'title' } });
      dialog.addEventListener('cancel', (e) => { e.preventDefault(); onEscape?.(); });
      shadow.append(dialog);
    }
    onEscape = escape ?? null;
    dialog.className = wide ? 'wide' : '';
    const made = buttons.map(({ text, act, main, off }) => el('button', { type: 'button', class: main ? 'primary' : '', textContent: text, disabled: !!off, onclick: act }));
    dialog.replaceChildren(
      el('div', { class: 'head' }, sign(icon, tone), el('div', { attrs: { role: 'status' } }, el('h1', { id: 'title', textContent: title }), detail ? el('p', { textContent: detail }) : null)),
      ...(body.length ? [el('div', { class: 'body' }, ...body)] : []), ...(made.length ? [el('div', { class: 'buttons' }, ...made)] : []));
    if (!dialog.open) dialog.showModal();
    (made.findLast((b) => !b.disabled) ?? dialog).focus();
    return made;
  }

  function toast(text, good = true) {
    mount();
    clearTimeout(toastTimer);
    shadow.querySelector('.toast')?.remove();
    const box = el('div', { class: 'toast', attrs: { role: 'status' } }, sign(good ? 'good' : 'bad', good ? 'good' : 'bad'), el('span', { textContent: text }));
    shadow.append(box);
    toastTimer = setTimeout(() => box.remove(), good ? 6000 : 12000);
  }

  /** Runs one command of the engine. Gives its last event; the ones before go to `each`. */
  async function engine(command, args = [], each = () => {}) {
    let last = { event: 'error', code: 'failed' }, answered;
    const answer = new Promise((resolve) => { answered = resolve; });
    // Everything but the progress is an answer: no need to wait until the program is gone.
    const mine = running = host.run(command, args, (event) => { last = event; each(event); if (event.event !== 'progress') answered(); });
    try { await Promise.race([mine.done, answer]); } catch { last = { event: 'error', code: 'failed' }; }
    if (running !== mine) return null; // It was cancelled.
    running = null;
    return last;
  }
  function stop() { const old = running; running = null; old?.stop(); close(); }

  function problem(code, again) {
    const errors = TEXTS[lang()].errors;
    show({ icon: 'bad', tone: 'bad', title: t('failed'), detail: (errors[code] ?? errors.failed) + t('kept'), escape: close,
      buttons: [{ text: t('close'), act: close }, ...(host.openDownloadPage && code !== 'offline' ? [{ text: t('download'), act: () => { host.openDownloadPage(); close(); } }] : []), { text: t('retry'), act: again, main: true }] });
  }

  /** The two documents, with a tab for each. */
  function documents(legal, start = 'terms') {
    const text = legal[lang()] ?? legal.en;
    const page = el('div', { class: 'box legal', tabIndex: 0, attrs: { role: 'tabpanel' } });
    const tabs = ['terms', 'privacy'].map((name) => el('button', { type: 'button', textContent: t(`${name}Tab`), attrs: { role: 'tab' }, onclick: () => open(name) }));
    function open(name) {
      tabs.forEach((b, i) => b.setAttribute('aria-selected', String((i === 0) === (name === 'terms'))));
      page.replaceChildren(...text[name].split(/\n\s*\n|\n(?=#)|(?<=^#.*)\n/m).map((s) => s.trim()).filter(Boolean).map((s) => (s.startsWith('#') ? el('h2', { textContent: s.replace(/^#+ /, '') }) : el('p', { textContent: s }))));
      page.scrollTop = 0;
    }
    open(start);
    return [el('div', { class: 'tabs', attrs: { role: 'tablist' } }, ...tabs), page];
  }

  function agreeLine(onChange, onRead) {
    const box = el('input', { type: 'checkbox', id: 'agree', onchange: () => onChange(box.checked) });
    const link = (name) => (onRead ? el('button', { type: 'button', class: 'link', textContent: t(name), onclick: (e) => { e.preventDefault(); onRead(name); } }) : t(name));
    const words = TEXTS[lang()].agree.split(/(\{\w+\})/).map((w) => (w === '{terms}' ? link('terms') : w === '{privacy}' ? link('privacy') : w));
    return { box, line: el('label', { class: 'agree' }, box, el('span', {}, ...words)) };
  }

  /** 1 and 2. The person asks, and only then the app looks. */
  async function check() {
    if (dialog) return;
    show({ icon: 'wait', title: t('checking'), escape: stop, buttons: [{ text: t('cancel'), act: stop }] });
    const answer = await engine('check');
    if (!answer) return;
    if (answer.event === 'latest') show({ icon: 'good', tone: 'good', title: t('latest'), detail: t('latestDetail', { v: answer.version }), escape: close, buttons: [{ text: t('done'), act: close, main: true }] });
    else if (answer.event === 'available') offer(answer);
    else if (answer.event === 'ready') ready(answer.version);
    else problem(answer.code, () => { close(); void check(); });
  }

  /** 3. What is new, and the terms. They are accepted again only when they changed. */
  function offer(update, accepted = false) {
    const body = [];
    if (update.notes?.length) body.push(el('div', { class: 'box', tabIndex: 0 }, el('h2', { textContent: t('whatsNew') }), el('ul', {}, ...update.notes.map((n) => el('li', { textContent: n })))));
    let install = null, agreed = accepted;
    if (update.legal) {
      const { box, line } = agreeLine((yes) => { agreed = yes; install.disabled = !yes; }, (name) => read(update.legal, name, () => offer(update, agreed)));
      box.checked = accepted;
      body.push(el('p', { textContent: t('changed') }), line);
    } else body.push(el('p', { textContent: t('same') }));
    install = show({ icon: 'down', title: t('available', { v: update.version }), detail: t('availableDetail', { old: host.version, size: size(update.bytes) }), body, escape: close,
      buttons: [{ text: t('cancel'), act: close }, { text: t('install'), act: () => { if (update.legal) host.onAccept?.(update.legal.version); void download(update); }, main: true, off: update.legal && !accepted }] })[1];
  }

  function read(legal, tab, back) {
    show({ icon: 'page', title: t('legalTitle'), body: documents(legal, tab), escape: back, wide: true, buttons: [{ text: t('back'), act: back, main: true }] });
  }

  /** 4. The bar shows real bytes. */
  async function download(update) {
    const fillBar = el('i'), bar = el('div', { class: 'bar', attrs: { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': t('installing', { v: update.version }) } }, fillBar);
    const count = el('span'), percent = el('span');
    show({ icon: 'down', title: t('installing', { v: update.version }), detail: t('keepUsing'), body: [el('div', {}, bar), el('div', { class: 'count' }, count, percent)], escape: null, buttons: [{ text: t('cancel'), act: stop }] });
    const last = await engine('install', [], (e) => {
      if (e.event !== 'progress') return;
      const ratio = e.total ? Math.min(1, e.done / e.total) : 1, whole = Math.floor(ratio * 100);
      fillBar.style.width = `${ratio * 100}%`; bar.setAttribute('aria-valuenow', whole); percent.textContent = `${whole} %`;
      count.textContent = ratio < 1 ? t('progress', { done: size(e.done), total: size(e.total) }) : t('checkingFiles');
    });
    if (!last) return;
    if (last.event === 'ready') ready(update.version); else problem(last.code, () => { close(); void check(); });
  }

  /** 5. Now or later. */
  function ready(version) {
    const apply = async (now) => {
      if (now) show({ icon: 'wait', title: t('restarting') });
      const last = await engine('apply', now ? ['--restart'] : []);
      if (last?.event !== 'applying') return problem(last?.code, () => ready(version));
      if (now) return host.quit();
      close(); toast(t('scheduled'));
    };
    const later = () => void apply(false);
    show({ icon: 'restart', title: t('ready'), detail: t('readyDetail', { v: version }), escape: later, buttons: [{ text: t('later'), act: later }, { text: t('now'), act: () => void apply(true), main: true }] });
  }

  return {
    check,
    /** When the app opens: says how the last update ended. It never uses the internet. */
    async start() {
      const last = await engine('resume');
      if (last?.event === 'applying') host.quit();
      else if (last?.event === 'updated') toast(t('updated', { v: last.version }));
      else if (last?.event === 'error' && last.code !== 'failed') toast(`${t('failed')}. ${TEXTS[lang()].errors[last.code] ?? ''}`, false);
    },
    /** The terms and the privacy policy, to read at any time from Settings or About. */
    openLegal(legal, tab) {
      if (!dialog) show({ icon: 'page', title: t('legalTitle'), body: documents(legal, tab), escape: close, wide: true, buttons: [{ text: t('done'), act: close, main: true }] });
    },
    /** The portable has no installer: it asks the first time it opens, and again only if the text changed. */
    askConsent(legal) {
      return new Promise((resolve) => {
        const no = () => { resolve(false); host.quit(); };
        let accept = null;
        const { line } = agreeLine((yes) => { accept.disabled = !yes; });
        accept = show({ icon: 'page', title: t('welcome'), detail: t('legalTitle'), body: [...documents(legal), line], escape: no, wide: true,
          buttons: [{ text: t('decline'), act: no }, { text: t('accept'), act: () => { host.onAccept?.(legal.version); close(); resolve(true); }, main: true, off: true }] })[1];
      });
    },
  };
}
