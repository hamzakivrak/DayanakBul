#!/usr/bin/env node
/*
 * tools/dizin.js — mevzuat.gov.tr'deki TÜM mevzuatın adını ve numarasını (yalnızca katalog) çekip dizin.json üretir.
 * Uygulama (Mevzuat Okuyucu), arama kutusundaki ";" sonrası ad için bu dizini kullanır; seçilen mevzuat resmî sayfada açılır.
 * Siteye erişilemezse ya da yanıt beklenen biçimde değilse hata vermez: tanılama kaydını yazar, dizin üretmez.
 * Çıktı: mevzuat_dizin/dizin.json   (Actions bunu "mevzuat-dizini" dalına gönderir)   Tanılama: tanilama/dizin_tanilama.txt
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const CIKTI = path.join(ROOT, 'mevzuat_dizin');
const TANI = path.join(ROOT, 'tanilama');
const URL_API = 'https://www.mevzuat.gov.tr/Anasayfa/MevzuatDatatable';
const gunluk = [];
const log = (...a) => { const s = a.join(' '); console.log(s); gunluk.push(s); };
const bekle = ms => new Promise(r => setTimeout(r, ms));

const SUTUNLAR = ['', 'mevzuatTur', 'mevzuatAdi', 'resmiGazeteTarihi'].map(d => ({ data: d || null, name: '', searchable: true, orderable: !!d, search: { value: '', regex: false } }));
let KALIP = 0;   // çalışan gövde kalıbı (sınama sırasında belirlenir)
function govde(baslangic, uzunluk, tur, ifade, kalip) {
    const k = kalip === undefined ? KALIP : kalip;
    const par = {
        MevzuatTur: tur === undefined || tur === null ? '' : String(tur),
        YonetmelikMevzuatTur: '', CumhurbaskanligiKararnameleri: '',
        AranacakIfade: ifade || '', AranacakYer: '1', TamCumle: false,
        MevzuatNo: '', BaslangicTarihi: '', BitisTarihi: ''
    };
    if (k === 1) par.TamCumle = '';
    if (k === 2) { par.MevzuatTertip = ''; }
    if (k >= 4) {   // sitenin kendi betiğindeki biçim: yalnızca 5 alan
        const t = tur === '' || tur === undefined || tur === null ? 1 : Number(tur);
        const yer = k === 4 ? 'kanunlar' : (k === 5 ? 'genelArama' : '1');
        const p5 = { AranacakIfade: ifade || '', AranacakYer: yer, TamCumle: false, MevzuatTur: t, GenelArama: k !== 4 };
        return { draw: 1, columns: SUTUNLAR, order: [], start: baslangic, length: uzunluk, search: { value: '', regex: false }, parameters: p5 };
    }
    const columns = (k >= 3) ? SUTUNLAR : [];
    const order = (k >= 3) ? [{ column: 2, dir: 'asc' }] : [];
    return { draw: 1, columns, order, start: baslangic, length: uzunluk, search: { value: '', regex: false }, parameters: par };
}
function tekIstek(body) {
    // node:https ile (undici'nin 10 sn'lik bağlantı sınırı yok); 90 sn zaman aşımı
    const https = require('https');
    return new Promise(resolve => {
        const veri = Buffer.from(JSON.stringify(body));
        const req = https.request({
            method: 'POST', hostname: 'www.mevzuat.gov.tr', path: '/Anasayfa/MevzuatDatatable', timeout: 30000, family: 4,
            headers: {
                'Content-Type': 'application/json; charset=UTF-8', 'Content-Length': veri.length, 'X-Requested-With': 'XMLHttpRequest',
                'Accept': 'application/json, text/javascript, */*; q=0.01', 'Origin': 'https://www.mevzuat.gov.tr', 'Referer': 'https://www.mevzuat.gov.tr/',
                'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'tr-TR,tr;q=0.9'
            }
        }, res => {
            const parcalar = [];
            res.on('data', c => parcalar.push(c));
            res.on('end', () => {
                const metin = Buffer.concat(parcalar).toString('utf8');
                let json = null; try { json = JSON.parse(metin); } catch (e) { /* */ }
                resolve({ ok: res.statusCode < 400, status: res.statusCode, metin, json });
            });
        });
        req.on('timeout', () => { req.destroy(new Error('zaman aşımı')); });
        req.on('error', e => resolve({ ok: false, status: 0, metin: '', json: null, hata: e.code || e.message }));
        req.write(veri); req.end();
    });
}
async function istek(body) {
    let son = null;
    for (let deneme = 1; deneme <= 3; deneme++) {
        son = await tekIstek(body);
        if (son.json || son.status) return son;
        log('  deneme', deneme, 'başarısız:', son.hata || son.status);
        await bekle(3000 * deneme);
    }
    return son;
}
const al = (o, ...anahtar) => { for (const k of Object.keys(o || {})) { if (anahtar.includes(k.toLowerCase())) return o[k]; } return undefined; };
const duzDeger = v => (v && typeof v === 'object') ? (v.id !== undefined ? v.id : (v.kod !== undefined ? v.kod : (v.ad !== undefined ? v.ad : ''))) : v;
function satirCoz(r, turVarsayilan) {
    const ad = al(r, 'mevadi', 'mevzuatadi', 'adi', 'ad', 'baslik');
    const no = duzDeger(al(r, 'mevzuatno', 'no'));
    let tur = duzDeger(al(r, 'mevzuattur', 'tur', 'mevzuaturid')); if (tur === undefined || tur === '' || tur === null) tur = turVarsayilan;
    const tertip = duzDeger(al(r, 'mevzuattertip', 'tertip'));
    if (!ad || no === undefined || no === '' || tur === undefined || tur === '') return null;
    return [String(ad).replace(/\s+/g, ' ').trim(), String(no), String(tur), String(tertip === undefined ? '' : tertip)];
}
function satirlar(json) {
    const d = json && (json.data || json.Data || json.aaData);
    return Array.isArray(d) ? d : null;
}

function getir(yol) {
    const https = require('https');
    return new Promise(resolve => {
        const req = https.get({ hostname: 'www.mevzuat.gov.tr', path: yol, timeout: 60000, family: 4, headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'tr-TR,tr;q=0.9' } }, res => {
            const p = []; res.on('data', c => p.push(c)); res.on('end', () => resolve({ status: res.statusCode, metin: Buffer.concat(p).toString('utf8') }));
        });
        req.on('timeout', () => req.destroy(new Error('zaman aşımı')));
        req.on('error', e => resolve({ status: 0, metin: '', hata: e.code || e.message }));
    });
}
// Sitenin kendi betiklerinden arama isteğinin gerçek biçimini bulup tanılamaya yazar
async function kesif() {
    const ana = await getir('/');
    log('Keşif: ana sayfa HTTP', ana.status, ana.hata || '', 'boyut', ana.metin.length);
    const betikler = [...ana.metin.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => m[1]).filter(x => !/^https?:\/\//i.test(x) || /mevzuat\.gov\.tr/i.test(x)).slice(0, 25);
    betikler.push('/Anasayfa', '/Anasayfa/MevzuatArama');
    const kaynaklar = [['/', ana.metin]];
    for (const b of betikler) {
        const yol = b.replace(/^https?:\/\/(www\.)?mevzuat\.gov\.tr/i, '');
        const r = await getir(yol.startsWith('/') ? yol : '/' + yol);
        log('  betik', yol, 'HTTP', r.status, 'boyut', r.metin.length);
        kaynaklar.push([yol, r.metin]);
        await bekle(200);
    }
    for (const [yol, m] of kaynaklar) {
        if (/javascript\.js/.test(yol)) for (const anahtar of ['function searchFormCreateDataTable', 'aranacakMetin =', 'genelArama =', 'formId =']) {
            const i = m.indexOf(anahtar);
            if (i >= 0) { log('=== ' + anahtar + ' @' + i + ' ==='); log(m.slice(Math.max(0, i - 200), i + 1800).replace(/\s+/g, ' ')); }
        }
        let k = 0, n = 0;
        while ((k = m.indexOf('MevzuatDatatable', k)) >= 0 && n < 3) {
            log('--- ' + yol + ' @' + k + ' ---'); log(m.slice(Math.max(0, k - 1500), k + 1500).replace(/\s+/g, ' '));
            k += 20; n++;
        }
    }
}

(async () => {
    const tum = new Map();
    let TUR = '', IFADE = '';
    // 1) Çalışan istek kalıbını bul (sunucu geçersiz gövdeye "FormValidate" / HTTP 600 döndürüyor)
    let sinama = null;
    const denemeler = [];
    for (const tur of ['', '7']) for (const ifade of ['', 'yönetmelik']) for (const kalip of [0, 1, 2, 3, 4, 5, 6]) denemeler.push({ tur, ifade, kalip });
    for (const d of denemeler) {
        const r = await istek(govde(0, 10, d.tur, d.ifade, d.kalip));
        const ok = r.json && satirlar(r.json) && satirlar(r.json).length;
        log('Kalıp', JSON.stringify(d), '→ HTTP', r.status, r.hata || '', ok ? 'VERİ VAR' : '| ' + (r.metin || '').slice(0, 160).replace(/\s+/g, ' '));
        if (ok) { sinama = r; KALIP = d.kalip; TUR = d.tur; IFADE = d.ifade; log('Çalışan kalıp:', JSON.stringify(d)); break; }
        await bekle(400);
    }
    if (!sinama) sinama = { status: 0, metin: '', json: null };
    const ilk = sinama.json && satirlar(sinama.json);
    if (!ilk) { log('Yanıt beklenen biçimde değil; dizin üretilmedi. Keşif başlıyor…'); await kesif(); return bitir(); }
    log('Toplam kayıt (recordsFiltered/recordsTotal):', sinama.json.recordsFiltered, sinama.json.recordsTotal, '| örnek satır:', JSON.stringify(ilk[0] || {}).slice(0, 300));
    log('Tam örnek satır:', JSON.stringify(ilk[0]));
    const SAYFA = 100;
    const turSayim = {};
    const BASLA = Date.now();
    for (let tur = 1; tur <= 30; tur++) {
        if (Date.now() - BASLA > 20 * 60 * 1000) { log('Süre sınırı doldu, kalan türler atlandı'); break; }
        let toplam = null;
        for (let bas = 0; ; bas += SAYFA) {
            let r, d = null;
            for (let dn = 0; dn < 3 && !d; dn++) {
                r = await istek(govde(bas, SAYFA, String(tur), IFADE));
                d = r.json && satirlar(r.json);
                if (!d) { if (bas === 0) break; await bekle(4000 * (dn + 1)); }
            }
            if (!d) {
                if (bas === 0) log('tür', tur, 'yanıt yok HTTP', r.status);
                else { log('tür', tur, 'sayfa atlandı, başlangıç', bas, 'HTTP', r.status, (r.metin || '').slice(0, 60).replace(/\s+/g, ' ')); if (toplam && bas + SAYFA < toplam) continue; }
                break;
            }
            if (toplam === null) toplam = Number(r.json.recordsFiltered || r.json.recordsTotal || 0);
            if (!d.length) break;
            d.forEach(x => { const s = satirCoz(x, tur); if (s) { tum.set(s[2] + '|' + s[1] + '|' + s[3], s); turSayim[tur] = (turSayim[tur] || 0) + 1; } });
            if (bas + SAYFA >= toplam) break;
            await bekle(500);
        }
        log('tür', tur, 'toplam', toplam, 'alınan', turSayim[tur] || 0);
        await bekle(200);
    }
    log('Toplanan kayıt:', tum.size);
    if (tum.size) {
        fs.mkdirSync(CIKTI, { recursive: true });
        const kayitlar = [...tum.values()].sort((a, b) => a[0].localeCompare(b[0], 'tr'));
        fs.writeFileSync(path.join(CIKTI, 'dizin.json'), JSON.stringify({ tarih: new Date().toISOString(), sayi: kayitlar.length, kayitlar }));
        log('mevzuat_dizin/dizin.json yazıldı:', kayitlar.length, 'mevzuat');
    }
    bitir();
})().catch(e => { log('Beklenmeyen hata:', e.message); bitir(); });

function bitir() {
    try { fs.mkdirSync(TANI, { recursive: true }); fs.writeFileSync(path.join(TANI, 'dizin_tanilama.txt'), gunluk.join('\n') + '\n'); } catch (e) { /* */ }
    process.exit(0);
}
