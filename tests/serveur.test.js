/*
 * tests/serveur.test.js — le verdict du composant serveur.
 *   node --test tests/serveur.test.js        les 21 scénarios, un monde chacun
 *   node tests/serveur.test.js --inspecter   sert public/tests/serveur.html (http://localhost:3101/tests/serveur.html)
 *
 * Base de test : TEST_DB_HOST / TEST_DB_PORT / TEST_DB_USER / TEST_DB_PASSWORD / TEST_DB_NAME
 * (défaut 127.0.0.1:3307, root sans mot de passe, ciboulette_test). Elle est VIDÉE à chaque scénario.
 */
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";

import Broker from "../fw/broker.js";
import CATALOG from "../catalogs/catalog.js";
import Serveur from "../components/serveur.js";
import { installerSchema } from "../sql/installer.js";
import { Probe } from "./probe.js";
import { SCENARIOS, IDS, viderBase, compter } from "./serveur.scenarios.js";

const NOM = process.env.TEST_DB_NAME ?? "ciboulette_test";
const CONFIG = {
	host: process.env.TEST_DB_HOST ?? "127.0.0.1",
	port: Number(process.env.TEST_DB_PORT ?? 3307),
	user: process.env.TEST_DB_USER ?? "root",
	password: process.env.TEST_DB_PASSWORD ?? "",
};

export async function ouvrirBaseDeTest() {
	const c = await mysql.createConnection(CONFIG);
	await c.query(`CREATE DATABASE IF NOT EXISTS \`${NOM}\` CHARACTER SET utf8mb4`);
	await c.query(`USE \`${NOM}\``);
	await c.query("DROP TABLE IF EXISTS articles, listes, utilisateurs");
	await installerSchema(c);
	await c.end();
	return mysql.createPool({ ...CONFIG, database: NOM, connectionLimit: 4 });
}

if (process.argv.includes("--inspecter")) {
	const { inspecter } = await import("./serveur.inspecter.js");
	await inspecter(await ouvrirBaseDeTest());
} else {
	declarerLesTests();
}

function declarerLesTests() {

	let bdd;
	before(async () => { bdd = await ouvrirBaseDeTest(); });
	after(async () => { await bdd?.end(); });
	beforeEach(async () => { await viderBase(bdd); });

	// Le monde d'un scénario : vrai broker, sonde, composant ; la sonde ouvre la session
	// comme le canal (connection_event connected), puis joue le « Quand ».
	async function jouer(nom) {
		const s = SCENARIOS[nom];
		await s.etantDonne(bdd);
		const broker = new Broker(CATALOG);
		const probe = new Probe("probe");
		broker.register(probe,
			[{ name: "compte_demande", version: 1 }, { name: "courses_demande", version: 1 }, { name: "connection_event", version: 1 }],
			[{ name: "compte_reponse", version: 1 }, { name: "courses_etat", version: 1 }]);
		const serveur = new Serveur(broker, "serveur", { bdd, coutBcrypt: 4 });
		const session = { data: {} };
		broker.publish(probe, { connection_event: { event: "connected", channel: "canal_app" }, id: "s1", session });
		if (s.connecte) {
			const [[u]] = await bdd.query("SELECT id, pseudo FROM utilisateurs WHERE pseudo = ?", [s.connecte]);
			session.data.user = { id: Number(u.id), pseudo: u.pseudo };
		}
		broker.publish(probe, { ...s.quand, id: "s1", session });
		await serveur.idle();
		serveur.destroy();
		return { recu: probe.received, session };
	}
	const etat = (recu) => recu[0].courses_etat.etat;
	const refus = (recu) => recu[0].courses_etat.refus?.motif;

	// ---------------------------------------------------------------- connecter

	test("connexion_reussie", async () => {
		const { recu, session } = await jouer("connexion_reussie");
		assert.equal(recu[0].compte_reponse.ref, "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c");
		assert.equal(recu[0].compte_reponse.accord.pseudo, "alice");
		assert.equal(recu[0].id, "s1", "réponse ciblée sur le demandeur");
		assert.equal(session.data.user.pseudo, "alice");
	});

	test("connexion_refusee", async () => {
		const { recu, session } = await jouer("connexion_refusee");
		assert.equal(recu[0].compte_reponse.refus.motif, "identifiants_incorrects");
		assert.equal(session.data.user, undefined);
	});

	test("connexion_pseudo_inconnu", async () => {
		const { recu, session } = await jouer("connexion_pseudo_inconnu");
		assert.equal(recu[0].compte_reponse.ref, "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d");
		assert.equal(recu[0].compte_reponse.refus.motif, "identifiants_incorrects", "même refus qu'un mauvais mot de passe");
		assert.equal(session.data.user, undefined);
		assert.equal(await compter(bdd, "utilisateurs"), 1);
	});

	// ---------------------------------------------------------------- creer_compte

	test("inscription_reussie", async () => {
		const { recu, session } = await jouer("inscription_reussie");
		assert.equal(recu[0].compte_reponse.accord.pseudo, "alice");
		assert.equal(await compter(bdd, "utilisateurs"), 1);
		assert.equal(session.data.user.pseudo, "alice");
		const [[ligne]] = await bdd.query("SELECT mot_de_passe_hash FROM utilisateurs");
		assert.notEqual(ligne.mot_de_passe_hash, "ciboulette42", "pas de mot de passe en clair");
		assert.ok(await bcrypt.compare("ciboulette42", ligne.mot_de_passe_hash), "empreinte bcrypt");
	});

	test("inscription_pseudo_pris", async () => {
		const { recu, session } = await jouer("inscription_pseudo_pris");
		assert.equal(recu[0].compte_reponse.refus.motif, "pseudo_pris");
		assert.equal(await compter(bdd, "utilisateurs"), 1);
		assert.equal(session.data.user, undefined);
	});

	// ---------------------------------------------------------------- deconnecter

	test("deconnexion", async () => {
		const { recu, session } = await jouer("deconnexion");
		assert.equal(recu[0].compte_reponse.ref, "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f");
		assert.ok(recu[0].compte_reponse.accord);
		assert.equal(session.data.user, undefined);
		assert.equal(await compter(bdd, "listes"), 1, "les listes restent");
	});

	// ---------------------------------------------------------------- servir_courses

	test("chargement_courses", async () => {
		const { recu } = await jouer("chargement_courses");
		assert.equal(etat(recu).en_cours.articles[0].libelle, "beurre");
		assert.equal(etat(recu).listes_passees.length, 1);
		assert.deepEqual([...etat(recu).achats_passes].sort(), ["lait", "pain"]);
		assert.ok(!JSON.stringify(recu).includes("café"), "rien de bob");
	});

	test("courses_sans_connexion", async () => {
		const { recu, session } = await jouer("courses_sans_connexion");
		// la grille d'admission posée au connected écarte la demande avant l'action…
		assert.equal(session.allowMessage("courses_demande", { ref: "x", charger: true }), false);
		assert.equal(session.allowMessage("compte_demande", {}), true);
		// …et même publiée sans passer par le canal, elle n'obtient rien
		assert.equal(recu.length, 0);
	});

	// ---------------------------------------------------------------- ajouter_article

	test("ajout_premier_article", async () => {
		const { recu } = await jouer("ajout_premier_article");
		assert.equal(recu[0].courses_etat.ref, "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d");
		assert.equal(etat(recu).en_cours.articles[0].libelle, "ciboulette");
		assert.equal(etat(recu).en_cours.articles[0].coche, false);
		assert.equal(await compter(bdd, "listes"), 1);
		assert.equal(await compter(bdd, "articles"), 1);
	});

	test("ajout_article_liste_existante", async () => {
		const { recu } = await jouer("ajout_article_liste_existante");
		const en_cours = etat(recu).en_cours;
		assert.equal(en_cours.liste, IDS.EN_COURS);
		assert.deepEqual(en_cours.articles.map((a) => a.libelle), ["pain", "lait"]);
		assert.equal(en_cours.articles[1].coche, false);
		assert.equal(await compter(bdd, "listes"), 1);
		assert.equal(await compter(bdd, "articles"), 2);
	});

	test("ajout_article_saisie_invalide", async () => {
		const { recu } = await jouer("ajout_article_saisie_invalide");
		assert.equal(refus(recu), "saisie_invalide");
		assert.equal(await compter(bdd, "listes"), 0);
		assert.equal(await compter(bdd, "articles"), 0);
	});

	// ---------------------------------------------------------------- cocher_article

	test("cocher_un_article", async () => {
		const { recu } = await jouer("cocher_un_article");
		assert.equal(etat(recu).en_cours.articles[0].coche, true);
		assert.equal(await compter(bdd, "articles", "coche"), 1);
	});

	test("decocher_un_article", async () => {
		const { recu } = await jouer("decocher_un_article");
		assert.equal(etat(recu).en_cours.articles[0].coche, false);
		assert.equal(await compter(bdd, "articles", "coche"), 0);
	});

	test("cocher_article_d_autrui", async () => {
		const { recu } = await jouer("cocher_article_d_autrui");
		assert.equal(refus(recu), "introuvable");
		assert.equal(await compter(bdd, "articles", "coche"), 0);
	});

	test("cocher_article_liste_passee", async () => {
		const { recu } = await jouer("cocher_article_liste_passee");
		assert.equal(refus(recu), "introuvable");
		assert.equal(await compter(bdd, "articles", "coche"), 1);
	});

	// ---------------------------------------------------------------- retirer_article

	test("retirer_un_article", async () => {
		const { recu } = await jouer("retirer_un_article");
		assert.deepEqual(etat(recu).en_cours.articles.map((a) => a.libelle), ["pain"]);
		assert.equal(await compter(bdd, "articles"), 1);
	});

	test("retirer_article_d_autrui", async () => {
		const { recu } = await jouer("retirer_article_d_autrui");
		assert.equal(refus(recu), "introuvable");
		assert.equal(await compter(bdd, "articles"), 1);
	});

	// ---------------------------------------------------------------- consulter_liste

	test("consulter_liste_passee", async () => {
		const { recu } = await jouer("consulter_liste_passee");
		assert.equal(etat(recu).consultee.liste, IDS.L16);
		assert.equal(etat(recu).consultee.cree_le, "2026-11-16T09:30:00Z");
		assert.equal(etat(recu).consultee.articles[0].libelle, "pain");
		assert.equal(etat(recu).en_cours.articles[0].libelle, "beurre");
		assert.equal(await compter(bdd, "listes"), 2);
	});

	test("consulter_liste_d_autrui", async () => {
		const { recu } = await jouer("consulter_liste_d_autrui");
		assert.equal(refus(recu), "introuvable");
		assert.ok(!JSON.stringify(recu).includes("café"));
	});

	// ---------------------------------------------------------------- dupliquer_liste

	test("dupliquer_liste_passee", async () => {
		const { recu } = await jouer("dupliquer_liste_passee");
		assert.deepEqual(etat(recu).en_cours.articles.map((a) => [a.libelle, a.coche]), [["pain", false], ["lait", false]]);
		assert.equal(etat(recu).listes_passees.length, 2);
		assert.equal(await compter(bdd, "listes"), 3);
		assert.equal(await compter(bdd, "articles"), 5);
		const [origine] = await bdd.query(
			"SELECT a.coche FROM articles a JOIN listes l ON l.id = a.liste_id WHERE l.cle = ?", [IDS.L16]);
		assert.ok(origine.every((a) => a.coche), "la liste d'origine garde pain et lait cochés");
	});

	test("dupliquer_liste_d_autrui", async () => {
		const { recu } = await jouer("dupliquer_liste_d_autrui");
		assert.equal(refus(recu), "introuvable");
		assert.equal(await compter(bdd, "listes"), 2);
		assert.equal(await compter(bdd, "articles"), 2);
	});

}
