require('dotenv').config();
const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Supabase İstemci Bağlantısı
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
    console.error("❌ HATA: .env dosyasındaki Supabase bilgileri eksik veya hatalı!");
    process.exit(1);
}
const supabase = createClient(supabaseUrl, supabaseKey);

// Yüksek kaliteli çizim verileri (Base64 formatında büyük stringler) aktarılacağı için 
// express'in varsayılan 100kb olan limitini 50mb'a çıkartıyoruz.
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Statik dosyaları (HTML, CSS, JS) dışarıya açıyoruz
app.use(express.static(path.join(__dirname, 'public')));

/* ==========================================
   🎨 API ENDPOINT'LERİ (VERİ TRAFİĞİ)
========================================== */

/**
 * 1. GET /api/cizimler
 * Galerideki tüm çizimleri en son yüklenenden eskiye doğru sıralı getirir.
 */
app.get('/api/cizimler', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('cizimler')
            .select('*')
            .order('olusturulma_tarihi', { ascending: false });

        if (error) throw error;
        return res.status(200).json(data);
    } catch (hata) {
        console.error("Galeri yükleme hatası:", hata.message);
        return res.status(500).json({ error: "Çizimler getirilirken bir sunucu hatası oluştu." });
    }
});

/**
 * 2. POST /api/cizimler
 * Yeni yapılan bir çizimi ve başlığını veritabanına kaydeder.
 */
app.post('/api/cizimler', async (req, res) => {
    const { baslik, cizen_kisi, resim_data } = req.body;

    // Temel validasyon (Veri bütünlüğü kontrolü)
    if (!baslik || !resim_data) {
        return res.status(400).json({ error: "Eksik veri: Başlık ve çizim verisi zorunludur." });
    }

    try {
        const { data, error } = await supabase
            .from('cizimler')
            .insert([
                { 
                    baslik: baslik, 
                    cizen_kisi: cizen_kisi || 'Anonim Ressam', 
                    resim_data: resim_data 
                }
            ])
            .select();

        if (error) throw error;
        return res.status(201).json({ success: true, message: "Çiziminiz başarıyla galeriye eklendi!", data: data[0] });
    } catch (hata) {
        console.error("Çizim kaydetme hatası:", hata.message);
        return res.status(500).json({ error: "Çizim kaydedilirken sunucu hatası meydana geldi." });
    }
});

/**
 * 3. POST /api/cizimler/:id/begeni
 * Belirli bir çizime beğeni ekler veya zaten beğenilmişse beğeniyi geri çeker.
 * SQL tetikleyicimiz arka planda begeni_sayisi'nı otomatik senkronize edecektir.
 */
app.post('/api/cizimler/:id/begeni', async (req, res) => {
    const cizimId = req.params.id;
    // Gerçek bir IP kontrolü veya kullanıcı oturumu olmadığı için, istemci tarafında 
    // yerel hafızada (localStorage) üreteceğimiz benzersiz bir cihaz kimliğini (fingerprint) kullanacağız.
    const { cihaz_id } = req.body; 

    if (!cihaz_id) {
        return res.status(400).json({ error: "İşlem reddedildi: Cihaz kimliği doğrulanamadı." });
    }

    try {
        // Önce kullanıcının bu resmi daha önce beğenip beğenmediğini kontrol edelim
        const { data: mevcutBegeni, error: kontrolHasi } = await supabase
            .from('begeniler')
            .select('*')
            .eq('cizim_id', cizimId)
            .eq('ip_adresi', cihaz_id)
            .maybeSingle();

        if (kontrolHasi) throw kontrolHasi;

        if (mevcutBegeni) {
            // Kullanıcı zaten beğenmiş -> Beğeniyi GERİ ÇEK (Delete)
            const { error: silmeHatasi } = await supabase
                .from('begeniler')
                .delete()
                .eq('cizim_id', cizimId)
                .eq('ip_adresi', cihaz_id);

            if (silmeHatasi) throw silmeHatasi;
            return res.status(200).json({ status: "unliked", message: "Beğeni geri çekildi." });
        } else {
            // Kullanıcı henüz beğenmemiş -> YENİ BEĞENİ EKLE (Insert)
            const { error: eklemeHatasi } = await supabase
                .from('begeniler')
                .insert([{ cizim_id: cizimId, ip_adresi: cihaz_id }]);

            if (eklemeHatasi) throw eklemeHatasi;
            return res.status(200).json({ status: "liked", message: "Çizim beğenildi!" });
        }
    } catch (hata) {
        console.error("Beğeni işlemi hatası:", hata.message);
        return res.status(500).json({ error: "Beğeni işlemi sırasında bir hata oluştu." });
    }
});

// Sunucuyu ayağa kaldırıyoruz
app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`🚀 PaintDock Sunucusu ${PORT} Portu Üzerinde Aktif!`);
    console.log(`🌐 Dünyayı boyamak için hazır: http://localhost:${PORT}`);
    console.log(`====================================================`);
});