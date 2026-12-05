/* Mevzuat Okuyucu: uygulama içi, aranabilir mevzuat görünümü (sol: Ara / Madde listesi / Yer imleri, sağ: metin).
   Veri: uygulamadaki mevzuatDB. "mevzuat.gov.tr" düğmeleri artık önce bu okuyucuyu açar; resmî sayfa düğmeyle ayrıca açılır. */
(function () {
    'use strict';
    const YER_KEY = 'isg_yerimleri';
    const orijinalGit = window.mevzuatKaynaginaGit;   // resmî sayfa (açılır pencere)
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const HRF = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'İ': 'i', 'I': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'Ç': 'c', 'Ğ': 'g', 'Ö': 'o', 'Ş': 's', 'Ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u', 'Â': 'a', 'Î': 'i', 'Û': 'u' };
    // Uzunluğu koruyan sadeleştirme (vurgulama için konumlar aynı kalır)
    function sade(s) { let o = ''; for (const c of String(s)) { const m = HRF[c]; if (m) o += m; else { const l = c.toLowerCase(); o += l.length === c.length ? l : c; } } return o; }
    const DB = () => (typeof mevzuatDB !== 'undefined' && Array.isArray(mevzuatDB)) ? mevzuatDB : [];

    function maddeSatirlari(m) {
        const s = [];
        const bent = (b, gir) => (b || []).forEach(x => s.push({ t: (x.bent_harfi ? x.bent_harfi + ') ' : '') + (x.metin || ''), gir }));
        if (m.fikralar && m.fikralar.length) {
            m.fikralar.forEach(f => { s.push({ t: '(' + f.fikra_no + ') ' + (f.metin || ''), gir: 0 }); bent(f.bentler, 1); });
            bent(m.bentler, 1);
        } else {
            const t = [m.baslik, m.metin].filter(Boolean); const uniq = t.length > 1 && t[1].startsWith(t[0]) ? [t[1]] : t;
            uniq.forEach(x => s.push({ t: x, gir: 0 }));
            bent(m.bentler, 1);
        }
        return s;
    }
    function girdiler(mev) {
        const L = [];
        (mev.maddeler || []).forEach(m => L.push({ etiket: 'Madde ' + m.madde_no, satirlar: maddeSatirlari(m), ek: false }));
        (mev.ekler || []).forEach(e => {
            L.push({ etiket: (e.ek_no || 'EK') + (e.baslik ? ' — ' + e.baslik : ''), satirlar: [], ek: true, baslik: true });
            (e.maddeler || []).forEach(m => L.push({ etiket: (e.ek_no || 'EK') + ' · ' + (m.madde_no ? 'Madde ' + m.madde_no : ''), satirlar: maddeSatirlari(m), ek: true }));
        });
        // Periyodik kontrol tabloları (gerçek tablo olarak)
        const pt = window.periyodikTablolar, MPx = window.MevzuatParser;
        if (pt && pt.tablolar && pt.tablolar.length && MPx && MPx.normName(pt.mevzuat || '') === MPx.normName(mev.mevzuat_adi)) {
            const yedek = [];
            pt.tablolar.forEach(t => {
                const g = { etiket: t.baslik, satirlar: [], ek: true, tablo: t, duz: t.baslik + '\n' + t.satirlar.map(r => [r.ad, r.periyot, r.kriter].join('\t')).join('\n') };
                // İlgili ek maddesinin hemen altına yerleştir (örn. Tablo-1 → EK-III · Madde 2.1.1); bulunamazsa sona
                const hedef = (pt.ek || 'EK') + ' · Madde ' + t.madde;
                let k = L.findIndex(x => x.etiket === hedef);
                if (k >= 0) { while (L[k + 1] && L[k + 1].tablo) k++; L.splice(k + 1, 0, g); } else yedek.push(g);
            });
            if (yedek.length) { L.push({ etiket: (pt.ek || 'EK') + ' — Periyodik kontrol tabloları', satirlar: [], ek: true, baslik: true }); yedek.forEach(g => L.push(g)); }
        }
        L.forEach(g => { if (!g.tablo) g.duz = g.satirlar.map(x => x.t).join('\n'); g.sade = sade(g.duz); });
        return L;
    }

    let S = { mevFiltre: '', mi: 0, g: [], sonuc: [], marks: [], mi_: -1, terimler: [], sekme: 'ara', tum: false };
    function yerimleri() { try { return JSON.parse(localStorage.getItem(YER_KEY) || '[]'); } catch (e) { return []; } }
    function yerimiYaz(l) { try { localStorage.setItem(YER_KEY, JSON.stringify(l)); } catch (e) { /* */ } }

    function iskelet() {
        if (document.getElementById('okOverlay')) return;
        const st = document.createElement('style');
        st.textContent = `
        #okOverlay{display:none;position:fixed;inset:0;z-index:1400;background:var(--bg);flex-direction:column;}
        #okOverlay .ok-ust{display:flex;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--border);background:var(--header-bg);flex-wrap:wrap;}
        #okOverlay .ok-ust select{flex:1;min-width:160px;max-width:520px;padding:6px;border:1px solid var(--border);border-radius:8px;background:var(--card-bg);color:var(--text-main);}
        #okOverlay .ok-btn{padding:5px 10px;font-size:.8rem;border:1px solid var(--border);border-radius:8px;background:var(--card-bg);color:var(--text-main);cursor:pointer;}
        #okOverlay .ok-btn.pri{background:#0f766e;color:#fff;border-color:#0f766e;}
        #okOverlay .ok-govde{flex:1;display:flex;min-height:0;}
        #okOverlay .ok-sol{width:340px;max-width:45vw;border-right:1px solid var(--border);display:flex;flex-direction:column;background:var(--card-bg);min-height:0;}
        #okOverlay .ok-sekmeler{display:flex;border-bottom:1px solid var(--border);}
        #okOverlay .ok-sekmeler button{flex:1;padding:7px 4px;border:none;background:none;color:var(--text-muted);cursor:pointer;font-size:.8rem;border-bottom:2px solid transparent;}
        #okOverlay .ok-sekmeler button.on{color:var(--primary);border-bottom-color:var(--primary);font-weight:600;}
        #okOverlay .ok-liste{flex:1;overflow:auto;min-height:0;}
        #okOverlay .ok-it{padding:7px 10px;border-bottom:1px solid var(--border);cursor:pointer;font-size:.8rem;line-height:1.35;}
        #okOverlay .ok-it:hover{background:rgba(99,102,241,.1);}
        #okOverlay .ok-it b{color:var(--primary);}
        #okOverlay .ok-sag{flex:1;overflow:auto;padding:14px 18px;min-width:0;user-select:text;}
        #okOverlay .ok-m{padding:10px 12px;margin-bottom:10px;border:1px solid var(--border);border-radius:10px;background:var(--card-bg);color:var(--text-main);line-height:1.6;font-size:.92rem;}
        #okOverlay .ok-m.ek{border-left:4px solid #0f766e;}
        #okOverlay .ok-mb{display:flex;gap:6px;align-items:center;margin-bottom:4px;font-weight:700;color:var(--primary);}
        #okOverlay .ok-mb span{flex:1;}
        #okOverlay .ok-mb button{border:none;background:none;cursor:pointer;font-size:1rem;color:var(--text-muted);}
        #okOverlay .ok-mb button.on{color:#f59e0b;}
        #okOverlay .ok-p{margin:3px 0;} #okOverlay .ok-p.g1{margin-left:22px;}
        #okOverlay mark{background:#fde047;color:#111;border-radius:2px;padding:0 1px;}
        #okOverlay mark.cur{background:#fb923c;outline:2px solid #ea580c;}
        #okOverlay .ok-tb{border-collapse:collapse;width:100%;font-size:.85rem;} #okOverlay .ok-tb th{background:var(--primary);color:#fff;text-align:left;padding:6px 8px;position:sticky;top:0;} #okOverlay .ok-tb td{border:1px solid var(--border);padding:6px 8px;vertical-align:top;} #okOverlay .ok-tb tr:nth-child(even) td{background:rgba(99,102,241,.06);}
        #okOverlay .ok-m.flash{animation:okFlash 1.6s;}
        @keyframes okFlash{0%,60%{box-shadow:0 0 0 3px #fb923c;}100%{box-shadow:none;}}
        #okOverlay .ok-gez{display:flex;gap:4px;align-items:center;padding:6px 8px;font-size:.78rem;color:var(--text-muted);border-bottom:1px solid var(--border);flex-wrap:wrap;}
        @media(max-width:700px){#okOverlay .ok-govde{flex-direction:column;} #okOverlay .ok-sol{width:auto;max-width:none;height:42%;border-right:none;border-bottom:1px solid var(--border);}}`;
        document.head.appendChild(st);
        const d = document.createElement('div'); d.id = 'okOverlay';
        d.innerHTML = `
        <div class="ok-ust">
          <b style="font-size:.95rem;">📖 Mevzuat Okuyucu</b>
          <select id="okMev" onchange="okMevzuatSec(+this.value)"></select>
          <button class="ok-btn pri" onclick="okResmiAc()" title="Resmî sayfayı mevzuat.gov.tr'de açılır pencerede açar">🌐 Resmî sayfa</button>
          <button class="ok-btn pri" onclick="okResmiAc(true)" title="Resmî sayfayı normal sekmede açar: Ctrl+F ile sayfada kelime aranır">🌐 Sekmede aç (Ctrl+F)</button>
          <button class="ok-btn" onclick="okKapat()">✕ Kapat</button>
        </div>
        <div class="ok-govde">
          <div class="ok-sol">
            <div class="ok-sekmeler">
              <button id="okSkAra" onclick="okSekme('ara')">🔎 Ara</button>
              <button id="okSkMadde" onclick="okSekme('madde')">📑 Maddeler</button>
              <button id="okSkYer" onclick="okSekme('yer')">⭐ Yer imleri</button>
            </div>
            <div id="okAraKutu" style="padding:8px;border-bottom:1px solid var(--border);">
              <input id="okAra" type="search" placeholder="kelime1, kelime2 ; mevzuat adı" style="width:100%;padding:7px;border:1px solid var(--border);border-radius:8px;background:var(--bg);color:var(--text-main);" oninput="okAraGec()" onkeydown="if(event.key==='Enter'){event.preventDefault();okSonraki(event.shiftKey?-1:1);}">
              <label style="font-size:.76rem;color:var(--text-muted);display:flex;gap:5px;align-items:center;margin-top:5px;"><input type="checkbox" id="okTum" onchange="okAraGec()"> Tüm mevzuatlarda ara</label>
            </div>
            <div class="ok-gez" id="okGez" style="display:none;"><span id="okSay"></span><button class="ok-btn" onclick="okSonraki(-1)">▲</button><button class="ok-btn" onclick="okSonraki(1)">▼</button><span style="flex:1"></span><button class="ok-btn" onclick="okAramaTemizle()">Temizle</button></div>
            <div class="ok-liste" id="okListe"></div>
          </div>
          <div class="ok-sag" id="okSag"></div>
        </div>`;
        document.body.appendChild(d);
        document.addEventListener('keydown', e => { if (d.style.display === 'flex' && e.key === 'Escape') okKapat(); });
    }

    function mevSecimiDoldur() {
        document.getElementById('okMev').innerHTML = DB().map((m, i) => `<option value="${i}">${esc(m.mevzuat_adi)}</option>`).join('');
    }
    function metniCiz() {
        const mev = DB()[S.mi]; if (!mev) return;
        document.getElementById('okMev').value = S.mi;
        const yer = yerimleri();
        document.getElementById('okSag').innerHTML = S.g.map((g, i) => {
            if (g.tablo) {
                const t = g.tablo, on = yer.some(y => y.mev === mev.mevzuat_adi && y.etiket === g.etiket);
                const kol = t.kolonlar || ['Ekipman adı', 'Periyodik kontrol dönemi', 'Periyodik kontrol kriterleri'];
                return `<div class="ok-m ek" id="okg${i}"><div class="ok-mb"><span>${esc(g.etiket)}</span><button class="${on ? 'on' : ''}" title="Yer imi" onclick="okYerimi(${i})">${on ? '★' : '☆'}</button><button title="Tabloyu kopyala (Excel/Word'e yapıştırılabilir)" onclick="okKopyala(${i},this)">📋</button></div><div style="overflow-x:auto;"><table class="ok-tb"><thead><tr>${kol.map(k => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${t.satirlar.map(r => `<tr><td class="ok-p ok-td">${esc(r.ad)}</td><td class="ok-p ok-td">${esc(r.periyot)}</td><td class="ok-p ok-td">${esc(r.kriter)}</td></tr>`).join('')}</tbody></table></div></div>`;
            }
            if (g.baslik) return `<h3 id="okg${i}" style="margin:16px 0 8px;color:var(--text-main);">${esc(g.etiket)}</h3>`;
            const on = yer.some(y => y.mev === mev.mevzuat_adi && y.etiket === g.etiket);
            return `<div class="ok-m${g.ek ? ' ek' : ''}" id="okg${i}"><div class="ok-mb"><span>${esc(g.etiket)}</span><button class="${on ? 'on' : ''}" title="Yer imi" onclick="okYerimi(${i})">${on ? '★' : '☆'}</button><button title="Kopyala" onclick="okKopyala(${i},this)">📋</button></div>${g.satirlar.map(x => `<div class="ok-p${x.gir ? ' g1' : ''}">${esc(x.t)}</div>`).join('')}</div>`;
        }).join('') || '<div style="color:var(--text-muted)">Bu mevzuatta metin yok.</div>';
        vurgula();
    }
    function vurgula() {
        S.marks = []; S.mi_ = -1;
        const T = S.terimler;
        if (T.length) {
            document.querySelectorAll('#okSag .ok-p').forEach(p => {
                const ham = p.textContent, sd = sade(ham); const aralik = [];
                T.forEach(t => { let k = 0; while ((k = sd.indexOf(t, k)) >= 0) { aralik.push([k, k + t.length]); k += t.length; } });
                if (!aralik.length) return;
                aralik.sort((a, b) => a[0] - b[0]); const bir = [];
                aralik.forEach(r => { const son = bir[bir.length - 1]; if (son && r[0] <= son[1]) son[1] = Math.max(son[1], r[1]); else bir.push(r.slice()); });
                let h = '', k = 0; bir.forEach(r => { h += esc(ham.slice(k, r[0])) + '<mark>' + esc(ham.slice(r[0], r[1])) + '</mark>'; k = r[1]; }); h += esc(ham.slice(k));
                p.innerHTML = h;
            });
        }
        S.marks = [...document.querySelectorAll('#okSag mark')];
        sayiGuncelle();
    }
    function sayiGuncelle() {
        const g = document.getElementById('okGez');
        g.style.display = S.terimler.length ? 'flex' : 'none';
        document.getElementById('okSay').textContent = S.marks.length ? (S.mi_ >= 0 ? (S.mi_ + 1) + ' / ' : '') + S.marks.length + ' eşleşme' : 'Bu mevzuatta eşleşme yok';
    }
    window.okSonraki = function (yon) {
        if (!S.marks.length) return;
        if (S.mi_ >= 0) S.marks[S.mi_].classList.remove('cur');
        S.mi_ = (S.mi_ + yon + S.marks.length) % S.marks.length;
        const m = S.marks[S.mi_]; m.classList.add('cur'); m.scrollIntoView({ block: 'center', behavior: 'smooth' }); sayiGuncelle();
    };
    function maddeyeGit(i, mark) {
        const el = document.getElementById('okg' + i); if (!el) return;
        if (S.g[i] && !S.g[i].baslik) S.odak = S.g[i].duz;
        el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
        if (mark) { const ms = [...el.querySelectorAll('mark')]; if (ms.length) { if (S.mi_ >= 0 && S.marks[S.mi_]) S.marks[S.mi_].classList.remove('cur'); S.mi_ = S.marks.indexOf(ms[0]); ms[0].classList.add('cur'); sayiGuncelle(); } }
    }
    window.okMevzuatSec = function (i, sonra) {
        S.mi = i; S.odak = ''; S.g = girdiler(DB()[i]); metniCiz(); okSekmeCiz();
        if (typeof sonra === 'function') sonra();
    };
    // "kelime1, kelime2 ; mevzuat adı" — virgül: her biri ayrı (öbek olabilir) aranan ifade; noktalı virgülden sonrası: mevzuat adı
    function ayristir(q) {
        const [a, ...r] = String(q || '').split(';'); const mev = sade(r.join(' ')).replace(/\s+/g, ' ').trim();
        const ham = sade(a).trim();
        const parcalar = ham.includes(',') ? ham.split(',').map(x => x.replace(/\s+/g, ' ').trim()) : ham.split(/\s+/);
        return { terimler: [...new Set(parcalar.filter(t => t.length >= 2))], mev };
    }
    function mevUyar(m, f) { const ad = sade(m.mevzuat_adi); return f.split(' ').filter(Boolean).every(w => ad.includes(w)); }
    function kapsamIdx() {
        const f = S.mevFiltre || '';
        if (f) return DB().map((m, i) => mevUyar(m, f) ? i : -1).filter(i => i >= 0);
        return S.tum ? DB().map((m, i) => i) : [S.mi];
    }
    window.okAraAyristir = ayristir;
    let _gec = null;
    window.okAraGec = function () { clearTimeout(_gec); _gec = setTimeout(okAraYap, 180); };
    function okAraYap() {
        const q = document.getElementById('okAra').value;
        S.tum = document.getElementById('okTum').checked;
        const p = ayristir(q); S.terimler = p.terimler; S.mevFiltre = p.mev;
        if (S.sekme !== 'ara') S.sekme = 'ara';
        const kap = kapsamIdx();
        if (p.mev && kap.length && !kap.includes(S.mi)) { okMevzuatSec(kap[0]); return; }
        vurgulaVeListele();
    }
    function vurgulaVeListele() {
        vurgula(); okSekmeCiz();
    }
    function snippet(g, T) {
        const sd = g.sade; let k = -1; T.forEach(t => { const p = sd.indexOf(t); if (p >= 0 && (k < 0 || p < k)) k = p; });
        if (k < 0) k = 0; const a = Math.max(0, k - 45), b = Math.min(g.duz.length, k + 110);
        let h = ''; const seg = g.duz.slice(a, b), ss = sd.slice(a, b), mk = new Array(seg.length).fill(false);
        T.forEach(t => { let x = 0; while ((x = ss.indexOf(t, x)) >= 0) { for (let j = x; j < x + t.length; j++) mk[j] = true; x += t.length; } });
        for (let j = 0; j < seg.length; j++) { const c = esc(seg[j]); h += mk[j] && !mk[j - 1] ? '<mark>' + c : (!mk[j] && mk[j - 1] ? '</mark>' + c : c); } if (mk[seg.length - 1]) h += '</mark>';
        return (a > 0 ? '…' : '') + h.replace(/\n/g, ' ') + (b < g.duz.length ? '…' : '');
    }
    function sonucListesi() {
        const T = S.terimler, L = document.getElementById('okListe');
        if (!T.length && S.mevFiltre) {
            const kk = kapsamIdx();
            L.innerHTML = (kk.length ? `<div style="padding:6px 10px;font-size:.74rem;color:var(--text-muted);">${kk.length} mevzuat uygulamada kayıtlı</div>` + kk.map(i => `<div class="ok-it" onclick="okMevzuatSec(${i})"><b>${esc(DB()[i].mevzuat_adi)}</b></div>`).join('') : '')
                + '<div id="okDizin"></div>';
            dizinBolumuDoldur();
            return;
        }
        if (!T.length) { L.innerHTML = '<div style="padding:12px;font-size:.8rem;color:var(--text-muted);">Yukarıya kelime yazın: eşleşen maddeler burada listelenir, tıklayınca sağda o maddeye gidilir. Enter: sonraki eşleşme, Shift+Enter: önceki.</div>'; return; }
        const hepsi = [];
        const kapsam = kapsamIdx();
        kapsam.forEach(mi => {
            const gl = mi === S.mi ? S.g : girdiler(DB()[mi]);
            gl.forEach((g, gi) => { if (g.baslik) return; if (T.every(t => g.sade.includes(t))) hepsi.push({ mi, gi, g }); });
        });
        const sinir = 150;
        const dizinKapi = S.mevFiltre ? '<div id="okDizin"></div>' : '';
        L.innerHTML = (hepsi.length ? `<div style="padding:6px 10px;font-size:.74rem;color:var(--text-muted);">${hepsi.length} madde${hepsi.length > sinir ? ' (ilk ' + sinir + ' gösteriliyor)' : ''}</div>` : '<div style="padding:12px;font-size:.8rem;">Tüm kelimeleri birlikte içeren madde yok. Daha az kelime deneyin.</div>')
            + hepsi.slice(0, sinir).map(r => `<div class="ok-it" onclick="okSonucAc(${r.mi},${r.gi})">${kapsam.length > 1 ? '<div style="font-size:.7rem;color:var(--text-muted);">' + esc(DB()[r.mi].mevzuat_adi) + '</div>' : ''}<b>${esc(r.g.etiket)}</b><br>${snippet(r.g, T)}</div>`).join('') + dizinKapi;
        if (S.mevFiltre) dizinBolumuDoldur();
    }
    // mevzuat.gov.tr'deki TÜM mevzuatın ad dizini (GitHub Actions üretir); ';' sonrası ad buradan da aranır, seçilen resmî sayfada açılır
    let _dizin = null, _dizinHata = '';
    async function dizinYukle() {
        if (_dizin) return _dizin;
        let sahip = 'hamzakivrak', depo = 'DayanakBul';
        try { const g = (localStorage.getItem('gh_repo') || '').trim().replace(/^https?:\/\/github\.com\//i, '').split('/'); if (g.length >= 2 && g[0] && g[1]) { sahip = g[0]; depo = g[1]; } } catch (e) { /* */ }
        try {
            const r = await fetch(`https://raw.githubusercontent.com/${sahip}/${depo}/mevzuat-dizini/dizin.json`, { cache: 'default' });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const j = await r.json(); _dizin = (j.kayitlar || []).map(k => ({ ad: k[0], sade: sade(k[0]), no: k[1], tur: k[2], tertip: k[3] }));
            _dizinHata = '';
        } catch (e) { _dizinHata = String(e.message || e); _dizin = null; }
        return _dizin;
    }
    async function dizinBolumuDoldur() {
        const kutu = document.getElementById('okDizin'); if (!kutu) return;
        const f = S.mevFiltre; if (!f) { kutu.innerHTML = ''; return; }
        kutu.innerHTML = '<div style="padding:8px 10px;font-size:.76rem;color:var(--text-muted);">🌐 mevzuat.gov.tr dizini aranıyor…</div>';
        const d = await dizinYukle();
        const k2 = document.getElementById('okDizin'); if (!k2 || S.mevFiltre !== f) return;   // arama bu arada değişti
        if (!d) { k2.innerHTML = '<div style="padding:8px 10px;font-size:.76rem;color:var(--text-muted);border-top:1px solid var(--border);">🌐 Tüm mevzuat dizini henüz oluşturulmadı (GitHub → Actions → "Mevzuat Güncelle" bir kez çalıştırılınca hazırlanır).</div>'; return; }
        const w = f.split(' ').filter(Boolean);
        const yerel = new Set(DB().map(m => sade(m.mevzuat_adi)));
        const bul = d.filter(x => w.every(t => x.sade.includes(t)) && !yerel.has(x.sade));
        const goster = bul.slice(0, 80);
        k2.innerHTML = `<div style="padding:7px 10px;font-size:.76rem;font-weight:700;color:var(--text-muted);border-top:2px solid var(--border);">🌐 mevzuat.gov.tr — ${bul.length} mevzuat${bul.length > 80 ? ' (ilk 80)' : ''}</div>`
            + goster.map((x, i) => `<div class="ok-it" onclick="okDizinAc(${d.indexOf(x)})">${esc(x.ad)}<div style="font-size:.68rem;color:var(--text-muted);">resmî sayfada aç ↗</div></div>`).join('');
    }
    window.okDizinAc = function (i) {
        const x = (_dizin || [])[i]; if (!x || !window.mevzuatUrlAc) return;
        window.mevzuatUrlAc(`https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=${encodeURIComponent(x.no)}&MevzuatTur=${encodeURIComponent(x.tur)}&MevzuatTertip=${encodeURIComponent(x.tertip)}`);
    };
    window.okSonucAc = function (mi, gi) {
        const git = () => maddeyeGit(gi, true);
        if (mi !== S.mi) okMevzuatSec(mi, () => setTimeout(git, 30)); else git();
    };
    function maddeListesi() {
        document.getElementById('okListe').innerHTML = S.g.map((g, i) => g.baslik ? `<div class="ok-it" style="font-weight:700;" onclick="okGit(${i})">${esc(g.etiket)}</div>` : `<div class="ok-it" onclick="okGit(${i})">${esc(g.etiket)}<span style="color:var(--text-muted)"> — ${esc((g.satirlar[0] || { t: '' }).t.replace(/^\(\d+\)\s*/, '').slice(0, 60))}</span></div>`).join('');
    }
    window.okGit = i => maddeyeGit(i, false);
    function yerListesi() {
        const y = yerimleri(), L = document.getElementById('okListe');
        L.innerHTML = y.length ? y.map((r, k) => `<div class="ok-it" style="display:flex;gap:6px;align-items:flex-start;"><div style="flex:1" onclick="okYerAc(${k})"><div style="font-size:.7rem;color:var(--text-muted);">${esc(r.mev)}</div><b>${esc(r.etiket)}</b></div><button class="ok-btn" onclick="okYerSil(${k})" title="Yer imini kaldır">✕</button></div>`).join('')
            : '<div style="padding:12px;font-size:.8rem;color:var(--text-muted);">Henüz yer imi yok. Sağdaki maddelerde ☆ simgesine tıklayın; yer imleri bu cihazda saklanır.</div>';
    }
    window.okYerAc = function (k) {
        const r = yerimleri()[k]; if (!r) return;
        const mi = DB().findIndex(m => m.mevzuat_adi === r.mev); if (mi < 0) return;
        const git = () => { const gi = S.g.findIndex(g => g.etiket === r.etiket); if (gi >= 0) maddeyeGit(gi, false); };
        if (mi !== S.mi) okMevzuatSec(mi, () => setTimeout(git, 30)); else git();
    };
    window.okYerSil = function (k) { const y = yerimleri(); y.splice(k, 1); yerimiYaz(y); metniCiz(); okSekmeCiz(); };
    window.okYerimi = function (i) {
        const mev = DB()[S.mi], g = S.g[i]; if (!g) return;
        const y = yerimleri(), k = y.findIndex(r => r.mev === mev.mevzuat_adi && r.etiket === g.etiket);
        if (k >= 0) y.splice(k, 1); else y.push({ mev: mev.mevzuat_adi, etiket: g.etiket });
        yerimiYaz(y);
        const s = S.marks.length ? S.mi_ : -1; const sy = document.getElementById('okSag').scrollTop;
        metniCiz(); document.getElementById('okSag').scrollTop = sy; okSekmeCiz();
    };
    window.okKopyala = async function (i, btn) {
        const g = S.g[i]; if (!g) return; const mev = DB()[S.mi];
        const t = mev.mevzuat_adi + ' — ' + g.etiket + '\n' + g.duz;
        try { await navigator.clipboard.writeText(t); } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e2) { /* */ } ta.remove(); }
        const o = btn.textContent; btn.textContent = '✔'; setTimeout(() => btn.textContent = o, 1100);
    };
    window.okAramaTemizle = function () { document.getElementById('okAra').value = ''; S.terimler = []; vurgulaVeListele(); };
    function okSekmeCiz() {
        ['Ara', 'Madde', 'Yer'].forEach(x => document.getElementById('okSk' + x).classList.toggle('on', ({ ara: 'Ara', madde: 'Madde', yer: 'Yer' })[S.sekme] === x));
        if (S.sekme === 'ara') sonucListesi(); else if (S.sekme === 'madde') maddeListesi(); else yerListesi();
        sayiGuncelle();
    }
    window.okSekme = function (s) { S.sekme = s; okSekmeCiz(); };
    window.okKapat = function () { document.getElementById('okOverlay').style.display = 'none'; };
    let _son = { ad: '', metin: '' };
    // Resmî sayfa: o an okunan mevzuat (ve son gidilen madde) için açılır
    window.okResmiAc = function (sekmede) { const m = DB()[S.mi]; if (orijinalGit && m) orijinalGit(m.mevzuat_adi, S.odak || '', !!sekmede); };

    function ilkParca(metin) { return sade(String(metin || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 70); }
    // Dışarıdan çağrı: mevzuat adı + (varsa) hükmün metni
    window.mevzuatOkuyucuAc = function (mevzuatAdi, metin) {
        iskelet(); mevSecimiDoldur(); _son = { ad: mevzuatAdi, metin };
        const norm = s => sade(String(s || '')).replace(/[^a-z0-9]+/g, ' ').trim();
        const n = norm(mevzuatAdi);
        let mi = DB().findIndex(m => norm(m.mevzuat_adi) === n);
        if (mi < 0) mi = DB().findIndex(m => { const a = norm(m.mevzuat_adi); return n && (a.includes(n) || n.includes(a)); });
        if (mi < 0) mi = 0;
        document.getElementById('okOverlay').style.display = 'flex';
        document.getElementById('okAra').value = ''; S.terimler = []; S.sekme = metin ? 'madde' : 'ara';
        okMevzuatSec(mi, () => {
            const p = ilkParca(metin);
            if (p.length > 12) {
                const w = p.split(' ').slice(0, 6).join(' ');
                const gi = S.g.findIndex(g => !g.baslik && g.sade.replace(/\s+/g, ' ').includes(w));
                if (gi >= 0) setTimeout(() => maddeyeGit(gi, false), 60);
            }
        });
    };
    // Dışarıdan: arama kutusu metniyle aç ("kelime, kelime ; mevzuat adı")
    window.mevzuatOkuyucuAra = function (q, resmi) {
        const p = ayristir(q);
        let mi = p.mev ? DB().findIndex(m => mevUyar(m, p.mev)) : -1;
        if (resmi) { const m = DB()[mi >= 0 ? mi : 0]; if (orijinalGit && m) orijinalGit(m.mevzuat_adi, ''); return; }
        window.mevzuatOkuyucuAc(mi >= 0 ? DB()[mi].mevzuat_adi : (DB()[S.mi] || DB()[0] || {}).mevzuat_adi, '');
        document.getElementById('okAra').value = q; S.sekme = 'ara'; okAraYap();
    };
    window.mevzuatKaynaginaGit = function (ad, metin) {
        if (DB().length) window.mevzuatOkuyucuAc(ad, metin); else if (orijinalGit) orijinalGit(ad, metin);
    };
    window.mevzuatKaynaginaGitPencere = orijinalGit;
})();
