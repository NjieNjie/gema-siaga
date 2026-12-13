const ALLOWED_FEATURE_KEYS = new Set([
  'map_wms',
  'location_evac',
  'scenarios',
  'multihazard',
  'evacuation_guide',
  'guided_tour',
  'account',
]);

const CSAT_KEYS = ['map', 'impact', 'evacuation', 'clarity'];

function clampInt(val, min, max) {
  const num = Number(val);
  if (!Number.isInteger(num) || num < min || num > max) return null;
  return num;
}

function clampFloat(val, min, max) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return Number(num.toFixed(2));
}

export function calculateSusScore(answers) {
  if (!Array.isArray(answers) || answers.length !== 10) return null;
  let adjusted = 0;
  for (let i = 0; i < 10; i += 1) {
    const v = clampInt(answers[i], 1, 5);
    if (v === null) return null;
    // Brooke (1996): odd items (0,2,4,6,8) -> v - 1; even items (1,3,5,7,9) -> 5 - v
    adjusted += i % 2 === 0 ? v - 1 : 5 - v;
  }
  const score = Number((adjusted * 2.5).toFixed(1));
  let grade = 'F';
  let label = 'Perlu Perbaikan';
  if (score >= 85) {
    grade = 'A';
    label = 'Sangat Baik (Best Imaginable)';
  } else if (score >= 72.5) {
    grade = 'B';
    label = 'Baik (Good)';
  } else if (score >= 68) {
    grade = 'C';
    label = 'Memadai (OK / Above Average)';
  } else if (score >= 51) {
    grade = 'D';
    label = 'Kurang Optimal';
  }
  return { score, grade, label };
}

export function calculateUeqShort(answers) {
  if (!Array.isArray(answers) || answers.length !== 8) return null;
  let pragmaticSum = 0;
  let hedonicSum = 0;
  for (let i = 0; i < 8; i += 1) {
    const v = clampInt(answers[i], -3, 3);
    if (v === null) return null;
    if (i < 4) pragmaticSum += v;
    else hedonicSum += v;
  }
  const pragmatic = Number((pragmaticSum / 4).toFixed(2));
  const hedonic = Number((hedonicSum / 4).toFixed(2));
  const overall = Number(((pragmatic + hedonic) / 2).toFixed(2));
  let interpretation = 'Netral';
  if (overall >= 1.5) interpretation = 'Sangat Positif (Benchmark Unggul)';
  else if (overall >= 0.8) interpretation = 'Positif (Di Atas Rata-rata)';
  else if (overall <= -0.8) interpretation = 'Negatif (Perlu Perbaikan)';
  return { pragmatic, hedonic, overall, interpretation };
}

export function classifyNps(score) {
  const v = clampInt(score, 0, 10);
  if (v === null) return null;
  if (v >= 9) return 'promoter';
  if (v >= 7) return 'passive';
  return 'detractor';
}

export function validateUxSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Payload evaluasi UX tidak valid.' };
  }

  const normalized = {};
  let hasContent = false;

  if (body.behavioral && typeof body.behavioral === 'object') {
    const b = body.behavioral;
    const taskCompletionPct = clampFloat(b.taskCompletionPct, 0, 100);
    const avgTimeOnTaskSec = clampFloat(b.avgTimeOnTaskSec, 0, 3600);
    const misclickRatePct = clampFloat(b.misclickRatePct, 0, 100);
    const errorCount = clampInt(b.errorCount ?? 0, 0, 500);
    const funnelMaxStep = clampInt(b.funnelMaxStep ?? 1, 1, 4);
    const returningUser = Boolean(b.returningUser);

    if (
      taskCompletionPct === null ||
      avgTimeOnTaskSec === null ||
      misclickRatePct === null ||
      errorCount === null ||
      funnelMaxStep === null
    ) {
      return { error: 'Data metrik perilaku tidak berada dalam rentang yang valid.' };
    }

    const featureCounts = {};
    if (b.featureCounts && typeof b.featureCounts === 'object' && !Array.isArray(b.featureCounts)) {
      for (const [k, rawVal] of Object.entries(b.featureCounts)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (!ALLOWED_FEATURE_KEYS.has(k)) continue;
        const count = clampInt(rawVal, 0, 500);
        if (count !== null) featureCounts[k] = count;
      }
    }

    normalized.behavioral = {
      taskCompletionPct,
      avgTimeOnTaskSec,
      misclickRatePct,
      errorCount,
      funnelMaxStep,
      returningUser,
      featureCounts,
    };
    hasContent = true;
  }

  if (body.seq !== undefined && body.seq !== null) {
    const seq = clampInt(body.seq, 1, 7);
    if (seq === null) return { error: 'Skor SEQ harus bilangan bulat 1 hingga 7.' };
    normalized.seq = seq;
    hasContent = true;
  }

  if (body.csat !== undefined && body.csat !== null) {
    if (typeof body.csat !== 'object' || Array.isArray(body.csat)) {
      return { error: 'Format CSAT tidak valid.' };
    }
    const csat = {};
    for (const key of CSAT_KEYS) {
      if (body.csat[key] !== undefined) {
        const val = clampInt(body.csat[key], 1, 5);
        if (val === null) return { error: `Skor CSAT (${key}) harus 1 hingga 5.` };
        csat[key] = val;
      }
    }
    if (Object.keys(csat).length > 0) {
      normalized.csat = csat;
      hasContent = true;
    }
  }

  if (body.nps !== undefined && body.nps !== null) {
    const nps = clampInt(body.nps, 0, 10);
    if (nps === null) return { error: 'Skor NPS harus bilangan bulat 0 hingga 10.' };
    normalized.nps = nps;
    hasContent = true;
  }

  if (body.sus !== undefined && body.sus !== null) {
    const susResult = calculateSusScore(body.sus);
    if (!susResult) return { error: 'Kuesioner SUS membutuhkan 10 jawaban bernilai 1 hingga 5.' };
    normalized.susScore = susResult.score;
    hasContent = true;
  }

  if (body.ueq !== undefined && body.ueq !== null) {
    const ueqResult = calculateUeqShort(body.ueq);
    if (!ueqResult) return { error: 'Kuesioner UEQ-S membutuhkan 8 jawaban bernilai -3 hingga +3.' };
    normalized.ueqResult = ueqResult;
    hasContent = true;
  }

  if (typeof body.note === 'string' && body.note.trim()) {
    normalized.note = body.note.replace(/[<>\x00-\x1f]/g, '').trim().slice(0, 240);
  }

  if (!hasContent) {
    return { error: 'Sertakan minimal satu metrik perilaku atau kuesioner evaluasi UX.' };
  }

  return { value: normalized };
}

export function createDefaultUxAggregate() {
  return {
    totalSubmissions: 0,
    susCount: 0,
    susSum: 0,
    csatTotalItems: 0,
    csatSatisfiedItems: 0,
    npsPromoters: 0,
    npsPassives: 0,
    npsDetractors: 0,
    seqCount: 0,
    seqSum: 0,
    ueqCount: 0,
    ueqPragmaticSum: 0,
    ueqHedonicSum: 0,
    behavioralCount: 0,
    completionSum: 0,
    timeOnTaskSum: 0,
    misclickSum: 0,
    returningUsers: 0,
    funnelCounts: [0, 0, 0, 0],
    featureTotals: {
      map_wms: 0,
      location_evac: 0,
      scenarios: 0,
      multihazard: 0,
      evacuation_guide: 0,
      guided_tour: 0,
      account: 0,
    },
    updatedAt: null,
  };
}

export function mergeUxAggregate(current, submission, nowIso = new Date().toISOString()) {
  const base = createDefaultUxAggregate();
  const next = {
    ...base,
    ...(current || {}),
    funnelCounts: Array.isArray(current?.funnelCounts) && current.funnelCounts.length === 4
      ? [...current.funnelCounts]
      : [...base.funnelCounts],
    featureTotals: {
      ...base.featureTotals,
      ...(current?.featureTotals || {}),
    },
  };

  next.totalSubmissions += 1;

  if (typeof submission.susScore === 'number') {
    next.susCount += 1;
    next.susSum = Number((next.susSum + submission.susScore).toFixed(2));
  }

  if (submission.csat) {
    for (const val of Object.values(submission.csat)) {
      next.csatTotalItems += 1;
      if (val >= 4) next.csatSatisfiedItems += 1;
    }
  }

  if (typeof submission.nps === 'number') {
    const bucket = classifyNps(submission.nps);
    if (bucket === 'promoter') next.npsPromoters += 1;
    else if (bucket === 'passive') next.npsPassives += 1;
    else if (bucket === 'detractor') next.npsDetractors += 1;
  }

  if (typeof submission.seq === 'number') {
    next.seqCount += 1;
    next.seqSum += submission.seq;
  }

  if (submission.ueqResult) {
    next.ueqCount += 1;
    next.ueqPragmaticSum = Number((next.ueqPragmaticSum + submission.ueqResult.pragmatic).toFixed(2));
    next.ueqHedonicSum = Number((next.ueqHedonicSum + submission.ueqResult.hedonic).toFixed(2));
  }

  if (submission.behavioral) {
    const b = submission.behavioral;
    next.behavioralCount += 1;
    next.completionSum = Number((next.completionSum + b.taskCompletionPct).toFixed(2));
    next.timeOnTaskSum = Number((next.timeOnTaskSum + b.avgTimeOnTaskSec).toFixed(2));
    next.misclickSum = Number((next.misclickSum + b.misclickRatePct).toFixed(2));
    if (b.returningUser) next.returningUsers += 1;

    for (let step = 1; step <= b.funnelMaxStep; step += 1) {
      next.funnelCounts[step - 1] += 1;
    }
    for (const [key, count] of Object.entries(b.featureCounts || {})) {
      if (Object.hasOwn(next.featureTotals, key)) {
        next.featureTotals[key] += count;
      }
    }
  }

  next.updatedAt = nowIso;
  return next;
}

export function formatUxAggregatePublic(raw) {
  const agg = {
    ...createDefaultUxAggregate(),
    ...(raw || {}),
    funnelCounts: Array.isArray(raw?.funnelCounts) && raw.funnelCounts.length === 4
      ? raw.funnelCounts
      : [0, 0, 0, 0],
    featureTotals: {
      ...createDefaultUxAggregate().featureTotals,
      ...(raw?.featureTotals || {}),
    },
  };

  const npsTotal = agg.npsPromoters + agg.npsPassives + agg.npsDetractors;
  const npsScore = npsTotal > 0
    ? Math.round(((agg.npsPromoters - agg.npsDetractors) / npsTotal) * 100)
    : null;
  const ueqPragmatic = agg.ueqCount > 0 ? Number((agg.ueqPragmaticSum / agg.ueqCount).toFixed(2)) : null;
  const ueqHedonic = agg.ueqCount > 0 ? Number((agg.ueqHedonicSum / agg.ueqCount).toFixed(2)) : null;
  const ueqOverall = ueqPragmatic !== null && ueqHedonic !== null
    ? Number(((ueqPragmatic + ueqHedonic) / 2).toFixed(2))
    : null;

  return {
    totalSubmissions: agg.totalSubmissions,
    updatedAt: agg.updatedAt,
    attitudinal: {
      avgSus: agg.susCount > 0 ? Number((agg.susSum / agg.susCount).toFixed(1)) : null,
      susCount: agg.susCount,
      csatPct: agg.csatTotalItems > 0
        ? Number(((agg.csatSatisfiedItems / agg.csatTotalItems) * 100).toFixed(1))
        : null,
      csatResponses: agg.csatTotalItems,
      npsScore,
      npsTotal,
      avgSeq: agg.seqCount > 0 ? Number((agg.seqSum / agg.seqCount).toFixed(2)) : null,
      seqCount: agg.seqCount,
      ueqPragmatic,
      ueqHedonic,
      ueqOverall,
      ueqCount: agg.ueqCount,
    },
    behavioral: {
      sampleCount: agg.behavioralCount,
      avgCompletionPct: agg.behavioralCount > 0
        ? Number((agg.completionSum / agg.behavioralCount).toFixed(1))
        : null,
      avgTimeOnTaskSec: agg.behavioralCount > 0
        ? Number((agg.timeOnTaskSum / agg.behavioralCount).toFixed(1))
        : null,
      avgMisclickPct: agg.behavioralCount > 0
        ? Number((agg.misclickSum / agg.behavioralCount).toFixed(1))
        : null,
      returningUsers: agg.returningUsers,
      funnelCounts: agg.funnelCounts,
      featureTotals: agg.featureTotals,
    },
  };
}
