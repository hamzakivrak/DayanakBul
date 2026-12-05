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

function govde(baslangic, uzunluk, tur, ifade) {
    return {
        draw: 1,
        columns: [],
        order: [],
        start: baslangic,
        length: uzunluk,
        search: { value: '', regex: false },
        parameters: {
            MevzuatTur: tur === undefined || tur === null ? '' : String(tur),
            YonetmelikMevzuatTur: '', CumhurbaskanligiKararnameleri: '',
            AranacakIfade: ifade || '', AranacakYer: '1', TamCumle: '',
            MevzuatNo: '', BaslangicTarihi: '', BitisTarihi: ''
        }
    };
}
function tekIstek(body) {
    // node:https ile (undici'nin 10 sn'lik bağlantı sınırı yok); 90 sn zaman aşımı
    const https = require('https');
    return new Promise(resolve => {
        const veri = Buffer.from(JSON.stringify(body));
        const req = https.request({
            method: 'POST', hostname: 'www.mevzuat.gov.tr', path: '/Anasayfa/MevzuatDatatable', timeout: 90000, family: 4,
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
function satirCoz(r) {
    const ad = al(r, 'mevzuatadi', 'adi', 'ad', 'baslik');
    const no = duzDeger(al(r, 'mevzuatno', 'no'));
    const tur = duzDeger(al(r, 'mevzuattur', 'tur', 'mevzuaturid'));
    const tertip = duzDeger(al(r, 'mevzuattertip', 'tertip'));
    if (!ad || no === undefined || no === '' || tur === undefined || tur === '') return null;
    return [String(ad).replace(/\s+/g, ' ').trim(), String(no), String(tur), String(tertip === undefined ? '' : tertip)];
}
function satirlar(json) {
    const d = json && (json.data || json.Data || json.aaData);
    return Array.isArray(d) ? d : null;
}

(async () => {
    const tum = new Map();
    // 1) Tür filtresi olmadan dene
    const sinama = await istek(govde(0, 10, '', ''));
    log('Sınama:', 'HTTP', sinama.status, sinama.hata || '', '| ilk 400 karakter:', (sinama.metin || '').slice(0, 400).replace(/\s+/g, ' '));
    const ilk = sinama.json && satirlar(sinama.json);
    if (!ilk) { log('Yanıt beklenen biçimde değil; dizin üretilmedi.'); return bitir(); }
    log('Toplam kayıt (recordsFiltered/recordsTotal):', sinama.json.recordsFiltered, sinama.json.recordsTotal, '| örnek satır:', JSON.stringify(ilk[0] || {}).slice(0, 300));
    const toplam = Number(sinama.json.recordsFiltered || sinama.json.recordsTotal || 0);
    const SAYFA = 500;
    for (let bas = 0; bas < Math.max(toplam, SAYFA); bas += SAYFA) {
        const r = await istek(govde(bas, SAYFA, '', ''));
        const d = r.json && satirlar(r.json);
        if (!d || !d.length) { log('Sayfa boş/başarısız, başlangıç', bas, 'HTTP', r.status); break; }
        d.forEach(x => { const s = satirCoz(x); if (s) tum.set(s[2] + '|' + s[1] + '|' + s[3], s); });
        if (bas % 5000 === 0) log('...', tum.size, 'kayıt');
        if (toplam && bas + SAYFA >= toplam) break;
        await bekle(250);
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
