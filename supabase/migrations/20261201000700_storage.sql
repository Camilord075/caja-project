-- Storage (design.md §6.1): buckets y políticas sobre storage.objects.
-- productos: público para leer por URL; solo admin escribe.
-- recibos: privado; cada usuario sube en su carpeta (<uid>/...); lo leen el dueño y los admin; nadie lo borra.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('productos', 'productos', true, 1048576, array['image/webp', 'image/jpeg']),
  ('recibos', 'recibos', false, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------- productos ----------
-- Lectura de metadatos solo para admin (la API la necesita para reemplazar y borrar);
-- el público descarga por la URL pública del bucket sin pasar por estas políticas.
create policy productos_objetos_select on storage.objects for select to authenticated
  using (bucket_id = 'productos' and (select interno.es_admin()));
create policy productos_objetos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'productos' and (select interno.es_admin()));
create policy productos_objetos_update on storage.objects for update to authenticated
  using (bucket_id = 'productos' and (select interno.es_admin()))
  with check (bucket_id = 'productos' and (select interno.es_admin()));
create policy productos_objetos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'productos' and (select interno.es_admin()));

-- ---------- recibos ----------
create policy recibos_objetos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'recibos'
              and (select interno.perfil_activo())
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy recibos_objetos_select on storage.objects for select to authenticated
  using (bucket_id = 'recibos'
         and (select interno.perfil_activo())
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select interno.es_admin())));
-- Sin políticas de update ni delete: los recibos no se modifican ni se borran.
