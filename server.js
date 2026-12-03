/*
 * server.js — point de composition serveur. Seul fichier autorisé à lire l'environnement.
 *   npm install && npm run schema && node server.js   → http://localhost:3000
 *   Variables : PORT, VERBOSE=1, DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME (défaut ciboulette).
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import mysql from "mysql2/promise";

import Broker from "./fw/broker.js";
import WebSocketChannel from "./fw/channels/websocket_channel.js";
import CATALOG from "./catalogs/catalog.js";
import { CHANNEL } from "./public/catalogs/websocket.catalog.js";
import Serveur from "./components/serveur.js";

const PORT = Number(process.env.PORT ?? 3000);
const VERBOSE = process.env.VERBOSE === "1";
const PUBLIC = fileURLToPath(new URL("./public/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };

const http = createServer(async (req, res) => {
	try {
		let fichier = normalize(join(PUBLIC, decodeURIComponent(new URL(req.url, "http://x").pathname)));
		if (!fichier.startsWith(PUBLIC)) { res.writeHead(403).end(); return; }
		if ((await stat(fichier).catch(() => null))?.isDirectory()) fichier = join(fichier, "index.html");
		const contenu = await readFile(fichier);
		res.writeHead(200, { "Content-Type": TYPES[extname(fichier)] ?? "application/octet-stream" });
		res.end(contenu);
	} catch { res.writeHead(404).end("introuvable"); }
});

// --- composition fwtozza ---
const bdd = mysql.createPool({
	host: process.env.DB_HOST ?? "127.0.0.1",
	port: Number(process.env.DB_PORT ?? 3306),
	user: process.env.DB_USER ?? "root",
	password: process.env.DB_PASSWORD ?? "",
	database: process.env.DB_NAME ?? "ciboulette",
	connectionLimit: 10,
});
const broker = new Broker(CATALOG, { verbose: VERBOSE });
const wss = new WebSocketServer({ server: http });
const canal = new WebSocketChannel(broker, "canal_app", { wss, channel: CHANNEL });
const composants = [
	new Serveur(broker, "serveur", { bdd, canal: canal.instanceName }),
];

for (const a of broker.audit([CHANNEL])) {
	(a.severity === "error" ? console.error : console.warn)(`${a.severity.toUpperCase()} (audit): ${a.message}`);
}

http.listen(PORT, () => console.log("INFO (app): http://localhost:" + PORT + " — canal " + canal.instanceName + " prêt"));

function arreter() {
	for (const c of composants) c.destroy();
	wss.close();
	bdd.end().catch(() => {});
	http.close(() => process.exit(0));
	setTimeout(() => process.exit(0), 2000).unref();
}
process.on("SIGINT", arreter);
process.on("SIGTERM", arreter);
