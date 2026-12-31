// Fonction Supabase « lien-pdf » : donne un lien temporaire (1 heure) vers un PDF du compartiment privé R2.
// Elle vérifie d'abord, avec le compte de la personne connectée, qu'elle a le droit de lire ce document :
// les règles d'accès de la table « documents » s'appliquent (le MJ voit tout, les joueurs les documents ouverts).
//
// Secrets à créer dans Supabase › Edge Functions › Secrets :
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (clé R2 en LECTURE SEULE sur corvan-prive), R2_BUCKET = corvan-prive
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1";

const ORIGINES = ["https://tooloup.github.io"]; // le site ; ajoute ici une autre adresse si besoin
const DUREE = 3600; // secondes

function entetes(origine: string | null) {
  return {
    "Access-Control-Allow-Origin": origine && ORIGINES.includes(origine) ? origine : ORIGINES[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const reponse = (corps: unknown, statut: number, origine: string | null) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...entetes(origine), "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const origine = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: entetes(origine) });
  if (req.method !== "POST") return reponse({ erreur: "Méthode non permise" }, 405, origine);

  const jeton = req.headers.get("Authorization") ?? "";
  if (!jeton.startsWith("Bearer ")) return reponse({ erreur: "Non connecté" }, 401, origine);

  let id = "";
  try { id = String((await req.json()).document ?? ""); } catch { /* corps illisible */ }
  if (!/^[a-z0-9-]{1,64}$/.test(id)) return reponse({ erreur: "Document inconnu" }, 400, origine);

  // lecture avec le compte de la personne : la règle d'accès décide
  // clé publique du projet : l'ancienne « anon », ou la nouvelle « publishable »
  let cle = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!cle) { try { cle = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default ?? ""; } catch { /* */ } }
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, cle, {
    global: { headers: { Authorization: jeton } },
    auth: { persistSession: false },
  });
  const { data: { user } } = await sb.auth.getUser(jeton.slice(7));
  if (!user) return reponse({ erreur: "Non connecté" }, 401, origine);
  const { data: doc, error } = await sb.from("documents").select("fichier").eq("id", id).maybeSingle();
  if (error || !doc) return reponse({ erreur: "Ce document ne t'est pas ouvert." }, 403, origine);

  const r2 = new AwsClient({
    accessKeyId: Deno.env.get("R2_ACCESS_KEY_ID")!,
    secretAccessKey: Deno.env.get("R2_SECRET_ACCESS_KEY")!,
    service: "s3",
    region: "auto",
  });
  const chemin = doc.fichier.split("/").map(encodeURIComponent).join("/");
  const adresse = new URL(`https://${Deno.env.get("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com/${Deno.env.get("R2_BUCKET") ?? "corvan-prive"}/${chemin}`);
  adresse.searchParams.set("X-Amz-Expires", String(DUREE));
  const signee = await r2.sign(new Request(adresse, { method: "GET" }), { aws: { signQuery: true } });
  return reponse({ url: signee.url, expire: DUREE }, 200, origine);
});
