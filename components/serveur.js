/*
 * components/serveur.js — « Serveur de comptes et de courses » (composant serveur, lot serveur).
 *
 * Reçoit compte_demande et courses_demande, tient les comptes, les listes et les articles
 * de chaque utilisateur dans le store « bdd », et répond par compte_reponse ou courses_etat,
 * ciblés sur la session demandeuse (clé d'enveloppe id).
 *
 * deps :
 *   bdd        pool mysql2/promise ouvert (la ressource, pas son URL) — tables de sql/schema.sql
 *   canal      nom d'instance du canal dont on filtre connection_event (défaut "canal_app")
 *   coutBcrypt facteur de coût bcrypt (défaut 10 ; les tests baissent à 4)
 *   uuid       générateur d'identifiants publics (défaut crypto.randomUUID)
 *
 * Identité : session.data.user = { id, pseudo }. Admission : au connected/resumed,
 * session.allowMessage laisse passer compte_demande et n'admet courses_demande que
 * pour une session connectée. Les traitements touchent la base : ils sont asynchrones
 * et ENCHAÎNÉS (une file de promesses), si bien que les réponses partent dans l'ordre
 * des demandes. idle() rend la promesse de fin de file (tests, arrêt propre).
 */
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";

const ISO = "%Y-%m-%dT%H:%i:%sZ";

class Serveur {

	instanceName;
	broker;
	deps;
	verbose = false;

	emits = [
		{ name: "compte_reponse", version: 1, revision: 0 },
		{ name: "courses_etat",   version: 1, revision: 0 },
	];
	receives = [
		{ name: "compte_demande",   version: 1 },
		{ name: "courses_demande",  version: 1 },
		{ name: "connection_event", version: 1 },
	];

	#file = Promise.resolve();
	// Empreinte comparée quand le pseudo est inconnu, pour que la réponse prenne le même
	// temps qu'avec un mauvais mot de passe (scénario connexion_pseudo_inconnu).
	#empreinteFactice;

	constructor(broker, instanceName, deps = {}) {
		this.broker = broker;
		this.instanceName = instanceName;
		this.deps = deps;
		this.bdd = deps.bdd;
		this.canal = deps.canal ?? "canal_app";
		this.coutBcrypt = deps.coutBcrypt ?? 10;
		this.uuid = deps.uuid ?? randomUUID;
		this.#empreinteFactice = bcrypt.hashSync(randomUUID(), this.coutBcrypt);
		if (this.broker.verbose || this.verbose) console.log("INFO (" + this.instanceName + "): register");
		this.broker.register(this, this.emits, this.receives);
	}

	handleMessage(message) {
		if (this.broker.verbose || this.verbose) {
			const { session, ...visible } = message;
			console.log("INFO (" + this.instanceName + "): reçoit " + JSON.stringify(visible));
		}
		if (message.connection_event) this.#surConnexion(message);
		if (message.compte_demande) this.#enFile(() => this.#compte(message));
		if (message.courses_demande) this.#enFile(() => this.#courses(message));
	}

	idle() { return this.#file; }

	destroy() {
		this.broker.unregister(this, this.emits, this.receives);
	}

	// ---------------------------------------------------------------- file et admission

	#enFile(traitement) {
		this.#file = this.#file.then(traitement).catch((erreur) => {
			console.error("ERROR (" + this.instanceName + "): " + (erreur?.stack ?? erreur));
		});
	}

	// Synchrone au connected : jamais de fenêtre où allowMessage est absente.
	#surConnexion(message) {
		const { event, channel } = message.connection_event;
		const session = message.session;
		if (channel !== this.canal || !session) return;
		if (event === "connected" || event === "resumed") {
			session.allowMessage = function (nom) {
				if (nom === "compte_demande") return true;
				if (nom === "courses_demande") return this.data?.user != null;
				return false;
			};
		}
		if (event === "resumed" && session.data?.user) {
			// re-valider : le compte a pu disparaître entre-temps
			const user = session.data.user;
			this.#enFile(async () => {
				const [lignes] = await this.bdd.query("SELECT id FROM utilisateurs WHERE id = ?", [user.id]);
				if (lignes.length === 0 && session.data.user === user) delete session.data.user;
			});
		}
		if (event === "expired" && session.data) delete session.data.user;
	}

	#repondre(message, envoi) {
		this.broker.publish(this, { ...envoi, id: message.id });
	}

	// ---------------------------------------------------------------- comptes

	async #compte(message) {
		const demande = message.compte_demande;
		const session = message.session ?? { data: {} };
		session.data ??= {};
		const ref = demande.ref;

		if (demande.inscription) {
			const { pseudo, mot_de_passe } = demande.inscription;
			const empreinte = await bcrypt.hash(mot_de_passe, this.coutBcrypt);
			try {
				const [resultat] = await this.bdd.query(
					"INSERT INTO utilisateurs (pseudo, mot_de_passe_hash, cree_le) VALUES (?, ?, UTC_TIMESTAMP())",
					[pseudo, empreinte]);
				session.data.user = { id: Number(resultat.insertId), pseudo };
				this.#repondre(message, { compte_reponse: { ref, accord: { pseudo } } });
			} catch (erreur) {
				if (erreur?.code !== "ER_DUP_ENTRY") throw erreur;
				this.#repondre(message, { compte_reponse: { ref, refus: { motif: "pseudo_pris" } } });
			}
			return;
		}

		if (demande.connexion) {
			const { pseudo, mot_de_passe } = demande.connexion;
			const [lignes] = await this.bdd.query(
				"SELECT id, pseudo, mot_de_passe_hash FROM utilisateurs WHERE pseudo = ?", [pseudo]);
			const compte = lignes[0];
			const valide = await bcrypt.compare(mot_de_passe, compte?.mot_de_passe_hash ?? this.#empreinteFactice);
			if (compte && valide) {
				session.data.user = { id: Number(compte.id), pseudo: compte.pseudo };
				this.#repondre(message, { compte_reponse: { ref, accord: { pseudo: compte.pseudo } } });
			} else {
				delete session.data.user;
				this.#repondre(message, { compte_reponse: { ref, refus: { motif: "identifiants_incorrects" } } });
			}
			return;
		}

		if (demande.deconnexion) {
			delete session.data.user;
			this.#repondre(message, { compte_reponse: { ref, accord: {} } });
		}
	}

	// ---------------------------------------------------------------- courses

	async #courses(message) {
		const user = message.session?.data?.user;
		if (!user) return; // non connecté : rien n'est lu, rien n'est répondu (courses_sans_connexion)
		const demande = message.courses_demande;
		const ref = demande.ref;
		const refus = (motif) => this.#repondre(message, { courses_etat: { ref, refus: { motif } } });
		const etat = async (consultee) => this.#repondre(message, { courses_etat: { ref, etat: await this.#etat(user.id, consultee) } });

		if (demande.charger) return etat();

		if (demande.ajouter) {
			const libelle = demande.ajouter.libelle.trim();
			if (libelle.length === 0 || libelle.length > 100) return refus("saisie_invalide");
			const listeId = await this.#listeEnCours(user.id, true);
			await this.bdd.query(
				"INSERT INTO articles (cle, liste_id, libelle, coche, ajoute_le) VALUES (?, ?, ?, FALSE, UTC_TIMESTAMP())",
				[this.uuid(), listeId, libelle]);
			return etat();
		}

		if (demande.cocher || demande.retirer) {
			const cle = (demande.cocher ?? demande.retirer).article;
			// modifiable seulement si l'article est dans la liste EN COURS de l'utilisateur connecté
			const [lignes] = await this.bdd.query(
				`SELECT a.id FROM articles a JOIN listes l ON l.id = a.liste_id
				 WHERE a.cle = ? AND l.utilisateur_id = ? AND l.en_cours`, [cle, user.id]);
			if (lignes.length === 0) return refus("introuvable");
			if (demande.cocher) {
				await this.bdd.query("UPDATE articles SET coche = ? WHERE id = ?", [demande.cocher.coche, lignes[0].id]);
			} else {
				await this.bdd.query("DELETE FROM articles WHERE id = ?", [lignes[0].id]);
			}
			return etat();
		}

		if (demande.consulter) {
			const passee = await this.#listePassee(user.id, demande.consulter.liste);
			if (!passee) return refus("introuvable");
			return etat(passee);
		}

		if (demande.dupliquer) {
			const passee = await this.#listePassee(user.id, demande.dupliquer.liste);
			if (!passee) return refus("introuvable");
			await this.#dupliquer(user.id, passee.id);
			return etat();
		}
	}

	// ---------------------------------------------------------------- accès à la base

	// Id interne de la liste en cours ; la crée au besoin (au plus une, garanti par uq_listes_une_en_cours).
	async #listeEnCours(utilisateurId, creer) {
		const [lignes] = await this.bdd.query(
			"SELECT id FROM listes WHERE utilisateur_id = ? AND en_cours", [utilisateurId]);
		if (lignes.length > 0 || !creer) return lignes[0]?.id ?? null;
		try {
			const [resultat] = await this.bdd.query(
				"INSERT INTO listes (cle, utilisateur_id, en_cours, cree_le) VALUES (?, ?, TRUE, UTC_TIMESTAMP())",
				[this.uuid(), utilisateurId]);
			return resultat.insertId;
		} catch (erreur) {
			if (erreur?.code !== "ER_DUP_ENTRY") throw erreur; // une autre connexion l'a créée à l'instant
			return this.#listeEnCours(utilisateurId, false);
		}
	}

	async #listePassee(utilisateurId, cle) {
		const [lignes] = await this.bdd.query(
			`SELECT id, cle, DATE_FORMAT(cree_le, '${ISO}') AS cree_le FROM listes
			 WHERE cle = ? AND utilisateur_id = ? AND NOT en_cours`, [cle, utilisateurId]);
		return lignes[0] ?? null;
	}

	// La liste en cours (si elle a des articles) rejoint les listes passées ; une nouvelle
	// liste en cours reprend les articles de la liste passée, décochés. L'originale ne change pas.
	async #dupliquer(utilisateurId, sourceId) {
		const connexion = await this.bdd.getConnection();
		try {
			await connexion.beginTransaction();
			const [courantes] = await connexion.query(
				`SELECT l.id, COUNT(a.id) AS nb FROM listes l LEFT JOIN articles a ON a.liste_id = l.id
				 WHERE l.utilisateur_id = ? AND l.en_cours GROUP BY l.id FOR UPDATE`, [utilisateurId]);
			for (const courante of courantes) {
				if (Number(courante.nb) > 0) await connexion.query("UPDATE listes SET en_cours = FALSE WHERE id = ?", [courante.id]);
				else await connexion.query("DELETE FROM listes WHERE id = ?", [courante.id]);
			}
			const [nouvelle] = await connexion.query(
				"INSERT INTO listes (cle, utilisateur_id, en_cours, cree_le) VALUES (?, ?, TRUE, UTC_TIMESTAMP())",
				[this.uuid(), utilisateurId]);
			const [articles] = await connexion.query(
				"SELECT libelle FROM articles WHERE liste_id = ? ORDER BY id", [sourceId]);
			for (const { libelle } of articles) {
				await connexion.query(
					"INSERT INTO articles (cle, liste_id, libelle, coche, ajoute_le) VALUES (?, ?, ?, FALSE, UTC_TIMESTAMP())",
					[this.uuid(), nouvelle.insertId, libelle]);
			}
			await connexion.commit();
		} catch (erreur) {
			await connexion.rollback();
			throw erreur;
		} finally {
			connexion.release();
		}
	}

	async #articles(listeId) {
		const [lignes] = await this.bdd.query(
			"SELECT cle, libelle, coche FROM articles WHERE liste_id = ? ORDER BY id", [listeId]);
		return lignes.map((a) => ({ article: a.cle, libelle: a.libelle, coche: Boolean(a.coche) }));
	}

	// L'état complet de l'utilisateur, et rien d'un autre (proprietaire_seul).
	async #etat(utilisateurId, consultee) {
		const [courantes] = await this.bdd.query(
			"SELECT id, cle FROM listes WHERE utilisateur_id = ? AND en_cours", [utilisateurId]);
		const en_cours = { articles: [] };
		if (courantes[0]) {
			en_cours.liste = courantes[0].cle;
			en_cours.articles = await this.#articles(courantes[0].id);
		}

		const [passees] = await this.bdd.query(
			`SELECT l.cle, DATE_FORMAT(l.cree_le, '${ISO}') AS cree_le, COUNT(a.id) AS nb
			 FROM listes l LEFT JOIN articles a ON a.liste_id = l.id
			 WHERE l.utilisateur_id = ? AND NOT l.en_cours
			 GROUP BY l.id, l.cle, l.cree_le ORDER BY l.cree_le DESC, l.id DESC`, [utilisateurId]);

		// libellés distincts des articles cochés des listes passées, du plus fréquent au moins fréquent
		const [achats] = await this.bdd.query(
			`SELECT MIN(a.libelle) AS libelle FROM articles a JOIN listes l ON l.id = a.liste_id
			 WHERE l.utilisateur_id = ? AND NOT l.en_cours AND a.coche
			 GROUP BY a.libelle ORDER BY COUNT(*) DESC, MAX(a.ajoute_le) DESC, MIN(a.id)`, [utilisateurId]);

		const etat = {
			en_cours,
			listes_passees: passees.map((l) => ({ liste: l.cle, cree_le: l.cree_le, nb_articles: Number(l.nb) })),
			achats_passes: achats.map((a) => a.libelle),
		};
		if (consultee) {
			etat.consultee = { liste: consultee.cle, cree_le: consultee.cree_le, articles: await this.#articles(consultee.id) };
		}
		return etat;
	}

}
export default Serveur;
