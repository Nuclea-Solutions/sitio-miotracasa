// Segunda pasada: portada nueva con el titular ya visible, reserva nueva desde arriba y con fechas elegidas.
// No envía ningún formulario.
import { chromium } from 'playwright';
import fs from 'fs';

const OUT = 'salida';
const log = [];
const anota = (...a) => { const s = a.join(' '); console.log(s); log.push(s); };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const TEL = { viewport: { width: 390, height: 844 }, userAgent: UA, isMobile: true, hasTouch: true, locale: 'en-US', deviceScaleFactor: 2 };
const jpg = (page, nombre) => page.screenshot({ path: `${OUT}/${nombre}.jpg`, type: 'jpeg', quality: 88 });
const browser = await chromium.launch();
const extra = {};

async function abrir(ctx, url, espera = 2500) {
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(espera);
  return page;
}
const irA = async (page, sel, margen = 80) => {
  await page.locator(sel).first().evaluate((el, m) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - m), margen);
  await page.waitForTimeout(800);
};

// Portadas con más espera (animación del titular) y en versión sin animaciones
for (const [nombre, url] of [['despues-portada', 'https://miotracasa.travel/'], ['despues-portada-es', 'https://miotracasa.travel/es/'],
  ['despues-suites', 'https://miotracasa.travel/suites.html']]) {
  try {
    const ctx = await browser.newContext(TEL);
    const page = await abrir(ctx, url, 9000);
    await jpg(page, `${nombre}-p1-espera`);
    await ctx.close();
    const ctx2 = await browser.newContext({ ...TEL, reducedMotion: 'reduce' });
    const p2 = await abrir(ctx2, url, 3000);
    await jpg(p2, `${nombre}-p1-quieta`);
    await ctx2.close();
    anota(nombre, 'ok');
  } catch (e) { anota(nombre, 'ERROR', e.message.split('\n')[0]); }
}

// Reserva nueva: arriba de la página, paso 1, calendario, resumen con fechas
try {
  const ctx = await browser.newContext({ ...TEL, reducedMotion: 'reduce' });
  const page = await abrir(ctx, 'https://miotracasa.travel/booking.html', 3000);
  await jpg(page, 'despues-reserva-top-p1');
  await page.mouse.wheel(0, 780); await page.waitForTimeout(900);
  await jpg(page, 'despues-reserva-top-p2');
  await page.close();

  const p = await abrir(ctx, 'https://miotracasa.travel/booking.html?suite=sayulita', 3000);
  // A) fechas por los campos nativos
  const puesto = await p.evaluate(() => {
    const pon = (id, v) => { const el = document.getElementById(id); if (!el) return false;
      el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; };
    return [pon('llegada', '2027-02-10'), pon('salida', '2027-02-14'), document.getElementById('fechas-texto')?.innerText];
  });
  anota('fechas nativas', JSON.stringify(puesto));
  await p.waitForTimeout(1000);
  let texto = await p.evaluate(() => document.getElementById('fechas-texto')?.innerText || '');
  anota('texto del botón de fechas:', texto);

  // B) calendario propio
  await irA(p, '#fechas-boton', 160);
  await p.locator('#fechas-boton').click({ timeout: 5000 });
  await p.waitForTimeout(1000);
  await jpg(p, 'despues-reserva-calendario');
  extra.calendarioHtml = (await p.evaluate(() => document.getElementById('calendario')?.innerHTML || '')).slice(0, 6000);
  if (/check-in — check-out/i.test(texto) || !texto) {
    const clicDia = async (iso, etiquetaRx) => {
      for (let vuelta = 0; vuelta < 4; vuelta++) {
        for (const s of [`[data-fecha="${iso}"]`, `[data-date="${iso}"]`, `[data-dia="${iso}"]`, `[data-iso="${iso}"]`, `button[value="${iso}"]`]) {
          const el = p.locator(`#calendario ${s}`).first();
          if (await el.count() && await el.isVisible()) { await el.click(); return s; }
        }
        const porNombre = p.locator('#calendario button').filter({ hasText: /^\d+$/ });
        const al = p.locator(`#calendario [aria-label]`).filter({ has: p.locator(':scope') });
        const cand = p.locator(`#calendario button[aria-label]`);
        const n = await cand.count();
        for (let i = 0; i < n; i++) {
          const a = await cand.nth(i).getAttribute('aria-label');
          if (a && etiquetaRx.test(a) && await cand.nth(i).isVisible()) { await cand.nth(i).click(); return 'aria:' + a; }
        }
        const sig = p.locator('#calendario button').filter({ hasText: /next|siguiente|›|→/i }).first();
        const sig2 = p.locator('#calendario button[aria-label*="ext" i], #calendario button[aria-label*="iguiente" i]').first();
        if (await sig2.count()) await sig2.click(); else if (await sig.count()) await sig.click(); else break;
        await p.waitForTimeout(400);
      }
      return null;
    };
    anota('clic llegada', await clicDia('2027-02-10', /(february|feb)\D*10\b|\b10\D+(february|feb)/i));
    await p.waitForTimeout(500);
    anota('clic salida', await clicDia('2027-02-14', /(february|feb)\D*14\b|\b14\D+(february|feb)/i));
    await p.waitForTimeout(800);
    await jpg(p, 'despues-reserva-calendario-elegido');
    const hecho = p.locator('#calendario button').filter({ hasText: /done|apply|ok|listo|aplicar|confirm/i }).first();
    if (await hecho.count() && await hecho.isVisible()) { await hecho.click(); await p.waitForTimeout(600); }
  } else {
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  }
  texto = await p.evaluate(() => document.getElementById('fechas-texto')?.innerText || '');
  anota('texto del botón de fechas (final):', texto);
  await p.evaluate(() => document.getElementById('calendario')?.setAttribute('hidden', ''));

  // Capturas: fechas elegidas y resumen de la estancia
  await irA(p, '#fechas-boton', 200); await jpg(p, 'despues-reserva-fechas');
  const resumen = p.getByRole('heading', { name: /your stay/i }).first();
  if (await resumen.count()) {
    await resumen.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 230));
    await p.waitForTimeout(800); await jpg(p, 'despues-reserva-resumen');
    await p.mouse.wheel(0, 520); await p.waitForTimeout(800); await jpg(p, 'despues-reserva-resumen-2');
  }
  await irA(p, 'button[type="submit"]', 520); await jpg(p, 'despues-reserva-envio');
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(500);
  const ctxc = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  extra.reservaTexto = (await p.evaluate(() => document.querySelector('main')?.innerText || document.body.innerText)).slice(0, 7000);
  await ctxc.close();
  await ctx.close();
} catch (e) { anota('reserva nueva ERROR', e.message.split('\n')[0]); }

// Cómo envía cada formulario (solo lectura del código publicado)
try {
  const api = await browser.newContext({ userAgent: UA });
  const js = await (await api.request.get('https://miotracasa.travel/assets/site.js')).text();
  const trozos = [];
  for (const rx of [/mailto/g, /fetch\(/g, /formspree/gi, /addEventListener\(\s*['"]submit['"]/g, /XMLHttpRequest/g, /wa\.me/g]) {
    let m; while ((m = rx.exec(js)) && trozos.length < 24) trozos.push(`[${rx.source}] …${js.slice(Math.max(0, m.index - 220), m.index + 380).replace(/\s+/g, ' ')}…`);
  }
  extra.siteJsBytes = js.length; extra.siteJsEnvio = trozos;
  const viejo = await (await api.request.get('https://miotracasa.mx/booking.html')).text();
  extra.antesScripts = [...viejo.matchAll(/<script[^>]*src=["']([^"']+)["']/g)].map((m) => m[1]);
  extra.antesForm = (viejo.match(/<form[\s\S]{0,400}/) || [''])[0].replace(/\s+/g, ' ');
  extra.antesMenu = (await (await api.request.get('https://miotracasa.mx/')).text()).match(/<(button|a|div)[^>]*(toggle|burger|menu)[^>]*>/gi)?.slice(0, 8);
} catch (e) { anota('lectura de código ERROR', e.message.split('\n')[0]); }

fs.writeFileSync(`${OUT}/datos2.json`, JSON.stringify(extra, null, 1));
fs.writeFileSync(`${OUT}/bitacora2.txt`, log.join('\n') + '\n');
await browser.close();
