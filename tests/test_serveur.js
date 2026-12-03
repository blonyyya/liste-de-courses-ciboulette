/*
 * tests/test_serveur.js — node --test tests/test_serveur.js
 * Un scénario Atelier = un test = un monde : base vidée, vrai broker, sonde, composant.
 * Base de test : TEST_DB_HOST / TEST_DB_PORT / TEST_DB_USER / TEST_DB_PASSWORD / TEST_DB_NAME
 * (défaut 127.0.0.1:3307, root sans mot de passe, ciboulette_test). La base est VIDÉE à chaque test.
 */
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";

import Broker from "../fw/broker.js";
import CATALOG from "../catalogs/catalog.js";
import Serveur from "../components/serveur.js";
import { installerSchema } from "../sql/installer.js";
import { Probe } from "./probe.js";

const NOM = process.env.TEST_DB_NAME ?? "ciboulette_test";
const CONFIG = {
	host: process.env.TEST_DB_HOST ?? "127.0.0.1",
	port: Number(process.env.TEST_DB_PORT ?? 3307),
	user: process.env.TEST_DB_USER ?? "root",
	password: process.env.TEST_DB_PASSWORD ?? "",
};

let bdd;

before(async () => {
	const c = await mysql.createConnection(CONFIG);
	await c.query(`CREATE DATABASE IF NOT EXISTS \`${NOM}\` CHARACTER SET utf8mb4`);
	await c.query(`USE \`${NOM}\``);
	await c.query("DROP TABLE IF EXISTS articles, listes, utilisateurs");
	await installerSchema(c);
	await c.end();
	bdd = mysql.createPool({ ...CONFIG, database: NOM, connectionLimit: 4 });
});

after(async () => { await bdd?.end(); });

beforeEach(async () => {
	await bdd.query("DELETE FROM articles");
	await bdd.query("DELETE FROM listes");
	await bdd.query("DELETE FROM utilisateurs");
});

// ------------------------------------------------------------------ le monde d'un scénario

function monde() {
	const broker = new Broker(CATALOG);
	const probe = new Probe("probe");
	broker.register(probe,
		[{ name: "compte_demande", version: 1 }, { name: "courses_demande", version: 1 }, { name: "connection_event", version: 1 }],
		[{ name: "compte_reponse", version: 1 }, { name: "courses_etat", version: 1 }]);
	const serveur = new Serveur(broker, "serveur", { bdd, coutBcrypt: 4 });
	const session = { data: {} };
	broker.publish(probe, { connection_event: { event: "connected", channel: "canal_app" }, id: "s1", session });
	const publier = async (envoi, s = session) => {
		probe.received.length = 0;
		broker.publish(probe, { ...envoi, id: "s1", session: s });
		await serveur.idle();
		return probe.received;
	};
	return { broker, probe, serveur, session, publier };
}

// ------------------------------------------------------------------ données « Étant donné »

async function inscrire(pseudo, motDePasse = "ciboulette42") {
	const [r] = await bdd.query("INSERT INTO utilisateurs (pseudo, mot_de_passe_hash) VALUES (?, ?)",
		[pseudo, await bcrypt.hash(motDePasse, 4)]);
	return { id: Number(r.insertId), pseudo };
}

async function liste(user, { en_cours = true, cle = randomUUID(), cree_le = null, articles = [] } = {}) {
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

const compter = async (table, where = "1") => Number((await bdd.query(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`))[0][0].n);
const connecte = (m, user) => { m.session.data.user = user; };

// ------------------------------------------------------------------ connecter

test("connexion_reussie", async () => {
	await inscrire("alice", "ciboulette42");
	const m = monde();
	const recu = await m.publier({ compte_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", connexion: { pseudo: "alice", mot_de_passe: "ciboulette42" } } });
	assert.equal(recu[0].compte_reponse.ref, "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c");
	assert.equal(recu[0].compte_reponse.accord.pseudo, "alice");
	assert.equal(recu[0].id, "s1", "réponse ciblée sur le demandeur");
	assert.equal(m.session.data.user.pseudo, "alice");
});

test("connexion_refusee", async () => {
	await inscrire("alice", "ciboulette42");
	const m = monde();
	const recu = await m.publier({ compte_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", connexion: { pseudo: "alice", mot_de_passe: "mauvais" } } });
	assert.equal(recu[0].compte_reponse.refus.motif, "identifiants_incorrects");
	assert.equal(m.session.data.user, undefined);
});

test("connexion_pseudo_inconnu", async () => {
	await inscrire("alice");
	const m = monde();
	const recu = await m.publier({ compte_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", connexion: { pseudo: "personne", mot_de_passe: "ciboulette42" } } });
	assert.equal(recu[0].compte_reponse.refus.motif, "identifiants_incorrects", "même refus qu'un mauvais mot de passe");
	assert.equal(m.session.data.user, undefined);
});

// ------------------------------------------------------------------ creer_compte

test("inscription_reussie", async () => {
	const m = monde();
	const recu = await m.publier({ compte_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", inscription: { pseudo: "alice", mot_de_passe: "ciboulette42" } } });
	assert.equal(recu[0].compte_reponse.accord.pseudo, "alice");
	assert.equal(await compter("utilisateurs"), 1);
	assert.equal(m.session.data.user.pseudo, "alice");
	const [[ligne]] = await bdd.query("SELECT mot_de_passe_hash FROM utilisateurs");
	assert.notEqual(ligne.mot_de_passe_hash, "ciboulette42", "pas de mot de passe en clair");
	assert.ok(await bcrypt.compare("ciboulette42", ligne.mot_de_passe_hash), "empreinte bcrypt");
});

test("inscription_pseudo_pris", async () => {
	await inscrire("alice");
	const m = monde();
	const recu = await m.publier({ compte_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", inscription: { pseudo: "Alice", mot_de_passe: "autremotdepasse" } } });
	assert.equal(recu[0].compte_reponse.refus.motif, "pseudo_pris", "Alice et alice sont le même pseudo");
	assert.equal(await compter("utilisateurs"), 1);
	assert.equal(m.session.data.user, undefined);
});

// ------------------------------------------------------------------ deconnecter

test("deconnexion", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { articles: ["beurre"] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ compte_demande: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", deconnexion: true } });
	assert.equal(recu[0].compte_reponse.ref, "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f");
	assert.ok(recu[0].compte_reponse.accord);
	assert.equal(m.session.data.user, undefined);
	assert.equal(await compter("listes"), 1, "les listes restent");
});

// ------------------------------------------------------------------ servir_courses

test("chargement_courses", async () => {
	const alice = await inscrire("alice");
	const bob = await inscrire("bob");
	await liste(alice, { articles: ["beurre"] });
	await liste(alice, { en_cours: false, articles: [{ libelle: "pain", coche: true }, { libelle: "lait", coche: true }] });
	await liste(bob, { articles: ["café"] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", charger: true } });
	const etat = recu[0].courses_etat.etat;
	assert.equal(etat.en_cours.articles[0].libelle, "beurre");
	assert.equal(etat.listes_passees.length, 1);
	assert.deepEqual([...etat.achats_passes].sort(), ["lait", "pain"]);
	assert.ok(!JSON.stringify(recu).includes("café"), "rien de bob");
});

test("courses_sans_connexion", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { articles: ["beurre"] });
	const m = monde();
	// la grille d'admission posée au connected écarte la demande avant l'action…
	assert.equal(m.session.allowMessage("courses_demande", { ref: "x", charger: true }), false);
	assert.equal(m.session.allowMessage("compte_demande", {}), true);
	// …et même publiée sans passer par le canal, elle n'obtient rien
	const recu = await m.publier({ courses_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", charger: true } });
	assert.equal(recu.length, 0);
	assert.ok(!JSON.stringify(recu).includes("beurre"));
});

// ------------------------------------------------------------------ ajouter_article

test("ajout_premier_article", async () => {
	const alice = await inscrire("alice");
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", ajouter: { libelle: "ciboulette" } } });
	const art = recu[0].courses_etat.etat.en_cours.articles[0];
	assert.equal(art.libelle, "ciboulette");
	assert.equal(art.coche, false);
	assert.equal(await compter("listes"), 1);
	assert.equal(await compter("articles"), 1);
});

test("ajout_article_liste_existante", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { cle: "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d", articles: ["pain"] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", ajouter: { libelle: "lait" } } });
	const en_cours = recu[0].courses_etat.etat.en_cours;
	assert.equal(en_cours.liste, "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d");
	assert.deepEqual(en_cours.articles.map((a) => a.libelle), ["pain", "lait"]);
	assert.equal(en_cours.articles[1].coche, false);
	assert.equal(await compter("listes"), 1);
	assert.equal(await compter("articles"), 2);
});

test("ajout_article_saisie_invalide", async () => {
	const alice = await inscrire("alice");
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b", ajouter: { libelle: "   " } } });
	assert.equal(recu[0].courses_etat.refus.motif, "saisie_invalide");
	assert.equal(await compter("listes"), 0);
	assert.equal(await compter("articles"), 0);
});

// ------------------------------------------------------------------ cocher_article

test("cocher_un_article", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { articles: [{ libelle: "ciboulette", cle: "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e" }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", cocher: { article: "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e", coche: true } } });
	assert.equal(recu[0].courses_etat.etat.en_cours.articles[0].coche, true);
	assert.equal(await compter("articles", "coche"), 1);
});

test("decocher_un_article", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { articles: [{ libelle: "pain", coche: true, cle: "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e" }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", cocher: { article: "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e", coche: false } } });
	assert.equal(recu[0].courses_etat.etat.en_cours.articles[0].coche, false);
	assert.equal(await compter("articles", "coche"), 0);
});

test("cocher_article_d_autrui", async () => {
	const alice = await inscrire("alice");
	const bob = await inscrire("bob");
	await liste(bob, { articles: [{ libelle: "café", cle: "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f" }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b", cocher: { article: "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f", coche: true } } });
	assert.equal(recu[0].courses_etat.refus.motif, "introuvable");
	assert.equal(await compter("articles", "coche"), 0);
});

test("cocher_article_liste_passee", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { en_cours: false, articles: [{ libelle: "pain", coche: true, cle: "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f" }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", cocher: { article: "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f", coche: false } } });
	assert.equal(recu[0].courses_etat.refus.motif, "introuvable");
	assert.equal(await compter("articles", "coche"), 1);
});

// ------------------------------------------------------------------ retirer_article

test("retirer_un_article", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { articles: ["pain", { libelle: "lait", cle: "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e" }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", retirer: { article: "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e" } } });
	assert.deepEqual(recu[0].courses_etat.etat.en_cours.articles.map((a) => a.libelle), ["pain"]);
	assert.equal(await compter("articles"), 1);
});

test("retirer_article_d_autrui", async () => {
	const alice = await inscrire("alice");
	const bob = await inscrire("bob");
	await liste(bob, { articles: [{ libelle: "café", cle: "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f" }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b", retirer: { article: "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f" } } });
	assert.equal(recu[0].courses_etat.refus.motif, "introuvable");
	assert.equal(await compter("articles"), 1);
});

// ------------------------------------------------------------------ consulter_liste

test("consulter_liste_passee", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { articles: ["beurre"] });
	await liste(alice, { en_cours: false, cle: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a", cree_le: "2026-11-16 09:30:00", articles: [{ libelle: "pain", coche: true }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", consulter: { liste: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a" } } });
	const etat = recu[0].courses_etat.etat;
	assert.equal(etat.consultee.liste, "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a");
	assert.equal(etat.consultee.cree_le, "2026-11-16T09:30:00Z");
	assert.equal(etat.consultee.articles[0].libelle, "pain");
	assert.equal(etat.en_cours.articles[0].libelle, "beurre");
	assert.equal(await compter("listes"), 2);
});

test("consulter_liste_d_autrui", async () => {
	const alice = await inscrire("alice");
	const bob = await inscrire("bob");
	await liste(bob, { en_cours: false, cle: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a", articles: [{ libelle: "café", coche: true }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", consulter: { liste: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a" } } });
	assert.equal(recu[0].courses_etat.refus.motif, "introuvable");
	assert.ok(!JSON.stringify(recu).includes("café"));
});

// ------------------------------------------------------------------ dupliquer_liste

test("dupliquer_liste_passee", async () => {
	const alice = await inscrire("alice");
	await liste(alice, { articles: ["beurre"] });
	await liste(alice, { en_cours: false, cle: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a", articles: [{ libelle: "pain", coche: true }, { libelle: "lait", coche: true }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", dupliquer: { liste: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a" } } });
	const etat = recu[0].courses_etat.etat;
	assert.deepEqual(etat.en_cours.articles.map((a) => [a.libelle, a.coche]), [["pain", false], ["lait", false]]);
	assert.equal(etat.listes_passees.length, 2);
	assert.equal(await compter("listes"), 3);
	assert.equal(await compter("articles"), 5);
	const [origine] = await bdd.query(
		"SELECT a.libelle, a.coche FROM articles a JOIN listes l ON l.id = a.liste_id WHERE l.cle = ? ORDER BY a.id",
		["9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a"]);
	assert.deepEqual(origine.map((a) => [a.libelle, Boolean(a.coche)]), [["pain", true], ["lait", true]]);
});

test("dupliquer_liste_d_autrui", async () => {
	const alice = await inscrire("alice");
	const bob = await inscrire("bob");
	await liste(alice, { articles: ["beurre"] });
	await liste(bob, { en_cours: false, cle: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a", articles: [{ libelle: "café", coche: true }] });
	const m = monde();
	connecte(m, alice);
	const recu = await m.publier({ courses_demande: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", dupliquer: { liste: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a" } } });
	assert.equal(recu[0].courses_etat.refus.motif, "introuvable");
	assert.equal(await compter("listes"), 2);
	assert.equal(await compter("articles"), 2);
});
