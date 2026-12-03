/*
 * sql/installer.js — crée les tables du store « bdd » à partir de sql/schema.sql.
 *   node sql/installer.js            (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME)
 * Importable : installerSchema(connexion) sur une connexion mysql2/promise déjà ouverte.
 * MariaDB ne connaît pas utf8mb4_0900_ai_ci : la collation est alors remplacée par
 * utf8mb4_unicode_ci, insensible à la casse elle aussi (« Alice » = « alice »).
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const SCHEMA = fileURLToPath(new URL("./schema.sql", import.meta.url));

export async function installerSchema(connexion) {
	const [[{ version }]] = await connexion.query("SELECT VERSION() AS version");
	let sql = await readFile(SCHEMA, "utf8");
	if (/mariadb/i.test(version)) sql = sql.replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");
	const ordres = sql.replace(/^--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
	for (const ordre of ordres) await connexion.query(ordre);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const mysql = await import("mysql2/promise");
	const nom = process.env.DB_NAME ?? "ciboulette";
	const connexion = await mysql.createConnection({
		host: process.env.DB_HOST ?? "127.0.0.1",
		port: Number(process.env.DB_PORT ?? 3306),
		user: process.env.DB_USER ?? "root",
		password: process.env.DB_PASSWORD ?? "",
	});
	await connexion.query(`CREATE DATABASE IF NOT EXISTS \`${nom}\` CHARACTER SET utf8mb4`);
	await connexion.query(`USE \`${nom}\``);
	await installerSchema(connexion);
	await connexion.end();
	console.log(`INFO (schema): tables prêtes dans la base « ${nom} »`);
}
