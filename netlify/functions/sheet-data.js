// Função serverless (Netlify Functions) que lê planilhas do Google Sheets
// usando uma Conta de Serviço do Google, para que as planilhas em si
// possam ficar PRIVADAS (sem "qualquer pessoa com o link").
//
// O site nunca mais fala diretamente com a API do Google Sheets nem
// carrega uma API key pública — ele só fala com esta função, que decide
// o que pode ser lido.

const { google } = require('googleapis');

// Nomes lógicos -> IDs reais das planilhas. O cliente (site) nunca manda
// o ID real, só o nome lógico ("fechamento" ou "caixa").
const SHEETS = {
  fechamento: '1oitgY0ktqJs32Uk0YIZDRFUxC1PWe1OHnfKLsry3Scg',
  caixa:      '1Q1eVduikyXdSa0_G766Nh33laoTTVyeSnAnPvBEXg7E',
};

let cachedAuth = null;

async function getAuth() {
  if (cachedAuth) return cachedAuth;
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON não configurado no Netlify.');
  const creds = JSON.parse(raw);
  const auth = new google.auth.JWT(
    creds.client_email,
    null,
    creds.private_key,
    ['https://www.googleapis.com/auth/spreadsheets.readonly']
  );
  await auth.authorize();
  cachedAuth = auth;
  return auth;
}

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  };

  try {
    // Trava simples: exige um token combinado, só pra evitar que a função
    // fique aberta pra qualquer um que ache a URL por acaso. Não é uma
    // autenticação forte (o token vai no JS do site), mas evita scraping
    // casual/automatizado da API.
    const expectedToken = process.env.SITE_FUNCTION_TOKEN;
    const givenToken = event.headers['x-site-token'] || (event.queryStringParameters || {}).token;
    if (expectedToken && givenToken !== expectedToken) {
      return { statusCode: 403, headers, body: JSON.stringify({ error: 'Acesso negado.' }) };
    }

    const { sheet, range } = event.queryStringParameters || {};
    const spreadsheetId = SHEETS[sheet];
    if (!spreadsheetId || !range) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Parâmetros inválidos.' }) };
    }

    const auth = await getAuth();
    const sheetsApi = google.sheets({ version: 'v4', auth });
    const res = await sheetsApi.spreadsheets.values.get({ spreadsheetId, range });

    return { statusCode: 200, headers, body: JSON.stringify({ values: res.data.values || [] }) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message || 'Erro desconhecido.' }) };
  }
};
