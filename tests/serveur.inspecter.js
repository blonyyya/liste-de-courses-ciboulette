/*
 * tests/serveur.inspecter.js — sert la page d'inspection du composant serveur.
 * Lancé par `node tests/serveur.test.js --inspecter` (base de test, vidée à chaque scénario).
 *
 * Le vrai canal websocket, réduit aux messages du composant, relie la page au vrai composant.
 *   GET  /scenarios          la liste des scénarios (nom, qui est connecté, l'envoi « Quand »)
 *   POST /preparer/<nom>     vide la base et la remplit selon le « Étant donné » du scénario
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

import Broker from "../fw/broker.js";
import WebSocketChannel from "../fw/channels/websocket_channel.js";
import CATALOG from "../catalogs/catalog.js";
import { CHANNEL } from "../public/catalogs/websocket.catalog.js";
import Serveur from "../components/serveur.js";
import { SCENARIOS, MOT_DE_PASSE, viderBase } from "./serveur.scenarios.js";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const MESSAGES = ["compte_demande", "compte_reponse", "courses_demande", "courses_etat"];

// le canal réduit aux messages du composant
const CANAL = {
	fingerprint: CHANNEL.fingerprint,
	clientEmits: CHANNEL.clientEmits.filter((m) => MESSAGES.includes(m.name)),
	clientReceives: CHANNEL.clientReceives.filter((m) => MESSAGES.includes(m.name)),
};

export async function inspecter(bdd, port = Number(process.env.PORT ?? 3101)) {
	const http = createServer(async (req, res) => {
		const url = new URL(req.url, "http://x");
		try {
			if (req.method === "GET" && url.pathname === "/scenarios") {
				const liste = Object.entries(SCENARIOS).map(([nom, s]) => ({ nom, connecte: s.connecte, quand: s.quand }));
				res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
				res.end(JSON.stringify({ motDePasse: MOT_DE_PASSE, scenarios: liste }));
				return;
			}
			if (req.method === "POST" && url.pathname.startsWith("/preparer/")) {
				const s = SCENARIOS[decodeURIComponent(url.pathname.slice("/preparer/".length))];
				if (!s) { res.writeHead(404).end("scénario inconnu"); return; }
				await viderBase(bdd);
				await s.etantDonne(bdd);
				res.writeHead(204).end();
				return;
			}
			let fichier = normalize(join(PUBLIC, decodeURIComponent(url.pathname)));
			if (!fichier.startsWith(PUBLIC)) { res.writeHead(403).end(); return; }
			if ((await stat(fichier).catch(() => null))?.isDirectory()) fichier = join(fichier, "index.html");
			const contenu = await readFile(fichier);
			res.writeHead(200, { "Content-Type": TYPES[extname(fichier)] ?? "application/octet-stream" });
			res.end(contenu);
		} catch (e) {
			res.writeHead(e?.code === "ENOENT" ? 404 : 500).end(String(e?.message ?? e));
		}
	});

	const broker = new Broker(CATALOG);
	const wss = new WebSocketServer({ server: http });
	const canal = new WebSocketChannel(broker, "canal_app", { wss, channel: CANAL });
	const serveur = new Serveur(broker, "serveur", { bdd, canal: canal.instanceName, coutBcrypt: 4 });

	http.listen(port, () => console.log(`INFO (inspection): http://localhost:${port}/tests/serveur.html`));

	const arreter = () => {
		serveur.destroy();
		wss.close();
		bdd.end().catch(() => {});
		http.close(() => process.exit(0));
		setTimeout(() => process.exit(0), 1000).unref();
	};
	process.on("SIGINT", arreter);
	process.on("SIGTERM", arreter);
}
