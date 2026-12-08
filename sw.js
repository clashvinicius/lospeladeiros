// ============================================================
//  Service Worker — Los Peladeiros
//  Estratégia: NETWORK-FIRST (rede primeiro, cache como reserva)
//  -> Online: sempre carrega a versão mais nova do servidor.
//  -> Offline: serve a última versão que ficou no cache.
//
//  IMPORTANTE: ao publicar uma atualização, troque o número da
//  versão abaixo (ex: v1 -> v2). Isso limpa o cache antigo.
// ============================================================
const CACHE_VERSION = 'la-pelada-v4';

// Arquivos do "esqueleto" do app que devem funcionar offline.
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './logo.png'
];

// Instala e pré-carrega o esqueleto do app.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => Promise.all(
        // 🔧 Não usa cache.addAll() puro aqui: ele deixa o navegador decidir
        // se busca da rede ou do cache HTTP dele mesmo, e se já tinha uma
        // cópia velha guardada (ex.: de antes dessa atualização existir),
        // essa cópia velha entrava direto no cache NOVO do Service Worker —
        // ou seja, mesmo trocando a versão (v2 -> v3), o "esqueleto" podia
        // nascer com um index.html desatualizado. Buscando um por um com
        // { cache: 'reload' }, força ir na rede de verdade em cada arquivo.
        APP_SHELL.map((url) =>
          fetch(url, { cache: 'reload' }).then((res) => cache.put(url, res)).catch(() => {})
        )
      ))
  );
  self.skipWaiting();
});

// Remove caches de versões antigas.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Network-first: tenta a rede; se falhar (offline), usa o cache.
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Só lida com GET. Deixa POST/PUT (ex: Firebase) passarem direto.
  if (req.method !== 'GET') return;

  // Não intercepta chamadas do Firebase/Google (precisam ir sempre à rede).
  const url = new URL(req.url);
  if (/firebase|firestore|googleapis|gstatic|google\.com/.test(url.hostname)) return;

  event.respondWith(
    // 🔧 cache:'reload' força o navegador a ignorar o cache HTTP dele mesmo
    // (o cache "de baixo nível" do Chrome/Safari, diferente do cache do
    // Service Worker) e ir buscar de verdade no servidor. Sem isso, um
    // "network-first" pode continuar devolvendo uma resposta antiga porque
    // o próprio navegador respondeu do cache dele antes de a rede ser
    // consultada — foi exatamente esse o motivo de uma atualização não
    // chegar em alguns aparelhos mesmo com o app "tentando" pegar a rede.
    fetch(req, { cache: 'reload' })
      .then((res) => {
        // Guarda uma cópia atualizada no cache.
        const copy = res.clone();
        caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});

// ============================================================
//  PUSH NOTIFICATIONS — tratadas direto pela Web Push API nativa
//  do navegador (sem o SDK do Firebase Messaging aqui dentro).
//
//  POR QUE A MUDANÇA:
//  O SDK do Firebase Messaging tenta decidir sozinho se entrega
//  a notificação pro Service Worker (app fechado/2º plano, via
//  onBackgroundMessage) ou pra página aberta (via onMessage no
//  index.html) — e essa decisão depende de checar se alguma aba
//  está "visível" no momento. Em PWA instalado no Android, essa
//  checagem é instável: às vezes os DOIS caminhos disparam ao
//  mesmo tempo, e o usuário vê 2 notificações pro mesmo aviso —
//  uma "vazia" (sem título/mensagem certos) e outra com o
//  conteúdo correto. No iOS/Safari, o SDK do Firebase às vezes
//  nem consegue montar a notificação a partir do payload
//  recebido, e aparece só o nome do app, sem título nem mensagem.
//
//  A CORREÇÃO: o Service Worker ouve diretamente o evento nativo
//  'push' (que todo navegador entrega sozinho, sem depender do
//  SDK do Firebase) e é ELE MESMO quem monta e mostra a
//  notificação — sempre da mesma forma, sempre uma única vez,
//  em qualquer plataforma.
// ============================================================
self.addEventListener('push', (event) => {
  let dados = {};
  try {
    const payload = event.data ? event.data.json() : {};
    // Aceita tanto o formato { data: {...} } (o que a Netlify Function manda)
    // quanto um payload "solto" direto na raiz, por segurança.
    dados = (payload && payload.data) ? payload.data : (payload || {});
  } catch (e) {
    dados = {};
  }

  const title = dados.title || 'Los Peladeiros';
  const body  = dados.body  || '';
  const url   = dados.url   || './index.html#notificacoes';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './logo.png',
      badge: './logo.png',
      // 🔒 "tag" igual pro mesmo título+mensagem: se por algum motivo o
      // mesmo push chegar mais de uma vez, o navegador substitui a
      // notificação existente em vez de empilhar uma segunda igual.
      tag: (title + '|' + body).slice(0, 100),
      data: { url }
    })
  );
});

// Ao tocar na notificação, abre o app direto na Central de Notificações
// (ou foca na aba já aberta e navega até lá).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './index.html#notificacoes';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes('index.html') && 'focus' in client) {
          client.postMessage({ tipo: 'abrir-notificacoes' });
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
