import { config } from './config.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.0-flash',
  'gemini-2.5-flash-lite',
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getCandidateModels() {
  const primary = (config.geminiModel || 'gemini-3.5-flash-lite').trim();
  const seen = new Set();
  const list = [];
  for (const m of [primary, ...FALLBACK_MODELS]) {
    if (m && !seen.has(m)) {
      seen.add(m);
      list.push(m);
    }
  }
  return list;
}

async function callGeminiJson(payload) {
  const models = getCandidateModels();
  let lastError = null;

  for (let mi = 0; mi < models.length; mi += 1) {
    const model = models[mi];
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

    const maxAttempts = mi === 0 ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify(payload),
        });
      } catch (err) {
        lastError = new CurationApiError(
          `Falha de conexão com a API do Gemini: ${err?.message || 'erro de rede'}`,
          502
        );
        if (attempt + 1 < maxAttempts) {
          await sleep(1000);
          continue;
        }
        break;
      }

      if (!res.ok) {
        let details = '';
        try {
          const errJson = await res.json();
          details = errJson?.error?.message || '';
        } catch {
          // ignore
        }

        // Invalid API key / bad request -> fail immediately
        if (res.status === 400 || res.status === 403) {
          throw new CurationApiError(
            details
              ? `Erro na chave/configuração do Gemini: ${details}`
              : 'Chave GEMINI_API_KEY inválida ou sem permissão.',
            res.status
          );
        }

        // Model unavailable/deprecated (404) -> skip directly to next fallback model
        if (res.status === 404) {
          lastError = new CurationApiError(
            details || `Modelo ${model} indisponível.`,
            404
          );
          break;
        }

        // High demand / rate limit / transient 5xx -> retry briefly, then try fallback model
        if (res.status === 429 || res.status === 503 || res.status >= 500) {
          const isOverload =
            res.status === 503 || /high demand|overloaded|unavailable/i.test(details);
          lastError = new CurationApiError(
            isOverload
              ? 'Os servidores do Gemini estão com pico temporário de acesso. Aguarde alguns segundos e tente novamente.'
              : 'Limite temporário de requisições da API do Gemini atingido. Aguarde alguns segundos e tente novamente.',
            res.status === 429 ? 429 : 503
          );
          if (attempt + 1 < maxAttempts) {
            await sleep(1200);
            continue;
          }
          break;
        }

        throw new CurationApiError(
          details || `Erro ao consultar o Gemini (HTTP ${res.status}).`,
          502
        );
      }

      const data = await res.json();
      const rawText =
        data?.candidates?.[0]?.content?.parts
          ?.map((part) => part.text || '')
          .join('') || '';

      if (!rawText.trim()) {
        lastError = new CurationApiError(
          'O Gemini não retornou uma análise válida para este lote.',
          502
        );
        continue;
      }

      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
          lastError = new CurationApiError(
            'Resposta inesperada do Gemini ao processar o lote.',
            502
          );
          continue;
        }
        parsed = JSON.parse(jsonMatch[0]);
      }

      return { model, parsed };
    }
  }

  throw (
    lastError ||
    new CurationApiError(
      'Os servidores do Gemini estão temporariamente indisponíveis. Tente novamente em instantes.',
      503
    )
  );
}

const VALID_REASONS = new Set([
  'otima',
  'boa',
  'repetida',
  'borrada',
  'escura',
  'estourada',
  'olhos_fechados',
  'obstruida',
  'enquadramento',
]);

export class CurationApiError extends Error {
  constructor(message, statusCode = 502) {
    super(message);
    this.name = 'CurationApiError';
    this.statusCode = statusCode;
  }
}

export function hasGeminiApiKey() {
  return Boolean(config.geminiApiKey);
}

function buildSensitivityGuidelines(sensitivity) {
  if (sensitivity === 'strict') {
    return `Nível RIGOROSO:
- Em sequências de fotos parecidas/repetidas do mesmo momento ou mesmo enquadramento, mantenha APENAS a 1 melhor foto (mais nítida, melhor expressão e enquadramento) e marque todas as outras da sequência como "hide" com reason "repetida".
- Marque como "hide" fotos com desfoque perceptível, olhos fechados, caretas/expressões ruins, subexposição forte, estouro de luz, enquadramento cortado ou obstruído.`;
  }
  if (sensitivity === 'balanced') {
    return `Nível EQUILIBRADO:
- Em sequências repetidas (rajadas/mesma cena), mantenha a melhor foto (ou até 2 se tiverem expressões/ângulos claramente diferentes e excelentes) e marque as cópias inferiores como "hide" com reason "repetida".
- Marque como "hide" fotos claramente borradas/tremidas, muito escuras, estouradas, com olhos fechados no sujeito principal, rosto obstruído ou foto acidental.`;
  }
  return `Nível CONSERVADOR (MUITO CUIDADOSO PARA NÃO DESCARTAR FOTOS BOAS):
- REGRA DE OURO: Na dúvida, SEMPRE mantenha ("keep")! Nunca oculte um momento único ou especial da celebração/evento só por pequenas imperfeições.
- Só marque como "hide" quando a foto for CLARAMENTE inutilizável (muito borrada/tremida, quase preta, totalmente estourada, foto acidental de chão/costas bloqueando a lente, sujeito principal de olhos fechados com careta forte) OU quando houver outra foto NESTE LOTE praticamente idêntica da mesma cena que esteja visivelmente melhor (neste caso marque a inferior como "repetida" e informe betterPhotoId).`;
}

function buildPrompt({ albumName, sensitivity, photos }) {
  const manifestLines = photos.map((p, idx) => {
    const parts = [
      `#${idx + 1}`,
      `id="${p.id}"`,
      `arquivo="${p.name}"`,
    ];
    if (p.captureTime) parts.push(`hora="${p.captureTime}"`);
    if (p.groupId) parts.push(`sequencia_similar="${p.groupId}"`);
    if (p.localMetrics) {
      const m = p.localMetrics;
      parts.push(
        `metricas_locais(nitidez=${m.sharpness}, brilho=${m.brightness})`
      );
    }
    return parts.join(' | ');
  });

  return `Você é um editor fotográfico profissional da PASCOM (Pastoral da Comunicação de uma paróquia católica) fazendo curadoria de um álbum de fotos: "${albumName || 'Evento da Paróquia'}".

Seu trabalho é avaliar CADA UMA das ${photos.length} fotos enviadas a seguir (na ordem exata da lista abaixo) para decidir quais devem ficar visíveis na galeria pública ("keep") e quais devem ser movidas para a pasta "- Ocultas" ("hide").

${buildSensitivityGuidelines(sensitivity)}

DIRETRIZES PROFISSIONAIS DE CURADORIA DE EVENTOS DE IGREJA (PASCOM):
1. Proteja momentos importantes: altar, consagração, homilia, leituras, procissão, coral, comunhão, bênção, retratos de famílias, crianças e comunidade sorrindo.
2. Atenção a bokeh (fundo desfocado proposital): se a pessoa/assunto principal está nítido e só o fundo está desfocado, a foto é ÓTIMA ("keep"), NÃO "borrada"!
3. Fotos noturnas/igreja à meia-luz (ex: Vigília de Natal, velas, adoração): iluminação quente/escura proposital é artística e bonita se o assunto principal está legível — NÃO confunda clima de velas com foto "escura" inutilizável.
4. Quando várias fotos têm o mesmo "sequencia_similar" (ou mostram claramente a mesma cena/pose), compare-as lado a lado: escolha a mais nítida, com olhos abertos, melhores expressões e melhor enquadramento para "keep" e marque as redundantes inferiores como "hide" com reason "repetida" e preencha "betterPhotoId" com o ID da melhor foto.
5. Escreva "summary" em português do Brasil, curto e profissional (máx. 85 caracteres), explicando claramente o motivo (ex: "Nítida, ótima luz e expressão natural" ou "Repetida — foto #3 está mais nítida e com olhos abertos" ou "Muito tremida e fora de foco").
6. Retorne EXATAMENTE ${photos.length} itens no array "results", um para cada foto na lista abaixo, usando exatamente o "id" informado.

LISTA DAS FOTOS (em ordem correspondente às imagens anexadas):
${manifestLines.join('\n')}`;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    results: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          decision: { type: 'STRING', enum: ['keep', 'hide'] },
          score: { type: 'INTEGER' },
          reason: {
            type: 'STRING',
            enum: [
              'otima',
              'boa',
              'repetida',
              'borrada',
              'escura',
              'estourada',
              'olhos_fechados',
              'obstruida',
              'enquadramento',
            ],
          },
          summary: { type: 'STRING' },
          betterPhotoId: { type: 'STRING' },
        },
        required: ['id', 'decision', 'score', 'reason', 'summary'],
      },
    },
  },
  required: ['results'],
};

export async function analyzePhotosWithGemini({
  albumName = '',
  sensitivity = 'conservative',
  photos = [],
}) {
  if (!config.geminiApiKey) {
    throw new CurationApiError(
      'Chave GEMINI_API_KEY não configurada nas variáveis de ambiente.',
      503
    );
  }

  if (!Array.isArray(photos) || photos.length === 0) {
    return { model: config.geminiModel, results: [] };
  }

  const safePhotos = photos.slice(0, 12);
  const parts = [{ text: buildPrompt({ albumName, sensitivity, photos: safePhotos }) }];

  for (let i = 0; i < safePhotos.length; i += 1) {
    const p = safePhotos[i];
    const base64 = String(p.imageBase64 || '').replace(
      /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
      ''
    );
    if (!base64) continue;
    parts.push({
      text: `Foto #${i + 1} (id="${p.id}", arquivo="${p.name}"):`,
    });
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: base64,
      },
    });
  }

  const payload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  const { model, parsed } = await callGeminiJson(payload);

  const validIds = new Set(safePhotos.map((p) => p.id));
  const rawResults = Array.isArray(parsed?.results) ? parsed.results : [];
  const normalized = [];

  for (const item of rawResults) {
    const id = String(item?.id || '').trim();
    if (!id || !validIds.has(id)) continue;
    const decision = item.decision === 'hide' ? 'hide' : 'keep';
    const score = Math.max(0, Math.min(100, Math.round(Number(item.score) || 50)));
    const reason = VALID_REASONS.has(item.reason)
      ? item.reason
      : decision === 'hide'
        ? 'enquadramento'
        : 'boa';
    const summary = String(item.summary || '').trim().slice(0, 140);
    const betterPhotoId = String(item.betterPhotoId || '').trim();

    normalized.push({
      id,
      decision,
      score,
      reason,
      summary,
      betterPhotoId: validIds.has(betterPhotoId) && betterPhotoId !== id ? betterPhotoId : '',
    });
  }

  return {
    model,
    results: normalized,
  };
}

const STORYBOARD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    suggestedTitle: { type: 'STRING' },
    suggestedSubtitle: { type: 'STRING' },
    rationale: { type: 'STRING' },
    clips: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          clipDurationSec: { type: 'NUMBER' },
          reason: { type: 'STRING' },
        },
        required: ['id', 'clipDurationSec', 'reason'],
      },
    },
  },
  required: ['suggestedTitle', 'suggestedSubtitle', 'rationale', 'clips'],
};

export async function planVideoReelWithGemini({
  albumName = '',
  targetDurationSec = 'auto',
  aspectRatio = '9:16',
  mediaMode = 'mixed',
  mediaItems = [],
}) {
  if (!config.geminiApiKey) {
    throw new CurationApiError(
      'Chave GEMINI_API_KEY não configurada nas variáveis de ambiente.',
      503
    );
  }

  if (!Array.isArray(mediaItems) || mediaItems.length === 0) {
    throw new CurationApiError(
      'Nenhum take ou foto enviado para montar o roteiro.',
      400
    );
  }

  const isDynamic =
    targetDurationSec === 'auto' ||
    targetDurationSec === '' ||
    targetDurationSec === null ||
    targetDurationSec === undefined;
  const safeTarget = isDynamic
    ? 0
    : Math.max(15, Math.min(180, Number(targetDurationSec) || 45));
  const safeItems = mediaItems.slice(0, 24);

  const manifest = safeItems.map((item, idx) => {
    const parts = [
      `#${idx + 1}`,
      `id="${item.id}"`,
      `tipo="${item.type === 'photo' ? 'foto' : 'video'}"`,
      `arquivo="${item.name}"`,
    ];
    if (item.durationSec) parts.push(`duracao_original=${item.durationSec}s`);
    if (item.width && item.height) parts.push(`dim=${item.width}x${item.height}`);
    if (item.createdTime) parts.push(`data="${item.createdTime}"`);
    return parts.join(' | ');
  });

  const hasVideos = safeItems.some((i) => i.type === 'video');
  const hasPhotos = safeItems.some((i) => i.type === 'photo');
  const mixRule =
    mediaMode === 'photos'
      ? '2. Monte um Reels emocionante usando as FOTOS enviadas, variando enquadramentos e momentos da celebração.'
      : mediaMode === 'videos'
        ? '2. Monte o vídeo usando exclusivamente os melhores takes de VÍDEO disponíveis.'
        : hasVideos && hasPhotos
          ? '2. OBRIGATÓRIO MISTURAR VÍDEOS E FOTOS: inclua tanto os melhores takes de VÍDEO quanto pelo menos 3 a 6 das FOTOS mais bonitas/emocionantes, intercalando-os no roteiro para dar ritmo dinâmico de Reels!'
          : '2. Selecione as melhores mídias disponíveis para contar a história do evento.';

  const durationIntro = isDynamic
    ? 'com DURAÇÃO DINÂMICA E NATURAL (sem correr — dê tempo confortável para cada cena respirar e emocionar, geralmente entre 45s e 110s conforme a quantidade de bons momentos)'
    : `com duração total aproximada de ${safeTarget} segundos`;

  const durationRule = isDynamic
    ? '4. RITMO CALMO E NATURAL (SEM CORRER): defina "clipDurationSec" generoso — entre 4.5s e 10.0s para takes de VÍDEO (pode usar a duração inteira se o take for curto, nunca maior que duracao_original) e entre 3.2s e 4.8s para FOTOS, permitindo apreciar bem cada cena sem cortes apressados.'
    : `4. Defina "clipDurationSec" entre 2.5 e 6.5 segundos por clipe (2.5s–3.8s para fotos, 3.0s–6.5s para vídeos; nunca maior que a duracao_original se for vídeo) de modo que a soma total fique próxima de ${safeTarget} segundos sem parecer apressado.`;

  const prompt = `Você é um diretor de vídeo e editor de Reels profissional da PASCOM (Pastoral da Comunicação da Paróquia Santa Cruz Londrina).
Monte um roteiro emocionante e equilibrado para um vídeo resumo do evento "${albumName || 'Evento da Paróquia'}" no formato ${aspectRatio}, ${durationIntro}.

DIRETRIZES DO ROTEIRO:
1. Crie uma narrativa com ritmo profissional e contemplativo:
   - Abertura impactante (fachada, igreja iluminada, procissão ou momento acolhedor)
   - Desenvolvimento (liturgia, leituras, altar, coral, comunidade participando)
   - Clímax / Encerramento marcante (consagração, bênção, aplausos ou sorriso marcante)
${mixRule}
3. Evite takes repetidos da mesma cena seguida ou miniaturas claramente borradas/escuras/acidentais.
${durationRule}
5. Sugira um "suggestedTitle" curto e bonito em português (máx. 40 chars) e "suggestedSubtitle" (máx. 55 chars, ex: "Paróquia Santa Cruz • Londrina").
6. Escreva "rationale" (máx. 180 chars) resumindo a ideia do roteiro e "reason" (máx. 75 chars) explicando o papel de cada clipe na história.
7. Retorne entre 5 e 16 clipes únicos (sem repetir IDs), usando EXATAMENTE os IDs da lista abaixo.

MÍDIAS DISPONÍVEIS (na ordem correspondente às miniaturas anexadas):
${manifest.join('\n')}`;

  const parts = [{ text: prompt }];
  for (let i = 0; i < safeItems.length; i += 1) {
    const item = safeItems[i];
    const base64 = String(item.imageBase64 || '').replace(
      /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
      ''
    );
    if (!base64) continue;
    parts.push({
      text: `Mídia #${i + 1} (${item.type === 'photo' ? 'FOTO' : 'VÍDEO'}, id="${item.id}", arquivo="${item.name}"):`,
    });
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: base64,
      },
    });
  }

  const { model, parsed } = await callGeminiJson({
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.4,
      responseMimeType: 'application/json',
      responseSchema: STORYBOARD_SCHEMA,
    },
  });

  const byId = new Map(safeItems.map((it) => [it.id, it]));
  const used = new Set();
  const clips = [];
  for (const c of Array.isArray(parsed?.clips) ? parsed.clips : []) {
    const id = String(c?.id || '').trim();
    if (!id || !byId.has(id) || used.has(id)) continue;
    used.add(id);
    const meta = byId.get(id);
    const maxClipDur = isDynamic ? 20 : 12;
    const defaultDur = isDynamic
      ? meta.type === 'photo'
        ? 3.8
        : 6.0
      : meta.type === 'photo'
        ? 3.0
        : 4.0;
    let dur = Number(c.clipDurationSec) || defaultDur;
    dur = Math.max(1.5, Math.min(maxClipDur, Math.round(dur * 10) / 10));
    if (meta.type === 'video' && meta.durationSec > 0) {
      dur = Math.min(dur, Math.max(1.5, Math.round(meta.durationSec * 10) / 10));
    }
    clips.push({
      id,
      clipDurationSec: dur,
      reason: String(c.reason || '').trim().slice(0, 110),
    });
  }

  return {
    model,
    suggestedTitle: String(parsed?.suggestedTitle || albumName || 'Evento da Paróquia')
      .trim()
      .slice(0, 60),
    suggestedSubtitle: String(
      parsed?.suggestedSubtitle || 'Paróquia Santa Cruz • Londrina'
    )
      .trim()
      .slice(0, 80),
    rationale: String(parsed?.rationale || '').trim().slice(0, 240),
    clips,
  };
}
