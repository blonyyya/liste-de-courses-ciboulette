/*
 * tests/serveur.scenarios.js — les scénarios du composant serveur, traduits de leur câblage Atelier.
 * Partagé par le test node (tests/serveur.test.js) et par la page d'inspection
 * (public/tests/serveur.html, servie par `node tests/serveur.test.js --inspecter`).
 *
 * Chaque scénario : etantDonne(bdd) remplit la base, connecte dit qui est en session
 * (null = visiteur), quand est l'envoi publié par la sonde.
 */
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";

export const MOT_DE_PASSE = "ciboulette42";

// ------------------------------------------------------------------ outils de base

export async function viderBase(bdd) {
	await bdd.query("DELETE FROM articles");
	await bdd.query("DELETE FROM listes");
	await bdd.query("DELETE FROM utilisateurs");
}

export async function inscrire(bdd, pseudo, motDePasse = MOT_DE_PASSE) {
	const [r] = await bdd.query("INSERT INTO utilisateurs (pseudo, mot_de_passe_hash) VALUES (?, ?)",
		[pseudo, await bcrypt.hash(motDePasse, 4)]);
	return { id: Number(r.insertId), pseudo };
}

export async function liste(bdd, user, { en_cours = true, cle = randomUUID(), cree_le = null, articles = [] } = {}) {
	const [r] = await bdd.query(
		"INSERT INTO listes (cle, utilisateur_id, en_cours, cree_le) VALUES (?, ?, ?, COALESCE(?, UTC_TIMESTAMP()))",
		[cle, user.id, en_cours, cree_le]);
	for (const a of articles) {
		const art = typeof a === "string" ? { libelle: a } : a;
		await bdd.query("INSERT INTO articles (cle, liste_id, libelle, coche) VALUES (?, ?, ?, ?)",
			[art.cle ?? randomUUID(), r.insertId, art.libelle, art.coche ?? false]);
	}
	return cle;
}

export async function compter(bdd, table, where = "1") {
	return Number((await bdd.query(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`))[0][0].n);
}

// ------------------------------------------------------------------ identifiants des câblages

const A = "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e";
const B = "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f";
const L16 = "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a";
const EN_COURS = "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d";

// ------------------------------------------------------------------ les 21 scénarios

export const SCENARIOS = {

	connexion_reussie: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); },
		connecte: null,
		quand: { compte_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", connexion: { pseudo: "alice", mot_de_passe: MOT_DE_PASSE } } },
	},
	connexion_refusee: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); },
		connecte: null,
		quand: { compte_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", connexion: { pseudo: "alice", mot_de_passe: "mauvais" } } },
	},
	connexion_pseudo_inconnu: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); },
		connecte: null,
		quand: { compte_demande: { ref: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", connexion: { pseudo: "zoe", mot_de_passe: MOT_DE_PASSE } } },
	},
	inscription_reussie: {
		etantDonne: async () => {},
		connecte: null,
		quand: { compte_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", inscription: { pseudo: "alice", mot_de_passe: MOT_DE_PASSE } } },
	},
	inscription_pseudo_pris: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); },
		connecte: null,
		quand: { compte_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", inscription: { pseudo: "alice", mot_de_passe: "autremotdepasse" } } },
	},
	deconnexion: {
		etantDonne: async (bdd) => { const alice = await inscrire(bdd, "alice"); await liste(bdd, alice, { articles: ["beurre"] }); },
		connecte: "alice",
		quand: { compte_demande: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", deconnexion: true } },
	},
	chargement_courses: {
		etantDonne: async (bdd) => {
			const alice = await inscrire(bdd, "alice");
			const bob = await inscrire(bdd, "bob");
			await liste(bdd, alice, { articles: ["beurre"] });
			await liste(bdd, alice, { en_cours: false, articles: [{ libelle: "pain", coche: true }, { libelle: "lait", coche: true }] });
			await liste(bdd, bob, { articles: ["café"] });
		},
		connecte: "alice",
		quand: { courses_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", charger: true } },
	},
	courses_sans_connexion: {
		etantDonne: async (bdd) => { const alice = await inscrire(bdd, "alice"); await liste(bdd, alice, { articles: ["beurre"] }); },
		connecte: null,
		quand: { courses_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", charger: true } },
	},
	ajout_premier_article: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); },
		connecte: "alice",
		quand: { courses_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", ajouter: { libelle: "ciboulette" } } },
	},
	ajout_article_liste_existante: {
		etantDonne: async (bdd) => { const alice = await inscrire(bdd, "alice"); await liste(bdd, alice, { cle: EN_COURS, articles: ["pain"] }); },
		connecte: "alice",
		quand: { courses_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", ajouter: { libelle: "lait" } } },
	},
	ajout_article_saisie_invalide: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); },
		connecte: "alice",
		quand: { courses_demande: { ref: "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b", ajouter: { libelle: "   " } } },
	},
	cocher_un_article: {
		etantDonne: async (bdd) => { const alice = await inscrire(bdd, "alice"); await liste(bdd, alice, { articles: [{ libelle: "ciboulette", cle: A }] }); },
		connecte: "alice",
		quand: { courses_demande: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", cocher: { article: A, coche: true } } },
	},
	decocher_un_article: {
		etantDonne: async (bdd) => { const alice = await inscrire(bdd, "alice"); await liste(bdd, alice, { articles: [{ libelle: "pain", coche: true, cle: A }] }); },
		connecte: "alice",
		quand: { courses_demande: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", cocher: { article: A, coche: false } } },
	},
	cocher_article_d_autrui: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); const bob = await inscrire(bdd, "bob"); await liste(bdd, bob, { articles: [{ libelle: "café", cle: B }] }); },
		connecte: "alice",
		quand: { courses_demande: { ref: "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b", cocher: { article: B, coche: true } } },
	},
	cocher_article_liste_passee: {
		etantDonne: async (bdd) => { const alice = await inscrire(bdd, "alice"); await liste(bdd, alice, { en_cours: false, articles: [{ libelle: "pain", coche: true, cle: B }] }); },
		connecte: "alice",
		quand: { courses_demande: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", cocher: { article: B, coche: false } } },
	},
	retirer_un_article: {
		etantDonne: async (bdd) => { const alice = await inscrire(bdd, "alice"); await liste(bdd, alice, { articles: ["pain", { libelle: "lait", cle: A }] }); },
		connecte: "alice",
		quand: { courses_demande: { ref: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", retirer: { article: A } } },
	},
	retirer_article_d_autrui: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); const bob = await inscrire(bdd, "bob"); await liste(bdd, bob, { articles: [{ libelle: "café", cle: B }] }); },
		connecte: "alice",
		quand: { courses_demande: { ref: "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b", retirer: { article: B } } },
	},
	consulter_liste_passee: {
		etantDonne: async (bdd) => {
			const alice = await inscrire(bdd, "alice");
			await liste(bdd, alice, { articles: ["beurre"] });
			await liste(bdd, alice, { en_cours: false, cle: L16, cree_le: "2026-11-16 09:30:00", articles: [{ libelle: "pain", coche: true }] });
		},
		connecte: "alice",
		quand: { courses_demande: { ref: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", consulter: { liste: L16 } } },
	},
	consulter_liste_d_autrui: {
		etantDonne: async (bdd) => { await inscrire(bdd, "alice"); const bob = await inscrire(bdd, "bob"); await liste(bdd, bob, { en_cours: false, cle: L16, articles: [{ libelle: "café", coche: true }] }); },
		connecte: "alice",
		quand: { courses_demande: { ref: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", consulter: { liste: L16 } } },
	},
	dupliquer_liste_passee: {
		etantDonne: async (bdd) => {
			const alice = await inscrire(bdd, "alice");
			await liste(bdd, alice, { articles: ["beurre"] });
			await liste(bdd, alice, { en_cours: false, cle: L16, articles: [{ libelle: "pain", coche: true }, { libelle: "lait", coche: true }] });
		},
		connecte: "alice",
		quand: { courses_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", dupliquer: { liste: L16 } } },
	},
	dupliquer_liste_d_autrui: {
		etantDonne: async (bdd) => {
			const alice = await inscrire(bdd, "alice");
			const bob = await inscrire(bdd, "bob");
			await liste(bdd, alice, { articles: ["beurre"] });
			await liste(bdd, bob, { en_cours: false, cle: L16, articles: [{ libelle: "café", coche: true }] });
		},
		connecte: "alice",
		quand: { courses_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", dupliquer: { liste: L16 } } },
	},

};

export const IDS = { A, B, L16, EN_COURS };
