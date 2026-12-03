-- sql/schema.sql — store « bdd » (MySQL 8), DDL gravé dans Atelier (ressources utilisateurs, listes, articles).
-- Sur MariaDB (XAMPP), `npm run schema` remplace la collation utf8mb4_0900_ai_ci par utf8mb4_unicode_ci.

CREATE TABLE IF NOT EXISTS utilisateurs (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  pseudo VARCHAR(30) NOT NULL,
  mot_de_passe_hash VARCHAR(255) NOT NULL,
  cree_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_utilisateurs_pseudo UNIQUE (pseudo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS listes (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  cle CHAR(36) NOT NULL,
  utilisateur_id BIGINT UNSIGNED NOT NULL,
  en_cours BOOLEAN NOT NULL DEFAULT TRUE,
  cree_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  en_cours_de BIGINT UNSIGNED GENERATED ALWAYS AS (IF(en_cours, utilisateur_id, NULL)) STORED,
  CONSTRAINT uq_listes_cle UNIQUE (cle),
  CONSTRAINT uq_listes_une_en_cours UNIQUE (en_cours_de),
  CONSTRAINT fk_listes_utilisateur FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
  INDEX ix_listes_utilisateur_date (utilisateur_id, en_cours, cree_le)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS articles (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  cle CHAR(36) NOT NULL,
  liste_id BIGINT UNSIGNED NOT NULL,
  libelle VARCHAR(100) NOT NULL,
  coche BOOLEAN NOT NULL DEFAULT FALSE,
  ajoute_le DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_articles_cle UNIQUE (cle),
  CONSTRAINT fk_articles_liste FOREIGN KEY (liste_id) REFERENCES listes(id) ON DELETE CASCADE,
  INDEX ix_articles_liste (liste_id, ajoute_le),
  INDEX ix_articles_coche_libelle (coche, libelle)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
