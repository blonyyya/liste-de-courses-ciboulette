# Liste de courses Ciboulette

Application fwtozza : un composant serveur (`components/serveur.js`) et un composant client
(`public/components/web.js`), reliés par le canal websocket (`public/catalogs/websocket.catalog.js`,
généré par Atelier).

## Lancer

    npm install
    npm run schema    # crée les tables (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME — défaut ciboulette)
    npm start         # http://localhost:3000   (PORT=…, VERBOSE=1)

Le schéma (`sql/schema.sql`) est le DDL gravé dans Atelier, pour MySQL 8. Sur MariaDB (XAMPP),
`npm run schema` remplace la collation `utf8mb4_0900_ai_ci` par `utf8mb4_unicode_ci`.

## Tester

    npm test

- `test_engine.js` rejoue les exemples et contre-exemples du catalogue ;
- `tests/test_serveur.js` joue les 21 scénarios du lot serveur sur une vraie base MySQL/MariaDB
  (TEST_DB_HOST, TEST_DB_PORT — défaut 3307 —, TEST_DB_USER, TEST_DB_PASSWORD, TEST_DB_NAME — défaut
  ciboulette_test ; la base est **vidée** à chaque test) ;
- `tests/test_web.js` joue les 13 scénarios du lot web avec jsdom, la sonde tenant le rôle du canal.

## Arborescence

`fw/` et `public/fw/` ne se touchent jamais ; `catalogs/` et `public/catalogs/` sont générés par Atelier.
