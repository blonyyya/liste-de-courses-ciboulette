/*
 * public/components/web.js — « Application web Ciboulette » (composant client, lot web).
 *
 * Enchaîne les trois écrans sur la même connexion : connexion, inscription, liste de courses.
 * Émet compte_demande et courses_demande ; se met à jour sur compte_reponse et courses_etat.
 * Chaque demande porte un ref (UUID) : la réponse au même ref dit à quel geste elle répond.
 *
 * deps :
 *   support    le nœud #app où l'application se peint
 *   delaiMs    délai sans réponse au-delà duquel une modification est signalée en échec (défaut 8000)
 *   uuid       générateur de ref (défaut crypto.randomUUID, avec repli getRandomValues)
 */

const MOTIFS_COMPTE = {
	identifiants_incorrects: "Pseudo ou mot de passe incorrect.",
	pseudo_pris: "Ce pseudo est déjà pris.",
	saisie_invalide: "Saisie invalide : vérifiez le pseudo et le mot de passe.",
};
const MESSAGE_SAISIE = "Saisissez un nom d'article (100 caractères au plus).";
const MESSAGE_ECHEC = "La dernière modification n'a pas pu être enregistrée.";
const MESSAGE_INTROUVABLE = "Cet élément n'existe plus : la liste a été rechargée.";

function uuidParDefaut() {
	const c = globalThis.crypto;
	if (typeof c?.randomUUID === "function") return c.randomUUID();
	const o = c.getRandomValues(new Uint8Array(16)); // http hors localhost : pas de randomUUID
	o[6] = (o[6] & 0x0f) | 0x40;
	o[8] = (o[8] & 0x3f) | 0x80;
	const h = [...o].map((b) => b.toString(16).padStart(2, "0")).join("");
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function dateCourte(iso) {
	return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
}

class Web {

	instanceName;
	broker;
	deps;
	supports;
	support;
	verbose = false;

	emits = [
		{ name: "compte_demande",  version: 1, revision: 0 },
		{ name: "courses_demande", version: 1, revision: 0 },
	];
	receives = [
		{ name: "compte_reponse", version: 1 },
		{ name: "courses_etat",   version: 1 },
	];

	#ecran = "connexion";
	#pseudo = null;
	#etat = null;            // dernier état reçu
	#consultee = null;       // liste passée ouverte en lecture seule
	#attentes = new Map();   // ref → { geste, envoi, minuteur }
	#derniereEchouee = null; // la demande à rejouer par « Réessayer »

	constructor(broker, instanceName, deps = {}) {
		this.broker = broker;
		this.instanceName = instanceName;
		this.deps = deps;
		this.supports = deps.support?.nodeType ? { main: deps.support } : (deps.support ?? {});
		this.support = this.supports.main;
		this.delaiMs = deps.delaiMs ?? 8000;
		this.uuid = deps.uuid ?? uuidParDefaut;
		this.render();
		if (this.broker.verbose || this.verbose) console.log("INFO (" + this.instanceName + "): register");
		this.broker.register(this, this.emits, this.receives);
	}

	get #doc() { return this.support.ownerDocument; }
	#q(selecteur) { return this.support.querySelector(selecteur); }

	// ================================================================ messages

	handleMessage(message) {
		if (this.broker.verbose || this.verbose) console.log("INFO (" + this.instanceName + "): reçoit " + JSON.stringify(message));
		if (message.compte_reponse) this.#surCompte(message.compte_reponse);
		if (message.courses_etat) this.#surCourses(message.courses_etat);
	}

	#envoyer(geste, envoi) {
		const ref = this.uuid();
		const nom = Object.keys(envoi)[0];
		const payload = { ref, ...envoi[nom] };
		const minuteur = setTimeout(() => this.#sansReponse(ref), this.delaiMs);
		this.#attentes.set(ref, { geste, envoi, minuteur });
		this.broker.publish(this, { [nom]: payload });
		return ref;
	}

	#retirerAttente(ref) {
		const attente = this.#attentes.get(ref);
		if (!attente) return null;
		clearTimeout(attente.minuteur);
		this.#attentes.delete(ref);
		return attente;
	}

	#sansReponse(ref) {
		const attente = this.#retirerAttente(ref);
		if (!attente) return;
		if (this.#ecran === "liste" && attente.geste !== "deconnexion") {
			this.#derniereEchouee = attente;
			this.#bandeau(MESSAGE_ECHEC, true);
		} else {
			const bouton = this.#q("form button[type=submit]");
			if (bouton) bouton.disabled = false;
			this.#bandeau("Le serveur ne répond pas. Réessayez dans un instant.");
		}
	}

	#surCompte(reponse) {
		const attente = this.#retirerAttente(reponse.ref);
		if (!attente) return;

		if (attente.geste === "deconnexion") {
			if (reponse.accord) this.#allerA("connexion");
			return;
		}

		if (reponse.accord) {
			this.#pseudo = reponse.accord.pseudo ?? attente.envoi.compte_demande[attente.geste].pseudo;
			this.#allerA("liste");
			this.#envoyer("charger", { courses_demande: { charger: true } });
			return;
		}

		const motif = reponse.refus.motif;
		const bouton = this.#q("form button[type=submit]");
		if (bouton) bouton.disabled = false;
		if (attente.geste === "inscription" && motif === "pseudo_pris") {
			const champ = this.#q("#pseudo");
			champ.classList.add("invalide");
			champ.setAttribute("aria-invalid", "true");
			const erreur = this.#q("#pseudo-erreur");
			erreur.textContent = MOTIFS_COMPTE.pseudo_pris;
			erreur.hidden = false;
			return;
		}
		this.#bandeau(MOTIFS_COMPTE[motif] ?? MOTIFS_COMPTE.saisie_invalide);
		if (attente.geste === "connexion") this.#q("#mot_de_passe").value = "";
	}

	#surCourses(reponse) {
		const attente = this.#retirerAttente(reponse.ref);
		if (!attente || this.#ecran !== "liste") return;

		if (reponse.refus) {
			if (reponse.refus.motif === "saisie_invalide") {
				this.#erreurSaisie(MESSAGE_SAISIE);
			} else {
				this.#consultee = null;
				this.#bandeau(MESSAGE_INTROUVABLE);
				this.#envoyer("charger", { courses_demande: { charger: true } });
			}
			return;
		}

		const etat = reponse.etat;
		this.#etat = etat;
		if (attente.geste === "consulter") this.#consultee = etat.consultee ?? null;
		if (attente.geste === "dupliquer") this.#consultee = null;
		if (this.#consultee && !etat.listes_passees.some((l) => l.liste === this.#consultee.liste)) this.#consultee = null;
		if (attente.geste === "ajouter") {
			this.#q(".ajout input").value = "";
			this.#erreurSaisie(null);
		}
		if (attente === this.#derniereEchouee || attente.geste !== "charger") this.#bandeau(null);
		this.#peindreListe();
	}

	// ================================================================ écrans

	render() {
		this.#allerA(this.#ecran);
	}

	#allerA(ecran) {
		this.#ecran = ecran;
		if (ecran !== "liste") {
			this.#pseudo = null;
			this.#etat = null;
			this.#consultee = null;
		}
		if (ecran === "connexion") this.#ecranConnexion();
		if (ecran === "inscription") this.#ecranInscription();
		if (ecran === "liste") this.#ecranListe();
	}

	#ecranConnexion() {
		this.support.innerHTML = `
			<main class="carte ecran-connexion">
				<div class="marque"><span aria-hidden="true">🌿</span><strong>Ciboulette</strong></div>
				<h1>Se connecter</h1>
				<div class="alerte" role="alert" hidden></div>
				<form novalidate>
					<div class="champ">
						<label for="pseudo">Pseudo</label>
						<input id="pseudo" name="pseudo" autocomplete="username" maxlength="30">
					</div>
					<div class="champ">
						<label for="mot_de_passe">Mot de passe</label>
						<input id="mot_de_passe" name="mot_de_passe" type="password" autocomplete="current-password" maxlength="72">
					</div>
					<button type="submit">Se connecter</button>
				</form>
				<p class="bas">Pas encore de compte ? <button type="button" class="lien vers-inscription">Créer un compte</button></p>
			</main>`;
		this.#q(".vers-inscription").onclick = () => this.#allerA("inscription");
		this.#q("form").onsubmit = (e) => {
			e.preventDefault();
			const pseudo = this.#q("#pseudo").value.trim();
			const mot_de_passe = this.#q("#mot_de_passe").value;
			if (!pseudo || !mot_de_passe) return this.#bandeau("Saisissez votre pseudo et votre mot de passe.");
			this.#bandeau(null);
			this.#q("form button[type=submit]").disabled = true;
			this.#envoyer("connexion", { compte_demande: { connexion: { pseudo, mot_de_passe } } });
		};
	}

	#ecranInscription() {
		this.support.innerHTML = `
			<main class="carte ecran-inscription">
				<div class="marque"><span aria-hidden="true">🌿</span><strong>Ciboulette</strong></div>
				<h1>Créer un compte</h1>
				<p class="sous">Un pseudo et un mot de passe suffisent.</p>
				<div class="alerte" role="alert" hidden></div>
				<form novalidate>
					<div class="champ">
						<label for="pseudo">Pseudo</label>
						<input id="pseudo" name="pseudo" autocomplete="username" maxlength="30" aria-describedby="pseudo-erreur">
						<p class="erreur" id="pseudo-erreur" hidden></p>
						<p class="aide">3 à 30 caractères : lettres, chiffres, _ ou -</p>
					</div>
					<div class="champ">
						<label for="mot_de_passe">Mot de passe</label>
						<input id="mot_de_passe" name="mot_de_passe" type="password" autocomplete="new-password" maxlength="72" aria-describedby="mdp-erreur">
						<p class="erreur" id="mdp-erreur" hidden></p>
						<p class="aide">8 caractères minimum</p>
					</div>
					<button type="submit">Créer mon compte</button>
				</form>
				<p class="bas">Déjà un compte ? <button type="button" class="lien vers-connexion">Se connecter</button></p>
			</main>`;
		this.#q(".vers-connexion").onclick = () => this.#allerA("connexion");
		this.#q("form").onsubmit = (e) => {
			e.preventDefault();
			const pseudo = this.#q("#pseudo").value.trim();
			const mot_de_passe = this.#q("#mot_de_passe").value;
			const okPseudo = /^[A-Za-z0-9_-]{3,30}$/.test(pseudo);
			const okMdp = /^.{8,72}$/.test(mot_de_passe);
			this.#erreurChamp("pseudo", "pseudo-erreur", okPseudo ? null : "3 à 30 caractères : lettres, chiffres, _ ou -");
			this.#erreurChamp("mot_de_passe", "mdp-erreur", okMdp ? null : "8 caractères minimum.");
			if (!okPseudo || !okMdp) return;
			this.#bandeau(null);
			this.#q("form button[type=submit]").disabled = true;
			this.#envoyer("inscription", { compte_demande: { inscription: { pseudo, mot_de_passe } } });
		};
	}

	#ecranListe() {
		this.support.innerHTML = `
			<div class="ecran-liste">
				<header>
					<div class="marque"><span aria-hidden="true">🌿</span> Ciboulette</div>
					<div class="compte">Connecté·e : <strong class="pseudo"></strong> <button class="lien deconnecter" type="button">Se déconnecter</button></div>
				</header>
				<section class="passees" aria-labelledby="titre-passees">
					<h2 id="titre-passees">Listes passées</h2>
					<div class="zone-passees"></div>
				</section>
				<div class="corps">
					<aside aria-labelledby="titre-achats">
						<h2 id="titre-achats">Déjà achetés</h2>
						<div class="zone-achats"></div>
					</aside>
					<main>
						<section class="panneau en-cours" aria-labelledby="titre-en-cours">
							<div class="alerte" role="alert" hidden></div>
							<div class="panneau-tete">
								<h1 id="titre-en-cours">Ma liste de courses</h1>
								<span class="compteur"></span>
							</div>
							<form class="ajout" novalidate>
								<input type="text" placeholder="Ajouter un article…" maxlength="100" aria-label="Nouvel article" aria-describedby="ajout-erreur">
								<button class="principal" type="submit">Ajouter</button>
							</form>
							<p class="erreur" id="ajout-erreur" hidden></p>
							<div class="zone-en-cours"><p class="chargement">Chargement de votre liste…</p></div>
						</section>
						<section class="panneau consultee" aria-labelledby="titre-consultee" hidden></section>
					</main>
				</div>
			</div>`;
		this.#q(".pseudo").textContent = this.#pseudo ?? "";
		this.#q(".deconnecter").onclick = () => this.#envoyer("deconnexion", { compte_demande: { deconnexion: true } });
		this.#q(".ajout input").oninput = () => this.#erreurSaisie(null);
		this.#q(".ajout").onsubmit = (e) => {
			e.preventDefault();
			this.#ajouter(this.#q(".ajout input").value);
		};
	}

	#ajouter(libelle) {
		if (libelle.length < 1 || libelle.length > 100) return this.#erreurSaisie(MESSAGE_SAISIE);
		this.#envoyer("ajouter", { courses_demande: { ajouter: { libelle } } });
	}

	// ================================================================ peinture de la liste

	#peindreListe() {
		const doc = this.#doc;
		const etat = this.#etat;
		const el = (tag, props = {}, ...enfants) => {
			const n = doc.createElement(tag);
			for (const [k, v] of Object.entries(props)) {
				if (k === "class") n.className = v;
				else if (k.startsWith("on")) n[k] = v;
				else if (k in n && typeof v !== "string") n[k] = v;
				else n.setAttribute(k, v);
			}
			n.append(...enfants);
			return n;
		};
		const indice = (texte) => el("p", { class: "indice" }, texte);

		// en haut : listes passées
		const zonePassees = this.#q(".zone-passees");
		zonePassees.replaceChildren(etat.listes_passees.length === 0
			? indice("Vos listes passées apparaîtront ici.")
			: el("div", { class: "bandeau" }, ...etat.listes_passees.map((l) => el("button", {
				class: "liste-passee", type: "button",
				"aria-current": String(this.#consultee?.liste === l.liste),
				onclick: () => {
					if (this.#consultee?.liste === l.liste) { this.#consultee = null; this.#peindreListe(); return; }
					this.#envoyer("consulter", { courses_demande: { consulter: { liste: l.liste } } });
				},
			}, el("strong", {}, dateCourte(l.cree_le)), el("span", {}, `${l.nb_articles} article${l.nb_articles > 1 ? "s" : ""}`)))));

		// à gauche : achats passés, ajout d'un clic
		const zoneAchats = this.#q(".zone-achats");
		zoneAchats.replaceChildren(etat.achats_passes.length === 0
			? indice("Vos achats apparaîtront ici, prêts à être ajoutés d'un clic.")
			: el("ul", { class: "achats" }, ...etat.achats_passes.map((libelle) => el("li", {},
				el("button", { type: "button", "aria-label": `Ajouter ${libelle}`, onclick: () => this.#ajouter(libelle) },
					el("span", { class: "libelle" }, libelle), el("span", { class: "plus", "aria-hidden": "true" }, "+"))))));

		// au centre : liste en cours
		const articles = etat.en_cours.articles;
		const coches = articles.filter((a) => a.coche).length;
		this.#q(".compteur").textContent = articles.length ? `${coches} / ${articles.length} dans le chariot` : "";
		const zone = this.#q(".zone-en-cours");
		zone.replaceChildren(articles.length === 0
			? el("div", { class: "accueil" }, el("span", { class: "icone", "aria-hidden": "true" }, "🧺"),
				el("strong", {}, "Ajoutez votre premier article"), "Tapez un produit ci-dessus puis appuyez sur Entrée.")
			: el("ul", { class: "articles" }, ...articles.map((a) => {
				const id = "art-" + a.article;
				return el("li", { class: a.coche ? "coche" : "" },
					el("input", { type: "checkbox", id, checked: a.coche,
						onchange: (e) => this.#envoyer("cocher", { courses_demande: { cocher: { article: a.article, coche: e.target.checked } } }) }),
					el("label", { for: id }, a.libelle),
					el("button", { class: "retirer", type: "button", "aria-label": `Retirer ${a.libelle}`,
						onclick: () => this.#envoyer("retirer", { courses_demande: { retirer: { article: a.article } } }) }, "×"));
			})));
		if (articles.length === 0) this.#q(".ajout input").classList.add("vide");
		else this.#q(".ajout input").classList.remove("vide");

		// sous la liste : liste passée consultée, en lecture seule
		const panneau = this.#q(".consultee");
		const c = this.#consultee;
		panneau.hidden = !c;
		if (!c) { panneau.replaceChildren(); return; }
		panneau.replaceChildren(
			el("div", { class: "panneau-tete" },
				el("h2", { id: "titre-consultee" }, `Liste du ${dateCourte(c.cree_le)}`),
				el("button", { class: "secondaire dupliquer", type: "button",
					onclick: () => this.#envoyer("dupliquer", { courses_demande: { dupliquer: { liste: c.liste } } }) }, "Dupliquer cette liste")),
			c.articles.length === 0 ? indice("Cette liste était vide.")
				: el("ul", { class: "articles lecture-seule" }, ...c.articles.map((a) =>
					el("li", { class: a.coche ? "coche" : "" }, `${a.coche ? "✓" : "○"} `, el("span", {}, a.libelle)))));
	}

	// ================================================================ messages d'erreur

	#bandeau(texte, reessayer = false) {
		const alerte = this.#q(".alerte");
		if (!alerte) return;
		alerte.hidden = !texte;
		alerte.replaceChildren();
		if (!texte) { this.#derniereEchouee = null; return; }
		alerte.append(texte);
		if (reessayer && this.#derniereEchouee) {
			const bouton = this.#doc.createElement("button");
			bouton.type = "button";
			bouton.textContent = "Réessayer";
			const { geste, envoi } = this.#derniereEchouee;
			bouton.onclick = () => { this.#bandeau(null); this.#envoyer(geste, envoi); };
			alerte.append(" ", bouton);
		}
	}

	#erreurSaisie(texte) {
		const champ = this.#q(".ajout input");
		const erreur = this.#q("#ajout-erreur");
		if (!champ || !erreur) return;
		champ.classList.toggle("invalide", !!texte);
		if (texte) champ.setAttribute("aria-invalid", "true"); else champ.removeAttribute("aria-invalid");
		erreur.textContent = texte ?? "";
		erreur.hidden = !texte;
	}

	#erreurChamp(idChamp, idErreur, texte) {
		const champ = this.#q("#" + idChamp);
		const erreur = this.#q("#" + idErreur);
		champ.classList.toggle("invalide", !!texte);
		if (texte) champ.setAttribute("aria-invalid", "true"); else champ.removeAttribute("aria-invalid");
		erreur.textContent = texte ?? "";
		erreur.hidden = !texte;
	}

	// ================================================================ cycle de vie

	destroy() {
		for (const { minuteur } of this.#attentes.values()) clearTimeout(minuteur);
		this.#attentes.clear();
		this.broker.unregister(this, this.emits, this.receives);
		for (const node of Object.values(this.supports)) node.replaceChildren();
	}

}
export default Web;
