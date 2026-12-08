// ============================================================
//  Gerador do arquivo .env local (só para testes com `netlify dev`)
//  Isso NÃO vai para o site publicado — é só pro seu computador.
// ============================================================
const fs = require('fs');

// 1) Troque o caminho abaixo pelo caminho REAL do arquivo .json que
//    você baixou do Firebase (Configurações do Projeto > Contas de
//    Serviço > Gerar nova chave privada). Geralmente fica em Downloads.
//    Dica: no Explorador de Arquivos, clique com botão direito no
//    arquivo .json > Propriedades, pra copiar o caminho certinho.
const CAMINHO_DO_JSON = 'C:\\Users\\viinn\\Downloads\\lapeladeiro-firebase-adminsdk-fbsvc-fde6b12729.json';

// 2) Troque pela mesma senha que você já cadastrou no Netlify
const ADMIN_NOTIFY_KEY = 'Gury1234##';

try {
  const conteudo = fs.readFileSync(CAMINHO_DO_JSON, 'utf8');
  const compactado = JSON.stringify(JSON.parse(conteudo)); // vira uma linha só, sem perder os dados

  const linhas =
    `FIREBASE_SERVICE_ACCOUNT='${compactado}'\n` +
    `ADMIN_NOTIFY_KEY='${ADMIN_NOTIFY_KEY}'\n`;

  fs.writeFileSync('.env', linhas);
  console.log('✅ Arquivo .env criado com sucesso na pasta atual!');
} catch (err) {
  console.error('❌ Deu erro:', err.message);
  console.error('Confira se o CAMINHO_DO_JSON está certo (copie e cole o caminho real do arquivo baixado).');
}
