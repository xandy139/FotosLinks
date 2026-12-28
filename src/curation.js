import { config } from './config.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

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

  const model = config.geminiModel || 'gemini-2.5-flash';
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

  const payload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new CurationApiError(
      `Falha de conexão com a API do Gemini: ${err?.message || 'erro de rede'}`,
      502
    );
  }

  if (!res.ok) {
    let details = '';
    try {
      const errJson = await res.json();
      details = errJson?.error?.message || '';
    } catch {
      // ignore
    }

    if (res.status === 429) {
      throw new CurationApiError(
        'Limite temporário de requisições da API do Gemini atingido. Aguarde alguns segundos e tente novamente.',
        429
      );
    }
    if (res.status === 400 || res.status === 403) {
      throw new CurationApiError(
        details
          ? `Erro na chave/configuração do Gemini: ${details}`
          : 'Chave GEMINI_API_KEY inválida ou sem permissão.',
        res.status
      );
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
    throw new CurationApiError(
      'O Gemini não retornou uma análise válida para este lote.',
      502
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new CurationApiError(
        'Resposta inesperada do Gemini ao processar o lote.',
        502
      );
    }
    parsed = JSON.parse(jsonMatch[0]);
  }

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
