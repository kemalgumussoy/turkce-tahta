# Türkçe tahtası

Her Türkçe dersinin tahta fotoğrafını, konusunu ve ödevini gün gün saklayan site.
Bağlantıyı bilen herkes görür; fotoğrafı yalnızca izin verdiğin kişiler ekler.

## Kurulum (bir kez)

1. **Veritabanı:** Supabase'de projeni aç, **SQL Editor**'e `kurulum.sql` dosyasının tamamını yapıştır, **Run**'a bas.
2. **Hesap:** **Authentication > Users > Add user > Create new user** ile e-posta ve şifre gir, "Auto Confirm User" işaretli olsun.
3. **İzin:** SQL Editor'de, e-postayı değiştirerek çalıştır:

   ```sql
   insert into public.tahta_editorler (user_id)
   select id from auth.users where email = 'ogretmen@ornek.com'
   on conflict do nothing;
   ```

   Başka biri de ekleyecekse 2. ve 3. adımı onun için tekrarla.
4. **Yayın:** Dosyaları bir GitHub deposuna koy, **Settings > Pages**'ten `main` dalını seç.

Başka bir Supabase projesi kullanacaksan `config.js` içindeki adresi ve anon anahtarını değiştir.

## Bilmen gerekenler

- Fotoğraflar herkese açıktır. Tahtada öğrenci adı, not ya da yüz görünmemesine dikkat et.
- Fotoğraflar yüklenmeden önce küçültülür ve konum bilgisi silinir.
- Bir güne bağlantı vermek için adresin sonuna tarihi ekle: `#2027-01-04`
