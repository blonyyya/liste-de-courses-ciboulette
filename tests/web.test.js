/*
 * tests/web.test.js — node --test tests/web.test.js
 * Un scénario Atelier = un test = un monde. La sonde joue le canal après handshake : elle émet
 * ce que le serveur émettrait (compte_reponse, courses_etat) et reçoit ce que le client émet.
 * jsdom fournit un vrai document : les assertions portent sur ce que voit l'utilisateur.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

import Broker from "../public/fw/broker.js";
import CATALOG from "../public/catalogs/catalog.js";
import Web from "../public/components/web.js";
import { Probe } from "./probe.js";

const A = "5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e";
const B = "6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f";
const L16 = "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a";

function monde(refs = []) {
	const dom = new JSDOM(`<!DOCTYPE html><div id="app"></div>`);
	const document = dom.window.document;
	const broker = new Broker(CATALOG);
	const probe = new Probe("probe");
	broker.register(probe,
		[{ name: "compte_reponse", version: 1 }, { name: "courses_etat", version: 1 }],
		[{ name: "compte_demande", version: 1 }, { name: "courses_demande", version: 1 }]);
	const file = [...refs];
	let n = 0;
	const uuid = () => file.shift() ?? `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
	const app = document.getElementById("app");
	const web = new Web(broker, "web", { support: app, uuid, delaiMs: 60_000 });
	const $ = (s) => app.querySelector(s);
	const $$ = (s) => [...app.querySelectorAll(s)];
	const repondre = (envoi) => broker.publish(probe, envoi);
	const derniere = (nom) => probe.received.filter((m) => m[nom]).at(-1)?.[nom];
	const saisir = (selecteur, valeur) => { $(selecteur).value = valeur; };
	const soumettre = (selecteur = "form") => $(selecteur).dispatchEvent(new document.defaultView.Event("submit", { cancelable: true }));
	const texte = () => app.textContent.replace(/\s+/g, " ");
	return { document, broker, probe, web, app, $, $$, repondre, derniere, saisir, soumettre, texte };
}

const etat = (en_cours = [], listes_passees = [], achats_passes = [], extra = {}) =>
	({ en_cours: { articles: en_cours }, listes_passees, achats_passes, ...extra });
const art = (article, libelle, coche = false) => ({ article, libelle, coche });

// Amène le monde sur la liste de courses, chargée avec l'état donné.
function surLaListe(m, etatInitial) {
	m.saisir("#pseudo", "alice");
	m.saisir("#mot_de_passe", "ciboulette42");
	m.soumettre();
	const ref = m.derniere("compte_demande").ref;
	m.repondre({ compte_reponse: { ref, accord: { pseudo: "alice" } } });
	const charger = m.derniere("courses_demande").ref;
	m.repondre({ courses_etat: { ref: charger, etat: etatInitial } });
}

// ------------------------------------------------------------------ connexion

test("ecran_connexion_accord", () => {
	const m = monde(["3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c"]);
	m.saisir("#pseudo", "alice");
	m.saisir("#mot_de_passe", "ciboulette42");
	m.soumettre();
	assert.deepEqual(m.derniere("compte_demande"), { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", connexion: { pseudo: "alice", mot_de_passe: "ciboulette42" } });
	assert.equal(m.$("form button[type=submit]").disabled, true, "bouton désactivé pendant l'attente");
	m.repondre({ compte_reponse: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", accord: { pseudo: "alice" } } });
	assert.ok(m.$(".ecran-liste"), "liste_courses affichée");
	assert.ok(m.texte().includes("alice"));
	assert.equal(m.derniere("courses_demande").charger, true);
});

test("ecran_connexion_refus", () => {
	const m = monde(["7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d"]);
	m.saisir("#pseudo", "alice");
	m.saisir("#mot_de_passe", "mauvais");
	m.soumettre();
	m.repondre({ compte_reponse: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", refus: { motif: "identifiants_incorrects" } } });
	assert.equal(m.$(".alerte").textContent, "Pseudo ou mot de passe incorrect.");
	assert.equal(m.$(".alerte").hidden, false);
	assert.equal(m.$("#pseudo").value, "alice");
	assert.equal(m.$("#mot_de_passe").value, "");
	assert.equal(m.$(".ecran-liste"), null);
});

// ------------------------------------------------------------------ inscription

test("ecran_inscription_accord", () => {
	const m = monde(["3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c"]);
	m.$(".vers-inscription").click();
	m.saisir("#pseudo", "alice");
	m.saisir("#mot_de_passe", "ciboulette42");
	m.soumettre();
	assert.deepEqual(m.derniere("compte_demande").inscription, { pseudo: "alice", mot_de_passe: "ciboulette42" });
	const bouton = m.$("form button[type=submit]");
	assert.equal(bouton.textContent, "Créer mon compte");
	assert.equal(bouton.disabled, true);
	m.repondre({ compte_reponse: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", accord: { pseudo: "alice" } } });
	assert.ok(m.$(".ecran-liste"));
	assert.equal(m.derniere("courses_demande").charger, true);
});

test("ecran_inscription_refus", () => {
	const m = monde(["7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d"]);
	m.$(".vers-inscription").click();
	m.saisir("#pseudo", "alice");
	m.saisir("#mot_de_passe", "autremotdepasse");
	m.soumettre();
	m.repondre({ compte_reponse: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", refus: { motif: "pseudo_pris" } } });
	assert.equal(m.$("#pseudo-erreur").textContent, "Ce pseudo est déjà pris.");
	assert.equal(m.$("#pseudo-erreur").hidden, false);
	assert.ok(m.$("#pseudo").classList.contains("invalide"), "champ en rouge");
	assert.equal(m.$("#pseudo").value, "alice");
	assert.equal(m.$("form button[type=submit]").disabled, false);
	assert.equal(m.$(".ecran-liste"), null);
});

// ------------------------------------------------------------------ liste de courses

test("ecran_liste_affichage", () => {
	const m = monde();
	surLaListe(m, etat(
		[art(A, "ciboulette"), art(B, "pain", true)],
		[{ liste: L16, cree_le: "2026-11-16T09:30:00Z", nb_articles: 12 }],
		["pain", "lait"]));
	const lignes = m.$$(".zone-en-cours li");
	assert.equal(lignes[0].textContent.includes("ciboulette"), true);
	assert.equal(lignes[0].querySelector("input").checked, false);
	assert.equal(lignes[1].querySelector("input").checked, true);
	assert.ok(lignes[1].classList.contains("coche"), "pain barré");
	assert.equal(m.$(".compteur").textContent, "1 / 2 dans le chariot");
	assert.ok(m.$(".zone-passees").textContent.includes("16 novembre"));
	assert.ok(m.$(".zone-passees").textContent.includes("12 articles"));
	const achats = m.$(".zone-achats").textContent;
	assert.ok(achats.includes("pain") && achats.includes("lait"));
	assert.equal(m.$$(".zone-achats .plus").length, 2, "chacun avec un bouton +");
});

test("ecran_liste_vide", () => {
	const m = monde();
	surLaListe(m, etat());
	assert.ok(m.$(".zone-en-cours").textContent.includes("Ajoutez votre premier article"));
	assert.ok(m.$(".zone-passees").textContent.includes("Vos listes passées apparaîtront ici"));
	assert.ok(m.$(".zone-achats").textContent.includes("Vos achats apparaîtront ici"));
});

test("ecran_liste_erreur", () => {
	const m = monde();
	surLaListe(m, etat([art(A, "ciboulette")]));
	m.web.uuid = () => "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b";
	m.saisir(".ajout input", "   ");
	m.soumettre(".ajout");
	assert.deepEqual(m.derniere("courses_demande"), { ref: "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b", ajouter: { libelle: "   " } });
	m.repondre({ courses_etat: { ref: "0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b", refus: { motif: "saisie_invalide" } } });
	assert.equal(m.$(".ajout input").getAttribute("aria-invalid"), "true");
	assert.equal(m.$("#ajout-erreur").textContent, "Saisissez un nom d'article (100 caractères au plus).");
	const lignes = m.$$(".zone-en-cours li");
	assert.equal(lignes.length, 1);
	assert.ok(lignes[0].textContent.includes("ciboulette"));
});

test("ecran_liste_erreur — sans réponse, bandeau Réessayer", async () => {
	const m = monde();
	surLaListe(m, etat([art(A, "ciboulette")]));
	m.web.delaiMs = 5;
	m.saisir(".ajout input", "lait");
	m.soumettre(".ajout");
	const envoye = m.derniere("courses_demande");
	await new Promise((r) => setTimeout(r, 20));
	assert.ok(m.$(".en-cours .alerte").textContent.includes("La dernière modification n'a pas pu être enregistrée."));
	const reessayer = m.$(".en-cours .alerte button");
	assert.equal(reessayer.textContent, "Réessayer");
	m.web.delaiMs = 60_000;
	reessayer.click();
	const rejoue = m.derniere("courses_demande");
	assert.equal(rejoue.ajouter.libelle, "lait");
	assert.notEqual(rejoue.ref, envoye.ref, "nouveau ref");
	m.web.destroy();
});

test("ecran_liste_cocher", () => {
	const m = monde();
	surLaListe(m, etat([art(A, "ciboulette")]));
	assert.equal(m.$(".compteur").textContent, "0 / 1 dans le chariot");
	m.web.uuid = () => "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
	const caseACocher = m.$(".zone-en-cours input[type=checkbox]");
	caseACocher.click();
	assert.deepEqual(m.derniere("courses_demande"), { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", cocher: { article: A, coche: true } });
	m.repondre({ courses_etat: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", etat: etat([art(A, "ciboulette", true)]) } });
	assert.ok(m.$(".zone-en-cours li").classList.contains("coche"));
	assert.equal(m.$(".compteur").textContent, "1 / 1 dans le chariot");
});

test("ecran_liste_retirer", () => {
	const m = monde();
	surLaListe(m, etat([art(B, "pain"), art(A, "lait")]));
	m.web.uuid = () => "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
	m.$("[aria-label='Retirer lait']").click();
	assert.deepEqual(m.derniere("courses_demande"), { ref: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", retirer: { article: A } });
	m.repondre({ courses_etat: { ref: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", etat: etat([art(B, "pain")]) } });
	assert.ok(!m.$(".zone-en-cours").textContent.includes("lait"));
	assert.equal(m.$(".compteur").textContent, "0 / 1 dans le chariot");
});

const PASSEE = { liste: L16, cree_le: "2026-11-16T09:30:00Z", nb_articles: 1 };

test("ecran_liste_consulter", () => {
	const m = monde();
	surLaListe(m, etat([art(A, "beurre")], [PASSEE]));
	m.web.uuid = () => "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
	m.$(".liste-passee").click();
	assert.deepEqual(m.derniere("courses_demande"), { ref: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", consulter: { liste: L16 } });
	m.repondre({ courses_etat: { ref: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", etat: etat([art(A, "beurre")], [PASSEE], [],
		{ consultee: { liste: L16, cree_le: "2026-11-16T09:30:00Z", articles: [art(B, "pain", true)] } }) } });
	assert.equal(m.$(".liste-passee").getAttribute("aria-current"), "true", "carte mise en évidence");
	const panneau = m.$(".consultee");
	assert.equal(panneau.hidden, false);
	assert.ok(panneau.textContent.includes("Liste du 16 novembre"));
	assert.ok(panneau.textContent.includes("pain"));
	assert.equal(panneau.querySelectorAll("input").length, 0, "lecture seule");
	assert.equal(m.$(".dupliquer").textContent, "Dupliquer cette liste");
	assert.ok(m.$(".zone-en-cours").textContent.includes("beurre"));
});

test("ecran_liste_dupliquer", () => {
	const m = monde();
	surLaListe(m, etat([art(A, "beurre")], [{ ...PASSEE, nb_articles: 2 }]));
	m.web.uuid = () => "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
	m.$(".liste-passee").click();
	m.repondre({ courses_etat: { ref: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", etat: etat([art(A, "beurre")], [{ ...PASSEE, nb_articles: 2 }], [],
		{ consultee: { liste: L16, cree_le: "2026-11-16T09:30:00Z", articles: [art(B, "pain", true), art("7d8e9f0a-1b2c-4d3e-8f4a-5b6c7d8e9f0a", "lait", true)] } }) } });
	m.web.uuid = () => "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c";
	m.$(".dupliquer").click();
	assert.deepEqual(m.derniere("courses_demande"), { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", dupliquer: { liste: L16 } });
	m.repondre({ courses_etat: { ref: "3f2c8a9e-0d4b-4f6a-9c21-7e5b8d1a0f3c", etat: etat(
		[art("8e9f0a1b-2c3d-4e4f-9a5b-6c7d8e9f0a1b", "pain"), art("9f0a1b2c-3d4e-4f5a-8b6c-7d8e9f0a1b2c", "lait")],
		[{ liste: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", cree_le: "2026-12-03T10:00:00Z", nb_articles: 1 }, { ...PASSEE, nb_articles: 2 }],
		["pain", "lait"]) } });
	assert.equal(m.$(".consultee").hidden, true, "consultation fermée");
	const lignes = m.$$(".zone-en-cours li");
	assert.deepEqual(lignes.map((l) => l.querySelector("label").textContent), ["pain", "lait"]);
	assert.ok(lignes.every((l) => !l.querySelector("input").checked));
	assert.equal(m.$(".compteur").textContent, "0 / 2 dans le chariot");
	assert.equal(m.$$(".liste-passee").length, 2, "une liste passée de plus");
});

test("ecran_liste_ajout_achat_passe", () => {
	const m = monde();
	surLaListe(m, etat([], [], ["lait"]));
	m.web.uuid = () => "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d";
	m.$(".zone-achats button").click();
	assert.deepEqual(m.derniere("courses_demande"), { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", ajouter: { libelle: "lait" } });
	m.repondre({ courses_etat: { ref: "7a1d4e2b-5c3f-4b8a-9d6e-2f0c1b3a4e5d", etat: etat([art(A, "lait")], [], ["lait"]) } });
	const ligne = m.$(".zone-en-cours li");
	assert.equal(ligne.querySelector("label").textContent, "lait");
	assert.equal(ligne.querySelector("input").checked, false);
	assert.ok(m.$(".zone-achats").textContent.includes("lait"));
});

test("ecran_liste_deconnexion", () => {
	const m = monde();
	surLaListe(m, etat([art(A, "beurre")]));
	m.web.uuid = () => "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
	m.$(".deconnecter").click();
	assert.deepEqual(m.derniere("compte_demande"), { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", deconnexion: true });
	m.repondre({ compte_reponse: { ref: "c9e8d7f6-1a2b-4c3d-8e9f-0a1b2c3d4e5f", accord: {} } });
	assert.ok(m.$(".ecran-connexion"));
	assert.equal(m.$("#pseudo").value, "");
	assert.equal(m.$("#mot_de_passe").value, "");
	assert.equal(m.$(".ecran-liste"), null);
	assert.ok(!m.texte().includes("beurre"));
});
