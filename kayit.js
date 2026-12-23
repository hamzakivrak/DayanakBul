/* kayit.js — çalışmanın otomatik kaydı, kayıtlı raporlar ve gerçek Word (.docx) çıktısı.
   Kayıtlar yalnız bu cihazdadır (IndexedDB). index.html'deki genel değişkenleri kullanır. */
(function () {
    'use strict';
    const K_OTURUM = 'AcikOturum', K_RAPORLAR = 'KayitliRaporlar';
    let hazir = false, zaman = null, sonKayit = '', oturumId = '', raporAdi = '';
    const yeniId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const oku = k => idbKV('readonly', s => s.get(k));
    const yaz = (k, v) => idbKV('readwrite', s => s.put(v, k));

    // Hükümler mevzuat ADIYLA saklanır: veritabanı yenilenip sıra değişse de doğru mevzuata bağlanır
    const ALAN = ['metin', 'dayanak', 'ustBaslik', 'dusuk', 'editedMetinHtml', 'editedDayanakHtml', 'ogrenildi', 'elleSecildi', 'tfIdfScore', 'ipcRef'];
    function hukumSakla(c) {
        if (!c) return null; const o = { mev: (mevzuatDB[c.mevIdx] || {}).mevzuat_adi || c.mev || '' };
        ALAN.forEach(a => { if (c[a] !== undefined && c[a] !== null) o[a] = a === 'ipcRef' ? (({ _mi, _tok, _w, ...r }) => r)(c[a]) : c[a]; });
        return o;
    }
    const mevSira = () => { const m = new Map(); mevzuatDB.forEach((x, i) => { if (x) m.set(x.mevzuat_adi, i); }); return m; };
    function hukumAc(o, M) {
        if (!o) return null; const { mev, ...c } = o; let i = M.has(mev) ? M.get(mev) : MevzuatParser.findRegulationIndex(mevzuatDB, mev);
        return { ...c, mev, mevIdx: i };
    }
    function durumAl() {
        const rapor = {};
        Object.keys(finalReportData).forEach(k => {
            const f = finalReportData[k];
            rapor[k] = { s: hukumSakla(f.selectedData), alt: (f.alternatives || []).map(hukumSakla), altIdx: f.altIdx, tabloMode: f.tabloMode, tabloFiltre: f.tabloFiltre };
        });
        const esle = {}; Object.keys(manualUserMapping || {}).forEach(k => { esle[k] = (manualUserMapping[k] || []).map(i => (mevzuatDB[i] || {}).mevzuat_adi).filter(Boolean); });
        return { surum: 1, id: oturumId, ad: raporAdi, girdi: document.getElementById('violationsInput').value, ihlaller: JSON.parse(JSON.stringify(violationsArray)), esle, rapor, sira: currentSlideIndex, adim: window.aktifAdim || 1, sekme: (document.querySelector('.tab-content.active') || {}).id || 'tab1' };
    }
    const doluMu = d => !!(d && ((d.girdi || '').trim() || (d.ihlaller || []).length || Object.keys(d.rapor || {}).length));

    function durumUygula(d, sekmeyeGit) {
        const M = mevSira();
        oturumId = d.id || yeniId(); raporAdi = d.ad || '';
        document.getElementById('raporAdi').value = raporAdi;
        document.getElementById('violationsInput').value = d.girdi || '';
        violationsArray = d.ihlaller || [];
        manualUserMapping = {}; violationsArray.forEach((_, i) => { manualUserMapping[i] = ((d.esle || {})[i] || []).map(a => M.has(a) ? M.get(a) : -1).filter(i => i >= 0); });
        selectedMappedVIndices = violationsArray.length ? [0] : [];
        finalReportData = {};
        Object.keys(d.rapor || {}).forEach(k => {
            const r = d.rapor[k]; if (!violationsArray[k] || !r.s) return;
            const f = { selectedData: hukumAc(r.s, M), violation: violationsArray[k], altIdx: r.altIdx };
            if (r.alt && r.alt.length) f.alternatives = r.alt.map(x => hukumAc(x, M));
            if (r.tabloMode) f.tabloMode = r.tabloMode; if (r.tabloFiltre) f.tabloFiltre = r.tabloFiltre;
            finalReportData[k] = f;
        });
        if (violationsArray.length) {
            currentSlideIndex = Math.min(d.sira || 0, violationsArray.length - 1);
            buildSliderUI(manualUserMapping); updateSliderView(); renderMappingViolations(); renderMappingMevzuats();
        } else { const c = document.getElementById('violationsSliderContainer'); if (c) c.innerHTML = ''; }
        renderFinalReport();
        adimGit(violationsArray.length ? (d.adim || 2) : 1, true);
        if (sekmeyeGit) switchTab(sekmeyeGit);
        if (window.girdiSayisi) girdiSayisi();
    }

    // ---- otomatik kayıt
    function durumYazisi(t) { const e = document.getElementById('kayitDurumu'); if (e) e.textContent = t; }
    async function simdiKaydet() {
        clearTimeout(zaman); zaman = null; if (!hazir) return;
        const d = durumAl(), imza = JSON.stringify(d); if (imza === sonKayit) return;
        const ok = await yaz(K_OTURUM, { ...d, ts: Date.now() });
        if (ok === null) { durumYazisi('Kaydedilemedi: tarayıcı deposu dolu ya da kapalı'); return; }
        sonKayit = imza;
        durumYazisi(doluMu(d) ? 'Kaydedildi ' + new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '');
        if (Object.keys(d.rapor).length) await raporaYaz(d);
    }
    window.kayitIste = function () { if (!hazir) return; clearTimeout(zaman); zaman = setTimeout(simdiKaydet, 500); };
    document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#tab2,#tab3')) { if (e.target.id === 'raporAdi') raporAdi = e.target.value.trim(); kayitIste(); } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') simdiKaydet(); });
    window.addEventListener('pagehide', simdiKaydet);

    // ---- kayıtlı raporlar (raporda en az bir ihlal varsa kendiliğinden listeye girer)
    const raporlar = async () => { const v = await oku(K_RAPORLAR); return Array.isArray(v) ? v : []; };
    const varsayilanAd = d => 'Rapor ' + new Date(d.ts || Date.now()).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    async function raporaYaz(d) {
        const l = await raporlar(), i = l.findIndex(x => x.id === d.id), k = { ...d, ts: Date.now() };
        if (i >= 0) l[i] = k; else l.push(k);
        l.sort((a, b) => b.ts - a.ts); await yaz(K_RAPORLAR, l.slice(0, 200));
        if (window.anaSayfaCiz) anaSayfaCiz();
    }
    window.raporlariOku = async () => (await raporlar()).map(d => ({ id: d.id, ad: d.ad || varsayilanAd(d), ts: d.ts, sayi: Object.keys(d.rapor || {}).length, toplam: (d.ihlaller || []).length, acik: d.id === oturumId }));
    window.oncekiRaporuSakla = function () { const d = durumAl(); raporaYaz({ ...d }); oturumId = yeniId(); raporAdi = ''; document.getElementById('raporAdi').value = ''; };
    window.raporAc = async function (id) {
        await simdiKaydet(); const d = (await raporlar()).find(x => x.id === id); if (!d) return;
        durumUygula(d, 'tab3'); kayitIste(); bildir('“' + (d.ad || varsayilanAd(d)) + '” açıldı.');
    };
    window.raporSil = async function (id) {
        const l = await raporlar(), d = l.find(x => x.id === id); if (!d) return;
        const acikti = id === oturumId;
        await yaz(K_RAPORLAR, l.filter(x => x.id !== id));
        if (acikti) sifirla();
        if (window.raporlarCiz) raporlarCiz(); anaSayfaCiz();
        bildir('Rapor silindi.', { eylem: 'Geri al', yap: async () => { const m = await raporlar(); m.push(d); m.sort((a, b) => b.ts - a.ts); await yaz(K_RAPORLAR, m); if (acikti) durumUygula(d); if (window.raporlarCiz) raporlarCiz(); anaSayfaCiz(); } });
    };
    window.raporAdDegis = async function (id, ad) {
        ad = String(ad || '').trim(); const l = await raporlar(), d = l.find(x => x.id === id); if (!d) return; d.ad = ad; await yaz(K_RAPORLAR, l);
        if (id === oturumId) { raporAdi = ad; document.getElementById('raporAdi').value = ad; }
        anaSayfaCiz();
    };
    function sifirla() { durumUygula({ id: yeniId() }); sonKayit = ''; }
    window.yeniInceleme = async function () {
        await simdiKaydet(); const vardi = doluMu(durumAl()) && Object.keys(finalReportData).length;
        if (vardi || violationsArray.length || document.getElementById('violationsInput').value.trim()) {
            const eski = durumAl(); sifirla();
            bildir(vardi ? 'Önceki rapor Kayıtlı raporlar’da.' : 'Yeni inceleme başlatıldı.', { eylem: 'Geri al', yap: () => durumUygula(eski, eski.sekme) });
        }
        switchTab('tab2'); adimGit(1); kayitIste(); setTimeout(() => document.getElementById('violationsInput').focus(), 60);
    };
    window.raporlariDisaAktar = async function () { const l = await raporlar(); if (!l.length) { bildir('Kayıtlı rapor yok.'); return; } saveAs(new Blob([JSON.stringify({ tur: 'dayanakbul-raporlar', surum: 1, raporlar: l })], { type: 'application/json' }), 'dayanakbul_raporlar.json'); };
    window.raporlariIceAktar = async function (inp) {
        const f = inp.files[0]; inp.value = ''; if (!f) return;
        try {
            const j = JSON.parse(await f.text()); if (j.tur !== 'dayanakbul-raporlar' || !Array.isArray(j.raporlar)) throw new Error('biçim');
            const l = await raporlar(), M = new Map(l.map(x => [x.id, x])); let n = 0;
            j.raporlar.forEach(r => { if (!r || !r.id) return; const o = M.get(r.id); if (!o || (r.ts || 0) > (o.ts || 0)) { M.set(r.id, r); n++; } });
            await yaz(K_RAPORLAR, [...M.values()].sort((a, b) => b.ts - a.ts)); raporlarCiz(); anaSayfaCiz(); bildir(n + ' rapor alındı.', { tur: 'ok' });
        } catch (e) { bildir('Bu dosya DayanakBul rapor yedeği değil.', { tur: 'hata' }); }
    };
    window.oturumDurumu = () => ({ id: oturumId, ad: raporAdi, ihlal: violationsArray.length, rapor: Object.keys(finalReportData).length, girdi: document.getElementById('violationsInput').value.trim().length });

    // ---- veritabanı değişirken açık çalışmayı koru (index.html > dbyiYenile)
    let bekleyenDurum = null;
    window.oturumBagla = {
        once() { if (hazir) { bekleyenDurum = durumAl(); hazir = false; } },
        sonra(mesaj) { const d = bekleyenDurum; bekleyenDurum = null; hazirBekle(() => { if (d) { durumUygula(d, d.sekme); hazir = true; } if (mesaj) bildir(mesaj + '.', { tur: 'ok' }); }, true); }
    };
    // Dizin hazır olunca (hükümler hesaplanınca) çalıştır
    let sonCache = null;
    function hazirBekle(fn, yeniOlsun) {
        const eski = yeniOlsun ? provisionChunksCache : null; let n = 0;
        const t = setInterval(() => { if ((provisionChunksCache.length > 0 && provisionChunksCache !== eski) || ++n > 300) { clearInterval(t); if (provisionChunksCache.length) fn(); } }, 100);
    }
    hazirBekle(async () => {
        sonCache = provisionChunksCache;
        const d = await oku(K_OTURUM);
        const basladi = document.getElementById('violationsInput').value.trim() || violationsArray.length;   // kullanıcı bu arada yazmaya başladıysa üstüne yazma
        if (doluMu(d) && !basladi) { durumUygula(d, d.sekme); durumYazisi('Kaldığınız yerden açıldı'); }
        else { oturumId = yeniId(); renderFinalReport(); }
        hazir = true; if (basladi) kayitIste();
        if (window.anaSayfaCiz) anaSayfaCiz();
    });

    // =====================================================================
    // GERÇEK WORD DOSYASI (.docx)
    // =====================================================================
    const x = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const kos = (t, b, i, boy) => t ? `<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${boy ? `<w:sz w:val="${boy}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>` : '';
    function bloklar(kok, ust) {
        const out = []; let satir = '';
        const bitir = p => { if (satir.replace(/<w:rPr>.*?<\/w:rPr>/g, '').replace(/<[^>]+>/g, '').trim()) out.push(`<w:p><w:pPr>${p.tablo ? '<w:spacing w:before="20" w:after="20"/>' : `${p.sonra ? '<w:keepNext/>' : ''}<w:spacing w:after="120"/><w:jc w:val="both"/>`}</w:pPr>${satir}</w:p>`); satir = ''; };
        const gez = (n, st) => {
            if (n.nodeType === 3) { let t = n.nodeValue.replace(/[ \t\r\n]+/g, ' '); if (!satir) t = t.replace(/^ /, ''); satir += kos(t, st.b, st.i, st.boy); return; }
            if (n.nodeType !== 1) return;
            const T = n.tagName, s = { ...st }, fw = n.style.fontWeight;
            if (/^(B|STRONG|TH)$/.test(T) || fw === 'bold' || +fw >= 600) s.b = true; else if (fw === 'normal') s.b = false;
            if (/^(I|EM)$/.test(T) || n.style.fontStyle === 'italic') s.i = true;
            if (T === 'BR') { satir += '<w:r><w:br/></w:r>'; return; }
            if (T === 'TABLE') { bitir(st); out.push(tablo(n)); out.push('<w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>'); return; }
            const blok = /^(DIV|P|LI|H[1-6]|UL|OL|SECTION)$/.test(T);
            if (blok) bitir(st);
            if (T === 'LI') satir += kos('• ', false, false, s.boy);
            n.childNodes.forEach(c => gez(c, s));
            if (blok) bitir(s);
        };
        kok.childNodes.forEach(c => gez(c, ust || {})); bitir(ust || {});
        return out.join('');
    }
    function tablo(t) {
        const R = [...t.rows], n = Math.max(...R.map(r => r.cells.length)), W = 9070, pay = n === 3 ? [0.24, 0.3, 0.46] : Array(n).fill(1 / n);
        const kenar = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('');
        return `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders>${kenar}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${pay.map(p => `<w:gridCol w:w="${Math.round(W * p)}"/>`).join('')}</w:tblGrid>`
            + R.map(r => { const bas = r.cells[0] && r.cells[0].tagName === 'TH'; return `<w:tr><w:trPr><w:cantSplit/>${bas ? '<w:tblHeader/>' : ''}</w:trPr>` + [...r.cells].map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${Math.round(W * pay[i])}" w:type="dxa"/>${bas ? '<w:shd w:val="clear" w:color="auto" w:fill="E7EBF0"/>' : ''}</w:tcPr>${bloklar(c, { tablo: true, boy: 20, b: bas }) || '<w:p/>'}</w:tc>`).join('') + '</w:tr>'; }).join('') + '</w:tbl>';
    }
    window.raporDocx = async function () {
        const kok = document.getElementById('finalReport').cloneNode(true); kok.querySelectorAll('.no-export').forEach(e => e.remove());
        // Her ihlal bir arada dursun: ihlal cümlesi ve hüküm, dayanağından ayrı sayfaya düşmesin; ihlaller arası boşluk
        const oge = [...kok.querySelectorAll('.report-item')].map(e => {
            const p = bloklar(e).split(/(?=<w:p>)|(?=<w:tbl>)|(?<=<\/w:tbl>)/); let ic = false;
            const ust = p.map(x => { if (x.startsWith('<w:tbl>')) ic = true; const r = !ic && x.startsWith('<w:p>'); if (x.includes('</w:tbl>')) ic = false; return r; });
            const ix = ust.map((u, i) => u ? i : -1).filter(i => i >= 0);
            ix.slice(0, -1).forEach(i => { if (i === ix[0] || i === ix[ix.length - 2]) p[i] = p[i].replace('<w:pPr>', '<w:pPr><w:keepNext/>'); });
            const son = ix[ix.length - 1]; if (son !== undefined) p[son] = p[son].replace('w:after="120"', 'w:after="300"');
            return p.join('');
        }).join('');
        const govde = oge || bloklar(kok);
        const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', B = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
        const z = new JSZip();
        z.file('[Content_Types].xml', B + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>');
        z.file('_rels/.rels', B + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
        z.file('word/_rels/document.xml.rels', B + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>');
        z.file('word/styles.xml', B + `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="tr-TR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
        z.file('word/footer1.xml', B + `<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`);
        z.file('word/document.xml', B + `<w:document ${NS}><w:body>${govde}<w:sectPr><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
        return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    };
    window.raporuWordeAktar = async function () {
        if (!Object.keys(finalReportData).length) { bildir('Rapor boş.', { tur: 'uyari' }); return; }
        try {
            const b = await raporDocx(), ad = (raporAdi || varsayilanAd({})).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim();
            saveAs(b, ad + '.docx'); bildir('Word dosyası indirildi.', { tur: 'ok' });
        } catch (e) { bildir('Word dosyası oluşturulamadı: ' + e.message, { tur: 'hata' }); }
    };
})();
