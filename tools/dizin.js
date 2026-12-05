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
async function istek(body) {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 45000);
    try {
        const r = await fetch(URL_API, {
            method: 'POST', signal: ctl.signal,
            headers: {
                'Content-Type': 'application/json; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json, text/javascript, */*; q=0.01',
                'Origin': 'https://www.mevzuat.gov.tr', 'Referer': 'https://www.mevzuat.gov.tr/',
                'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'tr-TR,tr;q=0.9'
            },
            body: JSON.stringify(body)
        });
        const metin = await r.text();
        let json = null; try { json = JSON.parse(metin); } catch (e) { /* */ }
        return { ok: r.ok, status: r.status, metin, json };
    } catch (e) { return { ok: false, status: 0, metin: '', json: null, hata: (e.cause && e.cause.code) || e.message }; }
    finally { clearTimeout(to); }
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
