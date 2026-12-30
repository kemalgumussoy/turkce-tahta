-- Türkçe tahtası: veritabanı kurulumu.
-- Supabase > SQL Editor'e yapıştırıp Run'a bas. Tekrar çalıştırmak zararsızdır.

create table if not exists public.tahta_dersler (
  tarih       date primary key,
  konu        text not null check (char_length(konu) between 1 and 120),
  notlar      text not null default '' check (char_length(notlar) <= 4000),
  odev        text not null default '' check (char_length(odev) <= 2000),
  fotolar     text[] not null default '{}' check (cardinality(fotolar) <= 20),
  guncellendi timestamptz not null default now()
);

-- Fotoğraf ekleyebilen kişiler. Buraya yalnızca SQL Editor'den kişi eklenir.
create table if not exists public.tahta_editorler (
  user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.tahta_dersler   enable row level security;
alter table public.tahta_editorler enable row level security;

grant select on public.tahta_dersler to anon, authenticated;
grant insert, update, delete on public.tahta_dersler to authenticated;
grant select on public.tahta_editorler to authenticated;

drop policy if exists "tahta editor kendini gorur" on public.tahta_editorler;
create policy "tahta editor kendini gorur" on public.tahta_editorler
  for select to authenticated using (user_id = (select auth.uid()));

-- Dersleri herkes okur, yalnızca editörler değiştirir.
drop policy if exists "tahta herkes okur" on public.tahta_dersler;
create policy "tahta herkes okur" on public.tahta_dersler
  for select to anon, authenticated using (true);

drop policy if exists "tahta editor yazar" on public.tahta_dersler;
create policy "tahta editor yazar" on public.tahta_dersler
  for all to authenticated
  using      (exists (select 1 from public.tahta_editorler e where e.user_id = (select auth.uid())))
  with check (exists (select 1 from public.tahta_editorler e where e.user_id = (select auth.uid())));

-- Fotoğraf deposu: bağlantıyla herkes görür, en fazla 5 MB, yalnızca JPEG.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tahta', 'tahta', true, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "tahta editor foto" on storage.objects;
create policy "tahta editor foto" on storage.objects
  for all to authenticated
  using      (bucket_id = 'tahta' and exists (select 1 from public.tahta_editorler e where e.user_id = (select auth.uid())))
  with check (bucket_id = 'tahta' and exists (select 1 from public.tahta_editorler e where e.user_id = (select auth.uid())));
