// Montagem pura (sem I/O) de trechos de argumentos do yt-dlp. Fica separada do
// main.js para poder ser testada sem subir o Electron.
'use strict';

// Tentativas e pausas entre elas; em playlists grandes, espaça as requisições
// para não tomar HTTP 429 do site.
function resilienceArgs({ playlistSize = 0 } = {}) {
  const a = ['--retries', '10', '--fragment-retries', '10', '--retry-sleep', 'exp=1:20'];
  if (playlistSize > 30) a.push('--sleep-requests', '0.75', '--sleep-interval', '5', '--max-sleep-interval', '15');
  return a;
}

// Cloudflare/403: finge ser um navegador. Só usar numa nova tentativa, porque
// exige suporte a curl_cffi no yt-dlp.
function impersonateArgs() { return ['--impersonate', 'chrome']; }

// Lives: "now" (padrão do yt-dlp), "start" (desde o início) ou "wait" (espera a estreia).
function liveArgs(mode) {
  if (mode === 'start') return ['--live-from-start'];
  if (mode === 'wait') return ['--wait-for-video', '15-120'];
  return [];
}

// Um arquivo por capítulo, além do arquivo inteiro.
function chapterArgs(settings = {}) {
  if (!settings.splitChapters) return [];
  return ['--split-chapters', '--output', 'chapter:%(title)s/%(section_number)02d - %(section_title)s.%(ext)s'];
}

// Capa 1:1: recorta o centro da miniatura antes de embutir.
function squareCoverArgs(settings = {}) {
  if (!settings.squareCover) return [];
  return ['--convert-thumbnails', 'jpg', '--ppa', `ThumbnailsConvertor+ffmpeg_o:-c:v mjpeg -vf "crop='min(iw,ih)':'min(iw,ih)'"`];
}

const TIME_RE = /^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/;
function toSeconds(t) {
  const parts = String(t).split(':').map(Number);
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

// Baixar só um trecho. Aceita "90", "1:30" ou "01:02:03"; fim vazio = até o final.
// Retorna [] quando não há trecho e null quando o valor é inválido.
function sectionArgs({ start, end } = {}) {
  const s = String(start ?? '').trim();
  const e = String(end ?? '').trim();
  if (!s && !e) return [];
  if ((s && !TIME_RE.test(s)) || (e && !TIME_RE.test(e))) return null;
  if (s && e && toSeconds(e) <= toSeconds(s)) return null;
  return ['--download-sections', `*${s || '0'}-${e || 'inf'}`, '--force-keyframes-at-cuts'];
}


// Classifica a saída de erro do yt-dlp. Retorna { code, message, action } ou null.
// action: 'update_ytdlp' | 'login' | 'change_destination' | 'retry' — a interface
// transforma em um botão de 1 clique no aviso de erro.
const ERROR_RULES = [
  { code: 'bot_check',       re: /confirm you.?re not a bot|confirm you are not a bot/i, action: 'login',
    message: 'O YouTube pediu confirmação de que você não é um robô. Clique em "Conectar" para entrar com sua conta e tente de novo.' },
  { code: 'http_429',        re: /http error 429|too many requests/i, action: 'retry',
    message: 'O site limitou as requisições (429). Espere alguns minutos ou baixe menos itens ao mesmo tempo.' },
  { code: 'geo_blocked',     re: /not available in your country|geo.?restrict|blocked it in your country/i, action: null,
    message: 'Esse conteúdo é bloqueado na sua região.' },
  { code: 'disk_full',       re: /no space left on device|not enough space on the disk|errno 28/i, action: 'change_destination',
    message: 'Sem espaço no disco de destino. Libere espaço ou escolha outra pasta.' },
  { code: 'extractor_broken', re: /unable to extract|signature extraction failed|nsig extraction|extractor error/i, action: 'update_ytdlp',
    message: 'O site mudou e o yt-dlp não conseguiu ler a página. Atualizar o yt-dlp costuma resolver.' },
  { code: 'anti_bot_403',    re: /cloudflare|just a moment/i, action: 'retry',
    message: 'O site bloqueou o download (proteção anti-robô). Tente de novo em instantes.' },
  { code: 'network',         re: /timed out|connection reset|network is unreachable|connection refused|http error 5\d\d|eof occurred|temporary failure in name resolution|getaddrinfo/i, action: 'retry',
    message: 'Falha de conexão com o site. Confira sua internet e tente de novo.' },
];
function classifyError(msg) {
  const text = String(msg || '');
  for (const r of ERROR_RULES) if (r.re.test(text)) return { code: r.code, message: r.message, action: r.action };
  return null;
}

// O yt-dlp usa a página de código do Windows quando a saída vai para um pipe, o
// que estraga acentos nos nomes de arquivo que o app lê de volta.
function encodingArgs() { return ['--encoding', 'utf-8']; }

// O erro indica que entrar com a conta pode resolver? Os termos precisam ser
// específicos: "age" solto casava com "webpage" e "bot" com "both".
const LOGIN_ERROR_RE = /\bsign in\b|not a bot|\bage[- ]?(?:restrict|verif|gate|limit|check)|(?:confirm|verify) your age|\bprivate\b|members-only|channel'?s? members|join this channel|log-?in (?:is )?required|requires? (?:a )?(?:log-?in|authentication)|registered users|--cookies\b/i;
function isLoginError(msg) { return LOGIN_ERROR_RE.test(String(msg || '')); }

// O que tentar depois de um 403/pedido de login. Um formato escolhido a dedo não
// é trocado; em áudio não existe "cair para 1080p".
function blockedRetryPlan({ format, formatId } = {}) {
  return { login: !formatId, lowerQuality: !formatId && format !== 'audio' };
}

module.exports = { classifyError, encodingArgs, isLoginError, blockedRetryPlan, resilienceArgs, impersonateArgs, liveArgs, chapterArgs, squareCoverArgs, sectionArgs };
