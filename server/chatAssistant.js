import { OFFICIAL_DISCLAIMER, OFFICIAL_SOURCE } from './constants.js';

const CHAT_SUGGESTIONS = [
  'Gempa terbaru hari ini?',
  'Gunung api apa yang berstatus Siaga/Awas?',
  'Bagaimana cara evakuasi 20-20-20?',
  'Apa saja isi Tas Siaga Bencana?',
];

/**
 * Validate and sanitize chat payload from browser clients.
 */
export function validateChatPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Format permintaan chat tidak valid.'), { status: 400 });
  }
  const rawMessage = typeof body.message === 'string'
    ? body.message.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
    : '';
  if (!rawMessage) {
    throw Object.assign(new Error('Pertanyaan tidak boleh kosong.'), { status: 400 });
  }
  if (rawMessage.length > 400) {
    throw Object.assign(new Error('Pertanyaan terlalu panjang (maksimal 400 karakter).'), { status: 400 });
  }
  if (/(.)\1{25,}/.test(rawMessage)) {
    throw Object.assign(new Error('Pesan terdeteksi sebagai spam berulang.'), { status: 400 });
  }

  const history = [];
  if (Array.isArray(body.history)) {
    for (const turn of body.history.slice(-6)) {
      if (!turn || typeof turn !== 'object') continue;
      const role = turn.role === 'assistant' ? 'assistant' : turn.role === 'user' ? 'user' : null;
      const content = typeof turn.content === 'string'
        ? turn.content.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 400)
        : '';
      if (role && content) {
        history.push({ role, content });
      }
    }
  }

  const context = body.context && typeof body.context === 'object' ? body.context : {};
  return { message: rawMessage, history, context };
}

function summarizeLiveContext(liveContext = {}, clientContext = {}) {
  const eq = clientContext.activeEvent || liveContext.latestEvent || null;
  const mh = liveContext.multihazard || {};
  const loc = clientContext.locationAssessment || null;

  const lines = [];
  if (eq) {
    const tsunamiText = eq.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman (tidak berpotensi tsunami)';
    lines.push(
      `Gempa terpilih/terbaru: ${eq.judul || eq.lokasi || '-'} | Kekuatan M ${Number(eq.magnitude || 0).toFixed(1)} | Kedalaman ${eq.kedalaman || '-'} km | Status tsunami: ${tsunamiText} | Waktu: ${eq.local_datetime || '-'} ${eq.time_zone || ''}.`
    );
    if (eq.rekomendasiText) {
      lines.push(`Saran PVMBG untuk gempa ini: ${String(eq.rekomendasiText).slice(0, 260)}`);
    }
  }

  const levels = mh.volcanoStatusDate?.latest || [];
  if (levels.length > 0) {
    const summaryParts = levels
      .filter((g) => Number(g.jumlah) > 0)
      .sort((a, b) => b.level - a.level)
      .map((g) => {
        const names = (g.daftar_gunungapi || []).slice(0, 5).map((v) => v.name).join(', ');
        return `${g.status} (${g.jumlah}${names ? `: ${names}` : ''})`;
      });
    if (summaryParts.length > 0) {
      lines.push(`Status Gunung Api PVMBG: ${summaryParts.join(' | ')}.`);
    }
  }

  if (mh.latestVen?.nama_gunung_api) {
    lines.push(
      `Letusan terbaru: ${mh.latestVen.nama_gunung_api} (${mh.latestVen.local_datetime || '-'}) — ${mh.latestVen.rekomendasi || ''}`
    );
  }

  const gm = mh.groundMovements?.[0];
  if (gm) {
    lines.push(`Laporan tanah longsor terbaru: ${gm.judul || '-'} (${gm.kabupaten_kota || '-'}, ${gm.provinsi || '-'}).`);
  }

  if (loc?.hazard) {
    const h = loc.hazard;
    const tsunamiZone = h.tsunami?.unsur || h.tsunami?.level || h.tsunami?.keterangan || 'Aman (di luar zona rawan tsunami)';
    lines.push(
      `Lokasi yang sedang dicek pengguna: ${h.kab_kota || 'Perairan/Luar Wilayah'}, ${h.provinsi || '-'} | Zona Tsunami: ${tsunamiZone} | Rute evakuasi terdekat: ${loc.evacuationRoute?.safeZone?.name || '-'} (${loc.evacuationRoute?.etaMinutesAdult || '-'} menit jalan kaki).`
    );
  }

  return lines.join('\n');
}

/**
 * Build a concise, layperson-friendly Indonesian system prompt grounded in MAGMA data.
 */
export function buildGroundedSystemPrompt(liveContext = {}, clientContext = {}) {
  const snapshot = summarizeLiveContext(liveContext, clientContext);
  return [
    'Anda adalah Asisten GEMA-SIAGA, asisten informasi bencana geologi berbahasa Indonesia untuk masyarakat umum (orang awam).',
    'Aturan wajib:',
    '1. Gunakan bahasa Indonesia yang hangat, singkat, jelas, dan mudah dipahami orang awam. Hindari rumus matematika atau istilah geologi rumit (seperti PGA, gal, MMI, SNI, mdpl, VEN/VONA/CAP, atau OSRM).',
    '2. DILARANG KERAS meramal/memprediksi kapan atau di mana gempa akan terjadi di masa depan. Jika ditanya prediksi gempa masa depan, jelaskan dengan ramah bahwa gempa tidak dapat diramalkan waktunya, lalu beri langkah siap siaga.',
    '3. Jangan mengubah status resmi PVMBG. Selalu sertakan pengingat singkat bahwa rujukan resmi adalah MAGMA Indonesia, PVMBG.',
    '4. Jawab maksimal 4 kalimat atau 4 poin singkat.',
    'Panduan darurat dasar: Gempa (Merunduk, Berlindung di bawah meja kokoh, Bertahan; keluar lewat tangga bukan lift). Tsunami 20-20-20 (Jika gempa kuat > 20 detik di pantai, segera menjauh dalam 20 menit menuju tempat tinggi minimal 20 meter). Nomor darurat: 112 (Terpadu), 115 (BASARNAS), 117 (BNPB).',
    snapshot ? `Data terbaru MAGMA Indonesia PVMBG saat ini:\n${snapshot}` : 'Data resmi MAGMA Indonesia sedang dalam mode latihan/siaga.',
  ].join('\n\n');
}

/**
 * Deterministic layperson Indonesian responder using live MAGMA data when external LLMs are unavailable.
 */
export function buildGroundedFallbackReply(message, liveContext = {}, clientContext = {}) {
  const q = message.toLowerCase();
  const eq = clientContext.activeEvent || liveContext.latestEvent || null;
  const mh = liveContext.multihazard || {};
  const loc = clientContext.locationAssessment || null;

  if (/(prediksi|ramal|kapan.*gempa|bakal gempa|akan gempa|susulan.*kapan)/.test(q)) {
    return [
      'Saat ini belum ada ilmu maupun alat di dunia yang bisa meramalkan waktu, lokasi, atau kekuatan gempa bumi yang akan datang.',
      eq
        ? `Berdasarkan catatan resmi MAGMA Indonesia terbaru, gempa yang baru tercatat terjadi di ${eq.lokasi || eq.judul} dengan kekuatan M ${Number(eq.magnitude).toFixed(1)} (${eq.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman dari tsunami'}).`
        : '',
      'Langkah terbaik adalah mengenali jalur ke dataran tinggi terdekat, menyiapkan Tas Siaga Bencana, dan mengikuti kanal resmi PVMBG/BMKG.',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  if (/(lokasi|aman|titik|tempat saya|rute|padang|pantai|evakuasi menuju)/.test(q) && loc?.hazard) {
    if (loc.isOverWater) {
      return 'Titik yang Anda pilih berada di area laut/perairan. Silakan klik titik di daratan atau daerah pesisir pada peta untuk melihat zona aman dan rute jalan kaki menuju tempat tinggi.';
    }
    const h = loc.hazard;
    const tsunamiZone = h.tsunami?.unsur || h.tsunami?.level || h.tsunami?.keterangan || 'Aman (di luar zona rawan tsunami)';
    const route = loc.evacuationRoute;
    return [
      `Status lokasi Anda (${h.kab_kota || '-'}, ${h.provinsi || '-'}):`,
      `• Zona Tsunami: ${tsunamiZone}`,
      `• Perkiraan getaran dari gempa terpilih: ${loc.localShaking?.label || 'Tidak berdampak'}`,
      route?.safeZone
        ? `• Tempat aman terdekat: ${route.safeZone.name} (sekitar ${route.distanceKm} km, ${route.etaMinutesAdult} menit jalan kaki orang dewasa). Anda bisa menekan tombol "Buka Rute di Google Maps" di panel Cek Lokasi Anda.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (/(20-20-20|cara selamat|selamat|evakuasi|tsunami|tas siaga|darurat|112|115|117|lindungi)/.test(q)) {
    return [
      'Panduan cepat penyelamatan diri saat gempa & tsunami:',
      '• Saat gempa: Merunduk, lindungi kepala di bawah meja kokoh, dan jauhi kaca atau lemari tinggi.',
      '• Setelah guncangan berhenti: Keluar lewat tangga ke ruang terbuka (jangan naik lift).',
      '• Di pantai (Aturan 20-20-20): Jika gempa kuat terasa lebih dari 20 detik, jangan tunggu air surut — segera jalan cepat atau lari menjauhi pantai dalam 20 menit ke tempat setinggi minimal 20 meter.',
      '• Isi penting Tas Siaga: Air minum, makanan tahan lama, obat/P3K, senter, salinan KTP/KK kedap air, power bank, dan uang tunai. Nomor darurat: 112 / BASARNAS 115 / BNPB 117.',
    ].join('\n');
  }

  if (/(gunung|erupsi|letusan|awas|siaga|waspada|longsor|gerakan tanah)/.test(q)) {
    const levels = (mh.volcanoStatusDate?.latest || []).filter((g) => g.level >= 3 && Number(g.jumlah) > 0);
    const lines = ['Pantauan gunung api & longsor terbaru (data MAGMA Indonesia PVMBG):'];
    if (levels.length > 0) {
      for (const grp of levels.sort((a, b) => b.level - a.level)) {
        const names = (grp.daftar_gunungapi || []).slice(0, 6).map((v) => v.name).join(', ');
        lines.push(`• ${grp.status} (${grp.jumlah} gunung): ${names || '-'}`);
      }
    } else {
      lines.push('• Daftar lengkap gunung api dan status terbarunya bisa Anda buka di menu Info Multi-Bencana.');
    }
    if (mh.latestVen?.nama_gunung_api) {
      lines.push(`• Letusan terkini: ${mh.latestVen.nama_gunung_api} — ${mh.latestVen.rekomendasi || ''}`);
    }
    if (mh.groundMovements?.[0]) {
      lines.push(`• Laporan longsor terbaru: ${mh.groundMovements[0].judul}`);
    }
    return lines.join('\n');
  }

  if (/(gempa|terbaru|hari ini|kekuatan|magnitudo|barusan)/.test(q) && eq) {
    const tsunamiStatus = eq.berpotensi_tsunami ? 'Waspada Tsunami — ikuti arahan evakuasi resmi' : 'Aman (tidak berpotensi tsunami)';
    return [
      `Catatan gempa terbaru dari MAGMA Indonesia PVMBG:`,
      `• Kejadian: ${eq.judul}`,
      `• Kekuatan & kedalaman: M ${Number(eq.magnitude).toFixed(1)}, kedalaman ${eq.kedalaman} km (${eq.local_datetime || '-'} ${eq.time_zone || ''})`,
      `• Status tsunami: ${tsunamiStatus}`,
      eq.rekomendasiText ? `• Saran PVMBG: ${String(eq.rekomendasiText).slice(0, 220)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    'Halo! Saya Asisten GEMA-SIAGA yang membantu Anda memahami kondisi gempa, status gunung api, dan langkah penyelamatan diri dengan bahasa sederhana.',
    eq
      ? `Info terkini: Gempa terakhir tercatat berkekuatan M ${Number(eq.magnitude).toFixed(1)} di ${eq.lokasi || eq.judul} dengan status tsunami ${eq.berpotensi_tsunami ? 'Waspada Tsunami' : 'Aman'}.`
      : '',
    'Anda bisa menanyakan gempa terbaru, gunung api yang sedang Siaga/Awas, aturan evakuasi 20-20-20, atau isi Tas Siaga Bencana.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function extractAiText(result) {
  if (!result) return '';
  if (typeof result === 'string') return result.trim();
  if (typeof result.response === 'string') return result.response.trim();
  const choice = result.choices?.[0]?.message?.content;
  return typeof choice === 'string' ? choice.trim() : '';
}

/**
 * Generate a grounded response via free LLM providers (Cloudflare Workers AI / free OpenAI-compatible APIs)
 * with an always-available grounded MAGMA fallback responder.
 */
export async function answerDisasterChat({
  message,
  history = [],
  context = {},
  liveContext = {},
  env = {},
  fetchImpl = globalThis.fetch,
}) {
  const systemPrompt = buildGroundedSystemPrompt(liveContext, context);
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: message },
  ];

  // 1. OpenRouter free-only models (no paid fallback)
  if (env?.OPENROUTER_API_KEY && typeof fetchImpl === 'function') {
    const freeModels = [
      'google/gemma-3-12b-it:free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'google/gemma-3-4b-it:free',
    ];
    for (const model of freeModels) {
      try {
        const response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            'HTTP-Referer': 'https://gema-siaga.panjiaji90.workers.dev',
            'X-Title': 'GEMA-SIAGA',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: 360,
            temperature: 0.3,
          }),
          signal: AbortSignal.timeout(9000),
        });
        if (response.ok) {
          const json = await response.json();
          const reply = extractAiText(json);
          if (reply) {
            return {
              reply,
              provider: `openrouter-free:${model}`,
              groundedSource: OFFICIAL_SOURCE,
              disclaimer: `Jawaban asisten berbasis data ${OFFICIAL_SOURCE}. ${OFFICIAL_DISCLAIMER}`,
              suggestions: CHAT_SUGGESTIONS,
            };
          }
        }
      } catch {
        // Try next free OpenRouter model cleanly.
      }
    }
  }

  // 2. Cloudflare Workers AI binding (free 10,000 neurons/day tier)
  if (env?.AI && typeof env.AI.run === 'function') {
    for (const model of ['@cf/aisingapore/gemma-sea-lion-v4-27b-it', '@cf/meta/llama-3.1-8b-instruct']) {
      try {
        const res = await env.AI.run(model, {
          messages,
          max_tokens: 380,
          temperature: 0.3,
        });
        const reply = extractAiText(res);
        if (reply) {
          return {
            reply,
            provider: `workers-ai:${model}`,
            groundedSource: OFFICIAL_SOURCE,
            disclaimer: `Jawaban asisten berbasis data ${OFFICIAL_SOURCE}. ${OFFICIAL_DISCLAIMER}`,
            suggestions: CHAT_SUGGESTIONS,
          };
        }
      } catch {
        // Try secondary model or next free provider.
      }
    }
  }

  // 2. OpenAI-compatible Free LLM API (e.g., Groq, OpenRouter, Cerebras, Google AI Studio OpenAI endpoint)
  if (env?.LLM_API_KEY && typeof fetchImpl === 'function') {
    const endpoint = env.LLM_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
    const model = env.LLM_MODEL || 'llama-3.1-8b-instant';
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: 380,
          temperature: 0.3,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const json = await response.json();
        const reply = extractAiText(json);
        if (reply) {
          return {
            reply,
            provider: `free-llm:${model}`,
            groundedSource: OFFICIAL_SOURCE,
            disclaimer: `Jawaban asisten berbasis data ${OFFICIAL_SOURCE}. ${OFFICIAL_DISCLAIMER}`,
            suggestions: CHAT_SUGGESTIONS,
          };
        }
      }
    } catch {
      // Fall back cleanly to grounded local responder.
    }
  }

  // 3. Always-on grounded responder so chat never breaks in demo/offline networks
  return {
    reply: buildGroundedFallbackReply(message, liveContext, context),
    provider: 'magma-grounded-assistant',
    groundedSource: OFFICIAL_SOURCE,
    disclaimer: `Jawaban asisten berbasis data ${OFFICIAL_SOURCE}. ${OFFICIAL_DISCLAIMER}`,
    suggestions: CHAT_SUGGESTIONS,
  };
}
