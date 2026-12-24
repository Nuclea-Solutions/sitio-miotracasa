// Capturas en modo teléfono y datos medidos de miotracasa.mx (antes) y miotracasa.travel (después).
// No envía ningún formulario.
import { chromium } from 'playwright';
import fs from 'fs';

const OUT = 'salida';
fs.mkdirSync(OUT, { recursive: true });
const log = [];
const anota = (...a) => { const s = a.join(' '); console.log(s); log.push(s); };

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const TEL = { viewport: { width: 390, height: 844 }, userAgent: UA, isMobile: true, hasTouch: true, locale: 'en-US' };

const PAGINAS = [
  ['antes', 'portada', 'https://miotracasa.mx/'],
  ['antes', 'suites', 'https://miotracasa.mx/suites.html'],
  ['antes', 'suite', 'https://miotracasa.mx/06Sayulita.html'],
  ['antes', 'reserva', 'https://miotracasa.mx/booking.html'],
  ['antes', 'contacto', 'https://miotracasa.mx/contact.html'],
  ['despues', 'portada', 'https://miotracasa.travel/'],
  ['despues', 'suites', 'https://miotracasa.travel/suites.html'],
  ['despues', 'suite', 'https://miotracasa.travel/suites/sayulita.html'],
  ['despues', 'reserva', 'https://miotracasa.travel/booking.html?suite=sayulita'],
  ['despues', 'contacto', 'https://miotracasa.travel/contact.html'],
  ['despues', 'portada-es', 'https://miotracasa.travel/es/'],
];

const leer = () => {
  const q = (s) => document.querySelector(s);
  const meta = (n) => (q(`meta[name="${n}"]`) || q(`meta[property="${n}"]`))?.getAttribute('content') ?? null;
  const imgs = [...document.images];
  return {
    url: location.href, title: document.title, lang: document.documentElement.getAttribute('lang'),
    description: meta('description'), keywords: meta('keywords'), robots: meta('robots'), viewport: meta('viewport'),
    canonical: q('link[rel=canonical]')?.href ?? null,
    hreflang: [...document.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => [l.hreflang, l.href]),
    og: Object.fromEntries([...document.querySelectorAll('meta[property^="og:"],meta[name^="twitter:"]')]
      .map((m) => [m.getAttribute('property') || m.getAttribute('name'), m.content])),
    jsonld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent),
    h1: [...document.querySelectorAll('h1')].map((h) => h.innerText.trim()),
    h2: [...document.querySelectorAll('h2')].map((h) => h.innerText.trim()),
    palabras: (document.body.innerText || '').trim().split(/\s+/).filter(Boolean).length,
    imagenes: imgs.length,
    imagenesConAlt: imgs.filter((i) => (i.getAttribute('alt') || '').trim()).length,
    imagenesSinAtributoAlt: imgs.filter((i) => !i.hasAttribute('alt')).length,
    enlaces: document.links.length,
    alto: document.documentElement.scrollHeight,
    formularios: [...document.forms].map((f) => ({
      action: f.getAttribute('action'), method: f.method, id: f.id,
      campos: [...f.elements].map((e) => ({ tag: e.tagName, type: e.type, name: e.name, id: e.id })),
    })),
    iframes: [...document.querySelectorAll('iframe')].map((f) => f.src),
    botones: [...document.querySelectorAll('button, a.boton, a.btn, input[type=submit]')]
      .map((b) => (b.innerText || b.value || '').trim().slice(0, 40)).filter(Boolean).slice(0, 60),
  };
};

async function abrir(ctx, url) {
  const page = await ctx.newPage();
  const r = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2500);
  return { page, status: r ? r.status() : null };
}

const jpg = (page, nombre, extra = {}) =>
  page.screenshot({ path: `${OUT}/${nombre}.jpg`, type: 'jpeg', quality: 88, ...extra });

const browser = await chromium.launch();
const datos = {};

for (const [lado, slug, url] of PAGINAS) {
  const clave = `${lado}-${slug}`;
  try {
    // 1) Pantallas tal como las ve un visitante en teléfono
    const ctx = await browser.newContext({ ...TEL, deviceScaleFactor: 2 });
    const { page, status } = await abrir(ctx, url);
    const d = await page.evaluate(leer);
    d.status = status;
    datos[clave] = d;
    fs.writeFileSync(`${OUT}/${clave}.html`, await page.content());
    const pantallas = Math.min(6, Math.max(1, Math.ceil(d.alto / 844)));
    for (let i = 0; i < pantallas; i++) {
      if (i > 0) {
        for (let k = 0; k < 4; k++) { await page.mouse.wheel(0, 211); await page.waitForTimeout(140); }
        await page.waitForTimeout(900);
      }
      await jpg(page, `${clave}-p${i + 1}`);
    }
    anota(clave, status, d.title, `alto=${d.alto}`, `pantallas=${pantallas}`);

    // Menú abierto
    try {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(500);
      const sel = ['#abrir', '.menu-btn', '.navbar-toggle', '.navbar-toggler', '.menu-toggle', '.hamburger',
        '.nav-toggle', '.mobile-menu-btn', '[class*="toggle"]', '[class*="burger"]'];
      for (const s of sel) {
        const el = page.locator(s).first();
        if (await el.count() && await el.isVisible()) {
          await el.click({ timeout: 3000 });
          await page.waitForTimeout(1200);
          await jpg(page, `${clave}-menu`);
          anota(clave, 'menu', s);
          break;
        }
      }
    } catch (e) { anota(clave, 'menu error', e.message.split('\n')[0]); }
    await ctx.close();

    // 2) Página completa, con las animaciones de entrada ya resueltas
    const ctx2 = await browser.newContext({ ...TEL, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const { page: p2 } = await abrir(ctx2, url);
    const alto = await p2.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < alto; y += 600) { await p2.evaluate((v) => window.scrollTo(0, v), y); await p2.waitForTimeout(180); }
    await p2.evaluate(() => window.scrollTo(0, 0));
    await p2.waitForTimeout(1200);
    await p2.screenshot({ path: `${OUT}/${clave}-completa.jpg`, type: 'jpeg', quality: 82, fullPage: true });
    await ctx2.close();
  } catch (e) {
    anota(clave, 'ERROR', e.message.split('\n')[0]);
  }
}

// 3) La reserva del sitio nuevo con fechas elegidas (sin enviar nada)
try {
  const ctx = await browser.newContext({ ...TEL, deviceScaleFactor: 2 });
  const { page } = await abrir(ctx, 'https://miotracasa.travel/booking.html?suite=sayulita');
  const fechas = page.locator('input[type="date"]');
  const n = await fechas.count();
  anota('reserva-nueva: campos de fecha', n);
  if (n >= 2) {
    await fechas.nth(0).fill('2027-02-10');
    await fechas.nth(1).fill('2027-02-14');
    for (const i of [0, 1]) await fechas.nth(i).dispatchEvent('change');
    await page.waitForTimeout(1200);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  const alto = await page.evaluate(() => document.documentElement.scrollHeight);
  const pantallas = Math.min(7, Math.ceil(alto / 844));
  for (let i = 0; i < pantallas; i++) {
    await page.evaluate((v) => window.scrollTo(0, v), i * 780);
    await page.waitForTimeout(700);
    await jpg(page, `despues-reserva-fechas-p${i + 1}`);
  }
  for (const [nombre, rx] of [['resumen', /your stay/i], ['paso2', /your details/i], ['paso1', /choose your suite/i]]) {
    try {
      const h = page.getByRole('heading', { name: rx }).first();
      if (await h.count()) {
        await h.evaluate((el) => { const y = el.getBoundingClientRect().top + window.scrollY - 90; window.scrollTo(0, y); });
        await page.waitForTimeout(700);
        await jpg(page, `despues-reserva-${nombre}`);
        anota('reserva-nueva', nombre, 'ok');
      }
    } catch (e) { anota('reserva-nueva', nombre, e.message.split('\n')[0]); }
  }
  fs.writeFileSync(`${OUT}/despues-reserva-fechas.html`, await page.content());
  datos['despues-reserva-fechas'] = { texto: (await page.evaluate(() => document.body.innerText)).slice(0, 6000) };
  await ctx.close();
} catch (e) { anota('reserva-nueva ERROR', e.message.split('\n')[0]); }

// 4) Reserva del sitio anterior: texto visible
try {
  const ctx = await browser.newContext({ ...TEL, deviceScaleFactor: 2 });
  const { page } = await abrir(ctx, 'https://miotracasa.mx/booking.html');
  datos['antes-reserva-texto'] = { texto: (await page.evaluate(() => document.body.innerText)).slice(0, 4000) };
  await ctx.close();
} catch (e) { anota('reserva-anterior ERROR', e.message.split('\n')[0]); }

// 5) Todas las páginas de cada mapa del sitio: título, descripción y señales para buscadores
const ctxApi = await browser.newContext({ userAgent: UA });
async function texto(url) {
  try {
    const r = await ctxApi.request.get(url, { timeout: 30000, maxRedirects: 5 });
    return { status: r.status(), final: r.url(), body: await r.text() };
  } catch (e) { return { status: 0, final: url, body: '', error: e.message.split('\n')[0] }; }
}
const uno = (html, rx) => { const m = html.match(rx); return m ? m[1].replace(/\s+/g, ' ').trim() : null; };
const mapa = {};
for (const [lado, base] of [['antes', 'https://miotracasa.mx'], ['despues', 'https://miotracasa.travel']]) {
  const robots = await texto(`${base}/robots.txt`);
  const sm = await texto(`${base}/sitemap.xml`);
  const urls = [...sm.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
  const paginas = [];
  for (const u of urls) {
    const r = await texto(u);
    const h = r.body;
    paginas.push({
      url: u, status: r.status, final: r.final,
      title: uno(h, /<title[^>]*>([\s\S]*?)<\/title>/i),
      description: uno(h, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)
        ?? uno(h, /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i),
      canonical: uno(h, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i),
      lang: uno(h, /<html[^>]*\slang=["']([^"']*)["']/i),
      hreflang: (h.match(/hreflang=/gi) || []).length,
      jsonld: (h.match(/application\/ld\+json/gi) || []).length,
      ogImage: uno(h, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']*)["']/i),
      h1: (h.match(/<h1[\s>]/gi) || []).length,
      bytesHtml: h.length,
    });
  }
  const extras = {};
  for (const f of ['llms.txt', 'humans.txt', 'site.webmanifest', 'favicon.ico']) {
    const r = await texto(`${base}/${f}`);
    extras[f] = r.status;
  }
  for (const v of [`http://${base.slice(8)}/`, `https://www.${base.slice(8)}/`]) {
    const r = await texto(v);
    extras[v] = { status: r.status, final: r.final, error: r.error };
  }
  mapa[lado] = { robots: robots.body.slice(0, 2000), robotsStatus: robots.status, sitemapStatus: sm.status,
    lastmod: [...new Set([...sm.body.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]))],
    xhtmlLinks: (sm.body.match(/<xhtml:link/g) || []).length, paginas, extras };
  anota(lado, 'mapa del sitio:', urls.length, 'páginas');
}

// 6) Imagen que cada portada define para compartir
for (const lado of ['antes', 'despues']) {
  const og = datos[`${lado}-portada`]?.og?.['og:image'];
  if (og) {
    try {
      const r = await ctxApi.request.get(og, { timeout: 30000 });
      fs.writeFileSync(`${OUT}/${lado}-og.jpg`, await r.body());
      anota(lado, 'og:image', r.status(), og);
    } catch (e) { anota(lado, 'og error', e.message.split('\n')[0]); }
  } else anota(lado, 'sin og:image');
}

fs.writeFileSync(`${OUT}/datos.json`, JSON.stringify({ fecha: new Date().toISOString(), datos, mapa }, null, 1));
fs.writeFileSync(`${OUT}/bitacora.txt`, log.join('\n') + '\n');
await browser.close();
