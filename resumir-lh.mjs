// Resume los informes de Lighthouse (teléfono simulado) en un JSON pequeño.
import fs from 'fs';
const dir = 'lh';
const res = {};
for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')) : []) {
  try {
    const j = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
    const [, nombre, corrida] = f.match(/^(.+)-(\d+)\.json$/);
    const a = j.audits || {};
    const num = (k) => a[k]?.numericValue ?? null;
    (res[nombre] ||= []).push({
      corrida: Number(corrida), url: j.finalDisplayedUrl || j.finalUrl, version: j.lighthouseVersion,
      formFactor: j.configSettings?.formFactor, throttling: j.configSettings?.throttlingMethod,
      categorias: Object.fromEntries(Object.entries(j.categories || {}).map(([k, v]) => [k, v.score])),
      fcp: num('first-contentful-paint'), lcp: num('largest-contentful-paint'), tbt: num('total-blocking-time'),
      cls: num('cumulative-layout-shift'), si: num('speed-index'), bytes: num('total-byte-weight'),
      peticiones: a['network-requests']?.details?.items?.length ?? null,
      fallosSeo: Object.values(j.categories?.seo?.auditRefs || {}).map((r) => r.id)
        .filter((id) => a[id] && a[id].score !== null && a[id].score < 1),
      fallosAccesibilidad: Object.values(j.categories?.accessibility?.auditRefs || {}).map((r) => r.id)
        .filter((id) => a[id] && a[id].score !== null && a[id].score < 1),
    });
  } catch (e) { console.log('no se pudo leer', f, e.message); }
}
fs.mkdirSync('salida', { recursive: true });
fs.writeFileSync('salida/lighthouse.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.map((r) => r.categorias)])), null, 1));
