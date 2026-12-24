/*
 * Guarda a interface para ela abrir sem rede, e mostra os avisos fora da tela. Não guarda nada do jogo: estado, sala e
 * jogadas passam direto. O build troca as marcas abaixo pela lista de arquivos e por um resumo dela.
 */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const BRAND = '__BRAND__';

const SHELL = `interface-${VERSION}`;
/** Onde a página anota a última sala, para o clique em um aviso abrir nela. Fica só neste aparelho. */
const NOTES = 'anotacoes';
const LAST_ROOM = '/__ultima-sala';
const NAVIGATION_TIMEOUT_MS = 4000;

const TEXTS = {
  TURN: 'É sua vez.',
  TRADE: 'Você recebeu uma proposta.',
  AUCTION: 'Um leilão começou.',
  SOON: 'Faltam 30 segundos para o jogo concluir o seu turno.',
  OVER: 'A partida terminou.',
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== SHELL && name !== NOTES).map((name) => caches.delete(name))))
      .then(() => clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (FILES.includes(url.pathname)) event.respondWith(caches.match(url.pathname).then((saved) => saved ?? fetch(request)));
});

/** A página mais nova, se o servidor responder logo. Senão, a guardada: ela avisa que está sem conexão e tenta voltar. */
async function openPage(request) {
  const saved = () => caches.match('/');
  let timer;
  const tooLate = new Promise((done) => {
    timer = setTimeout(done, NAVIGATION_TIMEOUT_MS);
  });
  try {
    const response = await Promise.race([fetch(request), tooLate]);
    // Com o servidor desligado, o túnel ou o proxy responde por ele com um erro 5xx.
    if (response && response.status < 500) return response;
    return (await saved()) ?? response ?? (await fetch(request));
  } catch (error) {
    const page = await saved();
    if (page) return page;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('push', (event) => {
  event.waitUntil(notify(event.data));
});

async function notify(data) {
  let kind;
  try {
    kind = data.json().kind;
  } catch {
    return;
  }
  if (!Object.hasOwn(TEXTS, kind)) return;
  // O servidor já não avisa quem está olhando, mas a pessoa pode ter voltado enquanto o aviso viajava.
  const pages = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (pages.some((page) => page.focused && page.visibilityState === 'visible')) return;
  // A mesma etiqueta: um aviso novo toma o lugar do anterior, que já não vale.
  await self.registration.showNotification(BRAND, {
    body: TEXTS[kind],
    tag: 'mesa',
    renotify: true,
    lang: 'pt-BR',
    icon: '/icone-192.png',
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openRoom());
});

async function openRoom() {
  const pages = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const note = await caches.match(LAST_ROOM);
  const path = note ? await note.text() : '/';
  const page = pages.find(({ url }) => url.endsWith(path)) ?? pages[0];
  if (page) return page.focus();
  return clients.openWindow(path);
}
