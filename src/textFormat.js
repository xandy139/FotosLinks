// Dicionário de palavras comuns em português e termos paroquiais/religiosos sem acento -> forma correta
const ACCENT_MAP = new Map([
  // Termos paroquiais, datas e celebrações
  ['conceicao', 'conceição'],
  ['paroquia', 'paróquia'],
  ['paroquial', 'paroquial'],
  ['sao', 'são'],
  ['jose', 'josé'],
  ['joao', 'joão'],
  ['antonio', 'antônio'],
  ['sebastiao', 'sebastião'],
  ['cristovao', 'cristóvão'],
  ['lourenco', 'lourenço'],
  ['tome', 'tomé'],
  ['inacio', 'inácio'],
  ['estevam', 'estêvão'],
  ['estevao', 'estêvão'],
  ['lazaro', 'lázaro'],
  ['barbara', 'bárbara'],
  ['monica', 'mônica'],
  ['veronica', 'verônica'],
  ['cecilia', 'cecília'],
  ['lucia', 'lúcia'],
  ['ines', 'inês'],
  ['fatima', 'fátima'],
  ['nazare', 'nazaré'],
  ['belem', 'belém'],
  ['jerusalem', 'jerusalém'],
  ['galileia', 'galileia'],
  ['espirito', 'espírito'],
  ['coracao', 'coração'],
  ['coracoes', 'corações'],
  ['graca', 'graça'],
  ['gracas', 'graças'],
  ['acao', 'ação'],
  ['acoes', 'ações'],
  ['oracao', 'oração'],
  ['oracoes', 'orações'],
  ['procissao', 'procissão'],
  ['adoracao', 'adoração'],
  ['celebracao', 'celebração'],
  ['celebracoes', 'celebrações'],
  ['comunhao', 'comunhão'],
  ['confissao', 'confissão'],
  ['confissoes', 'confissões'],
  ['bencao', 'bênção'],
  ['bencaos', 'bênçãos'],
  ['pascoa', 'páscoa'],
  ['ressurreicao', 'ressurreição'],
  ['ascensao', 'ascensão'],
  ['assuncao', 'assunção'],
  ['exaltacao', 'exaltação'],
  ['transfiguracao', 'transfiguração'],
  ['anunciacao', 'anunciação'],
  ['visitacao', 'visitação'],
  ['apresentacao', 'apresentação'],
  ['coroacao', 'coroação'],
  ['consagracao', 'consagração'],
  ['ordenacao', 'ordenação'],
  ['profissao', 'profissão'],
  ['missao', 'missão'],
  ['missoes', 'missões'],
  ['renovacao', 'renovação'],
  ['devocao', 'devoção'],
  ['invocacao', 'invocação'],
  ['vocacao', 'vocação'],
  ['vocacoes', 'vocações'],
  ['evangelizacao', 'evangelização'],
  ['formacao', 'formação'],
  ['confraternizacao', 'confraternização'],
  ['inauguracao', 'inauguração'],
  ['comemoracao', 'comemoração'],
  ['encerramento', 'encerramento'],
  ['abertura', 'abertura'],
  ['preparacao', 'preparação'],
  ['reconciliacao', 'reconciliação'],
  ['uncao', 'unção'],
  ['paixao', 'paixão'],
  ['salvacao', 'salvação'],
  ['redencao', 'redenção'],
  ['criacao', 'criação'],
  ['uniao', 'união'],
  ['doacao', 'doação'],
  ['doacoes', 'doações'],
  ['terco', 'terço'],
  ['rosario', 'rosário'],
  ['sacrario', 'sacrário'],
  ['santuario', 'santuário'],
  ['calvario', 'calvário'],
  ['seminario', 'seminário'],
  ['aniversario', 'aniversário'],
  ['centenario', 'centenário'],
  ['cinquentenario', 'cinquentenário'],
  ['itinerario', 'itinerário'],
  ['voluntario', 'voluntário'],
  ['voluntarios', 'voluntários'],
  ['vigilia', 'vigília'],
  ['familia', 'família'],
  ['familias', 'famílias'],
  ['gloria', 'glória'],
  ['vitoria', 'vitória'],
  ['memoria', 'memória'],
  ['historia', 'história'],
  ['misericordia', 'misericórdia'],
  ['patrocinio', 'patrocínio'],
  ['matrimonio', 'matrimônio'],
  ['testemunho', 'testemunho'],
  ['sabado', 'sábado'],
  ['terca', 'terça'],
  ['marco', 'março'],
  ['manha', 'manhã'],
  ['crianca', 'criança'],
  ['criancas', 'crianças'],
  ['bebe', 'bebê'],
  ['bebes', 'bebês'],
  ['mae', 'mãe'],
  ['maes', 'mães'],
  ['irmao', 'irmão'],
  ['irmaos', 'irmãos'],
  ['irma', 'irmã'],
  ['irmas', 'irmãs'],
  ['pao', 'pão'],
  ['paes', 'pães'],
  ['cristao', 'cristão'],
  ['cristaos', 'cristãos'],
  ['crista', 'cristã'],
  ['fe', 'fé'],
  ['ceus', 'céus'],
  ['ceu', 'céu'],
  ['diacono', 'diácono'],
  ['diaconos', 'diáconos'],
  ['acolito', 'acólito'],
  ['acolitos', 'acólitos'],
  ['apostolo', 'apóstolo'],
  ['apostolos', 'apóstolos'],
  ['martir', 'mártir'],
  ['martires', 'mártires'],
  ['musica', 'música'],
  ['musicas', 'músicas'],
  ['liturgica', 'litúrgica'],
  ['liturgico', 'litúrgico'],
  ['eucaristica', 'eucarística'],
  ['eucaristico', 'eucarístico'],
  ['carismatica', 'carismática'],
  ['catolica', 'católica'],
  ['catolico', 'católico'],
  ['biblica', 'bíblica'],
  ['biblico', 'bíblico'],
  ['apostolica', 'apostólica'],
  ['ecumenica', 'ecumênica'],
  ['ecumenico', 'ecumênico'],
  ['publica', 'pública'],
  ['publico', 'público'],
  ['solene', 'solene'],
  ['almoco', 'almoço'],
  ['cafe', 'café'],
  ['cha', 'chá'],
  ['espetinho', 'espetinho'],
  ['praca', 'praça'],
  ['patio', 'pátio'],
  ['salao', 'salão'],
  ['auditorio', 'auditório'],
  ['gincana', 'gincana'],
  ['solidario', 'solidário'],
  ['solidaria', 'solidária'],
  ['comunitario', 'comunitário'],
  ['comunitaria', 'comunitária'],
  ['beneficente', 'beneficente'],
  ['juventude', 'juventude'],
  ['esperanca', 'esperança'],
  ['alianca', 'aliança'],
  ['heranca', 'herança'],
  ['perseveranca', 'perseverança'],
  ['mudanca', 'mudança'],
  ['lideranca', 'liderança'],
  ['confianca', 'confiança'],
  ['danca', 'dança'],
  ['servico', 'serviço'],
  ['servicos', 'serviços'],
  ['espaco', 'espaço'],
  ['abraco', 'abraço'],
  ['laco', 'laço'],
  ['comeco', 'começo'],
  ['inicio', 'início'],
  ['termino', 'término'],
  ['ultimo', 'último'],
  ['ultima', 'última'],
  ['proximo', 'próximo'],
  ['proxima', 'próxima'],
  ['numero', 'número'],
  ['unico', 'único'],
  ['unica', 'única'],
  ['codigo', 'código'],
  ['fotografico', 'fotográfico'],
  ['fotografica', 'fotográfica'],
  ['video', 'vídeo'],
  ['videos', 'vídeos'],
  ['album', 'álbum'],
  ['albuns', 'álbuns'],
  ['triduo', 'tríduo'],
  ['vespera', 'véspera'],
  ['vesperas', 'vésperas'],
  ['cenaculo', 'cenáculo'],
  ['tabernaculo', 'tabernáculo'],
  ['espetaculo', 'espetáculo'],
  ['oratorio', 'oratório'],
  ['presbiterio', 'presbitério'],
  ['batisterio', 'batistério'],
  ['misterio', 'mistério'],
  ['misterios', 'mistérios'],
  ['ministerio', 'ministério'],
  ['ministerios', 'ministérios'],
  ['cemiterio', 'cemitério'],
  ['reuniao', 'reunião'],
  ['reunioes', 'reuniões'],
  ['eleicao', 'eleição'],
  ['posse', 'posse'],
  ['envio', 'envio'],
  ['sede', 'sede'],
  ['noite', 'noite'],
  ['dia', 'dia'],
  ['mes', 'mês'],
  ['ano', 'ano'],
]);

const LOWERCASE_CONNECTORS = new Set([
  'a',
  'as',
  'o',
  'os',
  'e',
  'em',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'na',
  'no',
  'nas',
  'nos',
  'com',
  'sem',
  'por',
  'para',
  'pra',
  'ao',
  'aos',
  'à',
  'às',
  'ou',
  'que',
]);

const UPPERCASE_ACRONYMS = new Set([
  'PASCOM',
  'RCC',
  'ECC',
  'EJC',
  'EAC',
  'TLC',
  'JUMAS',
  'PJ',
  'PJMP',
  'IAM',
  'MECE',
  'MESC',
  'CNBB',
  'INRI',
]);

function capitalizeWord(word) {
  if (!word) return '';
  return word.charAt(0).toLocaleUpperCase('pt-BR') + word.slice(1);
}

function isValidYmd(year, month, day) {
  if (year < 2000 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Extrai data no formato YYYY-MM-DD se existir no nome da pasta,
 * e devolve o nome limpo sem a data solta nas pontas.
 */
export function extractDateFromName(rawName, fallbackYear = new Date().getFullYear()) {
  const input = String(rawName || '').trim();
  if (!input) return { dateYmd: '', cleanName: '' };

  let dateYmd = '';
  let clean = input;

  // 1) YYYY-MM-DD ou YYYY.MM.DD ou YYYY_MM_DD
  const isoMatch = clean.match(/\b(20\d{2})[-._/](\d{1,2})[-._/](\d{1,2})\b/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidYmd(y, m, d)) {
      dateYmd = `${y}-${pad2(m)}-${pad2(d)}`;
      clean = clean.replace(isoMatch[0], ' ');
    }
  }

  // 2) DD-MM-YYYY ou DD/MM/YYYY ou DD.MM.YYYY ou DD-MM-YY
  if (!dateYmd) {
    const brMatch = clean.match(/\b(\d{1,2})[-._/](\d{1,2})[-._/](20\d{2}|\d{2})\b/);
    if (brMatch) {
      const d = Number(brMatch[1]);
      const m = Number(brMatch[2]);
      const rawY = Number(brMatch[3]);
      const y = rawY < 100 ? 2000 + rawY : rawY;
      if (isValidYmd(y, m, d)) {
        dateYmd = `${y}-${pad2(m)}-${pad2(d)}`;
        clean = clean.replace(brMatch[0], ' ');
      }
    }
  }

  // 3) DD-MM ou DD.MM (em parênteses ou nas pontas)
  if (!dateYmd) {
    const shortMatch = clean.match(
      /(?:^|\(|\s)(\d{1,2})[-._/](\d{1,2})(?:\)|\s|$)/
    );
    if (shortMatch) {
      const d = Number(shortMatch[1]);
      const m = Number(shortMatch[2]);
      if (isValidYmd(fallbackYear, m, d)) {
        dateYmd = `${fallbackYear}-${pad2(m)}-${pad2(d)}`;
        clean = clean.replace(shortMatch[0], ' ');
      }
    }
  }

  // Limpa parênteses vazios e separadores soltos nas extremidades
  clean = clean
    .replace(/\(\s*\)/g, ' ')
    .replace(/^[\s\-–—_.,:|]+|[\s\-–—_.,:|]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    dateYmd,
    cleanName: clean || input,
  };
}

/**
 * Converte data EXIF do Google Drive ("2026:12:08 19:30:12") para "2026-12-08".
 */
export function parseExifDate(exifTime) {
  if (typeof exifTime !== 'string') return '';
  const m = exifTime.trim().match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})/);
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!isValidYmd(y, mo, d)) return '';
  return `${y}-${pad2(mo)}-${pad2(d)}`;
}

/**
 * Formata nome de pasta sem acentos/underscores para um título bonito em português.
 * Ex: "imaculada_conceicao" -> "Imaculada Conceição"
 */
export function formatPortugueseTitle(rawName) {
  const base = String(rawName || '')
    .replace(/[_]+/g, ' ')
    .replace(/\s*-\s*/g, ' - ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!base) return '';

  const tokens = base.split(' ');
  const formatted = tokens.map((token, idx) => {
    if (token === '-' || token === '–' || token === '•') return token;

    // Preserva pontuação envolta na palavra (ex: "(Pascom)")
    const match = token.match(/^([^a-zA-ZÀ-ÿ0-9]*)([a-zA-ZÀ-ÿ0-9]+)([^a-zA-ZÀ-ÿ0-9]*)$/);
    if (!match) return token;

    const [, prefix, core, suffix] = match;
    const upperCore = core.toUpperCase();
    if (UPPERCASE_ACRONYMS.has(upperCore)) {
      return `${prefix}${upperCore}${suffix}`;
    }

    const lower = core.toLocaleLowerCase('pt-BR');
    const isStart = idx === 0 || tokens[idx - 1] === '-' || tokens[idx - 1] === '–';

    // Se a palavra já tinha acento, só ajusta a capitalização
    const hasAccent = /[à-ÿÀ-Ÿ]/.test(core);
    let corrected = hasAccent ? lower : ACCENT_MAP.get(lower) || lower;

    if (!isStart && LOWERCASE_CONNECTORS.has(corrected)) {
      return `${prefix}${corrected}${suffix}`;
    }

    return `${prefix}${capitalizeWord(corrected)}${suffix}`;
  });

  return formatted.join(' ');
}

export function formatDriveFolderDisplay(rawName, createdTime = '') {
  const fallbackYear = createdTime
    ? new Date(createdTime).getUTCFullYear() || new Date().getFullYear()
    : new Date().getFullYear();

  const { dateYmd, cleanName } = extractDateFromName(rawName, fallbackYear);
  return {
    displayTitle: formatPortugueseTitle(cleanName),
    dateFromName: dateYmd,
  };
}
