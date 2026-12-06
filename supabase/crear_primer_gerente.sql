-- PRIMERO: crea la cuenta en Supabase > Authentication > Users > Add user.
-- DESPUÉS: cambia SOLO el correo y el nombre dentro del bloque y ejecútalo.
-- No requiere contraseñas dentro del SQL. El identificador se busca en Auth.
do $$
declare
 correo text := 'cambia-por-tu-correo@tuempresa.com';
 nombre text := 'Gerente de DAHEMI';
 usuario uuid;
begin
 select id into usuario from auth.users where lower(email)=lower(correo);
 if usuario is null then raise exception 'Primero crea esta cuenta en Authentication > Users: %',correo; end if;
 insert into public.estiba_profiles(id,name,email,role,active)
 values(usuario,nombre,lower(correo),'Gerente',true)
 on conflict(id) do update set name=excluded.name,email=excluded.email,role='Gerente',active=true,
 version=public.estiba_profiles.version+1,updated_at=now();
end $$;
