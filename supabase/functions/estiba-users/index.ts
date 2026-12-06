/** Administración de usuarios de ESTIBA. Desplegar como Edge Function estiba-users.
 * Los secretos permanecen en el servidor; se valida cada JWT con Supabase Auth.
 * No requiere librerías externas ni dependencias CDN.
 */
const projectUrl = Deno.env.get("SUPABASE_URL")!;
const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publicKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const origins = (Deno.env.get("ESTIBA_ALLOWED_ORIGINS") || "").split(",").map(x => x.trim()).filter(Boolean);
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  const cors: Record<string, string> = {
    "Access-Control-Allow-Origin": origins.length ? (origins.includes(origin) ? origin : origins[0]) : "*",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json"
  };
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), {status, headers: cors});
  if (req.method === "OPTIONS") return new Response("ok", {headers: cors});
  if (req.method !== "POST") return reply({error: "Método no permitido."}, 405);
  if (origins.length && origin && !origins.includes(origin)) return reply({error: "Origen no autorizado."}, 403);
  async function api(path: string, method = "GET", body?: unknown, token = secret) {
    const response = await fetch(projectUrl + path, {
      method,
      headers: {apikey: secret, Authorization: "Bearer " + token, "Content-Type": "application/json", Prefer: "return=representation"},
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) throw new Error(data?.message || data?.msg || data?.error_description || "No se pudo actualizar la cuenta.");
    return data;
  }
  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply({error: "Falta sesión autenticada."}, 401);
    const authResponse = await fetch(projectUrl + "/auth/v1/user", {headers: {apikey: publicKey, Authorization: authorization}});
    if (!authResponse.ok) return reply({error: "La sesión no es válida."}, 401);
    const actor = await authResponse.json();
    const actors = await api("/rest/v1/estiba_profiles?id=eq." + encodeURIComponent(actor.id) + "&select=id,role,active");
    if (!actors?.[0]?.active || actors[0].role !== "Gerente") return reply({error: "Solo gerencia puede gestionar cuentas."}, 403);
    const input = await req.json();
    const id = String(input.id || "");
    const name = String(input.name || "").trim();
    const email = String(input.email || "").trim().toLowerCase();
    const role = String(input.role || "");
    const active = input.active !== false;
    const password = String(input.password || "");
    if (name.length < 2 || name.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !["Gerente", "Coordinador", "Logístico"].includes(role)) return reply({error: "Completa nombre, correo y uno de los tres perfiles."}, 400);
    if ((!id || password) && password.length < 8) return reply({error: "La contraseña debe tener al menos 8 caracteres."}, 400);
    if (id === actor.id && (!active || role !== "Gerente")) return reply({error: "Conserva tu propia cuenta de gerente activa."}, 400);
    if (!id) {
      const created = await api("/auth/v1/admin/users", "POST", {email, password, email_confirm: true});
      const newId = created.id || created.user?.id;
      if (!newId) throw new Error("Auth no devolvió el identificador de la nueva cuenta.");
      try {
        await api("/rest/v1/estiba_profiles", "POST", {id: newId, name, email, role, active});
      } catch (e) {
        // Compensa un alta incompleta; nunca deja una cuenta con privilegios por defecto.
        try { await api("/auth/v1/admin/users/" + newId, "DELETE"); } catch { /* Requiere revisión en Auth si fallara la compensación. */ }
        throw e;
      }
      return reply({ok: true, id: newId}, 201);
    }
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({error: "Identificador de cuenta inválido."}, 400);
    const profiles = await api("/rest/v1/estiba_profiles?id=eq." + encodeURIComponent(id) + "&select=*");
    const previous = profiles?.[0];
    if (!previous) return reply({error: "Cuenta no encontrada."}, 404);
    if (!Number.isSafeInteger(input.expected_version) || input.expected_version !== previous.version) return reply({error: "La cuenta cambió en otro equipo. Actualiza los datos antes de editarla."}, 409);
    if (role !== previous.role) {
      const assigned = await api("/rest/v1/estiba_projects?or=" + encodeURIComponent("(owner_id.eq." + id + ",storekeeper_id.eq." + id + ")") + "&select=id");
      if (assigned?.length) return reply({error: "Reasigna primero las obras de esta persona antes de cambiar su perfil."}, 409);
    }
    const profileUpdate = {name, email, role, active, version: previous.version + 1, updated_at: new Date().toISOString()};
    // El perfil desactivado bloquea inmediatamente RLS, incluso con un JWT anterior.
    const updated = await api("/rest/v1/estiba_profiles?id=eq." + encodeURIComponent(id) + "&version=eq." + previous.version, "PATCH", profileUpdate);
    if (!updated?.length) return reply({error: "La cuenta cambió en otro equipo. Actualiza e inténtalo nuevamente."}, 409);
    try {
      await api("/auth/v1/admin/users/" + id, "PUT", {email, ...(password ? {password} : {}), ban_duration: active ? "none" : "876000h"});
    } catch (e) {
      // La edición de Auth no forma parte de una transacción SQL: se revierte el perfil.
      await api("/rest/v1/estiba_profiles?id=eq." + encodeURIComponent(id) + "&version=eq." + profileUpdate.version, "PATCH", {...previous, version: profileUpdate.version + 1, updated_at: new Date().toISOString()});
      throw e;
    }
    return reply({ok: true, id});
  } catch (e) {
    return reply({error: e instanceof Error ? e.message : "No se pudo procesar la cuenta."}, 400);
  }
});
