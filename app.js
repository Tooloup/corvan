// =====================================================================
//  Le Corvan — application des cartes (joueurs en présentiel + MJ)
// =====================================================================
const CFG = window.CORVAN_CONFIG || {};
const DEMO = !CFG.supabaseUrl || !CFG.supabaseAnonKey;
const RACINE = document.getElementById("racine");
const MOUVEMENT_REDUIT = matchMedia("(prefers-reduced-motion: reduce)").matches;

const ONGLETS_JOUEUR = [
  { id: "Personnage", icone: "i-perso" },
  { id: "Inventaire", icone: "i-sac" },
  { id: "Aventure", icone: "i-carte" },
  { id: "Aide de jeu", icone: "i-livre" },
];
// raccourcis « en partie » : chaque moment rassemble des rayons de plusieurs onglets
const MOMENTS = [
  { id: "combat", libelle: "En combat", icone: "i-epee", sous: ["Armes et équipements", "Caractéristiques des armes", "Actions de combat", "Règles · Combat", "Règles · Dégâts et santé", "Blessures critiques", "Règles · États", "Magie"] },
  { id: "voyage", libelle: "En voyage", icone: "i-chemin", sous: ["Activités d'exploration", "Règles · Voyages", "Objets d'aventure", "Marchandises", "Lieux", "Rencontres", "Incidents"] },
  { id: "repos", libelle: "Au repos et au fort", icone: "i-feu", sous: ["Recettes", "Forteresse", "Règles · Forteresse", "Règles · Progression", "Marchandises"] },
  { id: "perso", libelle: "Mon personnage", icone: "i-perso", sous: ["Peuple", "Profession", "Compétences", "Talents", "Magie", "Règles · Personnage", "Règles · Attributs"] },
  { id: "butin", libelle: "Ce que j'ai trouvé", icone: "i-coffre", sous: ["Trouvailles", "Artefacts", "Bric-à-brac", "Objets magiques inutiles", "Souvenirs", "Documents"] },
  // moment utilisé seulement par le carrefour
  { id: "equipement", libelle: "Équipement", icone: "i-epee", cache: true, sous: ["Armes et équipements", "Objets d'aventure", "Caractéristiques des armes"] },
];
const momentDe = (id) => MOMENTS.find((m) => m.id === id);

// carrefour d'accueil : la roue des médaillons, dans le sens des aiguilles d'une montre depuis le haut
const DESTINATIONS = [
  { id: "perso", court: "Personnage", libelle: "Personnage", sigle: "s-perso", texte: "Peuple, profession, talents, compétences et magie", cible: { rO: "Personnage", rS: "Tout" } },
  { id: "equipement", court: "Équipement", libelle: "Équipement", sigle: "s-epee", texte: "Armes, armures et objets d'aventure", cible: { rM: "equipement" } },
  { id: "exploration", court: "Exploration", libelle: "En exploration", sigle: "s-rose", texte: "Voyager, chasser, camper, affronter la route", cible: { rM: "voyage" } },
  { id: "combat", court: "Combat", libelle: "En combat", sigle: "s-lames", texte: "Ce qui sert quand le sang coule", cible: { rM: "combat" } },
  { id: "regles", court: "Règles", libelle: "Règles", sigle: "s-livre", texte: "Les règles, chapitre par chapitre", cible: { rO: "Aide de jeu", rS: "Règles" } },
  { id: "lieux", court: "Lieux", libelle: "Lieux", sigle: "s-tour", texte: "Les lieux que vous avez découverts", cible: { rO: "Aventure", rS: "Lieux" } },
  { id: "pnj", court: "PNJ", libelle: "PNJ", sigle: "s-masque", texte: "Les personnages croisés en chemin", cible: { rO: "Aventure", rS: "Personnages" } },
  { id: "chroniques", court: "Chroniques", libelle: "Chroniques", sigle: "s-sablier", texte: "L'histoire du Corvan, des premiers dieux à la fin de la Brume", special: "Frise chronologique" },
];
// aide de jeu visible par tous ; une règle de supplément ne l'est qu'une fois révélée par le MJ
const estAide = (c) => c.acces === "aide" || (c.acces === "supplement" && (estMJ() || etat.revelees?.has(c.id)));
const estCachee = (c) => c.acces === "supplement" && !etat.revelees?.has(c.id);
// « Règles » regroupe tous les rayons « Règles · chapitre »
const dansSous = (c, sous) => !sous || sous === "Tout" || (c.sous_onglet || "Divers") === sous || (sous === "Règles" && c.sous_onglet?.startsWith("Règles · "));

const ONGLETS_MJ = [
  { id: "catalogue", libelle: "Catalogue", icone: "i-paquet" },
  { id: "joueurs", libelle: "Joueurs", icone: "i-gens" },
  { id: "reglages", libelle: "Réglages", icone: "i-roue" },
];

const etat = {
  profil: null,
  cartes: new Map(),   // id -> carte
  faces: new Map(),    // id -> [faces]
  main: new Map(),     // id -> {quantite, source, recu_le}     (joueur)
  joueurs: [],         // profils (MJ)
  mains: new Map(),    // joueurId -> Map(carteId -> quantite) (MJ)
  reglages: {},
  vues: new Set(),
  onglet: "Personnage",
  sous: "Tout",
  moment: null,
  surHub: true,
  filtresOuverts: false,
  recherche: "",
  vueMJ: "catalogue",
  filtreMJ: { onglet: "Tout", sous: "", scenario: "", moment: "", paquet: "" },
  limite: 150,
};

// ---------------------------------------------------------------------
//  Utilitaires
// ---------------------------------------------------------------------
const $ = (sel, el = document) => el.querySelector(sel);
const attendre = (ms) => new Promise((r) => setTimeout(r, MOUVEMENT_REDUIT ? Math.min(ms, 30) : ms));
const echap = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plat = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const icone = (id, cls = "") => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
const sceau = (cls = "sceau") => `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><use href="#sceau"/></svg>`;
const urlImage = (cle, taille = "c") => `${DEMO ? "demo" : CFG.imagesUrl.replace(/\/$/, "")}/${taille}/${cle}.webp`;
const estMJ = () => etat.profil?.role === "mj";

function toast(texte, duree = 3200) {
  const t = document.getElementById("toast");
  t.textContent = texte;
  t.classList.add("visible");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("visible"), duree);
}

// Réglages propres à cet appareil : quand jouer le reveal, et confirmation avant de quitter le site
const lireReglage = (cle, defaut) => { try { return localStorage.getItem(cle) ?? defaut; } catch { return defaut; } };
const ecrireReglage = (cle, v) => { try { localStorage.setItem(cle, v); } catch { /* */ } };
// "premiere" (par défaut), "toujours" ou "jamais"
const modeReveal = () => lireReglage("corvan-reveal", lireReglage("corvan-reveal-toujours", "0") === "1" ? "toujours" : "premiere");
const confirmerSortie = () => lireReglage("corvan-confirmer-sortie", "1") === "1";
const REVEALS = [
  ["premiere", "À la première ouverture", "Une carte déjà découverte s'ouvre directement, face visible."],
  ["toujours", "À chaque ouverture", "La carte flotte et se retourne à chaque fois."],
  ["jamais", "Jamais", "Toutes les cartes s'ouvrent directement, face visible, sans animation de reveal."],
];
const caseReveal = () => `<fieldset class="choix-reveal"><legend>Reveal des cartes</legend>
  ${REVEALS.map(([v, t, d]) => `<label class="case"><input type="radio" name="reveal" value="${v}" ${modeReveal() === v ? "checked" : ""}><span><strong>${t}</strong>${d}</span></label>`).join("")}
  </fieldset>
  <label class="case"><input type="checkbox" id="confirmer-sortie" ${confirmerSortie() ? "checked" : ""}>
  <span><strong>Confirmer avant de quitter le site</strong>Le bouton retour du téléphone ramène d'abord à l'accueil, puis demande si tu veux vraiment partir.</span></label>`;
const brancherCaseReveal = (zone) => {
  zone.querySelectorAll('input[name="reveal"]').forEach((r) => r.addEventListener("change", () => {
    ecrireReglage("corvan-reveal", r.value);
    toast({ premiere: "Le reveal ne sera joué qu'à la première ouverture.", toujours: "Le reveal sera joué à chaque ouverture.", jamais: "Le reveal est désactivé." }[r.value]);
  }));
  $("#confirmer-sortie", zone)?.addEventListener("change", (e) => {
    ecrireReglage("corvan-confirmer-sortie", e.target.checked ? "1" : "0");
    toast(e.target.checked ? "Le site demandera confirmation avant de se fermer." : "Le site se fermera sans confirmation.");
  });
};

// ---------------------------------------------------------------------
//  Confirmation avant de quitter : bouton retour (téléphone) et fermeture de l'onglet
// ---------------------------------------------------------------------
let sortieVoulue = false;
function garderHistorique() {
  if (history.state?.corvan === "garde") return;
  history.replaceState({ corvan: "base" }, "");
  history.pushState({ corvan: "garde" }, "");
}
addEventListener("popstate", () => {
  if (sortieVoulue || !etat.profil) return;
  const remettre = () => history.pushState({ corvan: "garde" }, "");
  // le retour ferme d'abord ce qui est ouvert, puis ramène à l'accueil
  const feuille = [...document.querySelectorAll(".feuille")].pop();
  if (feuille) { feuille.remove(); return remettre(); }
  if ($(".tiroir")) { fermerTiroir(); return remettre(); }
  if (vueOuverte) { if (!revenirPile(vueOuverte)) fermerCarte(); return remettre(); }
  if (paquetOuvert) { fermerPaquet(); return remettre(); }
  if ($(".cadre-chroniques")) { fermerChroniques(); return remettre(); }
  if (etat.liseuse && !etat.liseuse.fini) { etat.liseuse.fermer(); return remettre(); }
  if (etat.selection) { arreterSelection(); return remettre(); }
  if (enBibliotheque()) { fermerPdfs(); return remettre(); }
  if (!etat.surHub && estMJ() && etat.vueMJ === "catalogue" && etat.sousMJ?.sg) { etat.sousMJ = null; rendreContenu(); scrollTo({ top: 0 }); return remettre(); }
  if (!etat.surHub && estMJ() && etat.vueMJ === "catalogue" && etat.filtreMJ.sous) { etat.filtreMJ.sous = ""; rendre(); scrollTo({ top: 0 }); return remettre(); }
  if (!etat.surHub && etat.groupe?.ctx === contexteVue() && etat.groupe.sg) { etat.groupe = { ...etat.groupe, sg: null }; rendreContenu(); scrollTo({ top: 0 }); return remettre(); }
  if (!etat.surHub && groupeOuvert()) { etat.groupe = null; rendreContenu(); scrollTo({ top: 0 }); return remettre(); }
  if (!etat.surHub) { etat.surHub = true; etat.poupee = false; etat.moment = null; rendre(); scrollTo({ top: 0 }); return remettre(); }
  if (!confirmerSortie()) { sortieVoulue = true; return history.back(); }
  remettre();
  demanderSortie();
});
addEventListener("beforeunload", (e) => {
  if (sortieVoulue || !etat.profil || !confirmerSortie()) return;
  e.preventDefault();
  e.returnValue = "";
});
function demanderSortie() {
  if ($(".feuille .sortie")) return;
  const f = document.createElement("div");
  f.className = "feuille";
  f.innerHTML = `<div class="sortie" role="alertdialog" aria-modal="true" aria-labelledby="titre-sortie">
    <h2 id="titre-sortie">Quitter le Corvan ?</h2>
    <p>Tes cartes restent dans ta main : tu les retrouveras en revenant.</p>
    <button class="bouton" id="rester">Rester</button>
    <button class="bouton discret" id="partir">Quitter le site</button>
  </div>`;
  document.body.appendChild(f);
  const fermer = () => f.remove();
  f.addEventListener("click", (e) => { if (e.target === f) fermer(); });
  $("#rester", f).addEventListener("click", fermer);
  $("#rester", f).focus();
  $("#partir", f).addEventListener("click", () => { sortieVoulue = true; fermer(); history.go(-2); setTimeout(() => { window.close(); sortieVoulue = false; }, 600); });
}

function chargerVues() {
  try { etat.vues = new Set(JSON.parse(localStorage.getItem("corvan-vues-" + etat.profil.id) || "[]")); }
  catch { etat.vues = new Set(); }
}
function marquerVue(id) {
  etat.vues.add(id);
  try { localStorage.setItem("corvan-vues-" + etat.profil.id, JSON.stringify([...etat.vues])); } catch { /* stockage indisponible */ }
}

function indexerFaces(liste) {
  for (const f of liste) {
    if (!etat.faces.has(f.carte_id)) etat.faces.set(f.carte_id, []);
    const l = etat.faces.get(f.carte_id);
    if (!l.some((x) => x.cle === f.cle)) l.push(f);
  }
  for (const l of etat.faces.values()) l.sort((a, b) => a.ordre - b.ordre);
}

// Faces à montrer pour une carte (version, variante de dos)
function facesDe(carte, { versionMJ = false } = {}) {
  let fs = etat.faces.get(carte.id) || [];
  if (estMJ()) {
    const choix = fs.filter((f) => (versionMJ ? f.version === "mj" : f.version !== "mj"));
    if (choix.length) fs = choix;
  }
  const variantes = [...new Set(fs.map((f) => f.dos).filter(Boolean))].sort();
  if (variantes.length) {
    const pref = etat.reglages["dos:" + carte.scenario] || etat.reglages["dos:defaut"] || "A";
    const dos = variantes.includes(pref) ? pref : variantes[0];
    fs = fs.filter((f) => !f.dos || f.dos === dos);
  }
  return pagesLivret(fs);
}
// Un livret est imprimé en deux planches de deux pages (extérieur : 4e de couverture | couverture ;
// intérieur : page 1 | page 2). On le montre une page à la fois, dans l'ordre de lecture.
function pagesLivret(fs) {
  const ext = fs.find((f) => f.face.startsWith("livret 1"));
  const int = fs.find((f) => f.face.startsWith("livret 2"));
  if (!ext && !int) return fs;
  const moitie = (f, cote) => ({ ...f, moitie: cote, largeur: f.largeur ? f.largeur / 2 : f.largeur });
  const pages = [ext && moitie(ext, "d"), int && moitie(int, "g"), int && moitie(int, "d"), ext && moitie(ext, "g")].filter(Boolean);
  pages.forEach((pg, i) => { pg.livret = `${i + 1}/${pages.length}`; });
  return [...fs.filter((f) => !f.face.startsWith("livret")), ...pages];
}
function vignetteDe(carte) {
  const fs = facesDe(carte);
  return (fs.find((f) => f.face === "recto" && !f.extra) || fs[0])?.cle;
}
function libellePage(f) {
  if (f.extra === "fiche A5") return "Fiche A5";
  if (f.livret) return `Livret ${f.livret}`;
  if (f.face.startsWith("livret")) return f.face.replace("livret", "Livret");
  return f.face === "recto" ? "Recto" : f.face.replace("verso", "Verso");
}

// ---------------------------------------------------------------------
//  Accès aux données : Supabase ou démonstration
// ---------------------------------------------------------------------
let sb = null;
const api = DEMO ? creerApiDemo() : null;

async function toutLire(table, filtre) {
  const res = [];
  for (let de = 0; ; de += 1000) {
    let q = sb.from(table).select("*").range(de, de + 999);
    if (filtre) q = filtre(q);
    const { data, error } = await q;
    if (error) throw error;
    res.push(...data);
    if (data.length < 1000) return res;
  }
}

const donnees = {
  async connecter(nom, mdp) {
    if (DEMO) return api.connecter(nom);
    const email = plat(nom).trim().replace(/[^a-z0-9._-]+/g, "-") + "@corvan.local";
    const { error } = await sb.auth.signInWithPassword({ email, password: mdp });
    if (error) throw new Error("Nom ou mot de passe incorrect.");
  },
  async profil() {
    if (DEMO) return api.profil();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return null;
    const { data, error } = await sb.from("profils").select("*").eq("id", user.id).single();
    if (error) throw error;
    return data;
  },
  async charger() {
    if (DEMO) return api.charger();
    const [cartes, faces, reglages, revelations] = await Promise.all([toutLire("cartes"), toutLire("faces"), toutLire("reglages"), toutLire("revelations").catch(() => [])]);
    const r = { cartes, faces, reglages, revelations };
    if (estMJ()) {
      [r.joueurs, r.mains, r.notes, r.vuesTous] = await Promise.all([toutLire("profils"), toutLire("mains"), toutLire("notes_mj").catch(() => []), toutLire("cartes_vues").catch(() => [])]);
    } else {
      [r.main, r.vuesJoueur] = await Promise.all([toutLire("mains", (q) => q.eq("joueur", etat.profil.id)), toutLire("cartes_vues", (q) => q.eq("joueur", etat.profil.id)).catch(() => [])]);
    }
    return r;
  },
  async carte(id) {
    if (DEMO) return api.carte(id);
    const [{ data: c }, { data: f }] = await Promise.all([
      sb.from("cartes").select("*").eq("id", id).maybeSingle(),
      sb.from("faces").select("*").eq("carte_id", id),
    ]);
    return { carte: c, faces: f || [] };
  },
  async scanner(id) {
    if (DEMO) return api.scanner(id);
    const { data, error } = await sb.rpc("scanner_carte", { p_carte: id });
    if (error) throw error;
    return data;
  },
  // ---- bibliothèque
  async documents() {
    if (DEMO) return api.documents();
    const { data, error } = await sb.from("documents").select("*").order("ordre");
    if (error) throw error;
    return data;
  },
  async ouvrirDocument(id, acces) {
    if (DEMO) return api.ouvrirDocument(id, acces);
    const { error } = await sb.from("documents").update({ acces }).eq("id", id);
    if (error) throw error;
  },
  // lien temporaire vers le PDF, délivré par la fonction Supabase « lien-pdf » si l'on a le droit de le lire
  async lienPdf(id) {
    if (DEMO) return api.lienPdf(id);
    const { data, error } = await sb.functions.invoke("lien-pdf", { body: { document: id } });
    if (error) throw error;
    return data.url;
  },
  async signets(doc) {
    if (DEMO) return api.signets(doc);
    const { data, error } = await sb.from("signets").select("*").eq("document", doc).order("page");
    if (error) throw error;
    return data;
  },
  async ajouterSignet(doc, page, titre) {
    if (DEMO) return api.ajouterSignet(doc, page, titre);
    const { data, error } = await sb.from("signets").insert({ document: doc, page, titre }).select().single();
    if (error) throw error;
    return data;
  },
  async retirerSignet(id) {
    if (DEMO) return api.retirerSignet(id);
    const { error } = await sb.from("signets").delete().eq("id", id);
    if (error) throw error;
  },
  // le MJ révèle (ou recache) des règles de supplément à toute la table
  async reveler(ids, reveler = true) {
    if (DEMO) return api.reveler(ids, reveler);
    const { data, error } = await sb.rpc("reveler_cartes", { p_cartes: ids, p_reveler: reveler });
    if (error) throw error;
    return data;
  },
  // le MJ montre une carte (elle apparaît grisée) : à certains joueurs, ou à toute la table présentielle si joueurs est vide
  async montrer(carte, joueurs = null, source = "mj") {
    if (DEMO) return api.montrer(carte, joueurs, source);
    const { data, error } = await sb.rpc("montrer_carte", { p_carte: carte, p_joueurs: joueurs?.length ? joueurs : null, p_source: source });
    if (error) throw error;
    return data;
  },
  async donner(joueur, carte, delta) {
    if (DEMO) return api.donner(joueur, carte, delta);
    const { data, error } = await sb.rpc("donner_carte", { p_joueur: joueur, p_carte: carte, p_delta: delta });
    if (error) throw error;
    return data;
  },
  // le joueur rend des cartes de sa main
  async rendre(ids) {
    if (DEMO) return api.rendre(ids);
    const { data, error } = await sb.rpc("rendre_cartes", { p_cartes: ids });
    if (error) throw error;
    return data;
  },
  // le joueur porte (ou retire) des cartes : porte = "main_d", "main_d+main_g+armure"… ou "" pour retirer
  async equiper(ids, portes) {
    if (DEMO) return api.equiper(ids, portes);
    const { error } = await sb.rpc("equiper_cartes", { p_cartes: ids, p_portes: portes });
    if (error) throw error;
  },
  // le MJ reprend des cartes à un joueur
  async reprendre(joueur, ids) {
    if (DEMO) return api.reprendre(joueur, ids);
    const { error } = await sb.from("mains").delete().eq("joueur", joueur).in("carte_id", ids);
    if (error) throw error;
  },
  async majProfil(id, champs) {
    if (DEMO) return api.majProfil(id, champs);
    const { error } = await sb.from("profils").update(champs).eq("id", id);
    if (error) throw error;
  },
  async reglage(cle, valeur) {
    if (DEMO) { etat.reglages[cle] = valeur; return; }
    const { error } = await sb.from("reglages").upsert({ cle, valeur });
    if (error) throw error;
  },
  async motDePasse(mdp) {
    if (DEMO) return;
    const { error } = await sb.auth.updateUser({ password: mdp });
    if (error) throw error;
  },
  async deconnexion() {
    if (DEMO) return api.deconnexion();
    await sb.auth.signOut();
  },
  abonner(rappel, rappelVues, rappelRev) {
    if (DEMO) return api.abonner(rappel, rappelVues, rappelRev);
    const filtre = estMJ() ? {} : { filter: `joueur=eq.${etat.profil.id}` };
    sb.channel("mains-" + etat.profil.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "mains", ...filtre }, (p) => rappel(p.eventType, p.new, p.old))
      .on("postgres_changes", { event: "*", schema: "public", table: "cartes_vues", ...filtre }, (p) => rappelVues(p.eventType, p.new, p.old))
      .on("postgres_changes", { event: "*", schema: "public", table: "revelations" }, (p) => rappelRev(p.eventType, p.new, p.old))
      .subscribe();
  },
  async importer(cat, progression) {
    const morceaux = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
    const cartes = cat.cartes.map((c) => ({ ...c, maj_le: new Date().toISOString() }));
    const faces = cat.faces.map(({ carte_id, cle, version, pour_joueur, dos, face, extra, largeur, hauteur, ordre }) =>
      ({ carte_id, cle, version, pour_joueur, dos, face, extra, largeur, hauteur, ordre }));
    const notes = (cat.notes_mj || []).map(({ carte_id, texte }) => ({ carte_id, texte }));
    const total = cartes.length + faces.length + notes.length;
    let fait = 0;
    if (DEMO) { progression(1); return { cartes: cartes.length, faces: faces.length }; }
    for (const m of morceaux(cartes, 500)) {
      const { error } = await sb.from("cartes").upsert(m);
      if (error) throw error;
      progression((fait += m.length) / total);
    }
    const { error: e1 } = await sb.from("faces").delete().gte("id", 0);
    if (e1) throw e1;
    for (const m of morceaux(faces, 1000)) {
      const { error } = await sb.from("faces").insert(m);
      if (error) throw error;
      progression((fait += m.length) / total);
    }
    if (cat.notes_mj) {
      const { error: e2 } = await sb.from("notes_mj").delete().neq("carte_id", "");
      if (e2) throw e2;
      for (const m of morceaux(notes, 500)) {
        const { error } = await sb.from("notes_mj").insert(m);
        if (error) throw error;
        progression((fait += m.length) / total);
      }
    }
    return { cartes: cartes.length, faces: faces.length };
  },
};

// ---------------------------------------------------------------------
//  Démarrage
// ---------------------------------------------------------------------
(async function demarrer() {
  const params = new URLSearchParams(location.search);
  const scan = params.get("c");
  if (params.get("paquet")) {
    try { sessionStorage.setItem("corvan-paquet", "1"); } catch { /* */ }
    history.replaceState(null, "", location.pathname);
  }
  if (scan) {
    try { sessionStorage.setItem("corvan-scan", scan); } catch { /* */ }
    history.replaceState(null, "", location.pathname);
  }
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  if (!DEMO) {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    sb = createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    const { data: { session } } = await sb.auth.getSession();
    if (session) return entrer();
  }
  afficherConnexion();
})();

function afficherConnexion(message = "") {
  RACINE.innerHTML = `
    <div class="connexion">
      <form id="form-connexion" novalidate>
        ${sceau()}
        <h1>Le Corvan</h1>
        <p class="sous-titre">Les cartes de ta compagnie</p>
        ${DEMO ? `
          <p class="erreur" style="color:var(--parchemin-2)">Démonstration : le site n'est pas encore relié à Supabase.</p>
          <button class="bouton" type="button" data-demo="joueur">Essayer en joueur</button>
          <button class="bouton discret" type="button" data-demo="mj">Essayer en MJ</button>
        ` : `
          <div class="champ"><label for="nom">Nom</label><input id="nom" autocomplete="username" autocapitalize="none" required></div>
          <div class="champ"><label for="mdp">Mot de passe</label><input id="mdp" type="password" autocomplete="current-password" required></div>
          <p class="erreur" id="erreur">${echap(message)}</p>
          <button class="bouton" type="submit">Entrer</button>
        `}
      </form>
    </div>`;
  const form = $("#form-connexion");
  form.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", async () => {
    await donnees.connecter(b.dataset.demo);
    entrer();
  }));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bouton = form.querySelector("button[type=submit]");
    bouton.disabled = true;
    try {
      await donnees.connecter($("#nom").value, $("#mdp").value);
      await entrer();
    } catch (err) {
      $("#erreur").textContent = err.message || "Connexion impossible. Vérifie ta connexion internet.";
      bouton.disabled = false;
    }
  });
}

async function entrer() {
  RACINE.innerHTML = `<div class="connexion">${sceau()}</div>`;
  try {
    etat.profil = await donnees.profil();
    if (!etat.profil) return afficherConnexion("Ce compte n'a pas de profil. Demande au MJ de le vérifier.");
    chargerVues();
    const d = await donnees.charger();
    etat.cartes = new Map(d.cartes.map((c) => [c.id, c]));
    etat.faces = new Map();
    indexerFaces(d.faces);
    etat.reglages = Object.fromEntries((d.reglages || []).map((r) => [r.cle, r.valeur]));
    etat.revelees = new Set((d.revelations || []).map((r) => r.carte_id));
    if (estMJ()) {
      etat.joueurs = d.joueurs.filter((j) => j.role !== "mj").sort((a, b) => a.nom.localeCompare(b.nom));
      etat.mains = new Map(etat.joueurs.map((j) => [j.id, new Map()]));
      for (const m of d.mains) etat.mains.get(m.joueur)?.set(m.carte_id, m.quantite);
      etat.notes = new Map((d.notes || []).map((n) => [n.carte_id, n.texte]));
      etat.vuesJ = new Map(etat.joueurs.map((j) => [j.id, new Set()]));
      for (const v of d.vuesTous || []) etat.vuesJ.get(v.joueur)?.add(v.carte_id);
    } else {
      etat.main = new Map(d.main.map((m) => [m.carte_id, m]));
      // cartes vues mais pas obtenues : elles s'affichent grisées
      etat.apercues = new Map((d.vuesJoueur || []).filter((v) => !etat.main.has(v.carte_id)).map((v) => [v.carte_id, v]));
      const premier = ONGLETS_JOUEUR.find((o) => cartesOnglet(o.id).length);
      etat.onglet = premier?.id || "Aide de jeu";
    }
    donnees.abonner(surChangement, surVue, surRevelation);
    rendre();
    garderHistorique();
    traiterScanEnAttente();
  } catch (err) {
    console.error(err);
    afficherConnexion("Impossible de charger les cartes. Réessaie dans un instant.");
  }
}

async function traiterScanEnAttente() {
  let id = null;
  try { id = sessionStorage.getItem("corvan-scan"); sessionStorage.removeItem("corvan-scan"); } catch { /* */ }
  if (id) await scanner(id);
  let paquet = null;
  try { paquet = sessionStorage.getItem("corvan-paquet"); sessionStorage.removeItem("corvan-paquet"); } catch { /* */ }
  if (paquet && !estMJ() && cadeauxMJ().length) ouvrirReception(cadeauxMJ());
}

async function scanner(id) {
  let res;
  try { res = await donnees.scanner(id); } catch { return toast("Le scan n'a pas abouti. Vérifie ta connexion internet."); }
  if (res === "inconnue") return toast("Cette puce ne correspond à aucune carte.");
  if (res === "cachee") return toast("Cette règle n'a pas encore été révélée par le MJ.");
  if (res === "groupe_foundry") return toast("Ton personnage est suivi par Foundry : tes cartes arrivent toutes seules.");
  if (res === "ajoutee" || res === "exemplaire" || res === "deja" || res === "vue" || res === "deja_vue") {
    if (!etat.cartes.has(id) || !etat.faces.has(id)) await recupererCarte(id);
    if (res === "ajoutee") { etat.main.set(id, { quantite: 1, source: "nfc", recu_le: new Date().toISOString() }); etat.apercues?.delete(id); }
    // un exemplaire de plus d'une carte déjà en main
    if (res === "exemplaire") { const m = etat.main.get(id); etat.main.set(id, { ...(m || { source: "nfc" }), quantite: (m?.quantite || 0) + 1, recu_le: new Date().toISOString() }); }
    if (res === "vue") etat.apercues.set(id, { carte_id: id, source: "nfc", vu_le: new Date().toISOString() });
  }
  const carte = etat.cartes.get(id);
  if (!carte) return;
  if (!estMJ()) { etat.onglet = estAide(carte) ? "Aide de jeu" : carte.onglet; etat.sous = "Tout"; }
  rendre();
  ouvrirCarte(id, {
    mode: res === "ajoutee" || res === "vue" ? "drame" : "doux",
    annonce: res === "ajoutee" ? "Nouvelle carte" : res === "exemplaire" ? `Un exemplaire de plus (×${etat.main.get(id)?.quantite || 2})` : res === "deja" ? "Déjà dans ta main" : res === "vue" ? "Tu découvres une carte" : res === "deja_vue" ? "Déjà vue" : "",
  });
}

async function recupererCarte(id) {
  const { carte, faces } = await donnees.carte(id);
  if (carte) etat.cartes.set(id, carte);
  indexerFaces(faces);
}

async function surChangement(type, nouveau, ancien) {
  if (estMJ()) {
    const m = etat.mains.get((nouveau || ancien)?.joueur);
    if (!m) return;
    if (type === "DELETE") m.delete(ancien.carte_id);
    else {
      const avant = m.get(nouveau.carte_id) || 0;
      m.set(nouveau.carte_id, nouveau.quantite);
      if (nouveau.source === "nfc" && !avant) {
        const j = etat.joueurs.find((x) => x.id === nouveau.joueur);
        toast(`${j?.personnage || j?.nom} a scanné « ${etat.cartes.get(nouveau.carte_id)?.nom ?? "une carte"} »`);
      }
    }
    if (etat.vueMJ === "joueurs") rendreContenu();
    return;
  }
  if (type === "DELETE") {
    const c = etat.cartes.get(ancien.carte_id);
    etat.main.delete(ancien.carte_id);
    rendre();
    if (etat.rendues?.delete(ancien.carte_id)) return;
    return toast(`« ${c?.nom ?? "Une carte"} » a quitté ta main.`);
  }
  const deja = etat.main.get(nouveau.carte_id);
  if (!etat.faces.has(nouveau.carte_id) || !etat.cartes.has(nouveau.carte_id)) await recupererCarte(nouveau.carte_id);
  etat.main.set(nouveau.carte_id, nouveau);
  etat.apercues.delete(nouveau.carte_id);
  rendre();
  if (nouveau.source === "nfc") return; // déjà révélée sur cet appareil
  if (!deja) notifierCadeau();
  else if (nouveau.quantite > deja.quantite) toast(`Tu reçois un exemplaire de plus : « ${etat.cartes.get(nouveau.carte_id)?.nom} ».`);
}

// ---- Notification d'une carte confiée ou montrée : un bandeau avec le sceau ; le toucher ouvre directement le paquet.
// Si le site est en arrière-plan et que le joueur l'a permis, le téléphone affiche aussi une notification, avec le logo.
let minuteurNotif = null;
function notifierCadeau() {
  clearTimeout(minuteurNotif);
  minuteurNotif = setTimeout(afficherNotifCadeau, 500); // plusieurs cartes d'un coup : une seule notification
}
function texteNotif() {
  const ids = cadeauxMJ();
  const confiees = ids.filter((id) => etat.main.has(id)).length;
  const n = ids.length;
  const titre = n > 1 ? (confiees === n ? `Le MJ te confie ${n} cartes` : confiees ? `Le MJ te réserve ${n} cartes` : `Le MJ te montre ${n} cartes`)
    : confiees ? "Le MJ te confie une carte" : "Le MJ te montre une carte";
  return { n, titre, corps: n > 1 ? "Touche pour les découvrir" : "Touche pour la découvrir" };
}
function ouvrirDepuisNotif() {
  $(".notif-cadeau")?.remove();
  const ids = cadeauxMJ();
  if (!ids.length) return;
  document.querySelectorAll(".feuille").forEach((x) => x.remove());
  if ($(".tiroir")) fermerTiroir();
  if (etat.liseuse && !etat.liseuse.fini) etat.liseuse.fermer();
  if (vueOuverte) fermerCarte(true);
  demanderGyroscope();
  ouvrirReception(ids);
}
function afficherNotifCadeau() {
  if (estMJ()) return;
  const { n, titre, corps } = texteNotif();
  if (!n) return;
  if (document.hidden) notifTelephone(titre, corps);
  if (paquetOuvert) return; // le paquet est déjà ouvert : rien à annoncer par-dessus
  $(".notif-cadeau")?.remove();
  const b = document.createElement("button");
  b.className = "notif-cadeau";
  b.setAttribute("aria-live", "assertive");
  b.innerHTML = `<span class="notif-logo">${sceau()}</span><span class="notif-texte"><strong>${echap(titre)}</strong><span>${corps}</span></span>${n > 1 ? `<span class="notif-nombre">${n}</span>` : ""}`;
  document.body.appendChild(b);
  requestAnimationFrame(() => b.classList.add("visible"));
  navigator.vibrate?.([30, 60, 30]);
  b.addEventListener("click", ouvrirDepuisNotif);
  // glisser vers le bas pour l'écarter
  let y0 = null;
  b.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  b.addEventListener("touchmove", (e) => { if (y0 !== null && e.touches[0].clientY - y0 > 30) { y0 = null; b.classList.remove("visible"); setTimeout(() => b.remove(), 300); } }, { passive: true });
  setTimeout(() => { if (b.isConnected) { b.classList.remove("visible"); setTimeout(() => b.remove(), 300); } }, 9000);
}
async function notifTelephone(titre, corps) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await navigator.serviceWorker?.getRegistration();
    const options = { body: corps, icon: "icones/icone-192.png", badge: "icones/icone-192.png", tag: "corvan-cadeau", renotify: true, data: { ouvrir: "paquet" } };
    if (reg) await reg.showNotification(titre, options);
    else new Notification(titre, options).onclick = () => { window.focus(); ouvrirDepuisNotif(); };
  } catch { /* notification impossible : le bandeau suffit */ }
}
// le service worker relaie le toucher d'une notification du téléphone
navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data?.corvan === "paquet" && etat.profil) ouvrirDepuisNotif(); });

// une carte vue arrive (le MJ la montre, un lecteur la montre à la table, ou elle quitte la main)
async function surVue(type, nouveau, ancien) {
  if (estMJ()) {
    const v = etat.vuesJ.get((nouveau || ancien)?.joueur);
    if (!v) return;
    if (type === "DELETE") v.delete(ancien.carte_id); else v.add(nouveau.carte_id);
    return;
  }
  if (type === "DELETE") { etat.apercues.delete(ancien.carte_id); return rendre(); }
  if (etat.main.has(nouveau.carte_id)) return;
  if (!etat.faces.has(nouveau.carte_id) || !etat.cartes.has(nouveau.carte_id)) await recupererCarte(nouveau.carte_id);
  const neuve = !etat.apercues.has(nouveau.carte_id);
  etat.apercues.set(nouveau.carte_id, nouveau);
  // le MJ la remontre : elle repasse en tête des cartes à découvrir
  if (type === "UPDATE" && ["mj", "lecteur"].includes(nouveau.source)) { etat.vues.delete(nouveau.carte_id); }
  rendre();
  if (nouveau.source === "rendue" || nouveau.source === "nfc") return;
  if (neuve || type === "UPDATE") notifierCadeau();
}
// le MJ révèle des règles de supplément (souvent tout un chapitre d'un coup : un seul message)
let revelationsRecues = [], minuteurRevelations = null;
async function surRevelation(type, nouveau, ancien) {
  const id = (nouveau || ancien)?.carte_id;
  if (!id) return;
  if (type === "DELETE") {
    etat.revelees.delete(id);
    if (!estMJ()) { etat.cartes.delete(id); etat.faces.delete(id); }
    return rendre();
  }
  etat.revelees.add(id);
  if (estMJ()) return;
  if (!etat.cartes.has(id) || !etat.faces.has(id)) await recupererCarte(id);
  revelationsRecues.push(id);
  clearTimeout(minuteurRevelations);
  minuteurRevelations = setTimeout(() => {
    const l = revelationsRecues; revelationsRecues = [];
    rendre();
    const c = etat.cartes.get(l[0]);
    toast(l.length > 1 ? `Le MJ révèle ${l.length} nouvelles règles : regarde l'Aide de jeu.` : `Le MJ révèle une règle : « ${c?.nom ?? "nouvelle règle"} ».`, 4200);
  }, 600);
}
const estApercue = (c) => !estMJ() && !etat.main.has(c.id) && etat.apercues?.has(c.id);

// ---------------------------------------------------------------------
//  Rendu général
// ---------------------------------------------------------------------
function cartesOnglet(onglet) {
  const res = [];
  for (const c of etat.cartes.values()) {
    const enMain = etat.main.has(c.id) || etat.apercues.has(c.id); // obtenues, et vues (grisées)
    if (onglet === "Aide de jeu" ? estAide(c) || (enMain && c.onglet === onglet) : enMain && c.onglet === onglet) res.push(c);
  }
  return res.sort((a, b) => a.ordre - b.ordre);
}
const estNouvelle = (c) => !estMJ() && (etat.main.has(c.id) || etat.apercues?.has(c.id)) && !etat.vues.has(c.id);

function rendre() {
  const nom = etat.profil.personnage || etat.profil.nom;
  const nCadeaux = cadeauxMJ().length;
  const accueil = `<button data-nav="hub" ${etat.surHub ? 'aria-current="page"' : ""}>${sceau("")}<span>Accueil</span>${nCadeaux ? `<span class="pastille" aria-label="${nCadeaux} carte${nCadeaux > 1 ? "s" : ""} du MJ">${nCadeaux}</span>` : ""}</button>`;
  const nav = accueil + (estMJ()
    ? ONGLETS_MJ.map((o) => `<button data-nav="${o.id}" ${etat.vueMJ === o.id && !etat.surHub ? 'aria-current="page"' : ""}>${icone(o.icone)}<span>${o.libelle}</span></button>`).join("")
    : ONGLETS_JOUEUR.map((o) => {
      const n = cartesOnglet(o.id).filter(estNouvelle).length;
      return `<button data-nav="${o.id}" ${etat.onglet === o.id && !etat.moment && !etat.surHub && !etat.poupee ? 'aria-current="page"' : ""}>${icone(o.icone)}<span>${o.court || o.id}</span>${n ? `<span class="pastille" aria-label="${n} nouvelles">${n}</span>` : ""}</button>`;
    }).join(""));
  RACINE.innerHTML = `
    ${DEMO ? `<div class="bandeau-demo">${estMJ() ? "Démonstration MJ : les modifications ne sont pas enregistrées." : "Démonstration :"}
      ${estMJ() ? "" : `<button class="lien" id="demo-scan">Simuler un scan NFC</button><button class="lien" id="demo-don">Simuler un don du MJ</button><button class="lien" id="demo-montre">Simuler « le MJ montre »</button><button class="lien" id="demo-revele">Simuler une règle révélée</button>`}</div>` : ""}
    <div class="app">
      <header class="entete">
        <div class="entete-ligne">${avecRayon() ? `<button class="ouvre-rayon" id="ouvre-rayon" aria-label="Ouvrir les rayons">${icone("i-rayon")}</button>` : ""}<button class="vers-hub" id="vers-hub" aria-label="Revenir au carrefour">${sceau()}<h1>Le Corvan</h1></button><button class="qui" id="menu">${echap(nom)}${estMJ() ? " · MJ" : ""}</button></div>
        <div id="outils"></div>
      </header>
      ${avecRayon() ? `<aside class="rayon rayonnage" aria-label="Rayons">${rendreRayon()}</aside>` : ""}
      <main id="contenu"></main>
      <nav class="nav" aria-label="Sections">${nav}</nav>
    </div>`;
  RACINE.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => {
    if (etat.selection) { etat.selection = null; $(".barre-selection")?.remove(); }
    etat.surHub = b.dataset.nav === "hub";
    etat.poupee = false;
    if (etat.surHub) { /* carrefour */ }
    else if (estMJ()) { etat.vueMJ = b.dataset.nav; }
    else { etat.onglet = b.dataset.nav; etat.sous = "Tout"; etat.moment = null; etat.depuisHub = false; }
    etat.limite = 150;
    rendre();
    scrollTo({ top: 0 });
  }));
  $("#menu").addEventListener("click", ouvrirMenu);
  $("#ouvre-rayon")?.addEventListener("click", ouvrirTiroir);
  $("#vers-hub").addEventListener("click", () => { etat.surHub = true; rendre(); scrollTo({ top: 0 }); });
  brancherRayon(RACINE.querySelector(".rayon"));
  $("#demo-scan")?.addEventListener("click", () => scanner(api.prochaineCarte("nfc")));
  $("#demo-don")?.addEventListener("click", () => api.donSimule());
  $("#demo-montre")?.addEventListener("click", () => api.montrerSimule());
  $("#demo-revele")?.addEventListener("click", () => api.revelerSimule());
  rendreOutils();
  rendreContenu();
}

// ---------------------------------------------------------------------
//  Rayons latéraux : catégories (rayonnage) et moments de la partie
// ---------------------------------------------------------------------
// les PDF se rangent dans « Règles », derrière une tuile « PDFs »
const dansRegles = () => (estMJ() ? etat.vueMJ === "catalogue" && etat.filtreMJ.sous === "Règles" : etat.onglet === "Aide de jeu" && etat.sous === "Règles" && !etat.moment && !etat.poupee);
const cleRegles = () => (estMJ() ? `mj|${etat.filtreMJ.onglet}|${etat.filtreMJ.moment}` : contexteVue());
const enBibliotheque = () => !etat.surHub && dansRegles() && etat.pdfs === cleRegles();
const ouvrirPdfs = () => { etat.pdfs = cleRegles(); etat.groupe = null; rendre(); scrollTo({ top: 0 }); };
const fermerPdfs = () => { etat.pdfs = null; rendre(); scrollTo({ top: 0 }); };
function tuilePdfs() {
  const n = etat.documents?.length;
  return `<button class="tuile-groupe tuile-pdfs" data-pdfs>
      <span class="tuile-pile"><span class="dos-corvan">${icone("s-livre")}</span></span>
      <span class="tuile-texte"><strong>PDFs</strong><span>${n ? `${n} livre${n > 1 ? "s" : ""}` : "Livres et scénarios"}</span></span>
    </button>`;
}
const avecRayon = () => !etat.surHub && (!estMJ() || etat.vueMJ === "catalogue");
const cartesVisibles = () => [...etat.cartes.values()].filter((c) => etat.main.has(c.id) || etat.apercues?.has(c.id) || estAide(c));
const baseRayon = () => (estMJ() ? [...etat.cartes.values()] : cartesVisibles());

function selectionActuelle() {
  if (estMJ()) { const f = etat.filtreMJ; return { onglet: f.onglet, sous: f.sous || "Tout", moment: f.moment || null }; }
  return { onglet: etat.onglet, sous: etat.sous, moment: etat.moment };
}

function rendreRayon() {
  const base = estMJ() ? baseRayon() : null;
  const sel = selectionActuelle();
  const item = (attrs, libelle, n, actif, cls = "") =>
    `<button class="rayon-item${cls}${n ? "" : " sans"}" ${attrs} ${actif ? 'aria-current="true"' : ""}><span>${echap(libelle)}</span><span class="n">${n}</span></button>`;
  const sections = ONGLETS_JOUEUR.map((o) => {
    const cs = estMJ() ? base.filter((c) => c.onglet === o.id) : cartesOnglet(o.id);
    const compte = new Map();
    for (const c of cs) { const k = c.sous_onglet || "Divers"; compte.set(k, (compte.get(k) || 0) + 1); }
    const simples = [...compte].filter(([k]) => !k.startsWith("Règles · ")).sort((a, b) => a[0].localeCompare(b[0], "fr"));
    const regles = [...compte].filter(([k]) => k.startsWith("Règles · ")).sort((a, b) => a[0].localeCompare(b[0], "fr"));
    const ici = !sel.moment && !(etat.poupee && !estMJ()) && sel.onglet === o.id;
    const nouvelles = estMJ() ? 0 : cs.filter(estNouvelle).length;
    const nbRegles = regles.reduce((t, [, n]) => t + n, 0);
    return `<details class="rayon-onglet" ${ici || estMJ() && sel.onglet === "Tout" && o.id === "Personnage" ? "open" : ""}>
      <summary>${icone(o.icone)}<span>${o.id}</span>${nouvelles ? `<span class="pastille">${nouvelles}</span>` : `<span class="n">${cs.length}</span>`}</summary>
      ${item(`data-r-o="${o.id}" data-r-s="Tout"`, "Tout voir", cs.length, ici && sel.sous === "Tout", " tout")}
      ${simples.map(([k, n]) => item(`data-r-o="${o.id}" data-r-s="${echap(k)}"`, k, n, ici && sel.sous === k)).join("")}
      ${regles.length ? `<details class="rayon-sous" ${ici && (sel.sous === "Règles" || sel.sous.startsWith("Règles · ")) ? "open" : ""}>
        <summary><span>Règles</span><span class="n">${nbRegles}</span></summary>
        ${item(`data-r-o="${o.id}" data-r-s="Règles"`, "Toutes les règles", nbRegles, ici && sel.sous === "Règles", " tout")}
        ${regles.map(([k, n]) => item(`data-r-o="${o.id}" data-r-s="${echap(k)}"`, k.replace(/^Règles · /, ""), n, ici && sel.sous === k)).join("")}
      </details>` : ""}
    </details>`;
  }).join("");
  const toutes = estMJ() ? base : cartesVisibles();
  const moments = MOMENTS.filter((m) => !m.cache).map((m) => {
    const n = toutes.filter((c) => m.sous.includes(c.sous_onglet)).length;
    return `<button class="rayon-moment${n ? "" : " sans"}" data-r-m="${m.id}" ${sel.moment === m.id ? 'aria-current="true"' : ""}>${icone(m.icone)}<span>${m.libelle}</span><span class="n">${n}</span></button>`;
  }).join("");
  return `<h2 class="rayon-titre">Rayonnage</h2>${sections}
    <h2 class="rayon-titre">En partie</h2><div class="rayon-moments">${moments}</div>`;
}

function choisirRayon(d) {
  etat.surHub = false;
  etat.poupee = false;
  if (etat.selection) { etat.selection = null; $(".barre-selection")?.remove(); }
  if (estMJ()) {
    const f = etat.filtreMJ;
    etat.vueMJ = "catalogue";
    f.moment = d.rM || "";
    f.onglet = d.rM ? "Tout" : d.rO;
    f.sous = d.rM || d.rS === "Tout" ? "" : d.rS;
  } else {
    etat.moment = d.rM || null;
    if (!d.rM) { etat.onglet = d.rO; etat.sous = d.rS; }
    etat.depuisHub = true;
  }
  etat.limite = 150;
  fermerTiroir();
  rendre();
  scrollTo({ top: 0 });
}

function brancherRayon(zone) {
  zone?.querySelectorAll("[data-r-o], [data-r-m]").forEach((b) => b.addEventListener("click", () => choisirRayon(b.dataset)));
}

function ouvrirTiroir() {
  const t = document.createElement("div");
  t.className = "tiroir";
  t.innerHTML = `<div class="tiroir-panneau rayonnage" role="dialog" aria-modal="true" aria-label="Rayons">
    <button class="fermer-tiroir" aria-label="Fermer">${icone("i-fermer")}</button>${rendreRayon()}</div>`;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add("ouvert"));
  t.addEventListener("click", (e) => { if (e.target === t) fermerTiroir(); });
  $(".fermer-tiroir", t).addEventListener("click", fermerTiroir);
  brancherRayon(t);
  $(".rayon-item[aria-current], .rayon-moment[aria-current], .fermer-tiroir", t)?.focus({ preventScroll: true });
}
function fermerTiroir() {
  const t = $(".tiroir");
  if (!t) return;
  t.classList.remove("ouvert");
  setTimeout(() => t.remove(), MOUVEMENT_REDUIT ? 0 : 260);
}
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if ($(".tiroir")) fermerTiroir();
  else if (paquetOuvert && !vueOuverte) fermerPaquet();
});

// l'en-tête se range quand on descend dans la page et revient dès qu'on remonte
let dernierY = scrollY;
addEventListener("scroll", () => {
  const e = $(".entete");
  if (!e) return;
  const y = Math.max(0, scrollY);
  if (Math.abs(y - dernierY) < 6) return;
  const descend = y > dernierY && y > e.offsetHeight;
  const actif = document.activeElement;
  e.classList.toggle("rangee", descend && !(actif && e.contains(actif) && actif.matches("input, select")));
  dernierY = y;
}, { passive: true });

function rendreOutils() {
  const o = $("#outils");
  if (etat.surHub || (etat.poupee && !estMJ())) { o.innerHTML = ""; return; }
  if ((estMJ() && etat.vueMJ !== "catalogue") || enBibliotheque()) { o.innerHTML = ""; return; }
  o.innerHTML = `<div class="outils-ligne">
      <div class="recherche">${icone("i-loupe")}<input id="cherche" type="search" placeholder="Chercher une carte" value="${echap(etat.recherche)}" aria-label="Chercher une carte"></div>
      <button class="bouton-filtres" id="bouton-filtres" aria-expanded="${etat.filtresOuverts}" aria-controls="filtres">
        <span class="croix" aria-hidden="true"></span>Filtres<span class="actifs" id="filtres-actifs"></span></button>
    </div>
    <div id="filtres" ${etat.filtresOuverts ? "" : "hidden"}></div>`;
  $("#cherche").addEventListener("input", (e) => { etat.recherche = e.target.value; etat.limite = 150; rendreFiltres(); rendreContenu(); });
  $("#bouton-filtres").addEventListener("click", (e) => {
    etat.filtresOuverts = !etat.filtresOuverts;
    e.currentTarget.setAttribute("aria-expanded", etat.filtresOuverts);
    $("#filtres").hidden = !etat.filtresOuverts;
  });
  rendreFiltres();
}

function filtrerRecherche(liste) {
  const q = plat(etat.recherche).trim();
  const texte = (c) => c._recherche ??= plat([c.nom, c.sous_onglet, c.scenario, c.emplacement, c.poids, ...Object.values(c.details || {})].filter(Boolean).join(" "));
  return q ? liste.filter((c) => texte(c).includes(q)) : liste;
}

function nombreFiltresActifs() {
  if (!estMJ()) return etat.sous !== "Tout" ? 1 : 0;
  const f = etat.filtreMJ;
  return (f.onglet !== "Tout" ? 1 : 0) + (f.sous ? 1 : 0) + (f.scenario ? 1 : 0) + (f.moment ? 1 : 0) + (f.paquet ? 1 : 0);
}

function rendreFiltres() {
  const zone = $("#filtres");
  if (!zone) return;
  const n = nombreFiltresActifs();
  const actifs = $("#filtres-actifs");
  if (actifs) { actifs.textContent = n ? n : ""; actifs.setAttribute("aria-label", n ? `${n} actif${n > 1 ? "s" : ""}` : ""); }
  if (estMJ()) {
    const toutes = [...etat.cartes.values()];
    const f = etat.filtreMJ;
    const dansOnglet = toutes.filter((c) => f.onglet === "Tout" || c.onglet === f.onglet);
    const sous = [...new Set(dansOnglet.map((c) => c.sous_onglet).filter(Boolean))].sort();
    const scen = [...new Set(toutes.map((c) => c.scenario).filter(Boolean))].sort();
    zone.innerHTML = `
      <div class="filtres">${["Tout", ...ONGLETS_JOUEUR.map((x) => x.id)].map((x) =>
        `<button class="puce" data-o="${x}" aria-pressed="${f.onglet === x && !f.moment}">${x}</button>`).join("")}</div>
      <div class="filtres-mj">
        <select id="f-sous" aria-label="Sous-catégorie"><option value="">Toutes les catégories</option>${sous.map((s) => `<option ${s === f.sous ? "selected" : ""}>${echap(s)}</option>`).join("")}</select>
        <select id="f-scen" aria-label="Scénario"><option value="">Tous les scénarios</option>${scen.map((s) => `<option ${s === f.scenario ? "selected" : ""}>${echap(s)}</option>`).join("")}</select>
        ${avecPaquets() ? `<select id="f-paquet" aria-label="Paquet"><option value="">Tous les paquets</option>${[["presentiel", "Paquet présentiel"], ["foundry", "Paquet Foundry"], ["aucun", "Hors des paquets"]].map(([v, l]) => `<option value="${v}" ${f.paquet === v ? "selected" : ""}>${l}</option>`).join("")}</select>` : ""}
      </div>`;
    zone.querySelectorAll("[data-o]").forEach((b) => b.addEventListener("click", () => { f.onglet = b.dataset.o; f.sous = ""; f.moment = ""; etat.limite = 150; rendre(); }));
    $("#f-sous").addEventListener("change", (e) => { f.sous = e.target.value; f.moment = ""; etat.limite = 150; rendre(); });
    $("#f-scen").addEventListener("change", (e) => { f.scenario = e.target.value; etat.limite = 150; rendreFiltres(); rendreContenu(); });
    $("#f-paquet")?.addEventListener("change", (e) => { f.paquet = e.target.value; etat.limite = 150; rendreFiltres(); rendreContenu(); });
    return;
  }
  $("#bouton-filtres").hidden = !!etat.moment;
  if (etat.moment) { zone.innerHTML = ""; return; }
  const liste = filtrerRecherche(cartesOnglet(etat.onglet));
  const compte = new Map();
  for (const c of liste) compte.set(c.sous_onglet || "Divers", (compte.get(c.sous_onglet || "Divers") || 0) + 1);
  $("#bouton-filtres").hidden = compte.size < 2 && etat.sous === "Tout";
  if (compte.size < 2 && etat.sous === "Tout") { zone.innerHTML = ""; return; }
  zone.innerHTML = `<div class="filtres" role="group" aria-label="Catégories">
    <button class="puce" data-s="Tout" aria-pressed="${etat.sous === "Tout"}">Tout<span class="n">${liste.length}</span></button>
    ${[...compte].map(([s, n]) => `<button class="puce" data-s="${echap(s)}" aria-pressed="${etat.sous === s}">${echap(s.replace(/^Règles · /, ""))}<span class="n">${n}</span></button>`).join("")}
  </div>`;
  zone.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => { etat.sous = b.dataset.s; rendreFiltres(); rendreContenu(); }));
}

function vignette(c, { qte } = {}) {
  const nouvelle = estNouvelle(c);
  const cle = vignetteDe(c);
  // une carte non révélée montre son recto (ou le dos commun de sa catégorie) ; le reveal dévoile le verso
  const cache = nouvelle && c.dos_commun;
  const image = cache
    ? `<img src="${urlImage(c.dos_commun, "t")}" alt="" loading="lazy">`
    : cle ? `<img src="${urlImage(cle, "t")}" alt="" loading="lazy" decoding="async">` : `<div class="dos-corvan">${sceau("")}</div>`;
  const vue = estApercue(c);
  const cachee = estMJ() && estCachee(c);
  return `<button class="vignette${nouvelle ? " nouvelle" : ""}${vue ? " apercue" : ""}${cachee ? " cachee" : ""}" data-carte="${c.id}" ${vue ? 'title="Vue, pas obtenue"' : cachee ? 'title="Supplément : pas encore révélée aux joueurs"' : ""}>
    <span class="cadre">${image}${qte > 1 ? `<span class="qte">×${qte}</span>` : ""}${vue ? `<span class="marque-vue">Vue</span>` : ""}${cachee ? `<span class="marque-vue cachee">Cachée</span>` : ""}</span>
    <span class="nom">${cache ? "Carte non révélée" : echap(c.nom)}</span>
  </button>`;
}

// ---------------------------------------------------------------------
//  Rendre / reprendre des cartes (sélection multiple)
// ---------------------------------------------------------------------
const peutRendre = () => !estMJ() && etat.profil?.groupe !== "foundry";

function boutonSelection(joueur = null) {
  if (etat.selection) return "";
  return `<button class="bouton-selection" data-selection="${joueur || ""}">${icone("i-coche")}${estMJ() ? "Reprendre des cartes" : "Rendre des cartes"}</button>`;
}
function brancherBoutonsSelection(zone) {
  zone.querySelectorAll("[data-selection]").forEach((b) => b.addEventListener("click", () => demarrerSelection(b.dataset.selection || null)));
}
function demarrerSelection(joueur) {
  etat.selection = { joueur, ids: new Set() };
  if (estMJ()) etat.mainOuverte = joueur;
  rendre();
  majBarreSelection();
}
function arreterSelection() {
  etat.selection = null;
  $(".barre-selection")?.remove();
  rendre();
}
const selectionnable = (b) => {
  const sel = etat.selection;
  if (!sel) return false;
  if (estMJ()) return b.closest(".joueur")?.dataset.joueur === sel.joueur;
  return etat.main.has(b.dataset.carte);
};
function majBarreSelection() {
  const sel = etat.selection;
  if (!sel) return;
  let barre = $(".barre-selection");
  if (!barre) {
    barre = document.createElement("div");
    barre.className = "barre-selection";
    barre.setAttribute("role", "region");
    barre.setAttribute("aria-label", "Sélection");
    document.body.appendChild(barre);
  }
  const n = sel.ids.size;
  const j = estMJ() ? etat.joueurs.find((x) => x.id === sel.joueur) : null;
  barre.innerHTML = `<span class="compte-selection">${n ? `${n} carte${n > 1 ? "s" : ""} sélectionnée${n > 1 ? "s" : ""}` : "Touche les cartes à " + (estMJ() ? `reprendre à ${echap(j?.personnage || j?.nom || "ce joueur")}` : "rendre")}</span>
    <button class="bouton discret" id="sel-annuler">Annuler</button>
    <button class="bouton" id="sel-valider" ${n ? "" : "disabled"}>${estMJ() ? "Reprendre" : "Rendre au MJ"}</button>`;
  $("#sel-annuler", barre).addEventListener("click", arreterSelection);
  $("#sel-valider", barre).addEventListener("click", () => {
    const ids = [...sel.ids];
    if (estMJ()) reprendreCartes(sel.joueur, ids);
    else confirmerRendre(ids, arreterSelection);
  });
}

// petite fenêtre de confirmation ; résout à true si l'on confirme
function confirmer(titre, texte, oui) {
  return new Promise((ok) => {
    const f = document.createElement("div");
    f.className = "feuille";
    f.innerHTML = `<div role="alertdialog" aria-modal="true" aria-labelledby="titre-conf" aria-describedby="texte-conf">
      <h2 id="titre-conf">${echap(titre)}</h2><p id="texte-conf">${echap(texte)}</p>
      <button class="bouton" id="conf-oui">${echap(oui)}</button><button class="bouton discret" id="conf-non">Annuler</button></div>`;
    document.body.appendChild(f);
    const fin = (r) => { f.remove(); ok(r); };
    f.addEventListener("click", (e) => { if (e.target === f) fin(false); });
    $("#conf-non", f).addEventListener("click", () => fin(false));
    $("#conf-oui", f).addEventListener("click", () => fin(true));
    $("#conf-non", f).focus();
  });
}

function confirmerRendre(ids, apres) {
  const noms = ids.map((id) => etat.cartes.get(id)?.nom).filter(Boolean);
  const f = document.createElement("div");
  f.className = "feuille";
  f.innerHTML = `<div role="alertdialog" aria-modal="true" aria-labelledby="titre-rendre" aria-describedby="texte-rendre">
    <h2 id="titre-rendre">${ids.length > 1 ? `Rendre ${ids.length} cartes au MJ ?` : `Rendre « ${echap(noms[0])} » au MJ ?`}</h2>
    <p id="texte-rendre">${ids.length > 1 ? `${noms.slice(0, 4).map(echap).join(", ")}${noms.length > 4 ? ` et ${noms.length - 4} autre${noms.length - 4 > 1 ? "s" : ""}` : ""} quitteront ta main.` : "Elle quittera ta main."}
      Pour les retrouver, il faudra rescanner leur puce ou que le MJ te les redonne.</p>
    <button class="bouton danger" id="confirmer-rendre">${ids.length > 1 ? `Rendre les ${ids.length} cartes` : "Rendre la carte"}</button>
    <button class="bouton discret" id="garder">Garder</button>
  </div>`;
  document.body.appendChild(f);
  const fermer = () => f.remove();
  f.addEventListener("click", (e) => { if (e.target === f) fermer(); });
  $("#garder", f).addEventListener("click", fermer);
  $("#garder", f).focus();
  $("#confirmer-rendre", f).addEventListener("click", async () => {
    $("#confirmer-rendre", f).disabled = true;
    etat.rendues = new Set(ids);
    try {
      await donnees.rendre(ids);
      ids.forEach((id) => etat.main.delete(id));
      fermer();
      toast(ids.length > 1 ? `${ids.length} cartes rendues au MJ.` : `« ${noms[0]} » rendue au MJ.`);
      apres?.();
      rendre();
    } catch (e) {
      fermer();
      toast(e?.message?.includes("Foundry") ? "Ta main suit ton personnage dans Foundry : retire l'objet là-bas." : "Les cartes n'ont pas pu être rendues.");
    }
  });
}

async function reprendreCartes(joueur, ids) {
  const j = etat.joueurs.find((x) => x.id === joueur);
  try {
    await donnees.reprendre(joueur, ids);
    ids.forEach((id) => etat.mains.get(joueur)?.delete(id));
    toast(`${ids.length} carte${ids.length > 1 ? "s" : ""} reprise${ids.length > 1 ? "s" : ""} à ${j?.personnage || j?.nom}.`);
    arreterSelection();
  } catch { toast("Les cartes n'ont pas pu être reprises."); }
}

function brancherVignettes(zone) {
  zone.querySelectorAll("[data-carte]").forEach((b) => {
    if (etat.selection && selectionnable(b)) {
      b.classList.add("selectionnable");
      b.setAttribute("aria-pressed", etat.selection.ids.has(b.dataset.carte));
    } else if (etat.selection) b.classList.add("hors-selection");
  });
  zone.querySelectorAll("[data-carte]").forEach((b) => b.addEventListener("click", () => {
    demanderGyroscope();
    if (etat.selection) {
      if (!selectionnable(b)) return;
      const ids = etat.selection.ids;
      const id = b.dataset.carte;
      ids.has(id) ? ids.delete(id) : ids.add(id);
      zone.querySelectorAll(`[data-carte="${CSS.escape(id)}"]`).forEach((x) => x.setAttribute("aria-pressed", ids.has(id)));
      majBarreSelection();
      return;
    }
    const id = b.dataset.carte;
    const liste = [...new Set([...zone.querySelectorAll("[data-carte]")].map((x) => x.dataset.carte))];
    ouvrirCarte(id, { mode: estNouvelle(etat.cartes.get(id)) ? "drame" : "doux", liste });
  }));
}

// ---- Catégories : quand une vue contient plusieurs catégories, on montre d'abord un bouton par catégorie
const contexteVue = () => (estMJ() ? `mj|${etat.filtreMJ.onglet}|${etat.filtreMJ.moment}` : `${etat.onglet}|${etat.sous}|${etat.moment || ""}`);
const groupeOuvert = () => (etat.groupe?.ctx === contexteVue() ? etat.groupe.g : null);
const libelleGroupe = (g) => g.replace(/^Règles · /, "");
function tuilesGroupes(groupes, { sous = null, pdfs = false, compact = false } = {}) {
  // les chapitres de règles, mêlés à d'autres catégories, se rangent derrière un seul bouton « Règles »
  const regles = groupes.filter(([g]) => g.startsWith("Règles · "));
  if (!sous && !estMJ() && regles.length && regles.length < groupes.length) {
    const i = groupes.indexOf(regles[0]);
    groupes = groupes.filter(([g]) => !g.startsWith("Règles · "));
    groupes.splice(i, 0, ["Règles", regles.flatMap(([, cs]) => cs), true]);
  }
  // dans « En combat », « En voyage »… la tuile Règles ouvre ses chapitres sur place ; dans un onglet, elle mène au rayon Règles
  const surPlace = !!etat.moment;
  return `<div class="tuiles-groupes${compact ? " compactes" : ""}">${groupes.map(([g, cs, rayon]) => {
    const imgs = cs.slice(0, 3).map(vignetteDe).filter(Boolean);
    const nouvelles = cs.filter(estNouvelle).length;
    return `<button class="tuile-groupe" ${sous ? `data-sous-groupe="${echap(g)}" data-dans="${echap(sous)}"` : rayon && !surPlace ? `data-vers-sous="${echap(g)}"` : `data-groupe="${echap(g)}"`}>
      <span class="tuile-pile">${imgs.map((k, i) => `<img src="${urlImage(k, "t")}" alt="" loading="lazy" style="--i:${i};--n:${imgs.length}">`).join("") || `<span class="dos-corvan">${sceau("")}</span>`}</span>
      <span class="tuile-texte"><strong>${echap(libelleGroupe(g))}</strong><span>${rayon ? `${regles.length} chapitres, ` : ""}${cs.length} carte${cs.length > 1 ? "s" : ""}</span></span>
      ${nouvelles ? `<span class="pastille" aria-label="${nouvelles} à révéler">${nouvelles}</span>` : ""}
    </button>`;
  }).join("")}${pdfs ? tuilePdfs() : ""}</div>`;
}
// grille complète si une seule catégorie ou une recherche en cours ; sinon les boutons, ou la catégorie choisie
// Sous-catégories d'une catégorie : par scénario s'il y en a plusieurs (Lieux, PNJ, Créatures…), sinon par sous-catégorie (Magie, Marchandises…)
const sansNumero = (t) => (t || "").replace(/^\d+\s*-\s*/, "");
function sousGroupes(cs) {
  const cles = [
    (c) => c.scenario || sansNumero(c.categorie) || "Divers",
    (c) => c.sous_categorie || "Divers",
  ];
  for (const cle of cles) {
    const m = new Map();
    for (const c of cs) { const k = cle(c); if (!m.has(k)) m.set(k, []); m.get(k).push(c); }
    if (m.size > 1 && m.size < cs.length) {
      // « 1 - Déroulement d'un round », « 2 - Se déplacer »… : dans l'ordre des numéros, affichés sans eux
      const num = (k) => { const x = /^(\d+)\s*-\s*/.exec(k); return x ? +x[1] : Infinity; };
      return [...m].map(([k, l], i) => [k, l, i]).sort((a, b) => num(a[0]) - num(b[0]) || a[2] - b[2])
        .map(([k, l]) => [sansNumero(k), [...l].sort((x, y) => x.ordre - y.ordre)]);
    }
  }
  return [];
}
matchMedia("(max-width: 899px)").addEventListener?.("change", () => { if (etat.profil && !etat.surHub) rendreContenu(); });
// sur téléphone, les sous-catégories des actions de combat tiennent sur un seul écran : des tuiles plus petites
const PAGE_UNIQUE = new Set(["Actions de combat"]);
const surTelephone = () => matchMedia("(max-width: 899px)").matches;
const pageUnique = (g, subs) => PAGE_UNIQUE.has(g) && subs.length > 1 && surTelephone();
// les règles, actions de combat et activités d'exploration se lisent par leur titre : un bouton par carte, qui l'ouvre
const EN_BOUTONS = new Set(["Actions de combat", "Activités d'exploration"]);
const estRegle = (c) => (c.sous_onglet || "").startsWith("Règles · ") || EN_BOUTONS.has(c.sous_onglet);
function boutonsRegles(cs) {
  return `<div class="boutons-regles">${cs.map((c) => {
    const vue = estApercue(c), cachee = estMJ() && estCachee(c), nouvelle = estNouvelle(c);
    return `<button class="bouton-regle${vue ? " apercue" : ""}${cachee ? " cachee" : ""}${nouvelle ? " nouvelle" : ""}" data-carte="${c.id}"${cachee ? ' title="Supplément : pas encore révélée aux joueurs"' : ""}>
      <span>${nouvelle && c.dos_commun ? "Règle non révélée" : echap(c.nom)}</span>${cachee ? `<small>Cachée</small>` : vue ? `<small>Vue</small>` : ""}</button>`;
  }).join("")}</div>`;
}
const grille = (cs) => (cs.length && cs.every(estRegle) ? boutonsRegles(cs)
  : `<div class="grille">${cs.map((c) => vignette(c, { qte: etat.main.get(c.id)?.quantite })).join("")}</div>`);
// au premier niveau d'une vue, le bouton de retour mène au menu principal (ou à l'onglet, pour un rayon ouvert depuis l'onglet)
const allerAccueil = () => { etat.surHub = true; etat.groupe = null; etat.poupee = false; rendre(); scrollTo({ top: 0 }); };
function ligneHaut() {
  const versOnglet = !estMJ() && !etat.moment && etat.sous && etat.sous !== "Tout" && !etat.depuisHub;
  return `<div class="ligne-groupe">${versOnglet
    ? `<button class="bouton-selection" id="retour-onglet">← ${echap(etat.onglet)}</button><h2 class="groupe-titre">${echap(libelleGroupe(etat.sous))}</h2>`
    : `<button class="bouton-selection" id="vers-accueil">← Menu principal</button>`}</div>`;
}
function afficherGroupes(groupes, { titreNiveau = "h2" } = {}) {
  if (etat.recherche.trim()) {
    return groupes.map(([g, cs]) => `${groupes.length > 1 ? `<${titreNiveau} class="groupe-titre">${echap(g.replace(/^Règles · /, "Règles : "))}</${titreNiveau}>` : ""}${grille(cs)}`).join("");
  }
  const ouvert = groupeOuvert();
  // une seule catégorie : on passe directement à ses sous-catégories
  const unique = groupes.length === 1 && !dansRegles();
  let choisi = unique ? groupes[0] : ouvert && groupes.find(([g]) => g === ouvert);
  if (!choisi && ouvert === "Règles") {
    // la tuile qui regroupe les chapitres de règles : un bouton par chapitre
    const chapitres = groupes.filter(([x]) => x.startsWith("Règles · "));
    if (chapitres.length) choisi = ["Règles", chapitres.flatMap(([, l]) => l), chapitres.map(([x, l]) => [libelleGroupe(x), l])];
  }
  if (!choisi) return ligneHaut() + tuilesGroupes(groupes, { pdfs: dansRegles() });
  const [g, cs] = choisi;
  const subs = choisi[2] || sousGroupes(cs);
  const sg = etat.groupe?.ctx === contexteVue() && (unique || etat.groupe.g === g) ? etat.groupe.sg : null;
  const sousChoisi = sg && subs.find(([x]) => x === sg);
  const retour = (id, texte) => `<button class="bouton-selection" id="${id}">← ${texte}</button>`;
  if (sousChoisi) {
    return `<div class="ligne-groupe">${retour("retour-sous", unique ? "Toutes les catégories" : libelleGroupe(g))}<${titreNiveau} class="groupe-titre">${echap(sousChoisi[0])}</${titreNiveau}></div>${grille(sousChoisi[1])}`;
  }
  const entete = unique ? ligneHaut() : `<div class="ligne-groupe">${retour("toutes-categories", "Toutes les catégories")}<${titreNiveau} class="groupe-titre">${echap(libelleGroupe(g))}</${titreNiveau}></div>`;
  if (subs.length > 1) return entete + tuilesGroupes(subs, { sous: g, compact: pageUnique(g, subs) });
  return entete + grille(cs);
}
function brancherGroupes(zone) {
  zone.querySelectorAll("[data-groupe]").forEach((b) => b.addEventListener("click", () => {
    etat.groupe = { ctx: contexteVue(), g: b.dataset.groupe };
    rendreContenu(); scrollTo({ top: 0 });
  }));
  zone.querySelectorAll("[data-sous-groupe]").forEach((b) => b.addEventListener("click", () => {
    etat.groupe = { ctx: contexteVue(), g: b.dataset.dans, sg: b.dataset.sousGroupe };
    rendreContenu(); scrollTo({ top: 0 });
  }));
  $("#toutes-categories", zone)?.addEventListener("click", () => { etat.groupe = null; rendreContenu(); scrollTo({ top: 0 }); });
  $("#retour-sous", zone)?.addEventListener("click", () => { etat.groupe = etat.groupe ? { ...etat.groupe, sg: null } : null; rendreContenu(); scrollTo({ top: 0 }); });
  zone.querySelectorAll("[data-vers-sous]").forEach((b) => b.addEventListener("click", () => { etat.sous = b.dataset.versSous; etat.groupe = null; etat.depuisHub = false; rendre(); scrollTo({ top: 0 }); }));
  $("#vers-accueil", zone)?.addEventListener("click", allerAccueil);
  $("#retour-onglet", zone)?.addEventListener("click", () => { etat.sous = "Tout"; etat.groupe = null; rendre(); scrollTo({ top: 0 }); });
  zone.querySelectorAll("[data-pdfs]").forEach((b) => b.addEventListener("click", ouvrirPdfs));
}

function rendreContenu() {
  const zone = $("#contenu");
  if (!zone) return;
  if (etat.surHub) return rendreHub(zone);
  if (enBibliotheque()) return rendreBibliotheque(zone);
  if (estMJ()) {
    if (etat.vueMJ === "joueurs") return rendreJoueurs(zone);
    if (etat.vueMJ === "reglages") return rendreReglages(zone);
    return rendreCatalogue(zone);
  }
  if (etat.poupee) return rendrePoupee(zone);
  if (etat.moment) return rendreMoment(zone);
  let liste = filtrerRecherche(cartesOnglet(etat.onglet));
  if (dansRegles() && !etat.recherche.trim() && !liste.some((c) => dansSous(c, "Règles"))) {
    zone.innerHTML = ligneHaut() + `<div class="tuiles-groupes">${tuilePdfs()}</div>`;
    brancherGroupes(zone);
    return;
  }
  if (!liste.length) {
    zone.innerHTML = etat.recherche
      ? `<p class="vide"><strong>Aucune carte trouvée</strong>Essaie un autre mot.</p>`
      : `<p class="vide"><strong>Rien ici pour l'instant</strong>Scanne la puce d'une carte avec ton téléphone, ou attends que le MJ t'en confie une.</p>`;
    return;
  }
  liste = liste.filter((c) => dansSous(c, etat.sous));
  const groupes = new Map();
  for (const c of liste) {
    const g = c.sous_onglet || "Divers"; // les scénarios forment ensuite les sous-catégories
    if (!groupes.has(g)) groupes.set(g, []);
    groupes.get(g).push(c);
  }
  const outilSel = peutRendre() && liste.some((c) => etat.main.has(c.id)) ? `<div class="ligne-selection">${boutonSelection()}</div>` : "";
  zone.innerHTML = outilSel + afficherGroupes([...groupes]);
  brancherGroupes(zone);
  brancherVignettes(zone);
  brancherBoutonsSelection(zone);
}

// ---------------------------------------------------------------------
//  Carrefour : la roue des médaillons
// ---------------------------------------------------------------------
// cartes données par le MJ que le joueur n'a pas encore révélées
const cadeauxMJ = () => (estMJ() ? [] : [
  ...[...etat.main].filter(([id, m]) => m.source === "mj" && !etat.vues.has(id) && etat.cartes.has(id)).map(([id, m]) => [id, m.recu_le]),
  ...[...etat.apercues].filter(([id, v]) => ["mj", "lecteur"].includes(v.source) && !etat.vues.has(id) && etat.cartes.has(id)).map(([id, v]) => [id, v.vu_le]),
].sort((a, b) => (a[1] || "").localeCompare(b[1] || "")).map(([id]) => id));

// la frise chronologique des joueurs, dans son propre cadre, par-dessus le site
function ouvrirChroniques() {
  if ($(".cadre-chroniques")) return;
  const c = document.createElement("div");
  c.className = "cadre-chroniques";
  c.setAttribute("role", "dialog");
  c.setAttribute("aria-modal", "true");
  c.setAttribute("aria-label", "Chroniques du Corvan");
  c.innerHTML = `<div class="cadre-barre"><button class="bouton-selection" id="fermer-chroniques">← Menu principal</button>${estMJ() ? `<span class="cadre-note">Version des joueurs : ta frise secrète reste dans tes artefacts.</span>` : ""}</div><iframe src="chroniques.html" title="Chroniques du Corvan"></iframe>`;
  $("#fermer-chroniques", c).addEventListener("click", fermerChroniques);
  document.body.appendChild(c);
  document.body.style.overflow = "hidden";
  $("#fermer-chroniques", c).focus();
}
function fermerChroniques() {
  $(".cadre-chroniques")?.remove();
  document.body.style.overflow = "";
}
function cartesDestination(d, base) {
  const c = d.cible;
  if (!c) return [];
  if (c.rM) { const m = momentDe(c.rM); return base.filter((x) => m.sous.includes(x.sous_onglet)); }
  return base.filter((x) => x.onglet === c.rO && dansSous(x, c.rS));
}

function rendreHub(zone) {
  const base = estMJ() ? [...etat.cartes.values()] : cartesVisibles();
  const infos = DESTINATIONS.map((d) => {
    const cs = cartesDestination(d, base);
    return { d, n: cs.length, nouvelles: cs.filter(estNouvelle).length, image: cs.map(vignetteDe).find(Boolean) };
  });
  const enMain = estMJ() ? etat.cartes.size : etat.main.size;
  const nouvelles = estMJ() ? 0 : [...etat.main.keys()].filter((id) => !etat.vues.has(id)).length;
  const pas = 360 / DESTINATIONS.length;
  const cote = (a) => (a < 10 || a > 350 ? "haut" : Math.abs(a - 180) < 10 ? "bas" : a < 180 ? "droite" : "gauche");
  // en fond, de part et d'autre de la roue : des cartes que le joueur possède (pour le MJ, le catalogue)
  const possedees = estMJ() ? base : base.filter((c) => etat.main.has(c.id) && etat.vues.has(c.id)); // jamais une carte pas encore révélée
  const images = [...new Set(possedees.map(vignetteDe).filter(Boolean))];
  const fonds = [images[0], images[1]].map((k) => (k ? `url('${urlImage(k)}')` : "none"));
  const sel = Math.min(etat.hubSel ?? 0, DESTINATIONS.length - 1);
  // animations SVG (SMIL) : le dessin grandit depuis son centre (0,0) puis se rétracte ; rien si l'on a demandé moins de mouvement
  const anim = (x) => (MOUVEMENT_REDUIT ? "" : x);
  const souffle = (retard, de = 0.68, a = 1.08) => anim(`<animateTransform attributeName="transform" type="scale" values="${de};${a};${de}" dur="5.5s" begin="${retard}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/>`);
  const cadeaux = cadeauxMJ();
  zone.innerHTML = `<section class="hub" style="--fond-g:${fonds[0]};--fond-d:${fonds[1]}" aria-label="Carrefour">
    <div class="hub-fumee" aria-hidden="true"></div>
    <dl class="hub-stats">
      <div><dt>${estMJ() ? "Catalogue" : "Cartes"}</dt><dd>${enMain}</dd></div>
      ${estMJ() ? `<div><dt>Joueurs</dt><dd>${etat.joueurs.length}</dd></div>` : `<div class="${nouvelles ? "rouge" : ""}"><dt>À révéler</dt><dd>${nouvelles}</dd></div>`}
    </dl>
    <div class="roue" role="menu" aria-label="Où aller">
      <svg class="roue-trace${cadeaux.length ? " cadeau" : ""}" viewBox="-100 -100 200 200" aria-hidden="true">
        <defs>
          <g id="dessin-centre" style="fill:none;stroke:var(--trait)">
            <circle r="44" stroke-width="1"/><circle r="41" stroke-width=".6"/>
            <path stroke-width="1" d="M0 -41 L35.5 20.5 L-35.5 20.5 Z"/>
            <rect stroke-width=".6" x="-14.5" y="-6" width="29" height="26.5"/>
            <circle r="13" stroke-width=".6"/>
            <use href="#sceau" x="-9.5" y="-8.5" width="19" height="19" style="color:var(--sceau);stroke:none"/>
          </g>
          <filter id="fumee-fine" x="-40%" y="-40%" width="180%" height="180%">
            <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="3" result="bruit">${anim('<animate attributeName="baseFrequency" values="0.04;0.06;0.04" dur="9s" repeatCount="indefinite"/>')}</feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="bruit" scale="16" xChannelSelector="R" yChannelSelector="G"/>
            <feGaussianBlur stdDeviation="1.4"/>
          </filter>
          <filter id="fumee-ample" x="-60%" y="-60%" width="220%" height="220%">
            <feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="4" seed="8" result="bruit">${anim('<animate attributeName="baseFrequency" values="0.024;0.036;0.024" dur="13s" repeatCount="indefinite"/>')}</feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="bruit" scale="42" xChannelSelector="R" yChannelSelector="B"/>
            <feGaussianBlur stdDeviation="2.6"/>
          </filter>
          <filter id="nuage" x="-80%" y="-80%" width="260%" height="260%">
            <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="4" seed="21" result="bruit">${anim('<animate attributeName="baseFrequency" values="0.018;0.03;0.018" dur="17s" repeatCount="indefinite"/>')}</feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="bruit" scale="70" xChannelSelector="G" yChannelSelector="R"/>
            <feGaussianBlur stdDeviation="5"/>
          </filter>
          <radialGradient id="halo-rouge"><stop offset="0" stop-color="#d23a30" stop-opacity=".9"/><stop offset=".45" stop-color="#a02020" stop-opacity=".55"/><stop offset="1" stop-color="#5a0f0f" stop-opacity="0"/></radialGradient>
        </defs>
        <circle r="78" class="anneau"/><circle r="80.5" class="anneau fin"/>
        ${cadeaux.length ? `
        <g class="brume">${souffle(0, 0.76, 1.16)}<circle r="70" fill="url(#halo-rouge)" filter="url(#nuage)">${anim('<animate attributeName="opacity" values=".45;1;.45" dur="5.5s" repeatCount="indefinite"/>')}</circle></g>
        <g opacity=".75">${souffle(-3.7)}<use href="#dessin-centre" class="echo" filter="url(#fumee-ample)"/></g>
        <g opacity=".85">${souffle(-4.5)}<use href="#dessin-centre" class="echo" filter="url(#fumee-ample)"/></g>
        <g opacity=".9">${souffle(-5.1)}<use href="#dessin-centre" class="echo" filter="url(#fumee-fine)"/></g>` : ""}
        <g>${cadeaux.length ? souffle(0) : ""}<use href="#dessin-centre" class="dessin"/></g>
      </svg>
      ${cadeaux.length
        ? `<button class="roue-centre cadeau" id="centre-cadeau" aria-label="Le MJ t'a confié ${cadeaux.length > 1 ? `${cadeaux.length} cartes` : "une carte"} : la découvrir"></button>`
        : ""}
      ${infos.map(({ d, n, nouvelles: nv }, i) => {
        const a = i * pas;
        return `<button class="medaillon ${cote(a)}${n || d.special ? "" : " sans"}" role="menuitem" data-hub="${i}" style="--a:${a}deg" ${i === sel ? 'aria-current="true"' : ""}
            aria-label="${echap(d.libelle)}, ${d.special ? echap(d.special) : `${n} carte${n > 1 ? "s" : ""}`}${nv ? `, ${nv} à révéler` : ""}">
          <span class="disque">${icone(d.sigle)}${nv ? `<span class="point" aria-hidden="true"></span>` : ""}</span>
          <span class="etiquette"><span class="long">${echap(d.libelle)}</span><span class="court">${echap(d.court)}</span></span>
        </button>`;
      }).join("")}
    </div>
    <p class="hub-legende" aria-live="polite"><strong></strong><span></span><b></b></p>
  </section>`;
  const meds = [...zone.querySelectorAll(".medaillon")];
  const legende = $(".hub-legende", zone);
  const choisir = (i) => {
    etat.hubSel = i;
    meds.forEach((m, j) => (j === i ? m.setAttribute("aria-current", "true") : m.removeAttribute("aria-current")));
    const { d, n } = infos[i];
    legende.querySelector("strong").textContent = d.libelle;
    legende.querySelector("span").textContent = d.texte;
    legende.querySelector("b").textContent = d.special || (n ? `${n} carte${n > 1 ? "s" : ""}` : "Aucune carte pour l'instant");
  };
  choisir(sel);
  if (cadeaux.length) {
    legende.querySelector("strong").textContent = cadeaux.length > 1 ? `Le MJ t'a confié ${cadeaux.length} cartes` : "Le MJ t'a confié une carte";
    legende.querySelector("span").textContent = "Touche le sceau pour la découvrir";
    legende.querySelector("b").textContent = "";
  }
  $("#centre-cadeau", zone)?.addEventListener("click", () => demanderGyroscope() || ouvrirReception(cadeaux));
  meds.forEach((m, i) => {
    m.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") choisir(i); });
    m.addEventListener("focus", () => choisir(i));
    m.addEventListener("click", () => (infos[i].d.id === "chroniques" ? ouvrirChroniques()
      : infos[i].d.id === "equipement" && !estMJ() ? choixEquipement() : choisirRayon(infos[i].d.cible)));
  });
  $(".roue", zone).addEventListener("keydown", (e) => {
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!k) return;
    e.preventDefault();
    meds[(etat.hubSel + k + meds.length) % meds.length].focus();
  });
}


// ---------------------------------------------------------------------
//  Équipement porté (poupée) : cases autour d'une silhouette
// ---------------------------------------------------------------------
const ICONES_CASE = {"tete": "<path d=\"M5 16 C5 8 9 4 13 4 C17 4 21 8 21 16 L21 20 L5 20 Z\"/><path d=\"M13 4 L13 20\"/><path d=\"M8 13 L18 13\"/>", "cape": "<path d=\"M9 4 L17 4 L22 22 L4 22 Z\"/><path d=\"M9 4 C11 7 15 7 17 4\"/><path d=\"M13 7 L13 22\"/>", "tenue": "<path d=\"M9 4 L17 4 L22 9 L19 12 L19 22 L7 22 L7 12 L4 9 Z\"/><path d=\"M10 4 C11 7 15 7 16 4\"/>", "gants": "<path d=\"M8 22 L8 11 L9 6 L11 6 L11 11 L12 4 L14 4 L14 11 L15 5 L17 5 L17 12 L19 9 L21 10 L18 22 Z\"/>", "armure": "<path d=\"M6 5 L20 5 L22 12 L19 22 L7 22 L4 12 Z\"/><path d=\"M13 5 L13 22\"/><path d=\"M6 12 L20 12\"/>", "amulette": "<path d=\"M6 3 C6 12 20 12 20 3\"/><path d=\"M13 11 L13 14\"/><path d=\"M13 14 L17 19 L13 24 L9 19 Z\"/>", "ceinture": "<path d=\"M2 10 L24 10 L24 16 L2 16 Z\"/><path d=\"M10 8 L16 8 L16 18 L10 18 Z\"/><path d=\"M13 13 L16 13\"/>", "bague": "<circle cx=\"13\" cy=\"16\" r=\"6\"/><path d=\"M10 9 L13 5 L16 9 Z\"/>", "bottes": "<path d=\"M8 3 L14 3 L14 16 L21 18 L22 22 L8 22 Z\"/><path d=\"M8 7 L14 7\"/>", "bouclier": "<path d=\"M13 3 L21 6 C21 15 18 20 13 23 C8 20 5 15 5 6 Z\"/><path d=\"M13 3 L13 23\"/>", "arme": "<path d=\"M19 3 L22 3 L22 6 L11 17 L9 15 Z\"/><path d=\"M7 13 L13 19\"/><path d=\"M8 18 L4 22\"/>","sangle":"<path d=\"M3 4 L23 22\"/><path d=\"M7 4 L25 20\" opacity=\"0.5\"/><path d=\"M9 12 L17 12 L17 21 C17 23 9 23 9 21 Z\"/><path d=\"M9 15 L17 15\"/>"};
// positions des cases dans l'illustration (img/equipement.webp, 370 × 555 à l'échelle 1)
const CASES = [
  { cle: "tete", libelle: "Tête", x: 26.1, y: 32.6, w: 63.0, h: 69.9, icone: "tete", indice: "casque ou couronne" },
  { cle: "armure", libelle: "Armure", x: 26.1, y: 136.3, w: 61.2, h: 60.5, icone: "armure", indice: "armure de corps" },
  { cle: "gants", libelle: "Gants", x: 26.5, y: 233.5, w: 60.5, h: 62.6, icone: "gants", indice: "une paire" },
  { cle: "bottes", libelle: "Bottes", x: 26.1, y: 330.7, w: 59.8, h: 62.6, icone: "bottes", indice: "une paire" },
  { cle: "cape", libelle: "Cape", x: 281.6, y: 32.3, w: 63.0, h: 70.2, icone: "cape", indice: "ou fourrure" },
  { cle: "tenue", libelle: "Tenue", x: 285.2, y: 136.3, w: 59.4, h: 63.0, icone: "tenue", indice: "haillons, tunique…" },
  { cle: "ceinture", libelle: "Ceinture", x: 287.7, y: 233.5, w: 56.9, h: 62.6, icone: "ceinture", indice: "ou boucle" },
  { cle: "main_d", libelle: "Main droite", x: 288.1, y: 330.7, w: 56.5, h: 62.6, icone: "arme", indice: "arme" },
  { cle: "main_g", libelle: "Main gauche", x: 27.9, y: 431.9, w: 56.9, h: 81.1, icone: "bouclier", indice: "bouclier ou arme" },
  { cle: "bijoux", libelle: "Bijoux", x: 276.5, y: 435.8, w: 71.3, h: 71.0, icone: "amulette", indice: "amulettes, bagues", multiple: true, rond: true, sous: ["amulette", "bague"] },
  // à la ceinture ou en bandoulière : 3 emplacements, armes ou objets légers ou normaux
  { cle: "sangle1", libelle: "Ceinture ou bandoulière 1", court: "", x: 128.3, y: 446.8, w: 34, h: 52, icone: "sangle", indice: "", sangle: true },
  { cle: "sangle2", libelle: "Ceinture ou bandoulière 2", court: "", x: 167.4, y: 446.8, w: 34, h: 52, icone: "sangle", indice: "", sangle: true },
  { cle: "sangle3", libelle: "Ceinture ou bandoulière 3", court: "", x: 206.6, y: 446.8, w: 34, h: 52, icone: "sangle", indice: "", sangle: true },
];
const CADRE_SANGLES = { x: 123.2, y: 431.8, w: 122.5, h: 82.0 };
const HAUTEUR_POUPEE = 650;
const SANGLES = new Set(["sangle1", "sangle2", "sangle3"]);
// ce qui peut se porter à la ceinture ou en bandoulière : les armes et boucliers, et les objets d'inventaire qui ne se portent pas sur le corps
const vaALaSangle = (c) => /Une main|Deux mains|Bouclier/.test(c?.emplacement || "") || (!c?.emplacement && c?.onglet === "Inventaire");
// la ceinture ou la bandoulière n'accepte que les objets légers ou normaux (et minuscules)
function refusSangle(c) {
  const p = c?.poids;
  if (!p || ["Minuscule", "Léger", "Normal"].includes(p)) return "";
  if (p === "Lourd") return "Trop lourd pour la ceinture";
  if (/^\d+$/.test(p)) return `Trop encombrant (${p} emplacements)`;
  if (/\+\s*1/.test(p)) return "Trop lourd (une catégorie de plus)";
  return "";
}
const JETON_CASES = { "Une main": ["main"], "Deux mains": ["main_d", "main_g"], "Bouclier": ["main_g"], "Corps (armure)": ["armure"],
  "Tête": ["tete"], "Tenue": ["tenue"], "Cape": ["cape"], "Gants": ["gants"], "Bottes": ["bottes"], "Ceinture": ["ceinture"],
  "Amulette": ["amulette"], "Bague": ["bague"] };
const CASES_MULTIPLES = new Set(["amulette", "bague"]);
// « Deux mains + Corps (armure) / Une main » -> [["main_d","main_g","armure"], ["main"]]
const facons = (carte) => (carte?.emplacement || "").split(" / ").map((alt) => alt.split(" + ").flatMap((j) => JETON_CASES[j.trim()] || [])).filter((l) => l.length);
const casesPortees = (m) => (m?.porte ? m.porte.split("+") : []);
const peutEquiper = () => !estMJ() && etat.profil?.groupe !== "foundry";

function compatibles(cle) {
  const res = [];
  for (const [id] of etat.main) {
    const c = etat.cartes.get(id);
    if (SANGLES.has(cle)) { if (vaALaSangle(c)) res.push({ c, cases: [cle], refus: refusSangle(c) }); continue; }
    const f = facons(c).find((l) => l.includes(cle) || (l.includes("main") && (cle === "main_d" || cle === "main_g")));
    if (f) res.push({ c, cases: f.map((x) => (x === "main" ? cle : x)) });
  }
  return res.sort((a, b) => a.c.nom.localeCompare(b.c.nom, "fr"));
}
const portesDans = (cle) => [...etat.main].filter(([, m]) => casesPortees(m).includes(cle)).map(([id]) => etat.cartes.get(id)).filter(Boolean);
// une case de l'illustration peut regrouper plusieurs emplacements (les bijoux : amulettes et bagues)
const portesCase = (k) => [...new Set((k.sous || [k.cle]).flatMap(portesDans))];
function compatiblesCase(k) {
  if (!k.sous) return compatibles(k.cle);
  const vus = new Set();
  return k.sous.flatMap(compatibles).filter((o) => !vus.has(o.c.id) && vus.add(o.c.id)).sort((a, b) => a.c.nom.localeCompare(b.c.nom, "fr"));
}

async function equiper(id, cases) {
  const changes = [];
  const prises = new Set(cases.filter((x) => !CASES_MULTIPLES.has(x)));
  if (cases.length) {
    for (const [autre, m] of etat.main) {
      if (autre !== id && casesPortees(m).some((x) => prises.has(x))) changes.push([autre, null]);
    }
  }
  changes.push([id, cases.length ? cases.join("+") : null]);
  const avant = changes.map(([cid]) => [cid, etat.main.get(cid)?.porte ?? null]);
  changes.forEach(([cid, p]) => { const m = etat.main.get(cid); if (m) m.porte = p; });
  rendreContenu();
  try { await donnees.equiper(changes.map((x) => x[0]), changes.map((x) => x[1] ?? "")); }
  catch {
    avant.forEach(([cid, p]) => { const m = etat.main.get(cid); if (m) m.porte = p; });
    rendreContenu();
    toast("L'équipement n'a pas pu être enregistré.");
  }
}

function rendrePoupee(zone) {
  const nom = etat.profil.personnage || etat.profil.nom;
  const vignetteCase = (k) => {
    const cs = portesCase(k);
    if (!cs.length) return `<svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><g fill="none" stroke="#6b4a2a" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${ICONES_CASE[k.icone]}</g></svg>
      <span class="indice-case">${k.indice}</span>`;
    const c = cs[cs.length - 1];
    const autreMain = (k.cle === "main_g" || k.cle === "main_d") && casesPortees(etat.main.get(c.id)).length > 1 && casesPortees(etat.main.get(c.id)).includes(k.cle === "main_g" ? "main_d" : "main_g");
    return `<img src="${urlImage(vignetteDe(c), "t")}" alt="" class="${autreMain && k.cle === "main_g" ? "deux-mains" : ""}">
      ${k.multiple && cs.length > 1 ? `<span class="nombre-case">${cs.length}</span>` : ""}
      ${autreMain && k.cle === "main_d" ? `<span class="etiquette-case">2 mains</span>` : ""}`;
  };
  zone.innerHTML = `<section class="poupee-page">
    <div class="ligne-selection"><h2 class="moment-titre">${icone("s-epee")}Équipement porté</h2>
      <button class="bouton-selection" id="vers-inventaire">${icone("i-sac")}Mon inventaire</button></div>
    <p class="poupee-aide">${peutEquiper() ? "Touche une case pour y porter une carte de ta main." : etat.profil?.groupe === "foundry" ? "Ton équipement suit ton personnage dans Foundry." : ""}</p>
    <div class="poupee-cadre"><div class="poupee" aria-label="Équipement de ${echap(nom)}">
      <div class="poupee-illustration" aria-hidden="true"></div>
      ${CASES.map((k) => {
        const cs = portesCase(k);
        return `<button class="case-equip${cs.length ? " pleine" : ""}${k.rond ? " ronde" : ""}${k.sangle ? " petite" : ""}" data-case="${k.cle}" style="left:${k.x}px;top:${k.y}px;width:${k.w}px;height:${k.h}px"
          aria-label="${k.libelle} : ${cs.length ? echap(cs.map((c) => c.nom).join(", ")) : "vide"}" ${peutEquiper() || cs.length ? "" : "disabled"}>${vignetteCase(k)}</button>
          ${k.sangle ? "" : `<span class="libelle-case" style="left:${k.x - 10}px;top:${k.y + k.h + (k.y > 400 ? 14 : 6)}px;width:${k.w + 20}px">${k.libelle}</span>`}`;
      }).join("")}
      <span class="libelle-case" style="left:${CADRE_SANGLES.x - 20}px;top:${CADRE_SANGLES.y + CADRE_SANGLES.h + 14}px;width:${CADRE_SANGLES.w + 40}px">Ceinture ou bandoulière</span>
      <p class="regle-mains">Deux mains : deux armes à une main, une arme et un bouclier, ou une arme à deux mains. Ceinture ou bandoulière : trois armes ou objets légers ou normaux. Bijoux : amulettes et bagues, sans limite.</p>
    </div></div>
  </section>`;
  const cadre = $(".poupee-cadre", zone), poupee = $(".poupee", zone);
  const ajuster = () => { const z = Math.min(1.35, cadre.clientWidth / 370); poupee.style.setProperty("--z", z.toFixed(3)); cadre.style.height = `${Math.round(HAUTEUR_POUPEE * z)}px`; };
  ajuster();
  if (!etat.ajustePoupee) { etat.ajustePoupee = true; addEventListener("resize", () => { const c = $(".poupee-cadre"); if (c) rendreContenu(); }); }
  $("#vers-inventaire", zone).addEventListener("click", () => choisirRayon({ rM: "equipement" }));
  zone.querySelectorAll("[data-case]").forEach((b) => b.addEventListener("click", () => choisirPourCase(CASES.find((k) => k.cle === b.dataset.case))));
}

function choisirPourCase(k) {
  const portes = portesCase(k);
  const options = peutEquiper() ? compatiblesCase(k) : [];
  const f = document.createElement("div");
  f.className = "feuille";
  f.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="titre-case">
    <h2 id="titre-case">${k.libelle}</h2>
    ${portes.length ? `<div class="liste-case">${portes.map((c) => `<div class="ligne-case porte">
        <img src="${urlImage(vignetteDe(c), "t")}" alt=""><span><strong>${echap(c.nom)}</strong>Porté${casesPortees(etat.main.get(c.id)).length > 1 ? `, occupe ${casesPortees(etat.main.get(c.id)).length} cases` : ""}</span>
        <button class="bouton discret" data-voir="${c.id}">Voir</button>${peutEquiper() ? `<button class="bouton discret" data-retirer="${c.id}">Retirer</button>` : ""}</div>`).join("")}</div>` : ""}
    ${peutEquiper() ? (options.filter((o) => !portes.includes(o.c)).length
      ? `<p>${portes.length && !k.multiple ? "Ou remplacer par :" : "Cartes de ta main qui se portent ici :"}</p><div class="liste-case">${options.filter((o) => !portes.includes(o.c)).map((o, i) => `<button class="ligne-case${o.refus ? " refusee" : ""}" data-mettre="${i}" ${o.refus ? "disabled" : ""}>
          <img src="${urlImage(vignetteDe(o.c), "t")}" alt=""><span><strong>${echap(o.c.nom)}</strong>${o.refus ? `<em>${o.refus}</em>` : echap([o.c.emplacement, o.c.poids].filter(Boolean).join(" · ") || (k.sangle ? "Poids non renseigné" : ""))}</span></button>`).join("")}</div>`
      : `<p>${portes.length ? "Aucune autre carte de ta main ne se porte ici." : "Aucune carte de ta main ne se porte ici pour l'instant."}</p>`) : ""}
    <button class="bouton discret" id="fermer-case">Fermer</button>
  </div>`;
  document.body.appendChild(f);
  const fermer = () => f.remove();
  const libres = options.filter((o) => !portes.includes(o.c));
  f.addEventListener("click", (e) => { if (e.target === f) fermer(); });
  $("#fermer-case", f).addEventListener("click", fermer);
  f.querySelectorAll("[data-mettre]").forEach((b) => b.addEventListener("click", () => { const o = libres[+b.dataset.mettre]; fermer(); equiper(o.c.id, o.cases); }));
  f.querySelectorAll("[data-retirer]").forEach((b) => b.addEventListener("click", () => { fermer(); equiper(b.dataset.retirer, []); }));
  f.querySelectorAll("[data-voir]").forEach((b) => b.addEventListener("click", () => { fermer(); ouvrirCarte(b.dataset.voir, { mode: "doux", liste: portes.map((c) => c.id) }); }));
  $("button", f)?.focus();
}

function choixEquipement() {
  const f = document.createElement("div");
  f.className = "feuille";
  f.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="titre-choix-equip">
    <h2 id="titre-choix-equip">Équipement</h2>
    <button class="choix-equip" id="choix-porte">${icone("s-perso")}<span><strong>Équipement porté</strong>Ce que ton personnage a sur lui, case par case</span></button>
    <button class="choix-equip" id="choix-inventaire">${icone("s-sac")}<span><strong>Mon inventaire</strong>Les armes, armures et objets de ta main</span></button>
    <button class="bouton discret" id="choix-annuler">Annuler</button>
  </div>`;
  document.body.appendChild(f);
  const fermer = () => f.remove();
  f.addEventListener("click", (e) => { if (e.target === f) fermer(); });
  $("#choix-annuler", f).addEventListener("click", fermer);
  $("#choix-porte", f).addEventListener("click", () => { fermer(); ouvrirPoupee(); });
  $("#choix-inventaire", f).addEventListener("click", () => { fermer(); choisirRayon({ rM: "equipement" }); });
  $("#choix-porte", f).focus();
}
function ouvrirPoupee() {
  etat.surHub = false; etat.moment = null; etat.poupee = true;
  if (etat.selection) { etat.selection = null; $(".barre-selection")?.remove(); }
  rendre();
  scrollTo({ top: 0 });
}

function rendreMoment(zone) {
  const m = momentDe(etat.moment);
  const liste = filtrerRecherche(cartesVisibles()).filter((c) => m.sous.includes(c.sous_onglet)).sort((a, b) => a.ordre - b.ordre);
  const groupes = m.sous.map((s) => [s, liste.filter((c) => c.sous_onglet === s)]).filter(([, cs]) => cs.length);
  const outilSel = peutRendre() && liste.some((c) => etat.main.has(c.id)) ? boutonSelection() : "";
  zone.innerHTML = `<div class="ligne-selection"><h2 class="moment-titre">${icone(m.icone)}${echap(m.libelle)}</h2>${outilSel}</div>` + (groupes.length
    ? afficherGroupes(groupes, { titreNiveau: "h3" })
    : `<p class="vide"><strong>Rien pour ce moment</strong>Les cartes que tu recevras pour ${echap(m.libelle.toLowerCase())} apparaîtront ici.</p>`);
  brancherGroupes(zone);
  brancherVignettes(zone);
  brancherBoutonsSelection(zone);
}

// ---------------------------------------------------------------------
//  Vue d'une carte : reveal, inclinaison 3D, pages
// ---------------------------------------------------------------------
let vueOuverte = null;

const GRAND_ECRAN = "(min-width: 1100px) and (min-height: 600px)";
// Les cartes confiées par le MJ s'ouvrent comme un paquet : le sceau éclate, les cartes s'envolent
// et flottent, recto flouté ; on les découvre une à une, puis on touche une carte découverte pour la lire.
function ouvrirReception(ids) {
  if (!ids.length) return;
  ouvrirPaquet(ids);
}
let paquetOuvert = null;
function titrePaquet(cartes) {
  const n = cartes.length, donnees = cartes.filter((c) => etat.main.has(c.id)).length;
  if (donnees === n) return n > 1 ? `Le MJ t'a confié ${n} cartes` : "Le MJ t'a confié une carte";
  if (!donnees) return n > 1 ? `Le MJ te montre ${n} cartes` : "Le MJ te montre une carte";
  return `Le MJ te réserve ${n} cartes`;
}
function dispositionPaquet(n) {
  // colonnes et taille des cartes pour que tout le paquet tienne à l'écran
  const l = innerWidth;
  const large = l >= 900;
  const cols = n === 1 ? 1 : large ? (n <= 5 ? n : Math.ceil(n / 2)) : n <= 4 ? 2 : 3;
  const rangs = Math.ceil(n / cols);
  const ratio = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ratio-carte")) || 0.7;
  // titre, consigne et boutons (environ 180 px), plus le nom sous chaque rangée de cartes
  const h = innerHeight - 250 - rangs * (large ? 60 : 84) - (rangs - 1) * 30;
  const parLargeur = (Math.min(l, 1400) - 32 - (cols - 1) * 18) / cols;
  const parHauteur = (h / rangs) * ratio;
  return { cols, largeur: Math.max(70, Math.min(parLargeur, parHauteur, n === 1 ? 340 : 260)) };
}
// petits sons de jeu, synthétisés (aucun fichier à charger) ; coupables, et le choix est retenu
let audioPaquet = null;
const sonPaquetActif = () => { try { return localStorage.getItem("corvan-son-paquet") !== "non"; } catch { return true; } };
function sonPaquet(quoi) {
  if (!sonPaquetActif()) return;
  try {
    audioPaquet ||= new (window.AudioContext || window.webkitAudioContext)();
    const ac = audioPaquet, t = ac.currentTime;
    if (ac.state === "suspended") ac.resume();
    const ton = (f, debut, duree, vol = 0.12, type = "sine", f2 = f) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t + debut); o.frequency.exponentialRampToValueAtTime(f2, t + debut + duree);
      g.gain.setValueAtTime(0.0001, t + debut); g.gain.exponentialRampToValueAtTime(vol, t + debut + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + debut + duree);
      o.connect(g).connect(ac.destination); o.start(t + debut); o.stop(t + debut + duree + 0.05);
    };
    const souffle = (debut, duree, vol, de, vers) => {
      const n = ac.sampleRate * duree, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
      for (let k = 0; k < n; k++) d[k] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(), filtre = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = b; filtre.type = "bandpass"; filtre.Q.value = 1.2;
      filtre.frequency.setValueAtTime(de, t + debut); filtre.frequency.exponentialRampToValueAtTime(vers, t + debut + duree);
      g.gain.setValueAtTime(0.0001, t + debut); g.gain.exponentialRampToValueAtTime(vol, t + debut + duree * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + debut + duree);
      src.connect(filtre).connect(g).connect(ac.destination); src.start(t + debut);
    };
    if (quoi === "charge") { souffle(0, 0.9, 0.18, 200, 1400); ton(70, 0, 0.9, 0.08, "triangle", 120); }
    if (quoi === "eclat") { souffle(0, 0.5, 0.35, 2400, 300); ton(90, 0, 0.6, 0.25, "sine", 40); ton(880, 0.05, 0.6, 0.05, "triangle", 1320); }
    if (quoi === "or") { ton(660, 0, 0.5, 0.1, "triangle"); ton(990, 0.08, 0.7, 0.09, "triangle"); ton(1320, 0.16, 0.9, 0.06, "sine"); souffle(0, 0.35, 0.08, 3000, 6000); }
    if (quoi === "argent") { ton(520, 0, 0.45, 0.08, "sine"); ton(780, 0.07, 0.6, 0.06, "sine"); }
    if (quoi === "survol") ton(1200, 0, 0.12, 0.025, "sine", 1500);
  } catch { /* pas de son : la découverte continue */ }
}

async function ouvrirPaquet(ids) {
  fermerPaquet(true);
  const cartes = ids.map((id) => etat.cartes.get(id)).filter(Boolean);
  if (!cartes.length) return;
  const n = cartes.length;
  const p = { ids: cartes.map((c) => c.id), decouvertes: new Set() };
  paquetOuvert = p;
  const f = document.createElement("div");
  f.className = "paquet";
  f.setAttribute("role", "dialog");
  f.setAttribute("aria-modal", "true");
  f.setAttribute("aria-label", n > 1 ? `${n} cartes à découvrir` : "Une carte à découvrir");
  const { cols, largeur } = dispositionPaquet(n);
  const donnees = cartes.filter((c) => etat.main.has(c.id)).length;
  f.innerHTML = `
    <div class="paquet-plateau" aria-hidden="true"><span class="anneau a1"></span><span class="anneau a2"></span><span class="anneau a3"></span></div>
    <canvas class="braises" aria-hidden="true"></canvas>
    <button class="paquet-son" aria-pressed="${sonPaquetActif()}" aria-label="Son">${icone(sonPaquetActif() ? "i-son" : "i-muet")}</button>
    <header class="paquet-bandeau">
      <span class="ruban"><span class="paquet-titre">${titrePaquet(cartes)}</span></span>
      <span class="paquet-legende">${donnees ? `<span class="puce-gemme or"></span> confiée${donnees > 1 ? "s" : ""} : ${donnees}` : ""}${donnees && donnees < n ? "<span class=\"sep\"></span>" : ""}${donnees < n ? `<span class="puce-gemme argent"></span> montrée${n - donnees > 1 ? "s" : ""} : ${n - donnees}` : ""}</span>
    </header>
    <div class="paquet-sceau" aria-hidden="true">${sceau()}</div>
    <div class="paquet-cartes" style="--cols:${cols};--l:${largeur.toFixed(0)}px">
      ${cartes.map((c, i) => {
        const cle = vignetteDe(c);
        const donnee = etat.main.has(c.id);
        const a = (Math.random() * 4 - 2).toFixed(1);
        return `<button class="carte-paquet ${donnee ? "donnee" : "montree"}" data-i="${i}" style="--i:${i};--a:${a}deg;--d:${(Math.random() * -3).toFixed(2)}s" aria-label="Carte cachée ${i + 1} sur ${n} : touche pour la découvrir">
          <span class="flotteur">
            <span class="aura"></span><span class="rayons"></span>
            <span class="recto">
              ${cle ? `<img src="${urlImage(cle, "t")}" data-grande="${urlImage(cle, "c")}" alt="" draggable="false" decoding="async">` : `<span class="dos-corvan">${sceau("")}</span>`}
              <span class="cadre-cache"><span class="coin c1"></span><span class="coin c2"></span><span class="coin c3"></span><span class="coin c4"></span>${sceau("sigle-cache")}</span>
            </span>
            <span class="gemme"></span>
            <span class="eclat-paquet"></span>
          </span>
          <span class="nom-paquet"><strong><span class="puce-gemme ${donnee ? "or" : "argent"}"></span> ${echap(c.nom)}</strong><small>${donnee ? "Obtenue" : "Vue seulement"}</small></span>
        </button>`;
      }).join("")}
    </div>
    <footer class="paquet-pied">
      <span class="paquet-compte" aria-live="polite"><b>0</b> / ${n}</span>
      <p class="paquet-indice">${n > 1 ? "Touche une carte pour la découvrir" : "Touche la carte pour la découvrir"}</p>
      <div class="paquet-actions"><button class="bouton-jeu secondaire" id="paquet-tout">${n > 1 ? "Tout découvrir" : "Découvrir"}</button><button class="bouton-jeu" id="paquet-fin" hidden>Terminer</button></div>
    </footer>`;
  document.body.appendChild(f);
  document.body.classList.add("carte-ouverte");
  p.f = f;
  // les cartes cachées montrent une petite image floutée ; la grande se charge en attendant
  f.querySelectorAll("img[data-grande]").forEach((img) => { const g = new Image(); g.decoding = "async"; g.src = img.dataset.grande; });
  const boutons = [...f.querySelectorAll(".carte-paquet")];
  $(".paquet-son", f).addEventListener("click", (e) => {
    const oui = !sonPaquetActif();
    try { localStorage.setItem("corvan-son-paquet", oui ? "oui" : "non"); } catch { /* */ }
    e.currentTarget.setAttribute("aria-pressed", oui);
    e.currentTarget.innerHTML = icone(oui ? "i-son" : "i-muet");
  });
  const maj = () => {
    const toutes = p.decouvertes.size === n;
    $(".paquet-compte b", f).textContent = p.decouvertes.size;
    $("#paquet-tout", f).hidden = toutes;
    $("#paquet-fin", f).hidden = !toutes;
    f.classList.toggle("fini", toutes);
    $(".paquet-indice", f).textContent = toutes
      ? (n > 1 ? "Touche une carte pour la lire en grand" : "Touche la carte pour la lire en grand")
      : n - p.decouvertes.size > 1 ? `Encore ${n - p.decouvertes.size} cartes à découvrir` : "Encore une carte à découvrir";
    if (toutes) $("#paquet-fin", f).focus({ preventScroll: true });
  };
  async function decouvrir(b, rapide = false) {
    const i = +b.dataset.i, c = cartes[i];
    if (p.decouvertes.has(i) || b.classList.contains("en-cours")) return;
    b.classList.add("en-cours");
    const or = etat.main.has(c.id);
    if (!MOUVEMENT_REDUIT && !rapide) { b.classList.add("tremble-paquet"); await attendre(380); b.classList.remove("tremble-paquet"); }
    const img = b.querySelector("img[data-grande]");
    if (img) img.src = img.dataset.grande;
    b.classList.add("decouverte");
    sonPaquet(or ? "or" : "argent");
    b.setAttribute("aria-label", `${c.nom} : touche pour la lire en grand`);
    if (!MOUVEMENT_REDUIT) {
      const cv = document.createElement("canvas");
      cv.className = "braises";
      f.appendChild(cv);
      setTimeout(() => braises(cv, b.querySelector(".recto")), 180);
      setTimeout(() => cv.remove(), 3200);
    }
    p.decouvertes.add(i);
    b.classList.remove("en-cours");
    if (!etat.vues.has(c.id)) marquerVue(c.id);
    navigator.vibrate?.(or ? [20, 40, 30] : 15);
    maj();
  }
  boutons.forEach((b) => {
    b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && f.classList.contains("pret") && !p.decouvertes.has(+b.dataset.i)) sonPaquet("survol"); });
    b.addEventListener("click", () => {
      if (!f.classList.contains("pret")) return;
      const i = +b.dataset.i;
      if (p.decouvertes.has(i)) ouvrirCarte(cartes[i].id, { mode: "doux", liste: p.ids });
      else decouvrir(b);
    });
  });
  $("#paquet-tout", f).addEventListener("click", async () => {
    for (const b of boutons) { if (paquetOuvert !== p) return; if (!p.decouvertes.has(+b.dataset.i)) { decouvrir(b, true); await attendre(MOUVEMENT_REDUIT ? 0 : 260); } }
  });
  $("#paquet-fin", f).addEventListener("click", () => fermerPaquet());
  // le sceau tremble, se brise, et les cartes s'envolent depuis le centre
  requestAnimationFrame(() => f.classList.add("ouvert"));
  if (MOUVEMENT_REDUIT) { f.classList.add("eclate", "pret"); return; }
  demanderGyroscope();
  await attendre(250);
  f.classList.add("charge");
  sonPaquet("charge");
  await attendre(900);
  if (paquetOuvert !== p) return;
  const centre = f.querySelector(".paquet-sceau").getBoundingClientRect();
  for (const b of boutons) {
    const r = b.querySelector(".recto").getBoundingClientRect();
    b.style.setProperty("--dx", `${(centre.left + centre.width / 2 - (r.left + r.width / 2)).toFixed(0)}px`);
    b.style.setProperty("--dy", `${(centre.top + centre.height / 2 - (r.top + r.height / 2)).toFixed(0)}px`);
  }
  f.classList.add("eclate");
  sonPaquet("eclat");
  braises(f.querySelector("canvas.braises"), f.querySelector(".paquet-sceau"));
  navigator.vibrate?.(35);
  await attendre(600 + n * 90);
  if (paquetOuvert !== p) return;
  f.classList.add("pret");
  boutons[0]?.focus({ preventScroll: true });
  // les cartes suivent l'inclinaison du téléphone, comme dans la vue d'une carte
  brancherGyroscope(p, f, () => false, () => paquetOuvert === p);
}
function fermerPaquet(immediat = false) {
  const p = paquetOuvert;
  if (!p) return;
  paquetOuvert = null;
  p.arreterGyro?.();
  if (!vueOuverte) document.body.classList.remove("carte-ouverte");
  if (immediat) { p.f.remove(); return; }
  p.f.classList.remove("ouvert");
  setTimeout(() => p.f.remove(), 300);
  etat.surHub = true;
  rendre();
}
const annonceReception = (ids, i) => {
  const quoi = etat.main.has(ids[i]) ? "Le MJ te confie une carte" : "Le MJ te montre une carte";
  return ids.length > 1 ? `${quoi} · ${i + 1} sur ${ids.length}` : quoi;
};
function receptionSuivante(v) {
  const r = v.reception;
  if (!r) return;
  if (!v.revele) return reveler(v);
  const i = r.i + 1;
  if (i >= r.ids.length) { fermerCarte(); etat.surHub = true; rendre(); return; }
  ouvrirCarte(r.ids[i], { mode: "drame", annonce: annonceReception(r.ids, i), reception: { ids: r.ids, i }, depuis: "bas" });
}
function mainReception(v) {
  const r = v.reception;
  const reste = r.ids.slice(r.i + 1);
  if (!reste.length) return "";
  // la prochaine au centre, relevée ; les plus récentes s'écartent derrière elle
  const n = Math.min(reste.length, 7);
  const pas = n > 1 ? Math.min(13, 60 / (n - 1)) : 0;
  const cartes = reste.slice(0, n).map((id, k) => {
    const c = etat.cartes.get(id);
    const f = facesDe(c)[0];
    const img = c.dos_commun ? urlImage(c.dos_commun, "t") : f ? urlImage(f.cle, "t") : "";
    // k = 0 au centre, puis alternativement à droite et à gauche
    const rang = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
    return `<span class="en-main${k === 0 ? " prochaine" : ""}" style="--a:${(rang * pas).toFixed(1)}deg;--z:${n - k}">${img ? `<img src="${img}" alt="" draggable="false">` : `<span class="dos-corvan">${sceau("")}</span>`}</span>`;
  }).reverse().join("");
  return `<button class="main-cadeaux" aria-label="Découvrir la carte suivante (${reste.length} restante${reste.length > 1 ? "s" : ""})">
    <span class="main-titre">${reste.length > 1 ? `Encore ${reste.length} cartes t'attendent` : "Encore une carte t'attend"}</span>
    <span class="main-cartes">${cartes}</span>
  </button>`;
}

async function ouvrirCarte(id, { mode = "doux", annonce = "", liste = null, depuis = "", pile = [], reception = null } = {}) {
  const carte = etat.cartes.get(id);
  if (!carte) return;
  // en glissant d'une carte à l'autre, l'ancienne vue reste affichée jusqu'à ce que la nouvelle soit prête
  const ancienne = depuis ? detacherVue() : (fermerCarte(true), null);
  const index = liste ? liste.indexOf(id) : -1;
  const v = { carte, versionMJ: false, page: 0, faces: facesDe(carte), liste: index >= 0 && liste.length > 1 ? liste : null, index, pile, reception };
  vueOuverte = v;
  const voile = document.createElement("div");
  voile.className = reception ? "voile reception" : "voile";
  voile.setAttribute("role", "dialog");
  voile.setAttribute("aria-modal", "true");
  voile.setAttribute("aria-label", carte.nom);
  // Face montrée avant le reveal, et page dévoilée par le retournement :
  //  - dos commun de la catégorie (Trouvailles…) -> on dévoile le recto ;
  //  - sinon le recto -> on dévoile le verso ;
  //  - carte à une seule face -> dos du Corvan, puis la face.
  let pageReveal = 0;
  let dos = `<div class="dos-corvan">${sceau("")}</div>`;
  if (carte.dos_commun) {
    dos = `<img src="${urlImage(carte.dos_commun)}" alt="">`;
  } else if (v.faces.length > 1) {
    const iVerso = v.faces.findIndex((f, i) => i > 0 && f.face.startsWith("verso"));
    pageReveal = iVerso > 0 ? iVerso : 1;
    dos = `<img src="${urlImage(v.faces[0].cle)}" alt="${echap(carte.nom)}, recto">`;
  }
  voile.innerHTML = `
    <div class="brume" aria-hidden="true"><span></span><span></span><span></span></div>
    <canvas class="braises" aria-hidden="true"></canvas>
    <button class="fermer" aria-label="Fermer">${icone("i-fermer")}</button>
    <button class="accueil-carte" aria-label="Revenir à l'accueil">${sceau("")}</button>
    <div class="colonne-vue">
      <div class="scene">
        ${eventail(v)}
        <div class="lueur"></div>
        <div class="inclinaison">
          <div class="carte3d">
            <div class="face dos">${dos}</div>
            <div class="face devant"><img alt=""></div>
          </div>
          <div class="reflet"></div>
        </div>
      </div>
      <p class="indice">${annonce ? `<span>${echap(annonce)}</span>` : ""}Touche la carte pour la révéler</p>
      <div class="infos-carte">
      <div class="legende">
        ${annonce ? `<p class="annonce">${echap(annonce)}</p>` : ""}
        <h2>${echap(carte.nom)}</h2>
        ${estApercue(carte) ? `<p class="mention-vue">Carte vue : tu ne l'as pas obtenue. Elle ne compte pas dans ton inventaire.</p>` : ""}
        ${carte.details?.["Sous-titre"] ? `<p class="sous-titre">${echap(carte.details["Sous-titre"])}</p>` : ""}
        <p class="meta">${echap([carte.sous_onglet?.replace(/^Règles · /, "Règles : "), carte.scenario].filter(Boolean).join(", "))}</p>
        ${carte.emplacement || carte.poids ? `<p class="emplacement">${echap([carte.emplacement && `Se porte : ${carte.emplacement}`, carte.poids && `Poids : ${/^\d+$/.test(carte.poids) ? `${carte.poids} emplacements` : carte.poids}`].filter(Boolean).join(" · "))}</p>` : ""}
        ${puceTraits(carte)}
        <div class="pages"></div>
      </div>
      <div class="actions-carte attente"></div>
      ${ficheCarte(carte)}
      ${estMJ() ? `<div class="panneau-mj"></div>` : ""}
      </div>
    </div>`;
  document.body.appendChild(voile);
  document.body.style.overflow = "hidden";
  // sur ordinateur, la fiche s'affiche ouverte à côté de la carte
  if (matchMedia(GRAND_ECRAN).matches) voile.querySelector(".fiche-carte")?.setAttribute("open", "");
  // en ouvrant la fiche, la vue défile d'elle-même pour la montrer
  voile.querySelector(".fiche-carte summary")?.addEventListener("click", (e) => {
    const fiche = e.currentTarget.parentElement;
    setTimeout(() => {
      if (!fiche.open) return;
      const zone = fiche.closest(".infos-carte, .colonne-vue");
      const boite = getComputedStyle(zone).overflowY === "auto" ? zone : voile.querySelector(".colonne-vue");
      const r = fiche.getBoundingClientRect(), z = boite.getBoundingClientRect();
      const marge = 16;
      // assez de place : on amène le bas de la fiche à l'écran ; sinon son haut en tête
      const delta = r.height + marge * 2 > z.height ? r.top - z.top - marge : r.bottom - z.bottom + marge;
      if (delta > 0) boite.scrollBy({ top: delta, behavior: MOUVEMENT_REDUIT ? "auto" : "smooth" });
    }, 30);
  });
  v.voile = voile;
  const ratio = v.faces[0]?.largeur && v.faces[0]?.hauteur ? v.faces[0].largeur / v.faces[0].hauteur : 0.6;
  voile.style.setProperty("--ratio-carte", ratio.toFixed(3));

  voile.querySelector(".fermer").addEventListener("click", () => fermerCarte());
  voile.querySelector(".accueil-carte").addEventListener("click", (e) => {
    e.stopPropagation();
    fermerCarte();
    etat.surHub = true; etat.poupee = false; etat.moment = null;
    rendre(); scrollTo({ top: 0 });
  });
  // toucher n'importe où ailleurs que sur la carte (ou un bouton, la fiche…) referme la vue
  voile.addEventListener("click", (e) => {
    if (e.target.closest(".scene, button, a, input, select, textarea, label, details, .panneau-mj, .pile-retour")) return;
    if (getSelection()?.toString()) return;
    fermerCarte();
  });
  document.addEventListener("keydown", toucheVue);
  brancherInclinaison(v);

  const img = voile.querySelector(".devant img");
  await afficherPage(v, pageReveal, false);
  try { await v.voile.querySelector(".dos img")?.decode(); } catch { /* */ }
  try { await img.decode(); } catch { /* l'image s'affichera quand elle sera prête */ }

  if (depuis) {
    voile.classList.add("ouvert", "sans-fondu");
    ancienne?.remove();
  } else requestAnimationFrame(() => voile.classList.add("ouvert"));
  brancherEventail(v);
  if (reception) {
    voile.insertAdjacentHTML("beforeend", mainReception(v));
    $(".main-cadeaux", voile)?.addEventListener("click", (e) => { e.stopPropagation(); receptionSuivante(v); });
  }
  if (v.pile.length) {
    voile.insertAdjacentHTML("beforeend", pileRetour(v));
    $(".pile-retour", voile).addEventListener("click", (e) => { e.stopPropagation(); revenirPile(v); });
  }
  voile.querySelectorAll("[data-trait]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const ids = [...traitsDe(carte), ...renvoisDe(carte)].map((t) => t.id);
    // la carte d'origine rejoint la pile, en arrière-plan, pour y revenir d'un geste
    ouvrirCarte(b.dataset.trait, { mode: "doux", liste: ids, depuis: "droite", pile: [...v.pile, { id: carte.id, liste: v.liste, nom: carte.nom }] });
  }));
  // tout ce qui bouge derrière le voile est mis en pause : le téléphone ne calcule que la carte
  document.body.classList.add("carte-ouverte");
  document.querySelectorAll(".roue-trace").forEach((svg) => svg.pauseAnimations?.());
  const scene = voile.querySelector(".scene");
  const carte3d = voile.querySelector(".carte3d");
  scene.classList.add(depuis ? `arrive-${depuis}` : "monte");
  v.mode = mode;
  v.revele = false;
  // déjà découverte : elle s'ouvre directement, face visible (sauf si l'on veut toujours le reveal)
  const reveal = modeReveal();
  const directe = reveal === "jamais" || (reveal === "premiere" && etat.vues.has(id));
  if (directe) {
    if (!etat.vues.has(id)) { marquerVue(id); if (!estMJ() && etat.main.has(id)) setTimeout(rendre, 0); }
    carte3d.style.transition = "none";
    carte3d.classList.add("face-visible");
    v.revele = true;
    voile.querySelector(".legende").classList.add("visible");
    voile.querySelector(".actions-carte").classList.remove("attente");
    if (estMJ()) rendrePanneauMJ(v);
    voile.querySelector(".fermer").focus({ preventScroll: true });
    await attendre(380);
    carte3d.style.transition = "";
    if (vueOuverte === v) scene.classList.remove("monte", "arrive-droite", "arrive-gauche", "arrive-bas");
    return;
  }
  await attendre(380);
  if (vueOuverte !== v) return;
  scene.classList.remove("monte", "arrive-droite", "arrive-gauche", "arrive-bas");
  // la carte flotte, face recto, jusqu'à ce que le joueur la touche
  scene.classList.add("flotte");
  voile.querySelector(".indice").classList.add("visible");
  voile.querySelector(".fermer").focus({ preventScroll: true });
}

async function reveler(v) {
  if (v.revele || v.enCours) return;
  v.enCours = true;
  const { voile, carte } = v;
  const scene = voile.querySelector(".scene");
  const carte3d = voile.querySelector(".carte3d");
  scene.classList.remove("flotte");
  voile.querySelector(".indice").classList.remove("visible");
  if (v.mode === "drame") {
    voile.classList.add("intense");
    scene.classList.add("tremble");
    await attendre(560);
    scene.classList.remove("tremble");
  }
  carte3d.classList.add("face-visible");
  scene.classList.add("eclat");
  if (v.mode === "drame" && !MOUVEMENT_REDUIT) setTimeout(() => braises(voile.querySelector("canvas.braises"), scene), 260);
  await attendre(520);
  scene.classList.remove("eclat");
  voile.classList.remove("intense");
  v.revele = true;
  v.enCours = false;
  if (vueOuverte !== v) return;
  voile.querySelector(".legende").classList.add("visible");
  voile.querySelector(".actions-carte").classList.remove("attente");
  if (!etat.vues.has(carte.id)) {
    marquerVue(carte.id);
    if (!estMJ() && etat.main.has(carte.id)) rendre();
  }
  if (estMJ()) rendrePanneauMJ(v);
}

// un toucher : révèle la carte, puis passe d'une face à l'autre
const toucher = (v) => (v.revele ? pageSuivante(v, 1) : reveler(v));

function toucheVue(e) {
  if (!vueOuverte) return;
  if (e.key === "Escape") fermerCarte();
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toucher(vueOuverte); }
  if (e.key === "Backspace" && revenirPile(vueOuverte)) { e.preventDefault(); return; }
  if (e.key === "ArrowRight") vueOuverte.liste ? carteVoisine(vueOuverte, 1) : pageSuivante(vueOuverte, 1);
  if (e.key === "ArrowLeft") vueOuverte.liste ? carteVoisine(vueOuverte, -1) : pageSuivante(vueOuverte, -1);
}

// ---------------------------------------------------------------------
//  Fiche d'une carte : toutes les colonnes de l'Excel (caractéristiques, prix, effets…)
// ---------------------------------------------------------------------
// Traits des armes : chaque trait cité dans la colonne « Traits » renvoie à sa carte (rayon « Caractéristiques des armes »)
const ALIAS_TRAITS = { "enchaine": "a chaine", "a chaines": "a chaine" };
function traitsDe(carte) {
  const texte = plat(carte?.details?.Traits);
  if (!texte) return [];
  if (!etat.indexTraits || etat.indexTraits.taille !== etat.cartes.size) {
    const m = new Map();
    for (const c of etat.cartes.values()) if (c.sous_onglet === "Caractéristiques des armes") m.set(plat(c.nom), c.id);
    for (const [a, cible] of Object.entries(ALIAS_TRAITS)) if (m.has(cible)) m.set(a, m.get(cible));
    etat.indexTraits = { m, taille: etat.cartes.size };
  }
  const trouves = [];
  for (const [nom, id] of etat.indexTraits.m) {
    const re = new RegExp(`(^|[^a-z])${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`);
    if (re.test(texte) && !trouves.includes(id)) trouves.push(id);
  }
  return trouves.map((id) => etat.cartes.get(id)).sort((a, b) => texte.indexOf(plat(a.nom)) - texte.indexOf(plat(b.nom)));
}
// Renvois : les mots en MAJUSCULES des textes d'une carte (RENVERSER, MÊLÉE, OUVRIR LA MARCHE…) qui sont le nom d'une autre carte
const MOT_MAJ = /[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇŒÆ][A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇŒÆ'’-]{2,}(?:\s+(?:[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇŒÆ'’-]{2,}|À|D'|L'))*/g;
function indexNoms() {
  if (etat.indexNoms?.taille === etat.cartes.size) return etat.indexNoms.m;
  const m = new Map();
  for (const c of etat.cartes.values()) {
    const k = plat(c.nom).replace(/’/g, "'");
    const deja = m.get(k);
    if (!deja || (!estAide(deja) && estAide(c))) m.set(k, c);
  }
  etat.indexNoms = { m, taille: etat.cartes.size };
  return m;
}
function trouverNom(mot) {
  const m = indexNoms();
  const k = plat(mot).replace(/’/g, "'").replace(/\s+/g, " ").trim();
  const essais = [k, k.replace(/es$/, ""), k.replace(/s$/, ""), k.replace(/e$/, ""), k.replace(/ez\b/, "er"), k.replace(/^ouvre /, "ouvrir ")];
  for (const e of essais) if (m.has(e)) return m.get(e);
  return null;
}
function renvoisDe(carte) {
  if (!carte) return [];
  if (carte._renvois) return carte._renvois;
  const traits = new Set(traitsDe(carte).map((t) => t.id));
  const res = [];
  for (const [k, v] of Object.entries(carte.details || {})) {
    if (k === "Source" || k === "Traits") continue;
    for (const mot of String(v).match(MOT_MAJ) || []) {
      const c = trouverNom(mot);
      if (c && c.id !== carte.id && !traits.has(c.id) && !res.includes(c)) res.push(c);
    }
  }
  return (carte._renvois = res);
}
const puceTraits = (carte) => {
  const ts = traitsDe(carte), rs = renvoisDe(carte);
  const puces = (l) => l.map((t) => `<button class="puce-trait" data-trait="${t.id}">${echap(t.nom)}</button>`).join("");
  return (ts.length ? `<div class="traits-carte"><span>Traits</span>${puces(ts)}</div>` : "")
    + (rs.length ? `<div class="traits-carte renvois"><span>Voir aussi</span>${puces(rs)}</div>` : "");
};

const ATTRIBUTS = ["Force", "Agilité", "Esprit", "Empathie"];
const HORS_FICHE = new Set(["Sous-titre", "Source", ...ATTRIBUTS]);
function ficheCarte(carte) {
  const d = carte.details || {};
  const note = estMJ() ? etat.notes?.get(carte.id) : "";
  const lignes = Object.entries(d).filter(([k]) => !HORS_FICHE.has(k));
  const attributs = ATTRIBUTS.filter((a) => d[a]);
  if (!lignes.length && !attributs.length && !note) return "";
  const texteLong = (k, v) => k.startsWith("Texte") || k === "Effet" || v.length > 40;
  return `<details class="fiche-carte">
    <summary>Détails de la carte</summary>
    ${attributs.length ? `<div class="attributs">${attributs.map((a) => `<div><span>${a}</span><strong>${echap(d[a])}</strong></div>`).join("")}</div>` : ""}
    <dl>${lignes.map(([k, v]) => `<div class="${texteLong(k, v) ? "long" : ""}"><dt>${echap(k)}</dt><dd>${echap(v).replace(/ · /g, "<br>")}${k === "Traits" && traitsDe(carte).length ? `<span class="liens-traits">${traitsDe(carte).map((t) => `<button class="puce-trait" data-trait="${t.id}">${echap(t.nom)}</button>`).join("")}</span>` : ""}</dd></div>`).join("")}</dl>
    ${note ? `<div class="note-mj"><strong>Texte MJ</strong><p>${echap(note)}</p></div>` : ""}
    ${d.Source ? `<p class="source">Source : ${echap(d.Source)}</p>` : ""}
  </details>`;
}

// Pile des cartes d'origine : visible en arrière-plan, en haut à gauche ; la toucher ramène à la précédente
function pileRetour(v) {
  const p = v.pile, der = p[p.length - 1];
  const cartes = p.slice(-3).map((x, i, l) => {
    const c = etat.cartes.get(x.id), cle = c && vignetteDe(c);
    return `<span class="pile-carte" style="--r:${(l.length - 1 - i) * -10 - 4}deg;--d:${(l.length - 1 - i) * -9}px">${cle ? `<img src="${urlImage(cle, "t")}" alt="">` : ""}</span>`;
  }).join("");
  return `<button class="pile-retour" aria-label="Revenir à ${echap(der.nom)}${p.length > 1 ? ` (${p.length} cartes en arrière)` : ""}">
    <span class="pile-cartes">${cartes}</span><span class="pile-nom">← ${echap(der.nom)}</span></button>`;
}
function revenirPile(v) {
  if (!v?.pile?.length) return false;
  const der = v.pile[v.pile.length - 1];
  ouvrirCarte(der.id, { mode: "doux", liste: der.liste, depuis: "gauche", pile: v.pile.slice(0, -1) });
  return true;
}

// retire la vue ouverte sans effacer son voile (il est remplacé par la carte suivante)
function detacherVue() {
  const v = vueOuverte;
  if (!v) return null;
  vueOuverte = null;
  document.removeEventListener("keydown", toucheVue);
  v.arreterGyro?.();
  return v.voile;
}

// glisser vers la gauche : carte de droite ; vers la droite : carte de gauche
function carteVoisine(v, sens) {
  if (!v?.liste) return;
  const i = v.index + sens;
  if (i < 0 || i >= v.liste.length) {
    v.voile.querySelector(".scene")?.animate([{ translate: "0 0" }, { translate: `${-sens * 18}px 0` }, { translate: "0 0" }], { duration: 260, easing: "ease-out" });
    return;
  }
  const id = v.liste[i];
  ouvrirCarte(id, { mode: estNouvelle(etat.cartes.get(id)) ? "drame" : "doux", liste: v.liste, depuis: sens > 0 ? "droite" : "gauche", pile: v.pile });
}

// les cartes voisines, en éventail de part et d'autre de la carte ouverte
function eventail(v) {
  if (!v.liste) return "";
  const cartes = [];
  for (let k = 1; k <= 3; k++) {
    for (const sens of [-1, 1]) {
      const id = v.liste[v.index + sens * k];
      const c = id && etat.cartes.get(id);
      if (!c) continue;
      const cache = estNouvelle(c) && c.dos_commun;
      const cle = cache ? c.dos_commun : vignetteDe(c);
      cartes.push(`<button class="voisine${estNouvelle(c) ? " nouvelle" : ""}" data-voisine="${sens * k}" style="--k:${k};--s:${sens}" aria-label="${cache ? "Carte non révélée" : echap(c.nom)}, carte ${sens > 0 ? "suivante" : "précédente"}" tabindex="-1">
        ${cle ? `<img src="${urlImage(cle, "t")}" alt="" draggable="false">` : `<span class="dos-corvan">${sceau("")}</span>`}</button>`);
    }
  }
  return `<div class="eventail" aria-hidden="false">${cartes.join("")}</div>`;
}
function brancherEventail(v) {
  v.voile.querySelectorAll("[data-voisine]").forEach((b) => {
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("pointerup", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => { e.stopPropagation(); const n = +b.dataset.voisine; carteVoisine(v, n); if (Math.abs(n) > 1) { /* saut direct */ } });
  });
}

function fermerCarte(immediat = false) {
  const v = vueOuverte;
  if (!v) return;
  vueOuverte = null;
  document.removeEventListener("keydown", toucheVue);
  document.body.style.overflow = "";
  if (!paquetOuvert) document.body.classList.remove("carte-ouverte");
  v.arreterGyro?.();
  document.querySelectorAll(".roue-trace").forEach((svg) => svg.unpauseAnimations?.());
  if (immediat) return v.voile.remove();
  v.voile.classList.remove("ouvert");
  setTimeout(() => v.voile.remove(), 260);
}

async function afficherPage(v, n, anime = true) {
  const fs = v.faces;
  if (!fs.length) return;
  v.page = (n + fs.length) % fs.length;
  const img = v.voile.querySelector(".devant img");
  const carte3d = v.voile.querySelector(".carte3d");
  const src = urlImage(fs[v.page].cle);
  if (anime && !MOUVEMENT_REDUIT) {
    const pre = new Image();
    pre.src = src;
    await Promise.race([pre.decode().catch(() => {}), attendre(800)]);
    await carte3d.animate([{ transform: "rotateY(180deg)" }, { transform: "rotateY(270deg)" }], { duration: 170, easing: "ease-in" }).finished;
    img.src = src;
    await carte3d.animate([{ transform: "rotateY(90deg)" }, { transform: "rotateY(180deg)" }], { duration: 230, easing: "cubic-bezier(.2,1.4,.5,1)" }).finished;
  } else {
    img.src = src;
  }
  const moitie = fs[v.page].moitie;
  img.className = moitie ? `moitie-${moitie}` : "";
  img.alt = `${v.carte.nom}, ${libellePage(fs[v.page]).toLowerCase()}`;
  const reflet = v.voile.querySelector(".reflet");
  reflet.style.setProperty("--masque", `url("${src}")`);
  reflet.style.setProperty("--masque-pos", moitie ? (moitie === "g" ? "0% 50%" : "100% 50%") : "center");
  reflet.style.setProperty("--masque-taille", moitie ? "auto 100%" : "contain");
  const pages = v.voile.querySelector(".pages");
  pages.innerHTML = fs.length > 1 ? fs.map((f, i) => `<button aria-label="${libellePage(f)}" aria-current="${i === v.page}" data-p="${i}"></button>`).join("") : "";
  pages.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => afficherPage(v, +b.dataset.p)));
  const actions = v.voile.querySelector(".actions-carte");
  actions.innerHTML = fs.length > 1
    ? `<button class="bouton discret" id="tourner">${fs.length === 2 ? (v.page === 0 ? "Voir le verso" : "Voir le recto") : `${libellePage(fs[(v.page + 1) % fs.length])}`}</button>`
    : "";
  $("#tourner", actions)?.addEventListener("click", () => pageSuivante(v, 1));

  if (v.reception) {
    const reste = v.reception.ids.length - v.reception.i - 1;
    actions.insertAdjacentHTML("afterbegin", `<button class="bouton" id="suivante-cadeau">${reste ? `Carte suivante (${reste})` : "Terminer"}</button>`);
    $("#suivante-cadeau", actions).addEventListener("click", () => receptionSuivante(v));
  }
  if (peutRendre() && etat.main.has(v.carte.id)) {
    actions.insertAdjacentHTML("beforeend", `<button class="bouton discret rendre" id="rendre-une">Rendre au MJ</button>`);
    $("#rendre-une", actions).addEventListener("click", () => confirmerRendre([v.carte.id], () => fermerCarte()));
  }
}
const pageSuivante = (v, d) => v.revele && v.faces.length > 1 && afficherPage(v, v.page + d);

function brancherInclinaison(v) {
  const scene = v.voile.querySelector(".scene");
  const incl = v.voile.querySelector(".inclinaison");
  let appui = null;
  const appliquer = (e) => {
    const r = scene.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    incl.style.setProperty("--rx", `${((0.5 - y) * 18).toFixed(2)}deg`);
    incl.style.setProperty("--ry", `${((x - 0.5) * 22).toFixed(2)}deg`);
    incl.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
    incl.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
    incl.style.setProperty("--go", "0.9");
  };
  const repos = () => {
    scene.classList.remove("suivi");
    incl.style.setProperty("--rx", "0deg");
    incl.style.setProperty("--ry", "0deg");
    incl.style.setProperty("--go", "0");
  };
  scene.addEventListener("dragstart", (e) => e.preventDefault());
  scene.addEventListener("pointerdown", (e) => {
    appui = { x: e.clientX, y: e.clientY, t: performance.now(), bouge: false };
    scene.setPointerCapture(e.pointerId);
    if (!MOUVEMENT_REDUIT) { scene.classList.add("suivi"); appliquer(e); }
  });
  scene.addEventListener("pointermove", (e) => {
    if (appui && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 8) appui.bouge = true;
    if (MOUVEMENT_REDUIT) return;
    if (appui || e.pointerType === "mouse") { scene.classList.add("suivi"); appliquer(e); }
  });
  const fin = (e) => {
    if (appui && e.type === "pointerup" && v.liste) {
      const dx = e.clientX - appui.x, dy = e.clientY - appui.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.3 * Math.abs(dy)) { appui = null; repos(); return carteVoisine(v, dx < 0 ? 1 : -1); }
    }
    if (appui && !appui.bouge && performance.now() - appui.t < 400 && e.type === "pointerup") toucher(v);
    appui = null;
    if (e.pointerType !== "mouse" || e.type === "pointerleave") repos();
  };
  scene.addEventListener("pointerup", fin);
  scene.addEventListener("pointercancel", fin);
  scene.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") repos(); });
  brancherGyroscope(v, incl, () => appui);
}

// ---------------------------------------------------------------------
//  Sur téléphone, la carte suit l'inclinaison de l'appareil (accéléromètre / gyroscope)
// ---------------------------------------------------------------------
const TACTILE = matchMedia("(hover: none) and (pointer: coarse)").matches;
// iOS exige une autorisation, demandée au premier toucher d'une carte
function demanderGyroscope() {
  if (!TACTILE || MOUVEMENT_REDUIT || etat.gyro !== undefined) return;
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === "function") {
    etat.gyro = null;
    D.requestPermission().then((r) => { etat.gyro = r === "granted"; if (!etat.gyro) etat.gyroEtat = "refuse"; }).catch(() => { etat.gyro = false; etat.gyroEtat = "refuse"; });
  } else etat.gyro = !!D;
}

function brancherGyroscope(v, incl, doigtPose, actif = () => vueOuverte === v) {
  if (!TACTILE || MOUVEMENT_REDUIT || !window.DeviceOrientationEvent || etat.gyro === false) return;
  let base = null, cible = { x: 0, y: 0 }, actuel = { x: 0, y: 0 }, anim = 0, recu = false;
  const borne = (n, m) => Math.max(-m, Math.min(m, n));
  const lire = (e) => {
    if (e.beta == null || e.gamma == null) return;
    // en paysage, avant/arrière et gauche/droite s'échangent
    const angle = (screen.orientation?.angle ?? window.orientation ?? 0) % 360;
    let av = e.beta, cote = e.gamma;
    if (angle === 90) { av = -e.gamma; cote = e.beta; }
    else if (angle === 270 || angle === -90) { av = e.gamma; cote = -e.beta; }
    if (!base) base = { av, cote };
    // la position de repos suit très lentement la façon dont on tient le téléphone (une dizaine de secondes)
    base.av += (av - base.av) * 0.002;
    base.cote += (cote - base.cote) * 0.002;
    cible.x = borne(av - base.av, 15) / 15;
    cible.y = borne(cote - base.cote, 15) / 15;
    if (!recu) { recu = true; etat.gyroEtat = "actif"; }
    if (!anim) anim = requestAnimationFrame(pas);
  };
  const pas = () => {
    anim = 0;
    if (!actif() || doigtPose()) return;
    actuel.x += (cible.x - actuel.x) * 0.18;
    actuel.y += (cible.y - actuel.y) * 0.18;
    incl.style.setProperty("--rx", `${(-actuel.x * 18).toFixed(2)}deg`);
    incl.style.setProperty("--ry", `${(actuel.y * 22).toFixed(2)}deg`);
    incl.style.setProperty("--gx", `${(50 + actuel.y * 45).toFixed(1)}%`);
    incl.style.setProperty("--gy", `${(35 + actuel.x * 40).toFixed(1)}%`);
    incl.style.setProperty("--go", Math.min(0.9, 0.25 + Math.hypot(actuel.x, actuel.y)).toFixed(2));
    if (Math.abs(cible.x - actuel.x) + Math.abs(cible.y - actuel.y) > 0.002) anim = requestAnimationFrame(pas);
  };
  incl.classList.add("gyro");
  addEventListener("deviceorientation", lire);
  v.arreterGyro = () => { removeEventListener("deviceorientation", lire); cancelAnimationFrame(anim); };
  // sans mesure au bout d'une seconde (capteur absent ou refusé), on n'insiste pas
  setTimeout(() => { if (!recu) { incl.classList.remove("gyro"); if (etat.gyroEtat !== "refuse") etat.gyroEtat = "absent"; } }, 1500);
}

// Gerbe de braises au moment où la carte se retourne
function braises(canvas, scene) {
  const leger = matchMedia("(max-width: 899px), (pointer: coarse)").matches;
  const dpr = leger ? 1 : Math.min(1.5, devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  canvas.style.width = innerWidth + "px";
  canvas.style.height = innerHeight + "px";
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const r = scene.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  // les braises jaillissent des bords de la carte, vers l'extérieur, puis montent
  const parts = Array.from({ length: leger ? 55 : 110 }, () => {
    const s = Math.random() * 2 * (r.width + r.height);
    let x, y;
    if (s < r.width) { x = r.left + s; y = r.top; }
    else if (s < r.width + r.height) { x = r.right; y = r.top + s - r.width; }
    else if (s < 2 * r.width + r.height) { x = r.right - (s - r.width - r.height); y = r.bottom; }
    else { x = r.left; y = r.bottom - (s - 2 * r.width - r.height); }
    const a = Math.atan2(y - cy, x - cx) + (Math.random() - 0.5) * 0.9;
    const v = 1 + Math.random() * 4.5;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, vie: -Math.random() * 12, max: 45 + Math.random() * 60, t: 0.8 + Math.random() * 2.2 };
  });
  (function image() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let vivantes = 0;
    for (const p of parts) {
      if (p.vie > p.max) continue;
      vivantes++;
      p.vie++;
      if (p.vie < 0) continue;
      p.x += p.vx; p.y += p.vy;
      p.vx *= 0.96; p.vy = p.vy * 0.96 - 0.06;
      const k = 1 - p.vie / p.max;
      ctx.globalAlpha = k;
      ctx.fillStyle = k > 0.6 ? "#ffd08a" : k > 0.3 ? "#ff7a3a" : "#c0322a";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.t * (0.4 + k), 0, Math.PI * 2);
      ctx.fill();
    }
    if (vivantes && canvas.isConnected) requestAnimationFrame(image);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })();
}

// ---------------------------------------------------------------------
//  Menu du compte
// ---------------------------------------------------------------------
function ouvrirMenu() {
  const f = document.createElement("div");
  f.className = "feuille";
  f.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="titre-menu">
    <h2 id="titre-menu">${echap(etat.profil.personnage || etat.profil.nom)}</h2>
    <p>Connecté en tant que ${echap(etat.profil.nom)}${estMJ() ? " (MJ)" : etat.profil.groupe === "foundry" ? ", groupe Foundry" : ", groupe présentiel"}.</p>
    ${DEMO ? "" : `<div class="champ"><label for="nouveau-mdp">Nouveau mot de passe</label><input id="nouveau-mdp" type="password" autocomplete="new-password" minlength="6"></div>
    <button class="bouton discret" id="changer-mdp">Changer le mot de passe</button>`}
    ${caseReveal()}
    ${!estMJ() && "Notification" in window ? `<div class="etat-capteur"><span>Notifications du téléphone : <strong>${{ granted: "activées", denied: "refusées" }[Notification.permission] || "désactivées"}</strong></span>
      ${Notification.permission === "default" ? `<button class="bouton discret" id="activer-notifs">Activer</button>` : ""}</div>` : ""}
    ${TACTILE ? `<div class="etat-capteur"><span>Mouvement du téléphone : <strong>${{ actif: "actif", refuse: "refusé", absent: "aucun signal" }[etat.gyroEtat] || "pas encore testé"}</strong></span>
      ${typeof window.DeviceOrientationEvent?.requestPermission === "function" ? `<button class="bouton discret" id="activer-capteur">Autoriser</button>` : ""}</div>` : ""}
    <button class="bouton" id="sortir">${DEMO ? "Quitter la démonstration" : "Se déconnecter"}</button>
    <button class="bouton discret" id="annuler">Fermer</button>
  </div>`;
  document.body.appendChild(f);
  const fermer = () => f.remove();
  f.addEventListener("click", (e) => { if (e.target === f) fermer(); });
  $("#annuler", f).addEventListener("click", fermer);
  brancherCaseReveal(f);
  $("#activer-notifs", f)?.addEventListener("click", async () => {
    try {
      const r = await Notification.requestPermission();
      toast(r === "granted" ? "Ton téléphone te préviendra quand le MJ te confie une carte." : "Notifications refusées : tu peux les autoriser dans les réglages du navigateur.");
    } catch { toast("Les notifications n'ont pas pu être activées."); }
    fermer();
  });
  $("#activer-capteur", f)?.addEventListener("click", () => {
    window.DeviceOrientationEvent.requestPermission()
      .then((r) => { etat.gyro = r === "granted"; etat.gyroEtat = etat.gyro ? "actif" : "refuse"; toast(etat.gyro ? "Les cartes suivront le mouvement du téléphone." : "Autorisation refusée : réglages de Safari › Mouvement et orientation."); fermer(); })
      .catch(() => toast("L'autorisation n'a pas pu être demandée."));
  });
  $("#sortir", f).addEventListener("click", async () => { sortieVoulue = true; await donnees.deconnexion(); fermer(); location.reload(); });
  $("#changer-mdp", f)?.addEventListener("click", async () => {
    const mdp = $("#nouveau-mdp", f).value;
    if (mdp.length < 6) return toast("Le mot de passe doit faire au moins 6 caractères.");
    try { await donnees.motDePasse(mdp); toast("Mot de passe changé."); fermer(); }
    catch { toast("Le mot de passe n'a pas pu être changé."); }
  });
}

// ---------------------------------------------------------------------
//  Écrans du MJ
// ---------------------------------------------------------------------
// ---- Paquets : chaque groupe de joueurs a le sien (cartes physiques NFC, ou cartes de Foundry)
const avecPaquets = () => [...etat.cartes.values()].some((c) => c.paquet_foundry || c.paquet_presentiel);
const dansPaquet = (c, groupe) => !avecPaquets() || (groupe === "foundry" ? !!c.paquet_foundry : (c.paquet_presentiel || 0) > 0);
// exemplaires du paquet présentiel déjà dans la main d'un joueur présentiel
const distribues = (c) => etat.joueurs.filter((j) => j.groupe !== "foundry").reduce((n, j) => n + (etat.mains.get(j.id)?.get(c.id) || 0), 0);
// ce qui reste à piocher pour ce joueur : présentiel, chaque exemplaire pas encore distribué ; Foundry, chaque carte qu'il n'a pas
function piocheDe(j, sous) {
  const l = [];
  for (const c of etat.cartes.values()) {
    if (!dansPaquet(c, j.groupe) || (sous && c.sous_onglet !== sous)) continue;
    const n = j.groupe === "foundry" ? (etat.mains.get(j.id)?.has(c.id) ? 0 : 1) : c.paquet_presentiel - distribues(c);
    for (let i = 0; i < n; i++) l.push(c);
  }
  return l;
}
function piocher(j) {
  const sous = [...new Set([...etat.cartes.values()].filter((c) => dansPaquet(c, j.groupe)).map((c) => c.sous_onglet))].sort();
  const f = document.createElement("div");
  f.className = "feuille";
  f.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="titre-pioche">
    <h2 id="titre-pioche">Piocher pour ${echap(j.personnage || j.nom)}</h2>
    <p>Dans le paquet ${nomGroupe(j.groupe)}${j.groupe === "foundry" ? ", parmi les cartes qu'il n'a pas encore" : ", parmi les exemplaires pas encore distribués"}. La carte tirée lui est donnée et l'attend sur son accueil.</p>
    ${sous.map((x) => { const n = piocheDe(j, x).length; return `<button class="bouton discret" data-pioche="${echap(x)}" ${n ? "" : "disabled"}>${echap(x)}<small> · ${n} restante${n > 1 ? "s" : ""}</small></button>`; }).join("")}
    <button class="bouton discret" id="pioche-annuler">Annuler</button></div>`;
  document.body.appendChild(f);
  f.addEventListener("click", (e) => { if (e.target === f) f.remove(); });
  $("#pioche-annuler", f).addEventListener("click", () => f.remove());
  f.querySelectorAll("[data-pioche]").forEach((b) => b.addEventListener("click", async () => {
    const tas = piocheDe(j, b.dataset.pioche);
    if (!tas.length) return;
    const c = tas[Math.floor(Math.random() * tas.length)];
    f.remove();
    try {
      const q = await donnees.donner(j.id, c.id, 1);
      etat.mains.get(j.id).set(c.id, q);
      toast(`${j.personnage || j.nom} pioche « ${c.nom} ».`, 4200);
      rendreContenu();
    } catch { toast("La pioche n'a pas pu être donnée."); }
  }));
}
const nomGroupe = (g) => (g === "foundry" ? "Foundry" : "présentiel");

function cartesCatalogue() {
  const f = etat.filtreMJ;
  let l = [...etat.cartes.values()].filter((c) =>
    (f.onglet === "Tout" || c.onglet === f.onglet) && dansSous(c, f.sous) && (!f.scenario || c.scenario === f.scenario)
    && (!f.moment || momentDe(f.moment).sous.includes(c.sous_onglet))
    && (!f.paquet || (f.paquet === "aucun" ? !c.paquet_foundry && !c.paquet_presentiel : dansPaquet(c, f.paquet))));
  return filtrerRecherche(l).sort((a, b) => a.ordre - b.ordre);
}

function rendreCatalogue(zone) {
  const liste = cartesCatalogue();
  const f = etat.filtreMJ;
  if (!f.sous && !etat.recherche.trim() && !f.scenario && !f.paquet) {
    const groupes = new Map();
    for (const c of liste) { const g = c.sous_onglet || "Divers"; if (!groupes.has(g)) groupes.set(g, []); groupes.get(g).push(c); }
    if (groupes.size > 1) {
      zone.innerHTML = `<div class="ligne-groupe"><button class="bouton-selection" id="vers-accueil">← Menu principal</button></div><p class="groupe-titre">${liste.length} cartes, ${groupes.size} catégories</p>` + tuilesGroupes([...groupes]);
      $("#vers-accueil", zone).addEventListener("click", allerAccueil);
      zone.querySelectorAll("[data-groupe]").forEach((b) => b.addEventListener("click", () => { f.sous = b.dataset.groupe; etat.limite = 150; rendre(); scrollTo({ top: 0 }); }));
      return;
    }
  }
  const titre = f.sous ? `<div class="ligne-groupe"><button class="bouton-selection" id="toutes-categories">← Toutes les catégories</button><h2 class="groupe-titre">${echap(libelleGroupe(f.sous))}</h2></div>` : "";
  let cartes = liste;
  if (f.sous && !etat.recherche.trim() && !f.scenario && !f.paquet) {
    // une catégorie qui en regroupe plusieurs (« Règles ») : un bouton par chapitre
    const chap = new Map();
    for (const c of liste) { const g = c.sous_onglet || "Divers"; if (!chap.has(g)) chap.set(g, []); chap.get(g).push(c); }
    if (chap.size > 1) {
      zone.innerHTML = titre + `<p class="groupe-titre">${liste.length} cartes, ${chap.size} catégories</p>` + tuilesGroupes([...chap], { pdfs: f.sous === "Règles" });
      zone.querySelectorAll("[data-pdfs]").forEach((b) => b.addEventListener("click", ouvrirPdfs));
      zone.querySelectorAll("[data-groupe]").forEach((b) => b.addEventListener("click", () => { f.sous = b.dataset.groupe; etat.limite = 150; rendre(); scrollTo({ top: 0 }); }));
      $("#toutes-categories", zone)?.addEventListener("click", () => { f.sous = ""; etat.sousMJ = null; etat.limite = 150; rendre(); scrollTo({ top: 0 }); });
      return;
    }
    // puis ses sous-catégories : par scénario (PNJ, Lieux, Créatures…) ou par sous-catégorie de l'Excel
    const subs = sousGroupes(liste);
    const cle = `${f.onglet}|${f.moment}|${f.sous}`;
    const sg = etat.sousMJ?.cle === cle ? etat.sousMJ.sg : null;
    const choisi = sg && subs.find(([x]) => x === sg);
    if (subs.length > 1 && !choisi) {
      zone.innerHTML = titre + `<p class="groupe-titre">${liste.length} cartes</p>` + tuilesGroupes(subs, { sous: f.sous, compact: pageUnique(f.sous, subs) });
      zone.querySelectorAll("[data-sous-groupe]").forEach((b) => b.addEventListener("click", () => { etat.sousMJ = { cle, sg: b.dataset.sousGroupe }; etat.limite = 150; rendreContenu(); scrollTo({ top: 0 }); }));
      $("#toutes-categories", zone)?.addEventListener("click", () => { f.sous = ""; etat.sousMJ = null; etat.limite = 150; rendre(); scrollTo({ top: 0 }); });
      return;
    }
    if (choisi) cartes = choisi[1];
  }
  const sousTitre = cartes !== liste ? `<div class="ligne-groupe"><button class="bouton-selection" id="retour-sous-mj">← ${echap(libelleGroupe(f.sous))}</button><h2 class="groupe-titre">${echap(etat.sousMJ.sg)}</h2></div>` : titre;
  zone.innerHTML = `${sousTitre}
    <p class="groupe-titre">${cartes.length} carte${cartes.length > 1 ? "s" : ""}</p>
    ${cartes.length ? (cartes.every(estRegle) ? boutonsRegles(cartes.slice(0, etat.limite)) : `<div class="grille">${cartes.slice(0, etat.limite).map((c) => vignette(c)).join("")}</div>`) : `<p class="vide"><strong>Aucune carte</strong>Change les filtres ou la recherche.</p>`}
    ${cartes.length > etat.limite ? `<button class="bouton discret plus" id="plus">Afficher plus (${cartes.length - etat.limite} restantes)</button>` : ""}`;
  brancherVignettes(zone);
  $("#plus", zone)?.addEventListener("click", () => { etat.limite += 300; rendreContenu(); });
  $("#toutes-categories", zone)?.addEventListener("click", () => { f.sous = ""; etat.sousMJ = null; etat.limite = 150; rendre(); scrollTo({ top: 0 }); });
  $("#retour-sous-mj", zone)?.addEventListener("click", () => { etat.sousMJ = null; etat.limite = 150; rendreContenu(); scrollTo({ top: 0 }); });
}

function choisirJoueur(titre, action) {
  if (!etat.joueurs.length) return toast("Aucun joueur pour l'instant. Crée d'abord les comptes (voir Réglages).");
  const f = document.createElement("div");
  f.className = "feuille";
  f.innerHTML = `<div role="dialog" aria-modal="true"><h2>${echap(titre)}</h2>
    ${etat.joueurs.map((j) => `<button class="bouton discret" data-j="${j.id}">${echap(j.personnage ? `${j.personnage} (${j.nom})` : j.nom)}<small> · ${nomGroupe(j.groupe)}</small></button>`).join("")}
    <button class="bouton discret" id="annuler">Annuler</button></div>`;
  document.body.appendChild(f);
  f.addEventListener("click", (e) => { if (e.target === f) f.remove(); });
  $("#annuler", f).addEventListener("click", () => f.remove());
  f.querySelectorAll("[data-j]").forEach((b) => b.addEventListener("click", async () => {
    f.remove();
    try { await action(etat.joueurs.find((j) => j.id === b.dataset.j)); } catch (e) { console.error(e); toast("L'opération a échoué."); }
  }));
}

function rendrePanneauMJ(v) {
  const p = v.voile.querySelector(".panneau-mj");
  if (!p) return;
  const c = v.carte;
  const detenteurs = etat.joueurs.filter((j) => etat.mains.get(j.id)?.has(c.id));
  const variantes = [...new Set((etat.faces.get(c.id) || []).map((f) => f.dos).filter(Boolean))].sort();
  const lien = `${location.origin}${location.pathname}?c=${c.id}`;
  p.innerHTML = `
    ${c.a_version_mj ? `<div class="ligne"><span>Version</span><span class="bascule">
      <button data-v="0" aria-pressed="${!v.versionMJ}">Joueurs</button><button data-v="1" aria-pressed="${v.versionMJ}">MJ</button></span></div>` : ""}
    ${variantes.length > 1 && c.scenario ? `<div class="ligne"><label for="dos-scen">Dos des cartes de ${echap(c.scenario)}</label>
      <select id="dos-scen">${variantes.map((d) => `<option ${d === (etat.reglages["dos:" + c.scenario] || "A") ? "selected" : ""}>${d}</option>`).join("")}</select></div>` : ""}
    <div class="ligne">
      <select id="don-joueur" aria-label="Joueur"><option value="">Donner à…</option>${etat.joueurs.map((j) => `<option value="${j.id}">${echap(j.personnage || j.nom)} (${nomGroupe(j.groupe)})</option>`).join("")}</select>
      <button class="bouton" id="donner">Donner</button>
    </div>
    <div class="ligne">
      <select id="montrer-a" aria-label="Montrer à"><option value="">Toute la table (présentiel)</option>${etat.joueurs.map((j) => `<option value="${j.id}">${echap(j.personnage || j.nom)} (${nomGroupe(j.groupe)})</option>`).join("")}</select>
      <button class="bouton discret" id="montrer">Montrer</button>
    </div>
    ${(() => { const vus = etat.joueurs.filter((j) => etat.vuesJ?.get(j.id)?.has(c.id) && !etat.mains.get(j.id)?.has(c.id)); return vus.length ? `<div class="detenteurs">Vue (sans l'avoir) par : ${vus.map((j) => echap(j.personnage || j.nom)).join(", ")}</div>` : ""; })()}
    <div class="detenteurs">${detenteurs.length ? `Dans la main de : ${detenteurs.map((j) =>
      `${echap(j.personnage || j.nom)} ×${etat.mains.get(j.id).get(c.id)} <button class="lien" data-retirer="${j.id}">retirer</button>`).join(" · ")}` : "Aucun joueur ne l'a."}</div>
    ${c.acces === "aide" ? `<p class="detenteurs">Aide de jeu : tous les joueurs la voient déjà.</p>` : ""}
    ${c.acces === "supplement" ? `<div class="ligne"><span class="detenteurs" style="flex:1">${estCachee(c) ? "Règle de supplément : <strong>cachée</strong> aux joueurs." : "Règle de supplément : <strong>révélée</strong> à tous les joueurs."}</span>
      <button class="bouton${estCachee(c) ? "" : " discret"}" id="reveler">${estCachee(c) ? "Révéler aux joueurs" : "Cacher à nouveau"}</button></div>` : ""}
    ${avecPaquets() ? `<p class="detenteurs paquets">Paquet présentiel : ${c.paquet_presentiel ? `${c.paquet_presentiel} exemplaire${c.paquet_presentiel > 1 ? "s" : ""}, ${distribues(c)} distribué${distribues(c) > 1 ? "s" : ""}${c.paquet_detail ? ` (${echap(c.paquet_detail)})` : ""}` : "absente"}. Paquet Foundry : ${c.paquet_foundry ? "oui" : "absente"}.</p>` : ""}
    <div class="ligne"><input id="lien-puce" value="${lien}" readonly aria-label="Lien à écrire sur la puce" style="flex:1;min-width:0">
      <button class="bouton discret" id="copier">Copier</button>
      ${"NDEFReader" in window ? `<button class="bouton discret" id="ecrire-puce">Écrire sur une puce</button>` : ""}</div>`;
  p.querySelectorAll("[data-v]").forEach((b) => b.addEventListener("click", () => {
    v.versionMJ = b.dataset.v === "1";
    v.faces = facesDe(c, { versionMJ: v.versionMJ });
    afficherPage(v, 0);
    rendrePanneauMJ(v);
  }));
  $("#dos-scen", p)?.addEventListener("change", async (e) => {
    await donnees.reglage("dos:" + c.scenario, e.target.value);
    v.faces = facesDe(c, { versionMJ: v.versionMJ });
    afficherPage(v, 0);
    toast(`Dos ${e.target.value} utilisé pour ${c.scenario}.`);
  });
  $("#reveler", p)?.addEventListener("click", async () => {
    const reveler = estCachee(c);
    try {
      await donnees.reveler([c.id], reveler);
      reveler ? etat.revelees.add(c.id) : etat.revelees.delete(c.id);
      toast(reveler ? `« ${c.nom} » est révélée à tous les joueurs.` : `« ${c.nom} » est de nouveau cachée.`);
      rendrePanneauMJ(v);
    } catch (e) { console.error(e); toast("Le changement n'a pas pu être enregistré."); }
  });
  $("#montrer", p).addEventListener("click", async () => {
    const id = $("#montrer-a", p).value;
    try {
      const n = await donnees.montrer(c.id, id ? [id] : null);
      if (id) etat.vuesJ?.get(id)?.add(c.id); else etat.joueurs.filter((j) => j.groupe !== "foundry").forEach((j) => etat.vuesJ?.get(j.id)?.add(c.id));
      toast(n ? `« ${c.nom} » montrée à ${n} joueur${n > 1 ? "s" : ""}.` : "Ces joueurs ont déjà cette carte en main.");
      rendrePanneauMJ(v);
    } catch (e) { console.error(e); toast("La carte n'a pas pu être montrée."); }
  });
  $("#donner", p).addEventListener("click", async () => {
    const id = $("#don-joueur", p).value;
    if (!id) return toast("Choisis d'abord un joueur.");
    const jj = etat.joueurs.find((x) => x.id === id);
    // présentiel : prévenir si tous les exemplaires imprimés sont déjà dans des mains
    if (jj.groupe !== "foundry" && c.paquet_presentiel && distribues(c) >= c.paquet_presentiel
      && !(await confirmer(`Donner « ${c.nom} » quand même ?`, `Les ${c.paquet_presentiel} exemplaire${c.paquet_presentiel > 1 ? "s" : ""} du paquet présentiel sont déjà dans la main des joueurs.`, "Donner quand même"))) return;
    try {
      const q = await donnees.donner(id, c.id, 1);
      etat.mains.get(id).set(c.id, q);
      const j = etat.joueurs.find((x) => x.id === id);
      toast(`« ${c.nom} » donnée à ${j.personnage || j.nom}.`);
      rendrePanneauMJ(v);
    } catch { toast("La carte n'a pas pu être donnée."); }
  });
  p.querySelectorAll("[data-retirer]").forEach((b) => b.addEventListener("click", async () => {
    const q = await donnees.donner(b.dataset.retirer, c.id, -1);
    if (q) etat.mains.get(b.dataset.retirer).set(c.id, q); else etat.mains.get(b.dataset.retirer).delete(c.id);
    rendrePanneauMJ(v);
  }));
  $("#copier", p).addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(lien); toast("Lien copié."); } catch { $("#lien-puce", p).select(); }
  });
  $("#ecrire-puce", p)?.addEventListener("click", async () => {
    try {
      toast("Approche la puce du dos du téléphone…", 8000);
      await new window.NDEFReader().write({ records: [{ recordType: "url", data: lien }] });
      toast("Puce écrite. Tu peux la tester en la scannant.");
    } catch (e) { toast("Écriture impossible : " + (e.message || "puce non détectée.")); }
  });
}

function rendreJoueurs(zone) {
  if (!etat.joueurs.length) {
    zone.innerHTML = `<p class="vide"><strong>Aucun joueur</strong>Crée leurs comptes dans Supabase (voir Réglages), puis recharge la page.</p>`;
    return;
  }
  zone.innerHTML = `<p class="aide-groupes">Choisis le groupe de chaque joueur. <strong>Présentiel</strong> : il reçoit ses cartes en scannant les cartes physiques (puces NFC) ou par un don de ta part, et peut les rendre et s'équiper ici. <strong>Foundry</strong> : ses cartes viennent de son personnage dans Foundry VTT ; il ne scanne pas, ne rend pas et ne s'équipe pas sur le site.${avecPaquets() ? " Chaque groupe a son paquet de pioche (trouvailles, incidents, rencontres…) : « Piocher » tire une carte au hasard dans le sien." : ""}</p>
  <div class="liste-joueurs">${etat.joueurs.map((j) => {
    const main = etat.mains.get(j.id) || new Map();
    const cartes = [...main.keys()].map((id) => etat.cartes.get(id)).filter(Boolean).sort((a, b) => a.ordre - b.ordre);
    return `<section class="joueur" data-joueur="${j.id}">
      <div class="tete"><strong>${echap(j.personnage || j.nom)}</strong><span>compte « ${echap(j.nom)} », groupe ${nomGroupe(j.groupe)}, ${cartes.length} carte${cartes.length > 1 ? "s" : ""}</span></div>
      <div class="reglages">
        <input data-champ="personnage" value="${echap(j.personnage || "")}" placeholder="Nom du personnage" aria-label="Nom du personnage">
        <select data-champ="groupe" aria-label="Groupe">
          <option value="presentiel" ${j.groupe === "presentiel" ? "selected" : ""}>Présentiel</option>
          <option value="foundry" ${j.groupe === "foundry" ? "selected" : ""}>Foundry</option>
        </select>
        <button class="bouton discret" data-voir>${cartes.length ? "Voir sa main" : "Main vide"}</button>
        ${avecPaquets() ? `<button class="bouton discret" data-piocher>Piocher</button>` : ""}
        ${cartes.length ? boutonSelection(j.id) : ""}
      </div>
      <div class="grille" data-main ${etat.mainOuverte === j.id ? "" : "hidden"}>${cartes.map((c) => vignette(c, { qte: main.get(c.id) })).join("")}</div>
    </section>`;
  }).join("")}</div>`;
  zone.querySelectorAll(".joueur").forEach((s) => {
    const j = etat.joueurs.find((x) => x.id === s.dataset.joueur);
    s.querySelectorAll("[data-champ]").forEach((el) => el.addEventListener("change", async () => {
      const champs = { [el.dataset.champ]: el.value.trim() || null };
      try { await donnees.majProfil(j.id, champs); Object.assign(j, champs); toast(el.dataset.champ === "groupe" ? `${j.personnage || j.nom} joue maintenant en ${nomGroupe(j.groupe)}.` : "Enregistré."); rendreContenu(); }
      catch { toast("La modification n'a pas été enregistrée."); }
    }));
    $("[data-piocher]", s)?.addEventListener("click", () => piocher(j));
    $("[data-voir]", s).addEventListener("click", () => { const g = $("[data-main]", s); g.hidden = !g.hidden; etat.mainOuverte = g.hidden ? null : j.id; });
    brancherVignettes(s);
    brancherBoutonsSelection(s);
  });
}

function rendreReglages(zone) {
  const scenarios = [...new Set([...etat.cartes.values()].filter((c) => c.dos_variantes).map((c) => c.scenario || c.categorie))].sort();
  zone.innerHTML = `
    <section class="encart">
      <h3>Affichage des cartes</h3>
      ${caseReveal()}
    </section>
    <section class="encart">
      <h3>Ajouter un joueur</h3>
      <p>Dans Supabase, ouvre <em>Authentication › Users › Add user › Create new user</em>. Adresse : <code>nom@corvan.local</code> (par exemple <code>alice@corvan.local</code>), choisis un mot de passe et coche <em>Auto Confirm User</em>. Le joueur se connecte ensuite ici avec « alice » et ce mot de passe.</p>
    </section>
    <section class="encart">
      <h3>Dos par défaut</h3>
      <p>Variante de dos montrée aux joueurs pour les cartes qui en ont plusieurs.</p>
      ${scenarios.map((s) => `<div class="ligne" style="display:flex;gap:8px;align-items:center;justify-content:space-between">
        <span>${echap(s)}</span>
        <select data-dos="${echap(s)}" class="champ-select" style="width:auto">${["A", "B", "C"].map((d) => `<option ${d === (etat.reglages["dos:" + s] || "A") ? "selected" : ""}>${d}</option>`).join("")}</select>
      </div>`).join("")}
    </section>
    <section class="encart">
      <h3>Mettre à jour le catalogue</h3>
      <p>Choisis le fichier <code>catalogue.json</code> produit par le script du PC. Les mains des joueurs sont conservées.</p>
      <input type="file" id="fichier-catalogue" accept=".json,application/json">
      <progress id="progres" value="0" max="1" hidden></progress>
      <p id="resultat-import"></p>
    </section>
    ${(() => {
      const sup = [...etat.cartes.values()].filter((c) => c.acces === "supplement");
      if (!sup.length) return "";
      const parSous = new Map();
      for (const c of sup) { const k = c.sous_onglet || "Divers"; if (!parSous.has(k)) parSous.set(k, []); parSous.get(k).push(c); }
      return `<section class="encart">
        <h3>Règles des suppléments</h3>
        <p>Ces cartes d'aide de jeu viennent d'un supplément : les joueurs ne les voient pas tant que tu ne les as pas révélées. Une carte se révèle aussi seule depuis sa fiche.</p>
        ${[...parSous].sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([k, cs]) => { const n = cs.filter((c) => !estCachee(c)).length; return `<div class="ligne ligne-sup">
          <span>${echap(k.replace(/^Règles · /, "Règles : "))} <small>${n} sur ${cs.length} révélée${n > 1 ? "s" : ""}</small></span>
          <span><button class="bouton discret" data-reveler="${echap(k)}" ${n === cs.length ? "disabled" : ""}>Tout révéler</button>
          <button class="bouton discret" data-cacher="${echap(k)}" ${n ? "" : "disabled"}>Tout cacher</button></span></div>`; }).join("")}
      </section>`;
    })()}
    <section class="encart">
      <h3>Lecteurs NFC de la table</h3>
      <p>Transforme un téléphone Android (Chrome) en lecteur posé sur la table : chaque carte qu'on y passe est aussitôt <strong>montrée</strong> ou <strong>donnée</strong>, sans toucher l'écran. Un téléphone par lecteur.</p>
      <div class="ligne" style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="bouton" data-lecteur="montrer">Ce téléphone devient le lecteur « Montrer »</button>
        <button class="bouton discret" data-lecteur="donner">Ce téléphone devient le lecteur « Donner »</button>
      </div>
      ${"NDEFReader" in window ? "" : `<p class="detenteurs">Ce navigateur ne lit pas les puces : ouvre le site dans Chrome sur un téléphone Android.${DEMO ? " En démonstration, le lecteur propose de simuler des scans." : ""}</p>`}
    </section>
    <section class="encart">
      <h3>Puces NFC</h3>
      <p>Ouvre une carte du catalogue : son lien est en bas. Sur un téléphone Android avec Chrome, le bouton « Écrire sur une puce » l'enregistre directement ; sinon copie le lien dans l'application NFC Tools.</p>
    </section>
    <p class="groupe-titre">${etat.cartes.size} cartes au catalogue.</p>`;
  brancherCaseReveal(zone);
  zone.querySelectorAll("[data-lecteur]").forEach((b) => b.addEventListener("click", () => ouvrirLecteur(b.dataset.lecteur)));
  zone.querySelectorAll("[data-reveler], [data-cacher]").forEach((b) => b.addEventListener("click", async () => {
    const reveler = !!b.dataset.reveler, k = b.dataset.reveler || b.dataset.cacher;
    const ids = [...etat.cartes.values()].filter((c) => c.acces === "supplement" && (c.sous_onglet || "Divers") === k).map((c) => c.id);
    try {
      await donnees.reveler(ids, reveler);
      ids.forEach((id) => (reveler ? etat.revelees.add(id) : etat.revelees.delete(id)));
      toast(reveler ? `${ids.length} règles révélées aux joueurs.` : `${ids.length} règles de nouveau cachées.`);
      rendreReglages(zone);
    } catch (e) { console.error(e); toast("Le changement n'a pas pu être enregistré."); }
  }));
  zone.querySelectorAll("[data-dos]").forEach((s) => s.addEventListener("change", async () => {
    await donnees.reglage("dos:" + s.dataset.dos, s.value);
    toast(`Dos ${s.value} pour ${s.dataset.dos}.`);
  }));
  $("#fichier-catalogue").addEventListener("change", async (e) => {
    const fichier = e.target.files[0];
    if (!fichier) return;
    const prog = $("#progres");
    const res = $("#resultat-import");
    prog.hidden = false;
    res.textContent = "Envoi en cours… garde cette page ouverte.";
    try {
      const cat = JSON.parse(await fichier.text());
      const n = await donnees.importer(cat, (x) => { prog.value = x; });
      res.textContent = `${n.cartes} cartes et ${n.faces} images enregistrées. Recharge la page pour voir le catalogue à jour.`;
    } catch (err) {
      console.error(err);
      res.textContent = "L'import a échoué : " + (err.message || "fichier illisible.");
    }
  });
}

// ---------------------------------------------------------------------
//  Bibliothèque : les PDF des livres et des scénarios
// ---------------------------------------------------------------------
async function rendreBibliotheque(zone) {
  if (!etat.documents) {
    zone.innerHTML = `<p class="vide"><strong>Ouverture de la bibliothèque…</strong></p>`;
    try { etat.documents = await donnees.documents(); }
    catch (e) {
      console.error(e);
      zone.innerHTML = `<div class="ligne-groupe"><button class="bouton-selection" id="retour-pdfs">← Règles</button></div><p class="vide"><strong>PDFs indisponibles</strong>${estMJ() ? "Vérifie que <code>10_bibliotheque.sql</code> a bien été lancé dans Supabase." : "Réessaie dans un instant."}</p>`;
      $("#retour-pdfs", zone)?.addEventListener("click", fermerPdfs);
      return;
    }
    if (!enBibliotheque()) return;
  }
  const docs = etat.documents;
  const entete = `<div class="ligne-groupe"><button class="bouton-selection" id="retour-pdfs">← Règles</button><h2 class="groupe-titre">PDFs</h2></div>`;
  const brancherRetour = () => $("#retour-pdfs", zone)?.addEventListener("click", fermerPdfs);
  if (!docs.length) {
    zone.innerHTML = entete + `<p class="vide"><strong>Aucun livre pour l'instant</strong>Le MJ peut t'ouvrir des livres.</p>`;
    brancherRetour();
    return;
  }
  const dossiers = new Map();
  for (const d of docs) { if (!dossiers.has(d.dossier)) dossiers.set(d.dossier, []); dossiers.get(d.dossier).push(d); }
  const mo = (o) => (o ? `${o >= 1e6 ? (o / 1e6).toFixed(o >= 1e7 ? 0 : 1).replace(".", ",") + " Mo" : Math.max(1, Math.round(o / 1e3)) + " Ko"}` : "");
  const derniere = (d) => { try { return +localStorage.getItem(`corvan-pdf-${d.id}`) || 0; } catch { return 0; } };
  zone.innerHTML = `${entete}${estMJ() ? `<p class="aide-groupes">Les joueurs ne voient que les livres marqués « Ouvert aux joueurs ». Les PDF restent dans ton compartiment privé : chaque lecture passe par un lien valable une heure.</p>` : ""}
    ${[...dossiers].map(([dos, l]) => `<section class="rayon-livres"><h2 class="groupe-titre">${echap(dos)}</h2>
      <ul class="livres">${l.map((d) => `<li class="livre">
        <button class="livre-ouvrir" data-doc="${d.id}">${icone("s-livre")}<span><strong>${echap(d.titre)}</strong>
          <small>${[mo(d.octets), derniere(d) > 1 ? `reprendre page ${derniere(d)}` : ""].filter(Boolean).join(" · ")}</small></span></button>
        ${estMJ() ? `<label class="case livre-acces"><input type="checkbox" data-acces="${d.id}" ${d.acces === "joueurs" ? "checked" : ""}> Ouvert aux joueurs</label>` : ""}
      </li>`).join("")}</ul></section>`).join("")}`;
  brancherRetour();
  zone.querySelectorAll("[data-doc]").forEach((b) => b.addEventListener("click", () => ouvrirLivre(docs.find((d) => d.id === b.dataset.doc))));
  zone.querySelectorAll("[data-acces]").forEach((c) => c.addEventListener("change", async () => {
    const d = docs.find((x) => x.id === c.dataset.acces);
    const acces = c.checked ? "joueurs" : "mj";
    try { await donnees.ouvrirDocument(d.id, acces); d.acces = acces; toast(c.checked ? `« ${d.titre} » est ouvert aux joueurs.` : `« ${d.titre} » est réservé au MJ.`); }
    catch (e) { console.error(e); c.checked = !c.checked; toast("Le changement n'a pas pu être enregistré."); }
  }));
}

// lecteur PDF (pdf.js, chargé à la première ouverture)
let pdfjs = null;
async function chargerPdfjs() {
  if (pdfjs) return pdfjs;
  const base = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";
  pdfjs = await import(base + "pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
  return pdfjs;
}
const plier = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

async function ouvrirLivre(doc) {
  const f = document.createElement("div");
  f.className = "liseuse";
  f.setAttribute("role", "dialog");
  f.setAttribute("aria-modal", "true");
  f.setAttribute("aria-label", doc.titre);
  f.innerHTML = `
    <div class="liseuse-barre">
      <button class="bouton-icone" id="ls-fermer" aria-label="Fermer le livre">${icone("i-fermer")}</button>
      <strong class="liseuse-titre">${echap(doc.titre)}</strong>
      <span class="liseuse-page"><input id="ls-page" type="number" min="1" value="1" aria-label="Page"> <span id="ls-total">/ …</span></span>
      <button class="bouton-icone" id="ls-moins" aria-label="Réduire">−</button>
      <button class="bouton-icone" id="ls-plus" aria-label="Agrandir">+</button>
      <button class="bouton-icone" id="ls-cherche" aria-label="Chercher dans le livre" aria-expanded="false">${icone("i-loupe")}</button>
      <button class="bouton-icone" id="ls-signets" aria-label="Signets" aria-expanded="false">${icone("i-coche")}</button>
    </div>
    <div class="liseuse-panneau" id="ls-panneau" hidden></div>
    <div class="liseuse-pages" id="ls-pages" tabindex="0"><p class="liseuse-etat">Ouverture du livre…</p></div>`;
  document.body.appendChild(f);
  document.body.style.overflow = "hidden";
  const L = { doc, pdf: null, zoom: 1, pages: [], rendues: new Map(), page: 1, textes: new Map(), signets: [], fini: false };
  const zone = $("#ls-pages", f), panneau = $("#ls-panneau", f);
  const fermer = () => {
    L.fini = true; L.obs?.disconnect(); L.pdf?.destroy?.(); removeEventListener("resize", L.surRedim); etat.liseuse = null;
    try { localStorage.setItem(`corvan-pdf-${doc.id}`, L.page); } catch { /* */ }
    f.remove(); document.body.style.overflow = "";
    if (enBibliotheque()) rendreContenu();
  };
  $("#ls-fermer", f).addEventListener("click", fermer);
  f.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); return panneau.hidden ? fermer() : (panneau.hidden = true); }
    if (e.target.tagName === "INPUT") return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); allerPage(L.page + 1); }
    if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); allerPage(L.page - 1); }
  });
  L.fermer = fermer;
  etat.liseuse = L;

  try {
    const [lib, url] = await Promise.all([chargerPdfjs(), donnees.lienPdf(doc.id)]);
    L.pdf = await lib.getDocument({ url, disableAutoFetch: true, disableStream: false, rangeChunkSize: 262144 }).promise;
  } catch (e) {
    console.error(e);
    zone.innerHTML = `<p class="liseuse-etat mauvais">Ce livre n'a pas pu être ouvert.${estMJ() ? " Vérifie la fonction « lien-pdf » dans Supabase et la règle CORS du compartiment corvan-prive." : " Réessaie dans un instant."}</p>`;
    return;
  }
  if (L.fini) return;
  $("#ls-total", f).textContent = `/ ${L.pdf.numPages}`;
  $("#ls-page", f).max = L.pdf.numPages;

  // une boîte par page, à la bonne taille ; le dessin se fait quand la page approche de l'écran
  const premiere = await L.pdf.getPage(1);
  const v1 = premiere.getViewport({ scale: 1 });
  const largeurUtile = () => Math.min(zone.clientWidth - 16, 1100);
  L.ratio = v1.height / v1.width;
  zone.innerHTML = Array.from({ length: L.pdf.numPages }, (_, i) => `<div class="liseuse-feuille" data-page="${i + 1}"><span class="liseuse-num">${i + 1}</span></div>`).join("");
  L.pages = [...zone.querySelectorAll(".liseuse-feuille")];
  const dimensionner = () => {
    const l = largeurUtile() * L.zoom;
    L.pages.forEach((el) => { el.style.width = `${l}px`; el.style.height = `${l * L.ratio}px`; });
  };
  dimensionner();
  async function dessiner(n) {
    if (L.rendues.has(n) || L.fini) return;
    const el = L.pages[n - 1];
    L.rendues.set(n, true);
    try {
      const page = await L.pdf.getPage(n);
      const v = page.getViewport({ scale: 1 });
      const l = largeurUtile() * L.zoom;
      const echelle = l / v.width;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: echelle * dpr });
      const c = document.createElement("canvas");
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      c.style.width = `${l}px`; c.style.height = `${l * (v.height / v.width)}px`;
      el.style.height = c.style.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      if (L.fini || !L.rendues.has(n)) return;
      el.querySelector("canvas")?.remove();
      el.prepend(c);
    } catch (e) { console.error(e); L.rendues.delete(n); }
  }
  // seules les pages proches restent dessinées (les gros livres restent légers sur téléphone)
  const oublier = () => {
    for (const n of [...L.rendues.keys()]) if (Math.abs(n - L.page) > 4) { L.rendues.delete(n); L.pages[n - 1].querySelector("canvas")?.remove(); }
  };
  L.obs = new IntersectionObserver((entrees) => {
    for (const en of entrees) if (en.isIntersecting) dessiner(+en.target.dataset.page);
  }, { root: zone, rootMargin: "120% 0px" });
  L.pages.forEach((el) => L.obs.observe(el));
  zone.addEventListener("scroll", () => {
    const milieu = zone.scrollTop + zone.clientHeight / 3;
    let n = 1;
    for (const el of L.pages) { if (el.offsetTop <= milieu) n = +el.dataset.page; else break; }
    if (n !== L.page) { L.page = n; $("#ls-page", f).value = n; oublier(); }
  }, { passive: true });
  function allerPage(n) {
    n = Math.max(1, Math.min(L.pdf.numPages, n | 0));
    L.page = n; $("#ls-page", f).value = n;
    zone.scrollTo({ top: L.pages[n - 1].offsetTop - 8 });
  }
  L.allerPage = allerPage;
  $("#ls-page", f).addEventListener("change", (e) => allerPage(+e.target.value));
  const zoomer = (z) => {
    const n = L.page;
    L.zoom = Math.max(0.6, Math.min(3, z));
    L.rendues.clear(); L.pages.forEach((el) => el.querySelector("canvas")?.remove());
    dimensionner(); allerPage(n);
  };
  $("#ls-moins", f).addEventListener("click", () => zoomer(L.zoom / 1.25));
  $("#ls-plus", f).addEventListener("click", () => zoomer(L.zoom * 1.25));
  let largeurAvant = zone.clientWidth;
  L.surRedim = () => { if (Math.abs(zone.clientWidth - largeurAvant) > 40) { largeurAvant = zone.clientWidth; zoomer(L.zoom); } };
  addEventListener("resize", L.surRedim);

  // reprendre là où l'on s'était arrêté
  let reprise = 0;
  try { reprise = +localStorage.getItem(`corvan-pdf-${doc.id}`) || 0; } catch { /* */ }
  if (reprise > 1) allerPage(reprise);
  zone.focus();

  // ---- recherche dans le texte
  async function texteDe(n) {
    if (L.textes.has(n)) return L.textes.get(n);
    const t = await (await L.pdf.getPage(n)).getTextContent();
    const brut = t.items.map((x) => x.str).join(" ").replace(/\s+/g, " ");
    L.textes.set(n, brut);
    return brut;
  }
  function ouvrirPanneau(quoi) {
    const deja = !panneau.hidden && panneau.dataset.quoi === quoi;
    panneau.hidden = deja;
    panneau.dataset.quoi = quoi;
    $("#ls-cherche", f).setAttribute("aria-expanded", !deja && quoi === "cherche");
    $("#ls-signets", f).setAttribute("aria-expanded", !deja && quoi === "signets");
    if (deja) return;
    if (quoi === "cherche") {
      panneau.innerHTML = `<form id="ls-form" class="liseuse-recherche"><input id="ls-mot" type="search" placeholder="Chercher un mot dans ce livre" aria-label="Chercher dans le livre"><button class="bouton">Chercher</button></form><ol id="ls-resultats" class="liseuse-resultats"></ol>`;
      $("#ls-mot", panneau).focus();
      $("#ls-form", panneau).addEventListener("submit", async (e) => {
        e.preventDefault();
        const mot = plier($("#ls-mot", panneau).value.trim());
        const res = $("#ls-resultats", panneau);
        if (mot.length < 2) return;
        res.innerHTML = `<li class="vide-liste">Recherche…</li>`;
        const trouves = [];
        const jeton = (L.recherche = Symbol());
        for (let n = 1; n <= L.pdf.numPages && trouves.length < 60; n++) {
          const t = await texteDe(n);
          if (L.recherche !== jeton || L.fini) return;
          const i = plier(t).indexOf(mot);
          if (i >= 0) trouves.push({ n, extrait: t.slice(Math.max(0, i - 50), i + mot.length + 70) });
          if (n % 20 === 0) res.innerHTML = `<li class="vide-liste">Recherche… page ${n} sur ${L.pdf.numPages}</li>`;
        }
        res.innerHTML = trouves.length
          ? trouves.map((r) => `<li><button data-aller="${r.n}"><b>p. ${r.n}</b> … ${echap(r.extrait)} …</button></li>`).join("")
          : `<li class="vide-liste">Aucun résultat pour « ${echap($("#ls-mot", panneau).value)} ».</li>`;
        res.querySelectorAll("[data-aller]").forEach((b) => b.addEventListener("click", () => { allerPage(+b.dataset.aller); if (matchMedia("(max-width: 899px)").matches) panneau.hidden = true; }));
      });
    } else {
      rendreSignets();
    }
  }
  async function rendreSignets() {
    panneau.innerHTML = `<div class="liseuse-recherche"><button class="bouton" id="ls-ajout">Marquer la page ${L.page}</button></div><ol class="liseuse-resultats" id="ls-liste"><li class="vide-liste">…</li></ol>`;
    try { L.signets = await donnees.signets(doc.id); } catch { L.signets = []; }
    const liste = $("#ls-liste", panneau);
    liste.innerHTML = L.signets.length ? L.signets.map((sg) => `<li><button data-aller="${sg.page}"><b>p. ${sg.page}</b> ${echap(sg.titre || "")}</button><button class="lien" data-retire="${sg.id}" aria-label="Retirer le signet de la page ${sg.page}">retirer</button></li>`).join("")
      : `<li class="vide-liste">Aucun signet. Marque une page pour la retrouver plus tard, sur tous tes appareils.</li>`;
    liste.querySelectorAll("[data-aller]").forEach((b) => b.addEventListener("click", () => allerPage(+b.dataset.aller)));
    liste.querySelectorAll("[data-retire]").forEach((b) => b.addEventListener("click", async () => { await donnees.retirerSignet(+b.dataset.retire).catch(() => {}); rendreSignets(); }));
    $("#ls-ajout", panneau).addEventListener("click", async () => {
      const titre = (await texteDe(L.page).catch(() => "")).trim().slice(0, 60);
      try { await donnees.ajouterSignet(doc.id, L.page, titre); toast(`Page ${L.page} marquée.`); } catch (e) { console.error(e); toast("Le signet n'a pas pu être enregistré."); }
      rendreSignets();
    });
  }
  $("#ls-cherche", f).addEventListener("click", () => ouvrirPanneau("cherche"));
  $("#ls-signets", f).addEventListener("click", () => ouvrirPanneau("signets"));
}

// ---------------------------------------------------------------------
//  Mode lecteur : un téléphone posé sur la table lit les puces en continu
//  « Montrer » : la carte devient vue (grisée) ; « Donner » : elle rejoint la main du joueur choisi
// ---------------------------------------------------------------------
async function ouvrirLecteur(mode) {
  const L = { mode, cible: "", arret: null, dernier: "", quand: 0, verrou: null, historique: [] };
  const f = document.createElement("div");
  f.className = `lecteur lecteur-${mode}`;
  f.setAttribute("role", "dialog");
  f.setAttribute("aria-modal", "true");
  f.setAttribute("aria-label", mode === "montrer" ? "Lecteur Montrer" : "Lecteur Donner");
  const joueurs = etat.joueurs.filter((j) => mode === "montrer" || j.groupe !== "foundry");
  f.innerHTML = `
    <div class="lecteur-tete">
      <span class="lecteur-mode">${mode === "montrer" ? "Lecteur « Montrer »" : "Lecteur « Donner »"}</span>
      <button class="bouton discret" id="lecteur-fin">Arrêter</button>
    </div>
    <p class="lecteur-consigne">${mode === "montrer" ? "Les cartes passées ici apparaissent, grisées, sur le téléphone de :" : "Les cartes passées ici rejoignent la main de :"}</p>
    <div class="lecteur-cibles" role="radiogroup" aria-label="Destinataire">
      ${mode === "montrer" ? `<button role="radio" data-cible="" aria-checked="true">Toute la table</button>` : ""}
      ${joueurs.map((j) => `<button role="radio" data-cible="${j.id}" aria-checked="false">${echap(j.personnage || j.nom)}</button>`).join("")}
    </div>
    <div class="lecteur-zone" aria-live="assertive">
      <div class="lecteur-onde" aria-hidden="true"></div>
      <p class="lecteur-etat">Démarrage du lecteur…</p>
      <div class="lecteur-carte"></div>
    </div>
    <ol class="lecteur-historique" aria-label="Derniers scans"></ol>
    ${DEMO || !("NDEFReader" in window) ? `<button class="bouton discret" id="lecteur-simuler">Simuler un scan</button>` : ""}`;
  document.body.appendChild(f);
  const etatL = (t, classe = "") => { const p = $(".lecteur-etat", f); p.textContent = t; p.className = "lecteur-etat " + classe; };
  const choisir = (id) => {
    L.cible = id;
    f.querySelectorAll("[data-cible]").forEach((b) => b.setAttribute("aria-checked", b.dataset.cible === id));
    if (mode === "donner") etatL(id ? `Passe une carte sur le téléphone pour la donner à ${nomJoueur(id)}.` : "Choisis d'abord à qui donner.");
  };
  f.querySelectorAll("[data-cible]").forEach((b) => b.addEventListener("click", () => choisir(b.dataset.cible)));
  if (mode === "donner") choisir(joueurs[0]?.id || "");

  const fermer = () => { L.arret?.abort(); L.verrou?.release?.().catch?.(() => {}); f.remove(); };
  $("#lecteur-fin", f).addEventListener("click", fermer);

  async function traiter(id) {
    if (!id) return etatL("Cette puce ne porte pas de carte du Corvan.", "mauvais");
    const t = Date.now();
    if (id === L.dernier && t - L.quand < 3000) return; // la même carte posée un peu longtemps
    L.dernier = id; L.quand = t;
    const c = etat.cartes.get(id);
    if (!c) return etatL("Carte inconnue du catalogue.", "mauvais");
    if (mode === "donner" && !L.cible) return etatL("Choisis d'abord à qui donner.", "mauvais");
    navigator.vibrate?.(60);
    try {
      let texte;
      if (mode === "montrer") {
        const n = await donnees.montrer(id, L.cible ? [L.cible] : null, "lecteur");
        if (L.cible) etat.vuesJ?.get(L.cible)?.add(id); else etat.joueurs.filter((j) => j.groupe !== "foundry").forEach((j) => etat.vuesJ?.get(j.id)?.add(id));
        texte = n ? `Montrée à ${L.cible ? nomJoueur(L.cible) : `${n} joueur${n > 1 ? "s" : ""}`}` : "Déjà dans leur main";
      } else {
        const q = await donnees.donner(L.cible, id, 1);
        etat.mains.get(L.cible)?.set(id, q);
        texte = `Donnée à ${nomJoueur(L.cible)}${q > 1 ? ` (×${q})` : ""}`;
      }
      const img = vignetteDe(c);
      $(".lecteur-carte", f).innerHTML = `${img ? `<img src="${urlImage(img, "t")}" alt="">` : ""}<strong>${echap(c.nom)}</strong><span>${texte}</span>`;
      $(".lecteur-carte", f).classList.remove("arrive"); void f.offsetWidth; $(".lecteur-carte", f).classList.add("arrive");
      etatL("Prêt : passe la carte suivante.", "bon");
      L.historique.unshift(`${c.nom} : ${texte.toLowerCase()}`);
      $(".lecteur-historique", f).innerHTML = L.historique.slice(0, 8).map((h) => `<li>${echap(h)}</li>`).join("");
    } catch (e) {
      console.error(e);
      navigator.vibrate?.([80, 60, 80]);
      etatL("Échec : vérifie la connexion internet, puis repasse la carte.", "mauvais");
    }
  }
  $("#lecteur-simuler", f)?.addEventListener("click", () => {
    const tas = [...etat.cartes.values()].filter((c) => !estAide(c));
    traiter(tas[Math.floor(Math.random() * tas.length)].id);
  });

  try { L.verrou = await navigator.wakeLock?.request("screen"); } catch { /* l'écran peut se mettre en veille */ }
  if (!("NDEFReader" in window)) return etatL(DEMO ? "Démonstration : simule des scans avec le bouton ci-dessous." : "Ce navigateur ne lit pas les puces NFC : utilise Chrome sur Android.", DEMO ? "" : "mauvais");
  try {
    const lecteur = new window.NDEFReader();
    L.arret = new AbortController();
    await lecteur.scan({ signal: L.arret.signal });
    etatL(mode === "donner" && !L.cible ? "Choisis d'abord à qui donner." : "Prêt : passe une carte au dos du téléphone.", "bon");
    lecteur.addEventListener("reading", (ev) => traiter(idDepuisPuce(ev.message)));
    lecteur.addEventListener("readingerror", () => etatL("Puce illisible : repasse-la lentement.", "mauvais"));
  } catch (e) {
    console.error(e);
    etatL(e.name === "NotAllowedError" ? "Autorise le NFC pour ce site (icône à gauche de l'adresse), puis rouvre le lecteur." : "Le NFC n'a pas pu démarrer : vérifie qu'il est activé dans les réglages du téléphone.", "mauvais");
  }
}
const nomJoueur = (id) => { const j = etat.joueurs.find((x) => x.id === id); return j ? j.personnage || j.nom : "?"; };
// la puce contient le lien de la carte (…/corvan/?c=<id>)
function idDepuisPuce(message) {
  for (const r of message?.records || []) {
    if (!["url", "text", "absolute-url"].includes(r.recordType)) continue;
    let t = "";
    try { t = new TextDecoder(r.encoding || "utf-8").decode(r.data); } catch { continue; }
    const m = t.match(/[?&]c=([a-z0-9]{8,32})/i);
    if (m) return m[1].toLowerCase();
  }
  return null;
}

// ---------------------------------------------------------------------
//  Démonstration hors ligne (aucune donnée réelle n'est modifiée)
// ---------------------------------------------------------------------
function creerApiDemo() {
  let base = null;
  let profil = null;
  let rappel = () => {};
  const joueurs = [
    { id: "demo-alice", nom: "alice", role: "joueur", groupe: "presentiel", personnage: "Ylva la druidesse" },
    { id: "demo-bastien", nom: "bastien", role: "joueur", groupe: "foundry", personnage: "Hrolf" },
  ];
  const mainAlice = new Map();
  const vuesAlice = new Map();
  const revelees = new Set();
  const signetsDemo = [];
  const docsDemo = [
    { id: "manuel-joueur", titre: "Manuel du joueur (extrait de démonstration)", dossier: "Livres officiels", octets: 0, acces: "joueurs" },
    { id: "guide-mj", titre: "Guide du maître de jeu (extrait de démonstration)", dossier: "Livres officiels", octets: 0, acces: "mj" },
    { id: "chatiment", titre: "Le Châtiment du Corbeau (extrait de démonstration)", dossier: "Scénarios", octets: 0, acces: "mj" },
  ];
  let rappelRev = () => {};
  let rappelVues = () => {};
  const charge = async () => base || (base = await (await fetch("demo/donnees.json")).json());
  const parNom = (n) => base.cartes.find((c) => c.nom === n)?.id;
  return {
    async connecter(role) {
      await charge();
      profil = role === "mj"
        ? { id: "demo-mj", nom: "thomas", role: "mj", groupe: "presentiel", personnage: null }
        : joueurs[0];
      if (!mainAlice.size) {
        for (const n of ["Elfes", "Druide", "Ambidextre (rang 1)", "Hache de guerre", "Algues luminescentes", "Délia, la fille du forgeron"]) {
          const id = parNom(n);
          if (id) mainAlice.set(id, { carte_id: id, quantite: 1, source: "mj", recu_le: "", porte: n === "Hache de guerre" ? "main_d" : null });
        }
      }
      try {
        const cle = "corvan-vues-demo-alice";
        if (!localStorage.getItem(cle)) localStorage.setItem(cle, JSON.stringify(["Elfes", "Druide", "Ambidextre (rang 1)", "Hache de guerre", "Algues luminescentes"].map(parNom)));
      } catch { /* */ }
    },
    profil: async () => profil,
    async charger() {
      await charge();
      const visibles = profil.role === "mj" ? base.cartes : base.cartes.filter((c) => c.acces === "aide" || revelees.has(c.id) || mainAlice.has(c.id) || vuesAlice.has(c.id));
      const ids = new Set(visibles.map((c) => c.id));
      return {
        cartes: visibles,
        faces: base.faces.filter((f) => ids.has(f.carte_id)),
        reglages: [],
        main: [...mainAlice.values()],
        joueurs,
        mains: [...mainAlice.values()].map((m) => ({ joueur: "demo-alice", carte_id: m.carte_id, quantite: m.quantite })),
        vuesJoueur: [...vuesAlice.values()],
        revelations: [...revelees].map((id) => ({ carte_id: id })),
        vuesTous: [...vuesAlice.values()].map((v) => ({ ...v, joueur: "demo-alice" })),
      };
    },
    async carte(id) { await charge(); return { carte: base.cartes.find((c) => c.id === id), faces: base.faces.filter((f) => f.carte_id === id) }; },
    async scanner(id) {
      const c = base.cartes.find((x) => x.id === id);
      if (!c) return "inconnue";
      if (c.acces === "aide") return "aide";
      if (c.acces === "supplement") return revelees.has(id) ? "aide" : "cachee";
      if (profil.role === "mj") return "mj";
      if (mainAlice.has(id) && c.au_scan === "voir") return "deja";
      if (mainAlice.has(id)) { const m = mainAlice.get(id); mainAlice.set(id, { ...m, quantite: (m.quantite || 1) + 1 }); return "exemplaire"; }
      if (c.au_scan === "voir") {
        if (vuesAlice.has(id)) return "deja_vue";
        vuesAlice.set(id, { carte_id: id, source: "nfc", vu_le: new Date().toISOString() });
        return "vue";
      }
      mainAlice.set(id, { carte_id: id, quantite: 1, source: "nfc" });
      vuesAlice.delete(id);
      return "ajoutee";
    },
    prochaineCarte() {
      const libre = base.cartes.find((c) => c.acces !== "aide" && !mainAlice.has(c.id));
      return libre?.id || base.cartes[0].id;
    },
    donSimule() {
      const libre = base.cartes.find((c) => c.acces !== "aide" && !mainAlice.has(c.id));
      if (!libre) return toast("Le joueur a déjà toutes les cartes de la démonstration.");
      toast("Le MJ donne une carte…", 1500);
      setTimeout(() => {
        const m = { joueur: "demo-alice", carte_id: libre.id, quantite: 1, source: "mj", recu_le: new Date().toISOString() };
        mainAlice.set(libre.id, m);
        rappel("INSERT", m, null);
      }, 1200);
    },
    async donner(joueur, carte, delta) {
      const m = mainAlice.get(carte);
      const q = (m?.quantite || 0) + delta;
      if (q <= 0) { mainAlice.delete(carte); return 0; }
      mainAlice.set(carte, { carte_id: carte, quantite: q, source: "mj" });
      return q;
    },
    async majProfil(id, champs) { Object.assign(joueurs.find((j) => j.id === id) || {}, champs); },
    async deconnexion() { profil = null; },
    async rendre(ids) {
      let n = 0;
      for (const id of ids) if (mainAlice.delete(id)) { n++; const v = { carte_id: id, source: "rendue", vu_le: new Date().toISOString() }; vuesAlice.set(id, v); setTimeout(() => rappelVues("INSERT", { ...v, joueur: "demo-alice" }, null), 50); }
      return n;
    },
    async montrer(carte, joueurs) {
      if (joueurs?.length && !joueurs.includes("demo-alice")) return 1;
      if (mainAlice.has(carte)) return 0;
      const v = { carte_id: carte, source: "mj", vu_le: new Date().toISOString(), joueur: "demo-alice" };
      vuesAlice.set(carte, v);
      return 1;
    },
    montrerSimule() {
      const libre = base.cartes.find((c) => c.acces !== "aide" && !mainAlice.has(c.id) && !vuesAlice.has(c.id) && c.au_scan === "voir")
        || base.cartes.find((c) => c.acces !== "aide" && !mainAlice.has(c.id) && !vuesAlice.has(c.id));
      if (!libre) return toast("Le joueur a déjà vu toutes les cartes de la démonstration.");
      toast("Le MJ montre une carte…", 1500);
      setTimeout(() => {
        const v = { joueur: "demo-alice", carte_id: libre.id, source: "lecteur", vu_le: new Date().toISOString() };
        vuesAlice.set(libre.id, v);
        rappelVues("INSERT", v, null);
      }, 1200);
    },
    async equiper(ids, portes) { ids.forEach((id, i) => { const m = mainAlice.get(id); if (m) m.porte = portes[i] || null; }); },
    async reprendre(joueur, ids) { if (joueur === "demo-alice") ids.forEach((id) => mainAlice.delete(id)); },
    abonner(r, rv, rr) { rappel = r; rappelVues = rv || (() => {}); rappelRev = rr || (() => {}); },
    async documents() {
      return profil.role === "mj" ? docsDemo : docsDemo.filter((d) => d.acces === "joueurs");
    },
    async ouvrirDocument(id, acces) { const d = docsDemo.find((x) => x.id === id); if (d) d.acces = acces; },
    async lienPdf(id) { if (!docsDemo.find((x) => x.id === id)) throw new Error("inconnu"); return new URL("demo/exemple.pdf", location.href).href; },
    async signets(doc) { return signetsDemo.filter((x) => x.document === doc).sort((a, b) => a.page - b.page); },
    async ajouterSignet(doc, page, titre) { const sg = { id: Date.now(), document: doc, page, titre }; signetsDemo.push(sg); return sg; },
    async retirerSignet(id) { const i = signetsDemo.findIndex((x) => x.id === id); if (i >= 0) signetsDemo.splice(i, 1); },
    async reveler(ids, oui) { let n = 0; for (const id of ids) { if (oui ? !revelees.has(id) : revelees.has(id)) n++; oui ? revelees.add(id) : revelees.delete(id); } return n; },
    revelerSimule() {
      const c = base.cartes.find((x) => x.acces === "supplement" && !revelees.has(x.id));
      if (!c) return toast("Toutes les règles du supplément sont déjà révélées.");
      toast("Le MJ révèle une règle…", 1500);
      setTimeout(() => { revelees.add(c.id); rappelRev("INSERT", { carte_id: c.id }, null); }, 1200);
    },
  };
}
