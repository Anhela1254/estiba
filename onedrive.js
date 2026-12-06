"use strict";
// Cliente público de Microsoft Graph. El token de acceso vive en memoria.
const Drive = (() => {
  const cfg = "estiba.microsoft.client",
    pending = "estiba.microsoft.pkce",
    scope = "https://graph.microsoft.com/Files.ReadWrite.AppFolder";
  const endpoint = "https://login.microsoftonline.com/common/oauth2/v2.0/";
  let access = "",
    expires = 0;
  const base64url = (b) =>
    btoa(String.fromCharCode(...new Uint8Array(b)))
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
  const redirect = () => location.origin + location.pathname;
  function clear() {
    access = "";
    expires = 0;
    sessionStorage.removeItem(pending);
  }
  function ready() {
    return !!access && Date.now() < expires;
  }
  function client() {
    return localStorage.getItem(cfg) || "";
  }
  function configure(id) {
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))
      throw Error("El ID de aplicación debe tener formato UUID.");
    clear();
    localStorage.setItem(cfg, id);
  }
  async function connect(user) {
    if (!client())
      throw Error(
        "El administrador debe configurar el ID de aplicación en Documentos.",
      );
    if (
      location.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(location.hostname)
    )
      throw Error(
        "Para conectar Microsoft, abre DAHEMI desde HTTPS o localhost.",
      );
    const verifier = random(),
      state = random(),
      uri = redirect(),
      challenge = base64url(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(verifier),
        ),
      );
    sessionStorage.setItem(
      pending,
      JSON.stringify({
        state,
        verifier,
        uri,
        user,
        client: client(),
        created: Date.now(),
      }),
    );
    const params = new URLSearchParams({
      client_id: client(),
      response_type: "code",
      redirect_uri: uri,
      response_mode: "query",
      scope,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    location.assign(endpoint + "authorize?" + params);
  }
  async function callback(user) {
    const query = new URLSearchParams(location.search),
      raw = sessionStorage.getItem(pending);
    if (!raw || (!query.has("code") && !query.has("error"))) return false;
    const req = JSON.parse(raw);
    sessionStorage.removeItem(pending);
    history.replaceState(null, "", location.pathname);
    if (
      req.user !== user ||
      query.get("state") !== req.state ||
      Date.now() - req.created > 900000
    )
      throw Error("La solicitud de Microsoft expiró. Vuelve a conectar.");
    if (query.get("error")) throw Error("Microsoft no autorizó la conexión.");
    const response = await fetch(endpoint + "token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: req.client,
        grant_type: "authorization_code",
        code: query.get("code"),
        redirect_uri: req.uri,
        code_verifier: req.verifier,
        scope,
      }),
    });
    if (!response.ok)
      throw Error(
        "No se pudo conectar. Comprueba el ID y la URI de redirección SPA.",
      );
    const data = await response.json();
    access = data.access_token;
    expires = Date.now() + (data.expires_in - 60) * 1000;
    return true;
  }
  async function graph(path, opts = {}) {
    if (!ready()) throw Error("Conecta OneDrive antes de cargar el documento.");
    const r = await fetch("https://graph.microsoft.com/v1.0/me/drive/" + path, {
      ...opts,
      headers: { Authorization: "Bearer " + access, ...opts.headers },
    });
    if (r.status === 401) clear();
    return r;
  }
  async function upload(project, file, docId) {
    const app = await graph("special/approot");
    if (!app.ok)
      throw Error("Revisa el permiso de carpeta de aplicación en OneDrive.");
    const parent = (await app.json()).id,
      folder = "Obra-" + project.id,
      path = "items/" + encodeURIComponent(parent);
    let res = await graph(path + ":/" + encodeURIComponent(folder));
    if (res.status === 404) {
      res = await graph(path + "/children", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: folder,
          folder: {},
          "@microsoft.graph.conflictBehavior": "fail",
        }),
      });
      if (res.status === 409)
        res = await graph(path + ":/" + encodeURIComponent(folder));
    }
    if (!res.ok) throw Error("No se pudo abrir la carpeta de la obra.");
    const f = await res.json(),
      filename =
        docId + "-" + file.name.replace(/[^\p{L}\p{N}. _-]/gu, "_").slice(-100);
    const result = await graph(
      "items/" +
        encodeURIComponent(f.id) +
        ":/" +
        encodeURIComponent(filename) +
        ":/content",
      {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      },
    );
    if (!result.ok)
      throw Error(
        "La carga falló. Verifica los permisos y el espacio de OneDrive.",
      );
    return (await result.json()).webUrl;
  }
  return { configure, connect, callback, ready, client, clear, upload };
})();
