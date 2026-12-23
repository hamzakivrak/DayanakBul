/* arayuz.js — görünüm katmanı: bildirimler, adımlar, ana sayfa, rapor listesi, menüler.
   Eşleştirme mantığına dokunmaz; index.html ve kayit.js'teki işlevleri çağırır. */
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const oku = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) || v; } catch (e) { return v; } };
    const yaz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } };

    // ---- bildirim (tarayıcı uyarı kutularının yerine)
    window.bildir = function (metin, s) {
        s = s || {}; let kutu = $('bildirimler');
        if (!kutu) { kutu = document.createElement('div'); kutu.id = 'bildirimler'; kutu.setAttribute('role', 'status'); kutu.setAttribute('aria-live', 'polite'); document.body.appendChild(kutu); }
        const d = document.createElement('div'); d.className = 'bildirim ' + (s.tur || '');
        const im = { ok: 'onay', uyari: 'uyari', hata: 'uyari' }[s.tur];
        d.innerHTML = (im ? `<i class="ik ik-${im}"></i>` : '') + `<span>${esc(metin)}</span>` + (s.eylem ? `<button class="b-eylem">${esc(s.eylem)}</button>` : '') + '<button class="b-kapat" aria-label="Kapat"><i class="ik ik-kapat"></i></button>';
        const kapat = () => { d.classList.add('gidiyor'); setTimeout(() => d.remove(), 200); };
        d.querySelector('.b-kapat').onclick = kapat;
        if (s.eylem) d.querySelector('.b-eylem').onclick = () => { kapat(); s.yap(); };
        while (kutu.children.length > 2) kutu.firstChild.remove();
        d.dataset.t = Date.now(); if (!s.eylem) d.dataset.gecici = '1'; kutu.appendChild(d);
        setTimeout(kapat, s.sure || (s.eylem ? 9000 : s.tur === 'hata' || s.tur === 'uyari' ? 9000 : 3500) + Math.min(6000, String(metin).length * 25));
        return d;
    };
    const eskiBildirimler = () => document.querySelectorAll('.bildirim[data-gecici]').forEach(d => { if (Date.now() - d.dataset.t > 800) d.remove(); });
    window.alert = function (m) {
        m = String(m == null ? '' : m).trim();
        const tur = /^✅/.test(m) ? 'ok' : /^(⚠|HATA|Hata)|hata|geçersiz|okunamadı|alınamadı|bulunamadı|temizlenemedi/i.test(m) ? 'uyari' : '';
        bildir(m.replace(/^[✅⚠\uFE0Fℹ🧠\s]+/u, '').replace(/\n[✅⚠\uFE0Fℹ🧠\s]+/gu, '\n'), { tur });
    };
    // ---- onay penceresi
    window.onay = function (metin, evet) {
        return new Promise(coz => {
            const o = document.createElement('div'); o.className = 'modal-overlay onay'; o.style.display = 'flex'; o.style.zIndex = 3000;
            o.innerHTML = `<div class="modal-content" role="alertdialog" aria-modal="true"><p>${esc(metin)}</p><div class="alt-serit"><button class="btn btn-secondary" data-d="0">Vazgeç</button><button class="btn btn-primary" data-d="1">${esc(evet || 'Devam et')}</button></div></div>`;
            const bitir = v => { o.remove(); document.removeEventListener('keydown', tus, true); coz(v); };
            const tus = e => { if (e.key === 'Escape') { e.stopPropagation(); bitir(false); } };
            o.addEventListener('click', e => { if (e.target === o) bitir(false); const b = e.target.closest('[data-d]'); if (b) bitir(b.dataset.d === '1'); });
            document.addEventListener('keydown', tus, true); document.body.appendChild(o); o.querySelector('[data-d="1"]').focus();
        });
    };
    // ---- küçük menü
    window.menuAc = function (dugme, ogeler) {
        document.querySelectorAll('.acilir').forEach(m => m.remove());
        const m = document.createElement('div'); m.className = 'acilir'; m.setAttribute('role', 'menu');
        ogeler.filter(Boolean).forEach(o => { const b = document.createElement('button'); b.setAttribute('role', 'menuitem'); if (o.tehlike) b.className = 'tehlike'; b.innerHTML = `<i class="ik ik-${o.ik}"></i> ${esc(o.ad)}`; b.onclick = () => { kapat(); o.yap(); }; m.appendChild(b); });
        document.body.appendChild(m);
        const r = dugme.getBoundingClientRect(), g = m.getBoundingClientRect();
        m.style.left = Math.max(8, Math.min(innerWidth - g.width - 8, r.right - g.width)) + 'px';
        m.style.top = (r.bottom + g.height + 8 > innerHeight ? Math.max(8, r.top - g.height - 4) : r.bottom + 4) + 'px';
        const kapat = () => { m.remove(); document.removeEventListener('pointerdown', dis, true); document.removeEventListener('keydown', tus, true); removeEventListener('scroll', kapat, true); };
        const dis = e => { if (!m.contains(e.target)) kapat(); }, tus = e => { if (e.key === 'Escape') { e.stopPropagation(); kapat(); dugme.focus(); } };
        setTimeout(() => { document.addEventListener('pointerdown', dis, true); document.addEventListener('keydown', tus, true); addEventListener('scroll', kapat, true); }, 0);
        m.querySelector('button').focus({ preventScroll: true });
    };
    window.maddeMenu = (b, k) => menuAc(b, [
        { ik: 'kitap', ad: 'Okuyucuda aç', yap: () => { const s = finalReportData[k].selectedData; mevzuatKaynaginaGit((mevzuatDB[s.mevIdx] || {}).mevzuat_adi, s.metin); } },
        { ik: 'liste', ad: 'Mevzuatta gezip madde seç', yap: () => openJsonBrowserFromReport(k) },
        { ik: 'ara', ad: 'Arşivde benzerlerini ara', yap: () => arsivdeGoster(k) },
        { ik: 'beyin', ad: ['Bu eşleştirmeyi öğren', 'Öğrenileni unut', 'Düzenlenmiş hâlini öğren'][ogrenmeDurumu(k)], yap: () => { const e = ogrenmeDurumu(k); ogrenBu(k); bildir(e === 1 ? 'Öğrenilen eşleştirme silindi.' : 'Öğrenildi. Benzer ihlallerde önce bu hüküm önerilecek.', { tur: 'ok' }); } },
        { ik: 'cop', ad: 'Rapordan çıkar', tehlike: true, yap: () => removeReportItem(k) }]);
    window.raporMenu = b => menuAc(b, [
        { ik: 'arti', ad: 'Yeni inceleme', yap: yeniInceleme }, { ik: 'dosyalar', ad: 'Kayıtlı raporlar', yap: raporlarAc },
        Object.keys(finalReportData).length && { ik: 'cop', ad: 'Raporu temizle', tehlike: true, yap: clearReport }]);

    // ---- sekmeler ve adımlar
    window.switchTab = function (id) {
        document.querySelectorAll('.tab-content').forEach(e => e.classList.toggle('active', e.id === id));
        document.querySelectorAll('.tab-btn').forEach((e, i) => { const a = ['tab1', 'tab2', 'tab3'][i] === id; e.classList.toggle('active', a); if (a) e.setAttribute('aria-current', 'page'); else e.removeAttribute('aria-current'); });
        eskiBildirimler(); window.scrollTo(0, 0); if (id === 'tab1') anaSayfaCiz(); if (window.kayitIste) kayitIste();
    };
    window.aktifAdim = 1;
    window.adimGit = function (n, sessiz) {
        const var_ = violationsArray.length > 0;
        if (n > 1 && !var_) { if (!sessiz) bildir('Önce ihlalleri yapıştırıp Devam et’e basın.'); n = 1; }
        if (n === 3 && window.aktifAdim === 2 && !sessiz) { buildSliderUI(manualUserMapping); updateSliderView(); }
        window.aktifAdim = n;
        $('adim1').style.display = n === 1 ? 'block' : 'none'; $('manualMappingModal').style.display = n === 2 ? 'flex' : 'none'; $('workArea').style.display = n === 3 ? 'block' : 'none';
        [...$('adimlar').children].forEach((li, i) => { li.className = i + 1 === n ? 'simdi' : i + 1 < n ? 'bitti' : ''; const b = li.firstElementChild; b.disabled = i > 0 && !var_; if (i + 1 === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
        if (!sessiz) { eskiBildirimler(); window.scrollTo(0, 0); if (window.kayitIste) kayitIste(); }
    };
    window.girdiSayisi = function () {
        const t = $('violationsInput').value, L = t.split('\n').filter(l => l.trim()), no = L.filter(l => /^\s*\d+[.)\-]\s*/.test(l)).length;
        const blok = t.split(/\n\s*\n/).filter(b => b.trim()).length, n = no || (blok > 1 ? blok : L.length);
        $('ihlalSayisi').textContent = n ? n + ' ihlal' : '';
    };
    $('violationsInput').addEventListener('input', girdiSayisi);

    // ---- mevzuat önerisi: API key varsa yapay zekâ, yoksa öğrenilenler + konu kuralları + İPC tablosu
    const keyVar = () => apiKeys.length > 0 || geminiApiKeys.length > 0;
    const GENEL_AD = /^(sayil|sagli|guven|calis|isyer|yonet|hakki|dair|ilgil|onlem|alina|kanun|usul|esasl|iliski|ilisk|sartl|kulla|6331|4857|hizme|kurul)/;
    const SEKTOREL = /yap[ıi] i[şs]|maden|biyolojik|asbest|gebe|çocuk|geçici|hijyen|kanserojen|tıbbi|ekranlı|alt işveren|basınçlı|kişisel koruyucu donanım yönetmeli/i;
    window.mevzuatOner = function () {
        if (keyVar()) return autoSuggestMappingAI();
        let n = 0; const izin = new Set(mevzuatDB.map((m, i) => i).filter(i => mevzuatDB[i] && !isAIExcluded(mevzuatDB[i].mevzuat_adi)));
        violationsArray.forEach((v, i) => {
            if ((manualUserMapping[i] || []).length) return;
            const sec = [], ekle = x => { if (x >= 0 && !sec.includes(x)) sec.push(x); };
            const og = ogrenmeBul(v.text, izin)[0], km = konuMevzuat(v.text), ie = findPeriyodikEkIII(v.text);
            if (og) ekle(og.chunk.mevIdx); else if (ie) ekle(ie.chunk.mevIdx); else if (km) ekle(mevzuatDB.findIndex((m, k) => m && izin.has(k) && km.ad.test(m.mevzuat_adi)));
            else {
                const p = {}, q = new Set(ipcTokens(v.text));
                ipcFind(v.text, izin, 12, 0.2).forEach(h => { p[h.r._mi] = Math.max(p[h.r._mi] || 0, h.sc); });
                izin.forEach(m => {   // konu, mevzuatın adında geçiyorsa öne alınır ("Risk Değerlendirmesi Yönetmeliği")
                    const ad = ipcTokens(mevzuatDB[m].mevzuat_adi).filter(t => !GENEL_AD.test(t)); if (!ad.length) return;
                    const ortak = ad.filter(t => q.has(t)).length / ad.length;
                    if (ortak >= 0.6) p[m] = (p[m] || 0) + 0.6 * ortak; else if (p[m] && SEKTOREL.test(mevzuatDB[m].mevzuat_adi) && !ortak) p[m] *= 0.45;
                });
                Object.keys(p).sort((a, b) => p[b] - p[a]).slice(0, 1).forEach(x => ekle(+x));
            }
            if (km && !(v.userKeyword || '').trim()) v.userKeyword = km.kw.join(', ');
            if (sec.length) { manualUserMapping[i] = sec; v.suggestedMevzuat = mevzuatDB[sec[0]].mevzuat_adi; n++; }
        });
        renderMappingViolations(); renderMappingMevzuats();
        bildir(n ? `${n} ihlal için mevzuat önerildi. Yapay zekâ kullanılmadı; seçimleri kontrol edin.` : 'Yeni öneri bulunamadı; mevzuatı sağdaki listeden seçin.', { tur: n ? 'ok' : 'uyari' });
    };
    // ---- eşleştirme düğmesi
    function yontemAyarla() { const k = oku('isg_yontem', '') || (keyVar() ? 'ai' : 'kelime'), r = document.querySelector(`input[name="yontem"][value="${k === 'ai' && !keyVar() ? 'kelime' : k}"]`); if (r) r.checked = true; }
    document.querySelectorAll('input[name="yontem"]').forEach(r => r.addEventListener('change', () => { yaz('isg_yontem', r.value); if (r.value === 'ai' && !keyVar()) bildir('Yapay zekâ için Ayarlar’dan API key ekleyin.', { tur: 'uyari', eylem: 'Ayarları aç', yap: () => { toggleSidebar(); const d = document.querySelector('[data-bolum^="Yapay"]'); if (d) d.open = true; } }); }));
    window.topluEslestir = function () { const r = document.querySelector('input[name="yontem"]:checked'); if (r && r.value === 'ai') runBulkAISearch(); else runBulkCascadeSearch(); };

    // ---- rapor ekranı: soldaki liste ve sayaç
    window.raporArayuzu = function () {
        const L = $('raporListe'), n = Object.keys(finalReportData).length, s = $('raporSayac'); s.hidden = !n; s.textContent = n;
        if (!violationsArray.length) { L.innerHTML = ''; L.parentNode.classList.add('bos'); return; }
        L.parentNode.classList.remove('bos');
        const durum = violationsArray.map((v, i) => finalReportData[i] ? eslesmeGuveni(v.text, finalReportData[i].selectedData) : 'yok');
        const kont = durum.filter(d => d === 'orta' || d === 'dusuk').length, yok = durum.filter(d => d === 'yok').length;
        L.innerHTML = `<div class="rl-ozet">${n} / ${violationsArray.length} eşleşti${kont ? ` · <b>${kont} kontrol</b>` : ''}${yok ? ` · ${yok} eksik` : ''}</div>` + violationsArray.map((v, i) => `<button class="rl-oge d-${durum[i]}" onclick="raporaKaydir(${i})" title="${esc(v.text)}"><b>${esc(v.number)}</b><span>${esc(v.text)}</span></button>`).join('');
    };
    window.raporaKaydir = function (i) {
        const e = $('rapor_' + i); if (!e) { openAltPanel(i); return; }
        const ust = document.querySelector('.ust-cubuk').offsetHeight + 12; scrollTo({ top: e.getBoundingClientRect().top + scrollY - ust, behavior: 'smooth' });
        e.classList.remove('parla'); void e.offsetWidth; e.classList.add('parla');
    };

    // ---- ana sayfa
    window.anaArama = function (resmi) {
        const q = $('okDisAra').value.trim(); if (!q) { $('okDisAra').focus(); return; }
        const l = oku('isg_son_aramalar', []).filter(x => x !== q); l.unshift(q); yaz('isg_son_aramalar', l.slice(0, 6)); aramalariCiz();
        mevzuatOkuyucuAra(q, resmi);
    };
    function aramalariCiz() {
        const l = oku('isg_son_aramalar', []);
        $('sonAramalar').innerHTML = l.map((q, i) => `<button class="cip" data-i="${i}">${esc(q)}</button>`).join('') + (l.length ? '<button class="btn-yazi" data-sil>Temizle</button>' : '');
    }
    $('sonAramalar').addEventListener('click', e => { if (e.target.closest('[data-sil]')) { yaz('isg_son_aramalar', []); aramalariCiz(); return; } const b = e.target.closest('[data-i]'); if (b) { $('okDisAra').value = oku('isg_son_aramalar', [])[+b.dataset.i]; anaArama(false); } });
    const zaman = ts => { const d = new Date(ts), g = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5); return g <= 0 ? 'bugün ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : g === 1 ? 'dün' : g < 7 ? g + ' gün önce' : d.toLocaleDateString('tr-TR'); };
    const raporSatiri = (r, tam) => `<div class="satir-oge"><button class="so-ana" onclick="raporlarKapat();raporAc('${r.id}')"><b>${esc(r.ad)}</b><span>${r.sayi} ihlal · ${zaman(r.ts)}${r.acik ? ' · açık' : ''}</span></button>${tam ? `<button class="simge-btn kucuk" aria-label="Rapor işlemleri" onclick="raporSatirMenu(this,'${r.id}')"><i class="ik ik-uc"></i></button>` : ''}</div>`;
    window.anaSayfaCiz = async function () {
        const o = window.oturumDurumu ? oturumDurumu() : { ihlal: 0, rapor: 0, girdi: 0 }, dk = $('devamKart');
        dk.innerHTML = o.ihlal || o.girdi
            ? `<h2>Kaldığınız yer</h2><p>${o.ihlal ? `${esc(o.ad || 'Adsız rapor')}: ${o.ihlal} ihlalin ${o.rapor} tanesi raporda.` : 'Yapıştırdığınız ihlaller duruyor.'}</p><div class="alt-serit sol"><button class="btn btn-primary" onclick="switchTab('${o.rapor ? 'tab3' : 'tab2'}')">Devam et</button><button class="btn btn-secondary" onclick="yeniInceleme()">Yeni inceleme</button></div>`
            : `<h2>Yeni inceleme</h2><p>İhlal listesini yapıştırın; her birine uygun mevzuat hükmü bulunup rapora dönüştürülsün.</p><div class="alt-serit sol"><button class="btn btn-primary" onclick="yeniInceleme()">İhlal yapıştır</button></div>`;
        const y = oku('isg_yerimleri', []);
        $('anaYerimleri').innerHTML = y.length ? y.slice(-4).reverse().map((r, k) => `<div class="satir-oge"><button class="so-ana" onclick="yerimiAc(${y.length - 1 - k})"><b>${esc(r.etiket)}</b><span>${esc(mevAd(r.mev))}</span></button></div>`).join('') : '<p class="soluk">Okuyucuda bir maddenin yıldızına dokununca burada görünür.</p>';
        guncellikCiz(); aramalariCiz();
        if (window.raporlariOku) { const l = await raporlariOku(); $('anaRaporlar').innerHTML = l.length ? l.slice(0, 4).map(r => raporSatiri(r)).join('') : '<p class="soluk">Oluşturduğunuz raporlar kendiliğinden buraya kaydedilir.</p>'; }
    };
    window.yerimiAc = function (k) { const r = oku('isg_yerimleri', [])[k]; if (!r) return; mevzuatOkuyucuAc(r.mev, ''); okYerAc(k); };
    // Haftalık resmî kaynak kontrolünün durumu (merkez.js doldurur)
    window.guncellikCiz = function () {
        const b = window.mevzuatGuncellik, k = $('anaGuncellik'), c = $('guncellikCip'); if (!k) return;
        const n = Array.isArray(mevzuatDB) ? mevzuatDB.filter(Boolean).length : 0;
        if (!b) { k.innerHTML = `<p>${n ? n + ' mevzuat yüklü.' : 'Mevzuat yükleniyor…'}</p><p class="soluk">Resmî kaynak kontrol ediliyor…</p>`; c.hidden = true; return; }
        const gun = b.tarih ? Math.floor((Date.now() - new Date(b.tarih)) / 864e5) : null, eski = gun === null || gun > 7;
        k.innerHTML = `<p>${n} mevzuat yüklü. ${b.bekleyen ? `<b>${b.bekleyen} mevzuatta resmî metinle fark var.</b>` : gun === null ? '' : 'Son kontrolde resmî metinle fark yoktu.'}</p>`
            + (gun === null ? '<p class="uyari-satir"><i class="ik ik-uyari"></i> Resmî kaynağın son kontrol tarihi alınamadı.</p>' : `<p class="${eski ? 'uyari-satir' : 'soluk'}">${eski ? '<i class="ik ik-uyari"></i> ' : ''}mevzuat.gov.tr son kontrol: ${new Date(b.tarih).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} (${gun ? gun + ' gün önce' : 'bugün'})${eski ? '. Haftalık kontrol gecikmiş; önemli maddeleri resmî sayfadan doğrulayın.' : ''}</p>`);
        c.hidden = !(b.bekleyen || (eski && gun !== null)); c.className = 'cip uyari'; c.innerHTML = `<i class="ik ik-uyari"></i><span>${b.bekleyen ? b.bekleyen + ' güncelleme' : 'Kontrol ' + gun + ' gün önce'}</span>`;
        c.onclick = () => b.bekleyen ? gmBekleyenAc() : switchTab('tab1');
    };

    // ---- kayıtlı raporlar penceresi
    window.raporlarAc = async function () {
        if (!$('raporlarModal')) document.body.insertAdjacentHTML('beforeend', `<div class="modal-overlay" id="raporlarModal"><div class="modal-content"><button class="close-modal" aria-label="Kapat" onclick="raporlarKapat()"><i class="ik ik-kapat"></i></button><h2>Kayıtlı raporlar</h2><div id="raporlarListe" class="kayan"></div><div class="alt-serit"><span class="soluk" style="margin-right:auto">Yalnız bu cihazda saklanır.</span><label class="btn btn-secondary btn-sm">Yedekten al<input type="file" accept=".json" hidden onchange="raporlariIceAktar(this)"></label><button class="btn btn-secondary btn-sm" onclick="raporlariDisaAktar()">Yedekle</button></div></div></div>`);
        $('raporlarModal').style.display = 'flex'; raporlarCiz();
    };
    window.raporlarKapat = () => { const m = $('raporlarModal'); if (m) m.style.display = 'none'; };
    window.raporlarCiz = async function () { const k = $('raporlarListe'); if (!k) return; const l = await raporlariOku(); k.innerHTML = l.length ? l.map(r => raporSatiri(r, true)).join('') : '<div class="bos-durum">Henüz kayıtlı rapor yok.</div>'; };
    window.raporSatirMenu = (b, id) => menuAc(b, [
        { ik: 'kalem', ad: 'Yeniden adlandır', yap: async () => { const s = b.closest('.satir-oge'), r = (await raporlariOku()).find(x => x.id === id), g = document.createElement('input'); g.type = 'text'; g.value = r.ad; g.className = 'ad-duzen'; s.querySelector('.so-ana').replaceWith(g); g.focus(); g.select(); let bitti = false; const son = async kay => { if (bitti) return; bitti = true; if (kay) await raporAdDegis(id, g.value); raporlarCiz(); }; g.onblur = () => son(true); g.onkeydown = e => { if (e.key === 'Enter') son(true); if (e.key === 'Escape') { e.stopPropagation(); son(false); } }; } },
        { ik: 'cop', ad: 'Sil', tehlike: true, yap: () => raporSil(id) }]);

    // ---- pencereler: Esc ve dışarı tıklama ile kapanma
    const kapatDugme = o => o.querySelector('.close-modal');
    document.querySelectorAll('.close-modal').forEach(e => { e.setAttribute('role', 'button'); e.tabIndex = 0; e.setAttribute('aria-label', 'Kapat'); e.addEventListener('keydown', k => { if (k.key === 'Enter') e.click(); }); });
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return; const a = [...document.querySelectorAll('.modal-overlay')].filter(o => getComputedStyle(o).display !== 'none' && kapatDugme(o)).sort((x, y) => (+getComputedStyle(x).zIndex || 0) - (+getComputedStyle(y).zIndex || 0)).pop();
        if (a) kapatDugme(a).click(); else if ($('settingsSidebar').classList.contains('open')) toggleSidebar();
    });
    document.addEventListener('mousedown', e => { const o = e.target; if (o.classList && o.classList.contains('modal-overlay') && kapatDugme(o) && o.id !== 'gmModal') kapatDugme(o).click(); });

    adimGit(1, true); yontemAyarla(); setTimeout(yontemAyarla, 1500); anaSayfaCiz();
})();
