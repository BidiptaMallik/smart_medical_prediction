const DOCTOR_KEYS = [
  'doctors_and_clinics', 'doctors', 'clinics', 'medical_professionals',
  'providers', 'results', 'items',
];

const HOSPITAL_KEYS = [
  'hospitals', 'medical_facilities', 'medical_centers',
  'healthcare_facilities', 'providers', 'results', 'items',
];

const WRAPPER_KEYS = [
  'text', 'content', 'report', 'data', 'result', 'response', 'output', 'message',
];

const INVALID_NAMES = [
  '', 'name unavailable', 'unnamed provider', 'unknown', 'not available',
  'n/a', 'null', 'undefined',
];

function normalizeKey(key) {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function cleanName(value) {
  if (typeof value !== 'string') return '';
  const name = value.trim();
  return INVALID_NAMES.includes(name.toLowerCase()) ? '' : name;
}

function displayValue(value) {
  if (value == null || value === '') return '';
  if (Array.isArray(value)) {
    return value.map(displayValue).filter(Boolean).join(', ');
  }
  if (typeof value === 'object') {
    return displayValue(value.name || value.address || value.text || value.value || '');
  }
  return String(value).trim();
}

export function getProviderName(provider) {
  if (!provider || typeof provider !== 'object') return '';
  return (
    cleanName(provider.name) ||
    cleanName(provider.doctor_name) ||
    cleanName(provider.hospital_name) ||
    cleanName(provider.clinic_name) ||
    cleanName(provider.facility_name)
  );
}

export function getSpecialty(provider) {
  return displayValue(
    provider?.specialty || provider?.specialities ||
    provider?.speciality || provider?.specialties
  );
}

export function getAddress(provider) {
  const address = displayValue(
    provider?.address || provider?.full_address ||
    provider?.formatted_address || provider?.vicinity || provider?.location
  );
  if (address) return address;
  if (provider?.latitude != null && provider?.longitude != null) {
    return `Coordinates: ${provider.latitude}, ${provider.longitude}`;
  }
  return '';
}

export function getPhone(provider) {
  return displayValue(
    provider?.phone || provider?.phone_number ||
    provider?.contact_number || provider?.telephone
  );
}

export function getRating(provider) {
  return displayValue(provider?.rating);
}

export function getWebsite(provider) {
  const value = displayValue(provider?.website || provider?.url || provider?.web_url);
  if (!value) return '';
  const markdown = value.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/i);
  const url = (markdown ? markdown[1] : value).replace(/["')\]]+$/g, '').trim();
  return /^https?:\/\//i.test(url) ? url : '';
}

export function isProviderRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Boolean(getProviderName(value));
}

// The backend sends Python-style text: [{'type': 'text', 'text': '{...}'}]
// This pulls out each 'text' value and undoes Python's escaping.
function unpackPythonText(raw) {
  const pattern =
    /'type':\s*'text',\s*'text':\s*('(?:[^'\\]+|\\[\s\S])*'|"(?:[^"\\]+|\\[\s\S])*")/g;
  const simple = { n: '\n', r: '\r', t: '\t' };

  return [...raw.matchAll(pattern)].map((match) =>
    match[1].slice(1, -1).replace(
      /\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[\s\S])/g,
      (_, code) =>
        code.length > 1
          ? String.fromCodePoint(parseInt(code.slice(1), 16))
          : simple[code] ?? code
    )
  );
}

function repairJsonText(raw) {
  return String(raw)
    .replace(/^\uFEFF/, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(
      /\[(https?:\/\/[^\]\s"]+)("?)\]\((https?:\/\/[^)\s"]+)("?)\)/gi,
      (m, a, q1, url, q2) => url + (q1 || q2 ? '"' : '')
    )
    .trim();
}

function extractBalancedJson(text, start) {
  const stack = [];
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') stack.push('}');
    else if (char === '[') stack.push(']');
    else if (char === '}' || char === ']') {
      if (stack.pop() !== char) return null;
      if (stack.length === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function parseJsonCandidates(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return [];

  const text = repairJsonText(raw);
  const candidates = [];
  const seen = new Set();

  function attempt(candidate) {
    if (!candidate || seen.has(candidate)) return false;
    seen.add(candidate);
    try {
      candidates.push(JSON.parse(candidate));
      return true;
    } catch {
      return false;
    }
  }

  if (attempt(text)) return candidates;

  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{' && text[i] !== '[') continue;
    const fragment = extractBalancedJson(text, i);
    if (fragment && attempt(fragment)) i += fragment.length - 1;
  }
  return candidates;
}

function collectRecords(value, keys, depth = 0) {
  if (value == null || depth > 20) return [];
  const next = (item) => collectRecords(item, keys, depth + 1);

  if (typeof value === 'string') {
    const texts = unpackPythonText(value);
    return texts.length
      ? texts.flatMap(next)
      : parseJsonCandidates(value).flatMap(next);
  }

  if (Array.isArray(value)) {
    const direct = value.filter(isProviderRecord);
    return direct.length ? direct : value.flatMap(next);
  }

  if (typeof value !== 'object') return [];

  // Known list keys first, then common wrappers, then everything else.
  const rank = ([key]) => {
    const k = normalizeKey(key);
    if (keys.has(k)) return 0;
    const w = WRAPPER_KEYS.indexOf(k);
    return w >= 0 ? 1 + w : 100;
  };

  for (const [, nested] of Object.entries(value).sort((a, b) => rank(a) - rank(b))) {
    const records = next(nested);
    if (records.length) return records;
  }

  return isProviderRecord(value) ? [value] : [];
}

function removeDuplicates(records) {
  const seen = new Set();
  return records.filter((provider) => {
    if (!isProviderRecord(provider)) return false;
    const key = [
      getProviderName(provider), getAddress(provider), getPhone(provider),
    ].join('|').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function extractDiscoveryRecords(response, type = 'doctor') {
  const keys = new Set(
    (type === 'hospital' ? HOSPITAL_KEYS : DOCTOR_KEYS).map(normalizeKey)
  );
  const source =
    (type === 'hospital' ? response?.hospital_results : response?.doctor_results) ||
    response;

  const records = removeDuplicates(collectRecords(source, keys));

  console.log(`[${type.toUpperCase()} DISCOVERY]`, {
    response,
    extractedCount: records.length,
  });

  return records;
}