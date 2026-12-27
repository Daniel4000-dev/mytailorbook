/**
 * Nigerian Bespoke Voice-to-Tape Measurement Parser.
 *
 * Designed for market stalls and busy workshops where tailors hold the tape
 * measure with both hands and speak measurements using local Nigerian tailor
 * terminology (e.g. "lap", "boss/burst", "hand", "tommy/belly", "half length").
 *
 * Implements strict numeric safety gating to ensure background market noise
 * or passing chatter never corrupts fabric cutting numbers.
 */

/**
 * Tier 1: Exact Standard English & Established Nigerian Tailor Terms.
 * Zero ambiguous everyday filler words (no "next", "need", "rest", "list", "leave", "hits", "tie", "base")
 * so background conversation can NEVER overwrite the wrong cutting measurement.
 */
export const TAILOR_TERM_MAP: Record<string, string[]> = {
  neck: ['neck', 'collar', 'neckline', 'throat', 'necktie'],
  shoulder: ['shoulder', 'shoulders', 'across back', 'cross back', 'shoulder bone', 'sholder', 'soldier', 'soldiers'],
  chest: ['chest', 'chests', 'breast', 'boss', 'burst', 'chess'],
  bust: ['bust', 'boss', 'burst', 'front bust', 'full bust'],
  underBust: ['under bust', 'underbust', 'under boss', 'under burst', 'under breast'],
  shoulderToBustPoint: ['shoulder to bust point', 'shoulder to bust', 'shoulder to nipple', 'bust point', 'point length', 'boss point'],
  nippleToNipple: ['bust span', 'nipple to nipple', 'apex to apex', 'across bust'],
  stomach: ['stomach', 'pot belly', 'full stomach', 'stomac'],
  waist: ['waist', 'waste', 'west', 'tommy', 'tummy', 'belly', 'natural waist', 'navel'],
  hips: ['hip', 'hips', 'heap', 'heaps', 'seat', 'bum', 'yansh', 'buttocks'],
  thigh: ['thigh', 'thighs', 'lap', 'laps', 'upper leg', 'round lap', 'round thigh', 'lap circumference', 'thigh circumference'],
  thighLength: ['thigh length', 'waist to thigh', 'lap length'],
  kneeLength: ['knee length', 'waist to knee', 'knee height'],
  knee: ['knee', 'knees', 'round knee', 'knee circumference'],
  calf: ['calf', 'calves', 'round calf', 'calf circumference', 'carve'],
  ankle: ['ankle', 'ankles', 'uncle', 'angle', 'pencil', 'cuff', 'leg opening'],
  sleeveLength: ['long sleeve length', 'long sleeve', 'long hand', 'full sleeve', 'full hand', 'sleeve length', 'sleeve', 'sleeves', 'slieve', 'sleep', 'hand length', 'arm length'],
  shortSleeve: ['short sleeve length', 'short sleeve', 'short hand', 'short arm', 'half sleeve', 'half hand'],
  threeQuarterSleeve: ['three quarter sleeve', 'three quarter hand', 'three quarter', '3/4 sleeve', '3/4 hand', 'quarter sleeve'],
  roundSleeve: ['round sleeve', 'round hand', 'round arm', 'arm circumference', 'bicep', 'muscle'],
  roundElbow: ['round elbow', 'elbow circumference', 'elbow'],
  armhole: ['arm hole', 'armhole', 'round armhole', 'armpit', 'arm whole', 'arm hold'],
  armHole: ['arm hole', 'armhole', 'round armhole', 'armpit', 'arm whole', 'arm hold'],
  wrist: ['wrist', 'wrists', 'round wrist', 'cuff size'],
  shirtLength: ['top length', 'top lent', 'top lens', 'shirt length', 'shirt lent', 'shirt', 'jacket length', 'jacket', 'buba length', 'buba', 'inner top', 'senator top'],
  kaftanLength: ['kaftan length', 'kaftan', 'caftan'],
  dressLength: ['dress length', 'dress lent', 'dress'],
  gownLength: ['gown length', 'gown lent', 'gown', 'dress length', 'dress', 'boubou length', 'boubou', 'agbada length', 'agbada', 'abada', 'babariga length', 'babariga', 'robe length', 'full length'],
  skirtLength: ['skirt length', 'skirt lent', 'full skirt', 'long skirt', 'skirt'],
  shortSkirtLength: ['short skirt length', 'short skirt', 'mini skirt', 'knee skirt'],
  trouserLength: ['trouser length', 'trouser lent', 'trouser', 'trousers', 'trowser', 'traza', 'pant length', 'pant', 'pants', 'bottom length', 'full trouser'],
  shortTrouserLength: ['short trouser length', 'short trouser', 'short trousers', 'short pant', 'short pants', 'knickers', 'nica', 'shorts length', 'shorts', 'knee shorts'],
  crotch: ['crotch depth', 'crotch', 'crutch', 'crouch', 'rise', 'flap', 'seat depth'],
  halfLength: ['half length', 'half lent', 'have length', 'front half', 'shoulder to waist', 'blouse length', 'peplum length'],
  headCircumference: ['cap size', 'head circumference', 'round head', 'hat size', 'fila size', 'fila', 'cap', 'hat'],
  capHeight: ['cap height', 'fila height', 'height of cap'],
};

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  dirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
};

/** Phonetic consonant skeleton tailored for West African / accented English speech recognition
 *  (normalizes th->t, v->f, z->s, ph->f, w->v, silent h, and strips interior vowels like Metaphone). */
function toPhoneticSkeleton(word: string): string {
  const normalized = word
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/sh/g, 's')
    .replace(/ch/g, 's')
    .replace(/ck/g, 'k')
    .replace(/v/g, 'f')
    .replace(/z/g, 's')
    .replace(/w/g, 'v')
    .replace(/h/g, '')
    .replace(/(.)\1+/g, '$1');
  if (normalized.length <= 2) return normalized;
  return normalized[0] + normalized.slice(1).replace(/[aeiou]/g, '');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + cost);
      diag = temp;
    }
  }
  return prev[b.length];
}

function buildActiveCandidates(
  allowedKeys?: string[],
  keyLabels?: Record<string, string>
): { key: string; alias: string }[] {
  const candidates: { key: string; alias: string }[] = [];
  const seen = new Set<string>();
  const addCandidate = (key: string, alias: string) => {
    const clean = alias.toLowerCase().trim();
    if (!clean) return;
    const sig = `${key}|${clean}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    candidates.push({ key, alias: clean });
  };

  for (const [rawKey, aliases] of Object.entries(TAILOR_TERM_MAP)) {
    let key = rawKey;
    if (allowedKeys && allowedKeys.length > 0 && !allowedKeys.includes(key)) {
      if (key === 'bust' && allowedKeys.includes('chest')) {
        key = 'chest';
      } else if (key === 'chest' && allowedKeys.includes('bust')) {
        key = 'bust';
      } else {
        continue;
      }
    }
    for (const alias of aliases) {
      addCandidate(key, alias);
    }
  }

  // Also register active keyLabels (including custom garment measurement names)
  if (keyLabels) {
    const keysToRegister = allowedKeys && allowedKeys.length > 0 ? allowedKeys : Object.keys(keyLabels);
    for (const k of keysToRegister) {
      const label = keyLabels[k];
      if (label) {
        addCandidate(k, label);
        const simplified = label.replace(/\(.*?\)/g, '').trim();
        if (simplified && simplified !== label) addCandidate(k, simplified);
      }
    }
  }

  candidates.sort((a, b) => b.alias.length - a.alias.length);
  return candidates;
}

/** Ultra-strict fuzzy match against ONLY the active measurement candidates.
 *  To prevent misattributing a measurement (which ruins fabric cutting), this requires:
 *  - phrase length >= 4
 *  - high similarity (>= 0.80) OR exact consonant skeleton match (length >= 4)
 *  - clear separation from the second-best DIFFERENT key (margin >= 0.15) — if ambiguous, returns null! */
function fuzzyMatchCandidate(
  phrase: string,
  candidates: { key: string; alias: string }[]
): { key: string; alias: string } | null {
  const clean = phrase
    .toLowerCase()
    .replace(/\b(?:is|at|equals?|the|my|for|of|inches|inch)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || clean.length < 4) return null;

  const cleanSkel = toPhoneticSkeleton(clean);
  const bestByKey = new Map<string, { key: string; alias: string; score: number }>();

  for (const cand of candidates) {
    const candClean = cand.alias.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!candClean || candClean.length < 4) continue;

    const candSkel = toPhoneticSkeleton(candClean);
    let score = 0;

    // 1. Exact consonant skeleton match (for >= 4-char words with >= 3 consonants)
    if (cleanSkel.length >= 3 && cleanSkel === candSkel) {
      score = 0.95;
    } else {
      const rawMaxLen = Math.max(clean.length, candClean.length);
      const rawDist = levenshtein(clean, candClean);
      const skelMaxLen = Math.max(cleanSkel.length, candSkel.length);
      const skelDist = levenshtein(cleanSkel, candSkel);

      const rawSim = rawMaxLen > 0 ? 1 - rawDist / rawMaxLen : 0;
      const skelSim = skelMaxLen >= 4 ? 1 - skelDist / skelMaxLen : 0;
      const candidateSim = Math.max(rawSim, skelSim);
      const withinBudget =
        rawDist <= (rawMaxLen <= 5 ? 1 : 2) ||
        (skelMaxLen >= 4 && skelDist <= 1);

      if (withinBudget && candidateSim >= 0.8) {
        score = candidateSim;
      }
    }

    if (score > 0) {
      const existing = bestByKey.get(cand.key);
      if (!existing || score > existing.score) {
        bestByKey.set(cand.key, { ...cand, score });
      }
    }
  }

  const ranked = Array.from(bestByKey.values()).sort((a, b) => b.score - a.score);
  if (ranked.length === 0) return null;
  if (ranked.length > 1 && ranked[0].score - ranked[1].score < 0.15) {
    // Ambiguous between two different measurement points — refuse to guess!
    return null;
  }
  return { key: ranked[0].key, alias: ranked[0].alias };
}

/**
 * Parses spoken number words (e.g. "forty two and half", "thirty six point five", "42 1/2")
 * into a standard clean decimal string (e.g. "42.5").
 */
export function parseSpokenNumber(text: string): number | null {
  const clean = text
    .toLowerCase()
    .replace(/\b(?:inches|inch|in)\b/g, ' ')
    .replace(/["″”’:;!?]+/g, ' ')
    .replace(/[.,]+\s*$/, '')
    .trim();
  if (!clean) return null;

  // Direct numeric match: e.g. "42", "42.5", "42,5"
  const directMatch = clean.match(/^(\d+(?:[.,]\d+)?)$/);
  if (directMatch) {
    const val = parseFloat(directMatch[1].replace(',', '.'));
    return isFinite(val) ? val : null;
  }

  // Normalize common spoken number homophones ONLY when paired with tens words
  // (e.g. "forty to" -> "forty two", "thirty ate" -> "thirty eight", "twenty for" -> "twenty four", "thirty tree" -> "thirty three")
  const normalizedClean = clean
    .replace(/\b(twenty|thirty|dirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\s+(?:to|too)\b/g, '$1 two')
    .replace(/\b(twenty|thirty|dirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\s+(?:for|fore)\b/g, '$1 four')
    .replace(/\b(twenty|thirty|dirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\s+ate\b/g, '$1 eight')
    .replace(/\b(twenty|thirty|dirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\s+won\b/g, '$1 one')
    .replace(/\b(twenty|thirty|dirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\s+tree\b/g, '$1 three')
    .replace(/\b(twenty|thirty|dirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\s+(?:sex|sicks)\b/g, '$1 six');

  // Handle explicit decimal speech like "eighteen point two" or "36 point 5" or "42 dot 75"
  const pointSplit = normalizedClean.match(/^(.+?)\s+(?:point|dot)\s+([a-z0-9\s]+)$/);
  if (pointSplit) {
    const wholePart = parseSpokenNumber(pointSplit[1]);
    const fracTokens = pointSplit[2].trim().split(/[\s-]+/).filter(Boolean);
    const fracDigits = fracTokens
      .map((t) => (/^\d+$/.test(t) ? t : NUMBER_WORDS[t] !== undefined && NUMBER_WORDS[t] < 10 ? String(NUMBER_WORDS[t]) : null))
      .filter((d): d is string => d !== null);
    if (wholePart !== null && fracDigits.length > 0 && fracDigits.length === fracTokens.length) {
      const dec = parseFloat(`${Math.floor(wholePart)}.${fracDigits.join('')}`);
      return isFinite(dec) ? dec : null;
    }
  }

  // Fraction words evaluation (check multi-word fractions first before single "quarter")
  let fractionBonus = 0;
  let baseText = normalizedClean;

  if (/\b(?:and\s+three\s+quarters?|three\s+quarters?|point\s+seven\s+five|\.75|3\/4)\b/.test(baseText)) {
    fractionBonus = 0.75;
    baseText = baseText.replace(/\b(?:and\s+three\s+quarters?|three\s+quarters?|point\s+seven\s+five|\.75|3\/4)\b/g, '');
  } else if (/\b(?:and\s+a\s+quarter|and\s+quarter|quarter|point\s+two\s+five|\.25|1\/4)\b/.test(baseText)) {
    fractionBonus = 0.25;
    baseText = baseText.replace(/\b(?:and\s+a\s+quarter|and\s+quarter|quarter|point\s+two\s+five|\.25|1\/4)\b/g, '');
  } else if (/\b(?:and\s+a\s+half|and\s+half|and\s+have|half|point\s+five|point\s+5|dot\s+five|dot\s+5|\.5|1\/2|½)\b/.test(baseText)) {
    fractionBonus = 0.5;
    baseText = baseText.replace(/\b(?:and\s+a\s+half|and\s+half|and\s+have|half|point\s+five|point\s+5|dot\s+five|dot\s+5|\.5|1\/2|½)\b/g, '');
  } else if (/\b(?:and\s+an?\s+eighth|one\s+eighth|eighth|\.125|1\/8)\b/.test(baseText)) {
    fractionBonus = 0.125;
    baseText = baseText.replace(/\b(?:and\s+an?\s+eighth|one\s+eighth|eighth|\.125|1\/8)\b/g, '');
  }

  // Check if remaining baseText has numeric digits (including decimal): e.g. "42" or "42.5" left over
  const leftoverDigits = baseText.match(/\b(\d+(?:[.,]\d+)?)\b/);
  if (leftoverDigits) {
    const parsedNum = parseFloat(leftoverDigits[1].replace(',', '.'));
    return isFinite(parsedNum) ? parsedNum + fractionBonus : null;
  }

  // Evaluate word tokens: e.g. "forty two"
  const tokens = baseText.split(/[\s-]+/).filter(Boolean);
  let wholeTotal = 0;
  let currentGroup = 0;
  let hasValidToken = false;

  for (const token of tokens) {
    if (NUMBER_WORDS[token] !== undefined) {
      hasValidToken = true;
      const num = NUMBER_WORDS[token];
      if (num === 100) {
        currentGroup = (currentGroup || 1) * 100;
      } else if (num >= 20) {
        currentGroup += num;
      } else {
        currentGroup += num;
      }
    }
  }

  wholeTotal += currentGroup;

  if (hasValidToken || fractionBonus > 0) {
    const total = wholeTotal + fractionBonus;
    return total > 0 ? total : null;
  }

  return null;
}

export interface VoiceTapeParseResult {
  matchedKey?: string;
  matchedLabel?: string;
  value?: string;
  isCustomNote?: boolean;
  rawText: string;
}

/**
 * Scans an input speech string and extracts either:
 * 1. A recognized measurement point with numeric value
 * 2. An unmapped custom fitting note (e.g. "dropped left shoulder 2 inches")
 * 3. Null if it was background noise or non-measurement chatter
 */
export function parseVoiceTapeSpeech(
  spokenPhrase: string,
  allowedKeys?: string[],
  keyLabels?: Record<string, string>
): VoiceTapeParseResult | null {
  const trimmed = spokenPhrase.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const candidates = buildActiveCandidates(allowedKeys, keyLabels);

  // 1. Exact alias/label match (longest alias wins)
  let matchedKey: string | undefined;
  let matchedTerm = '';

  for (const { key, alias } of candidates) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(lower) && alias.length > matchedTerm.length) {
      matchedKey = key;
      matchedTerm = alias;
    }
  }

  // If we matched a key, extract the number from the remaining text
  if (matchedKey) {
    const escaped = matchedTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const numberText = lower.replace(new RegExp(`\\b${escaped}\\b`, 'i'), '').trim();
    const num = parseSpokenNumber(numberText);

    // Human garments in inches generally range from 5" (cuff/wrist) to 90" (full length robe)
    if (num !== null && num >= 5 && num <= 90) {
      return {
        matchedKey,
        value: String(num % 1 === 0 ? num : Number(num.toFixed(2))),
        rawText: trimmed,
      };
    }
  }

  // 2. Phonetic & Fuzzy Match for local pronunciation / accent mishearings (e.g. "sholder 18", "traza 42")
  const numSplit = lower.match(/^([a-z\s/-]{3,}?)\s+(\d+(?:[.,]\d+)?(?:\s*(?:and\s+(?:a\s+)?(?:half|quarter|three\s+quarters?)|half|point\s+\w+|1\/2|1\/4|3\/4))?|\b(?:ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|dirty|forty|fourty|fifty|sixty|seventy|eighty|ninety)\b.*)$/i);
  if (numSplit) {
    const fuzzyHit = fuzzyMatchCandidate(numSplit[1], candidates);
    const num = parseSpokenNumber(numSplit[2]);
    if (fuzzyHit && num !== null && num >= 5 && num <= 90) {
      return {
        matchedKey: fuzzyHit.key,
        value: String(num % 1 === 0 ? num : Number(num.toFixed(2))),
        rawText: trimmed,
      };
    }
  }

  // 3. Check if tailor just said a pure number by itself (e.g. "38.5", "forty two and half")
  // Never treat a sentence with unrelated words ("bring me 20 yards of lace") as a standalone number.
  const numberOnlyCheck = lower
    .replace(/\b(?:inches|inch|in|and|a|an|half|have|quarter|quarters|three|point|dot|eighth|one)\b/g, ' ')
    .replace(/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|dirty|forty|fourty|fifty|sixty|seventy|eighty|ninety|hundred)\b/g, ' ')
    .replace(/[\d.,/½"″”’:;!?\s-]+/g, '')
    .trim();
  const standAloneNumber = numberOnlyCheck === '' ? parseSpokenNumber(lower) : null;
  if (standAloneNumber !== null && standAloneNumber >= 5 && standAloneNumber <= 90) {
    return {
      value: String(standAloneNumber % 1 === 0 ? standAloneNumber : Number(standAloneNumber.toFixed(2))),
      rawText: trimmed,
    };
  }

  // When strictly listening to an active measurement list, ignore non-matching chatter
  if (allowedKeys && allowedKeys.length > 0) {
    return null;
  }

  // Check if it's an unmapped custom posture / fitting note (standalone/unrestricted calls only)
  const fittingKeywords = ['shoulder', 'pocket', 'knee', 'slit', 'collar', 'drop', 'tight', 'loose', 'lining', 'allowance', 'elbow', 'flap', 'side', 'armhole'];
  const hasFittingKeyword = fittingKeywords.some((w) => lower.includes(w));
  const hasAnyNumber = /\d+/.test(lower) || Object.keys(NUMBER_WORDS).some((w) => lower.includes(w));

  if (hasFittingKeyword || (hasAnyNumber && trimmed.length > 3)) {
    return {
      isCustomNote: true,
      value: trimmed,
      rawText: trimmed,
    };
  }

  // Unrelated chatter or unparseable noise -> safely ignore
  return null;
}

/**
 * Extracts multiple measurement points from a single continuous spoken or dictated phrase
 * (e.g. "Chest 42, Waist 36 and half, Shoulder 18.5, Sleeve 25").
 */
export function parseVoiceTapeSpeechMultiple(
  spokenPhrase: string,
  allowedKeys?: string[],
  keyLabels?: Record<string, string>
): VoiceTapeParseResult[] {
  const trimmed = spokenPhrase.trim();
  if (!trimmed) return [];

  const lower = trimmed.toLowerCase();
  const candidates = buildActiveCandidates(allowedKeys, keyLabels);

  const hits: { key: string; alias: string; start: number; end: number }[] = [];
  for (const { key, alias } of candidates) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(lower)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = hits.some((h) => start < h.end && end > h.start);
      if (!overlaps) {
        hits.push({ key, alias, start, end });
      }
    }
  }

  if (hits.length <= 1) {
    const single = parseVoiceTapeSpeech(spokenPhrase, allowedKeys, keyLabels);
    return single ? [single] : [];
  }

  hits.sort((a, b) => a.start - b.start);
  const results: VoiceTapeParseResult[] = [];

  for (let i = 0; i < hits.length; i++) {
    const current = hits[i];
    const nextStart = i + 1 < hits.length ? hits[i + 1].start : lower.length;
    const rawSegment = lower
      .slice(current.end, nextStart)
      .replace(/^[\s,.:;=-]+/, '')
      .replace(/^(?:is|at|equals?)\b\s*/i, '')
      .replace(/[\s,.;]+$/, '')
      .trim();

    const num = parseSpokenNumber(rawSegment);
    if (num !== null && num >= 5 && num <= 90) {
      results.push({
        matchedKey: current.key,
        value: String(num % 1 === 0 ? num : Number(num.toFixed(2))),
        rawText: `${current.alias} ${rawSegment}`.trim(),
      });
    }
  }

  if (results.length > 0) {
    return results;
  }

  const fallback = parseVoiceTapeSpeech(spokenPhrase, allowedKeys, keyLabels);
  return fallback ? [fallback] : [];
}
