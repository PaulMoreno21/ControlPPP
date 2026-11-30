import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { SharedArray } from 'k6/data';
import { Counter, Rate, Trend } from 'k6/metrics';

// Configuration is explicit: loading/inspecting this script never sends requests.
const BASE_URL = (__ENV.BASE_URL || '').replace(/\/+$/, '');
const MODE = __ENV.MODE || 'capacity';
const PROFILE = __ENV.PROFILE || 'smoke';
const ROLES = ['PRACTICANTE', 'TUTOR_ESPE', 'ADMIN_LABORATORIO', 'ADMIN_GENERAL'];
if (!/^https?:\/\/[^/?#\s]+$/.test(BASE_URL) || BASE_URL.includes('@')) {
  throw new Error('Indica BASE_URL con el origen del servidor, sin credenciales, ruta ni /api/v1.');
}
if (!['capacity', 'rate-limit'].includes(MODE)) throw new Error('MODE: capacity o rate-limit.');
if (!['smoke', 'load', 'stress'].includes(PROFILE)) throw new Error('PROFILE: smoke, load o stress.');

function numberOption(name, fallback, min, max) {
  const value = __ENV[name] === undefined ? fallback : Number(__ENV[name]);
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`Valor inválido para ${name}.`);
  return value;
}
function integerOption(name, fallback, min, max) {
  const value = numberOption(name, fallback, min, max);
  if (!Number.isInteger(value)) throw new Error(`${name} debe ser entero.`);
  return value;
}
const MAX_VUS = integerOption('MAX_VUS', PROFILE === 'smoke' ? 1 : PROFILE === 'load' ? 100 : 200, 1, 1000);
const THINK_SECONDS = numberOption('THINK_SECONDS', 5, 0, 60);
const PAGE_SIZE = integerOption('PAGE_SIZE', 15, 1, 100);
const MAX_PAGES = integerOption('MAX_PAGES', 5, 1, 100);
const LIMIT_ITERATIONS = integerOption('RATE_LIMIT_ITERATIONS', 350, 1, 5000);
const P95_MS = numberOption('P95_MS', 1500, 1, 60000);
const accounts = MODE === 'capacity' ? new SharedArray('cuentas-k6', () => {
  const contents = open(__ENV.USERS_FILE || './usuarios.json');
  let data;
  try { data = JSON.parse(contents); } catch (_) { throw new Error('USERS_FILE no contiene JSON válido.'); }
  if (!Array.isArray(data)) throw new Error('USERS_FILE debe contener un arreglo JSON de cuentas.');
  return data;
}) : [];

const apiOK = new Rate('api_ok');
const authOK = new Rate('auth_ok');
const journeyOK = new Rate('journey_ok');
const businessDuration = new Trend('business_duration', true);
const loginDuration = new Trend('login_duration', true);
const rateLimited = new Counter('rate_limited');
const skippedQueries = new Counter('skipped_queries');

const target = fraction => Math.max(1, Math.round(MAX_VUS * fraction));
const scenarios = MODE === 'rate-limit' ? {
  limiter: { executor: 'per-vu-iterations', vus: 1, iterations: LIMIT_ITERATIONS, maxDuration: '1m' },
} : PROFILE === 'smoke' ? {
  smoke: { executor: 'per-vu-iterations', vus: MAX_VUS, iterations: 1, maxDuration: '2m' },
} : {
  [PROFILE]: {
    executor: 'ramping-vus', startVUs: 0, gracefulRampDown: '30s', gracefulStop: '30s',
    stages: PROFILE === 'load' ? [
      { duration: '30s', target: target(.1) }, { duration: '1m', target: target(.25) },
      { duration: '1m', target: target(.5) }, { duration: '1m', target: MAX_VUS },
      { duration: '30s', target: 0 },
    ] : [
      { duration: '30s', target: target(.25) }, { duration: '30s', target: target(.5) },
      { duration: '30s', target: target(.75) }, { duration: '2m', target: MAX_VUS },
      { duration: '30s', target: 0 },
    ],
  },
};

export const options = {
  scenarios,
  noCookiesReset: true,
  insecureSkipTLSVerify: __ENV.INSECURE_TLS === 'true',
  setupTimeout: '30s',
  tags: { suite: 'control-ppp', mode: MODE, profile: PROFILE },
  systemTags: ['status', 'method', 'name', 'scenario', 'expected_response', 'error_code', 'check'],
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  thresholds: MODE === 'rate-limit' ? {
    checks: ['rate>0.99'], http_req_failed: ['rate<0.01'], rate_limited: ['count>0'],
  } : {
    checks: ['rate>0.99'], http_req_failed: ['rate<0.01'], api_ok: ['rate>0.99'],
    auth_ok: ['rate==1'], journey_ok: ['rate>0.99'], rate_limited: ['count==0'],
    business_duration: [`p(95)<${P95_MS}`], login_duration: [`p(95)<${P95_MS * 2}`],
  },
};

function day(offset) {
  // Application clock: America/Guayaquil. Explicit FROM/TO can override the window.
  return new Date(Date.now() - 5 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
}
const FROM = __ENV.FROM || day(-29);
const TO = __ENV.TO || day(0);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
if (!validDate(FROM) || !validDate(TO) || FROM > TO
    || Date.parse(TO) - Date.parse(FROM) > 366 * 86400000) {
  throw new Error('FROM/TO: fechas ISO válidas y ordenadas, con separación máxima de 366 días.');
}

function params(name, expected = [200]) {
  return { tags: { name }, timeout: '10s', redirects: 0, responseType: 'text',
    responseCallback: http.expectedStatuses(...expected) };
}
function json(response) {
  try { return response.json(); } catch (_) { return null; }
}
function query(values) {
  return Object.keys(values).map(key => `${encodeURIComponent(key)}=${encodeURIComponent(values[key])}`).join('&');
}
function trackStatus(response) {
  rateLimited.add(response.status === 429 ? 1 : 0);
}

export function setup() {
  if (MODE === 'capacity') {
    if (accounts.length < MAX_VUS) throw new Error(`Se requieren al menos ${MAX_VUS} cuentas, una por VU.`);
    const emails = new Set();
    for (let index = 0; index < MAX_VUS; index++) {
      const account = accounts[index];
      if (!account || typeof account.email !== 'string' || typeof account.password !== 'string'
          || !account.email.trim() || !account.password || account.password.startsWith('CAMBIAR_')
          || (account.role && !ROLES.includes(account.role))) {
        throw new Error(`Completa la cuenta de prueba número ${index + 1}; no se admiten marcadores de ejemplo.`);
      }
      const email = account.email.trim().toLowerCase();
      if (emails.has(email)) throw new Error('Cada VU requiere una cuenta distinta; hay correos duplicados.');
      emails.add(email);
    }
    if ((PROFILE !== 'smoke' || MAX_VUS > 1) && __ENV.RATE_LIMITS_PREPARED !== 'true') {
      throw new Error('Prepara los límites del entorno de carga y confirma RATE_LIMITS_PREPARED=true. No los modifica k6.');
    }
  }
  const response = http.get(`${BASE_URL}/api/v1/auth/csrf`, params('preflight.csrf', [204]));
  if (!check(response, { 'API accesible antes de comenzar': r => r.status === 204 })) {
    throw new Error('No responde la API/CSRF: revisa URL, TLS, proxy y disponibilidad.');
  }
  console.log(`Escenario ${MODE}/${PROFILE}; máximo ${MODE === 'rate-limit' ? 1 : MAX_VUS} VU. No se crean datos de negocio.`);
}

// Each VU owns its cookie jar and its session. Credentials/tokens are never logged.
let session = null;
let failures = 0;
const pages = {};

function read(name, path, shape, expected = 200) {
  const response = http.get(`${BASE_URL}${path}`, params(name, [expected]));
  trackStatus(response);
  const body = expected === 204 ? null : json(response);
  const ok = check(response, {
    'consulta devuelve estado y estructura esperados': r => r.status === expected && (!shape || shape(body)),
  }, { route: name });
  apiOK.add(ok, { route: name });
  businessDuration.add(response.timings.duration, { route: name });
  if (!ok) failures++;
  return ok ? body : null;
}
function paged(name, path, filters = {}) {
  const page = exec.vu.iterationInScenario % (pages[name] || 1);
  const result = read(name, `${path}?${query({ ...filters, page, size: PAGE_SIZE })}`,
    body => body && Array.isArray(body.content) && Number.isInteger(body.totalPages));
  if (result) pages[name] = Math.max(1, Math.min(MAX_PAGES, result.totalPages));
  return result;
}
function csrf() {
  const response = http.get(`${BASE_URL}/api/v1/auth/csrf`, params('auth.csrf', [204]));
  trackStatus(response);
  const values = http.cookieJar().cookiesForURL(`${BASE_URL}/`)['XSRF-TOKEN'];
  if (response.status !== 204 || !values || !values[0]) {
    exec.test.abort('No se pudo preparar CSRF. Revisa TLS, cookies y límites de solicitudes.');
  }
  return decodeURIComponent(values[0]);
}
function ensureSession(account) {
  if (session && Date.now() < Math.min(session.expiresAt, session.idleExpiresAt) - 60000) {
    if (Date.now() - session.lastActivityAt >= 30000) {
      const request = params('auth.activity');
      request.headers = { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': csrf() };
      const response = http.post(`${BASE_URL}/api/v1/auth/activity`, '{}', request);
      trackStatus(response);
      const body = json(response);
      const ok = check(response, {
        'actividad mantiene la sesión sin superar su vencimiento absoluto': r => r.status === 200 && body
          // JWT NumericDate conserva segundos; el login puede incluir fracciones de segundo.
          && Math.floor(Date.parse(body.expiresAt) / 1000) === Math.floor(session.expiresAt / 1000)
          && Date.parse(body.idleExpiresAt) > Date.now()
          && Date.parse(body.idleExpiresAt) <= session.expiresAt,
      });
      apiOK.add(ok, { route: 'auth.activity' });
      if (ok) {
        session.idleExpiresAt = Date.parse(body.idleExpiresAt);
        session.lastActivityAt = Date.now();
      } else {
        failures++;
        session = null;
        exec.test.abort(`No se pudo mantener la sesión de prueba (HTTP ${response.status}).`);
      }
    }
    return;
  }
  const request = params('auth.login');
  request.headers = { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': csrf() };
  const response = http.post(`${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: account.email.trim(), password: account.password }), request);
  trackStatus(response);
  loginDuration.add(response.timings.duration);
  const body = json(response);
  const cookies = http.cookieJar().cookiesForURL(`${BASE_URL}/`);
  const ok = check(response, {
    'login entrega sesión y cookie de la cuenta esperada': r => r.status === 200 && body && body.user
      && Array.isArray(body.user.roles) && cookies.PPP_SESSION && cookies.PPP_SESSION.length > 0
      && typeof body.user.email === 'string' && body.user.email.toLowerCase() === account.email.trim().toLowerCase()
      && Number.isFinite(Date.parse(body.expiresAt)) && Date.parse(body.expiresAt) > Date.now() + 1000
      && Date.parse(body.idleExpiresAt) > Date.now() && Date.parse(body.idleExpiresAt) <= Date.parse(body.expiresAt)
      && !body.accessToken,
  });
  authOK.add(Boolean(ok));
  if (!ok) exec.test.abort(`Login fallido (HTTP ${response.status}). Revisa cuentas LOCAL, cookies y límites; no se imprime la respuesta.`);
  if (body.user.passwordChangeRequired) exec.test.abort('Una cuenta requiere cambiar su clave temporal antes de probar.');
  const role = account.role || ROLES.find(candidate => body.user.roles.includes(candidate));
  if (!role || !body.user.roles.includes(role)) exec.test.abort('El rol configurado no pertenece a la cuenta de prueba.');
  session = { role, expiresAt: Date.parse(body.expiresAt), idleExpiresAt: Date.parse(body.idleExpiresAt),
    lastActivityAt: Date.now(), activityRange: null };
}
function traineeJourney() {
  if (!session.activityRange) {
    session.activityRange = read('activities.range', '/api/v1/activities/date-range',
      body => body && validDate(body.from) && validDate(body.to));
  }
  const range = (__ENV.FROM || __ENV.TO) ? { from: FROM, to: TO } : session.activityRange;
  if (range) paged('activities.page', '/api/v1/activities/page', range);
  // /today intentionally accepts 204 when no attendance has been registered.
  const today = http.get(`${BASE_URL}/api/v1/attendance/today`, params('attendance.today', [200, 204]));
  trackStatus(today);
  const ok = check(today, { 'jornada de hoy existe o está vacía': r => r.status === 200 || r.status === 204 });
  apiOK.add(ok, { route: 'attendance.today' });
  businessDuration.add(today.timings.duration, { route: 'attendance.today' });
  if (!ok) failures++;
  paged('attendance.history', '/api/v1/attendance/history/page');
}
function tutorJourney() {
  read('tutor.counts', '/api/v1/tutor/pending-counts', body => body && Number.isFinite(body.total) && Array.isArray(body.trainees));
  const trainees = paged('tutor.trainees', '/api/v1/tutor/trainees/page');
  if (trainees && trainees.content.length) {
    const id = trainees.content[exec.vu.iterationInScenario % trainees.content.length].id;
    read('tutor.activities', `/api/v1/tutor/trainees/${id}/activities/page?page=0&size=${PAGE_SIZE}`,
      body => body && body.activities && Array.isArray(body.activities.content));
  } else skippedQueries.add(1, { reason: 'no_assigned_trainees' });
}
function administratorJourney() {
  if (session.role === 'ADMIN_GENERAL') {
    paged('admin.laboratories', '/api/v1/admin/laboratories/page');
    paged('admin.audit', '/api/v1/admin/audit-logs/page', { from: FROM, to: TO });
  }
  const laboratories = read('admin.accessible-laboratories', '/api/v1/admin/laboratories/accessible', Array.isArray);
  if (laboratories && laboratories.length) {
    const id = laboratories[exec.vu.iterationInScenario % laboratories.length].id;
    paged('admin.users', `/api/v1/admin/laboratories/${id}/users/page`);
  } else skippedQueries.add(1, { reason: 'no_accessible_laboratories' });
}
function logout() {
  const request = params('auth.logout', [204]);
  request.headers = { 'X-XSRF-TOKEN': csrf() };
  const response = http.post(`${BASE_URL}/api/v1/auth/logout`, null, request);
  trackStatus(response);
  const ok = check(response, { 'logout revoca la sesión': r => r.status === 204 });
  apiOK.add(ok, { route: 'auth.logout' });
  if (!ok) failures++;
  session = null;
}
function rateLimitJourney() {
  const response = http.get(`${BASE_URL}/api/v1/auth/csrf`, params('rate-limit.csrf', [204, 429]));
  trackStatus(response);
  check(response, { 'CSRF permitido o limitado': r => r.status === 204 || r.status === 429 });
  if (response.status === 429) {
    check(response, { '429 incluye Retry-After válido': r => Number(r.headers['Retry-After']) > 0 });
  }
}

export default function () {
  if (MODE === 'rate-limit') { rateLimitJourney(); return; }
  const account = accounts[exec.vu.idInTest - 1];
  if (!account) exec.test.abort('No hay una cuenta exclusiva para este VU. Revisa MAX_VUS y USERS_FILE.');
  failures = 0;
  ensureSession(account);
  const active = read('auth.session', '/api/v1/auth/session', body => body && body.user
    && typeof body.user.email === 'string' && body.user.email.toLowerCase() === account.email.trim().toLowerCase()
    && Array.isArray(body.user.roles));
  if (active) {
    if (session.role === 'PRACTICANTE') traineeJourney();
    else if (session.role === 'TUTOR_ESPE') tutorJourney();
    else administratorJourney();
  } else session = null;
  if (__ENV.LOGOUT_EACH_ITERATION === 'true') logout();
  journeyOK.add(failures === 0);
  if (THINK_SECONDS > 0) sleep(THINK_SECONDS * (1 + Math.random()));
}
