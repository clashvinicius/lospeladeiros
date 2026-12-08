// ============================================================
//  Netlify Function — Los Peladeiros
//  Substitui a Cloud Function do Firebase (que exige plano
//  pago). Roda de graça na infraestrutura do próprio Netlify.
//
//  O QUE ELA FAZ:
//  Recebe um pedido (título + mensagem + pelada) vindo direto
//  do botão "Avisar Todos os Jogadores", busca os tokens de
//  celular salvos daquela pelada no Firestore, e manda o push
//  de verdade pra cada um via Firebase Cloud Messaging.
// ============================================================
const { getApps, initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

// Inicializa o Firebase Admin uma única vez (usando a chave de
// serviço guardada como variável de ambiente no Netlify).
if (!getApps().length) {
  initializeApp({
    credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
  });
}

const db = getFirestore();
const messaging = getMessaging();

exports.handler = async (event) => {
  // Só aceita POST
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  // Proteção simples: só aceita o pedido se vier com a chave secreta certa.
  // Isso evita que qualquer pessoa de fora chame essa function e
  // mande notificação pra todo mundo sem autorização.
  const chaveEnviada = event.headers['x-admin-key'];
  if (!chaveEnviada || chaveEnviada !== process.env.ADMIN_NOTIFY_KEY) {
    return { statusCode: 401, body: JSON.stringify({ erro: 'Não autorizado' }) };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ erro: 'JSON inválido' }) };
  }

  const { peladaId, title, body } = payload;
  if (!peladaId || !title || !body) {
    return { statusCode: 400, body: JSON.stringify({ erro: 'Campos obrigatórios: peladaId, title, body' }) };
  }

  try {
    // Busca todos os tokens de celular salvos para essa pelada
    const tokensSnap = await db.collection('peladas').doc(peladaId).collection('fcm_tokens').get();

    if (tokensSnap.empty) {
      return { statusCode: 200, body: JSON.stringify({ enviados: 0, mensagem: 'Nenhum token cadastrado' }) };
    }

    const tokensBrutos = tokensSnap.docs.map((d) => d.data().token).filter(Boolean);
    // Remove duplicados — se por algum motivo o mesmo celular tiver mais de
    // um registro salvo com o token idêntico, evita mandar o push 2x pra ele.
    const tokens = [...new Set(tokensBrutos)];

    const message = {
      // Importante: usamos "data" (não "notification") de propósito. Se o
      // payload tivesse um campo "notification", o próprio navegador exibe
      // a notificação sozinho automaticamente E o nosso código no sw.js
      // também mostra — resultando em duas notificações duplicadas pro
      // mesmo aviso. Com "data", só o nosso código decide exibir, uma vez.
      data: {
        title: String(title),
        body: String(body),
        url: '/index.html#notificacoes'
      },
      webpush: {
        fcmOptions: { link: '/index.html#notificacoes' }
      },
      tokens
    };

    // Mapa token -> lista de IDs de documento (pode ter mais de um documento
    // com o mesmo token, por isso usamos uma lista em vez de um id só)
    const docsPorToken = {};
    tokensSnap.docs.forEach((d) => {
      const t = d.data().token;
      if (!t) return;
      (docsPorToken[t] = docsPorToken[t] || []).push(d.id);
    });

    const response = await messaging.sendEachForMulticast(message);

    // Remove tokens inválidos/expirados automaticamente (remove TODOS os
    // documentos que compartilhavam aquele token, não só o primeiro)
    const idsParaRemover = [];
    response.responses.forEach((res, idx) => {
      if (!res.success) {
        const code = res.error && res.error.code;
        if (
          code === 'messaging/invalid-registration-token' ||
          code === 'messaging/registration-token-not-registered'
        ) {
          const tokenInvalido = tokens[idx];
          (docsPorToken[tokenInvalido] || []).forEach((id) => idsParaRemover.push(id));
        }
      }
    });

    if (idsParaRemover.length) {
      await Promise.all(
        idsParaRemover.map((id) =>
          db.collection('peladas').doc(peladaId).collection('fcm_tokens').doc(id).delete()
        )
      );
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ enviados: response.successCount, falhas: response.failureCount })
    };
  } catch (err) {
    console.error('Erro ao enviar notificação:', err);
    return { statusCode: 500, body: JSON.stringify({ erro: 'Falha ao enviar notificação' }) };
  }
};
