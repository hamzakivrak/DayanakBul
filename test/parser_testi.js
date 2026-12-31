// Ayrıştırıcının bilinen tuzaklara yeniden düşmediğini denetler. Çalıştırma: node test/parser_testi.js
const fs = require('fs'), path = require('path'), P = require('../parser.js');
let kaldi = 0;
const kontrol = (ad, ok, bilgi) => { console.log((ok ? 'GEÇTİ ' : 'KALDI ') + ad + (ok ? '' : ' → ' + JSON.stringify(bilgi))); if (!ok) kaldi++; };
const oku = t => P.parseMevzuatText('Deneme Yönetmeliği.txt', t);
const G = 'Amaç\nMADDE 1 – (1) Bu Yönetmeliğin amacı usulleri belirlemektir.\n\nYürütme\nMADDE 2 – (1) Bu Yönetmelik hükümlerini Bakan yürütür.\n';

// 1) Ek başlığı SANILMAMASI gereken cümleler
for (const c of ['Ek 3 üncü maddede belirtilen yıllık izin ücreti için uygulanır.', 'Ek 5 inci madde yürürlükten kaldırılmıştır.', 'Ek ve Değişiklik Getiren Yönetmeliği Yürürlüğe Koyan Kararnamenin',
    'Ek-1’deki örneğine uygun düzenlenir.', 'EK-2 ve EK-3 birlikte değerlendirilir.', 'Ek 1, 2 ve 3 numaralı formlar kullanılır.']) {
    const m = oku(G + c + '\n\nGeçici Madde 1 – (1) Geçici hüküm.\n');
    kontrol('cümle ek değil: ' + c.slice(0, 40), m.ekler.length === 0 && (/Değişiklik Getiren/.test(c) || m.maddeler.some(x => x.madde_no === 'Geçici 1')), [m.ekler.map(e => e.ek_no), m.maddeler.map(x => x.madde_no)]);
}
// 2) Ek başlığı OLMASI gerekenler
for (const [c, no] of [['EK-1', 'EK-1'], ['EK – 2', 'EK-2'], ['Ek-3a Açıklama', 'EK-3A'], ['EK-IV TABLOLAR', 'EK-IV'], ['Ek- 1a', 'EK-1A'], ['(Değişik:RG-27/12/2025-33120) Ek- 3c', 'EK-3C'], ['Ek-5 için tıklayınız.', 'EK-5'], ['EK-2 (Değişik:RG-1/1/2025-32000)', 'EK-2']]) {
    const m = oku(G + '\n' + c + '\nÖrnek satır metni.\n');
    kontrol('ek başlığı: ' + c, m.ekler.length === 1 && m.ekler[0].ek_no === no, m.ekler.map(e => e.ek_no));
}
// 3) Madde başlıkları ve özel maddeler
{
    const m = oku('Amaç\nMADDE 1 – (1) Birinci hüküm.\nKapsam\nMADDE 2 – (1) İkinci hüküm.\nMADDE 25/A – (1) Harfli madde.\nGeçiş hükmü\nGEÇİCİ MADDE 1 – (1) Geçici.\n');
    kontrol('madde numaraları', m.maddeler.map(x => x.madde_no).join() === '1,2,25/A,Geçici 1', m.maddeler.map(x => x.madde_no));
    kontrol('başlık öncekine yapışmıyor', m.maddeler[1].ust_baslik === 'Kapsam' && !JSON.stringify(m.maddeler[0]).includes('Kapsam'), m.maddeler[0]);
}
for (const c of ['Madde 1-e’de öngörüldüğü gibi yapılır.', 'Madde 2-b1/iii, Madde 2-b2/i geçerlidir.', 'Madde 2-b ila Madde 2-e’deki önlemler alınır.']) {
    const m = oku(G + c + '\n'); kontrol('atıf cümlesi madde değil: ' + c.slice(0, 34), m.maddeler.length === 2, m.maddeler.map(x => x.madde_no));
}
{
    const m = oku(G + '1 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN\nYÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE\nGeçici Madde 10\n17/4/2020\n122\n');
    kontrol('değişiklik tarihçesi madde değil', m.maddeler.length === 2 && !m.ekler.length, m.maddeler.map(x => x.madde_no));
}
// 4) Kuşku denetimi hatalı kaydı yakalıyor, veritabanının tamamı temiz
kontrol('kuşku denetimi yakalıyor', P.yapiDenetle({ maddeler: [], ekler: [{ ek_no: 'EK-3', baslik: 'üncü maddede belirtilen', maddeler: [] }] }).length === 1);
const db = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'mevzuat_veritabani.json'), 'utf8'));
const kusku = db.flatMap(m => P.yapiDenetle(m).map(u => m.mevzuat_adi.slice(0, 40) + ' › ' + u));
kontrol(`veritabanı (${db.length} mevzuat) temiz`, !kusku.length, kusku);
console.log(kaldi ? kaldi + ' denetim KALDI' : 'Tüm denetimler geçti'); process.exit(kaldi ? 1 : 0);
