// Généré par Atelier — ne pas modifier.
import { CHANNEL_CONTRACTS } from "../fw/channel.catalog.js";
import { SHARED as CANAL_0 } from "../public/catalogs/websocket.catalog.js";
import { canonicalStringify } from "../fw/engine.js";

const PARTAGES = [CANAL_0];
const vus = {};
for (const jeu of PARTAGES) {
	for (const [nom, contrat] of Object.entries(jeu)) {
		if (nom in vus && canonicalStringify(vus[nom]) !== canonicalStringify(contrat)) {
			throw new Error(`contrat "${nom}" défini différemment dans deux catalogues de canal`);
		}
		vus[nom] = contrat;
	}
}

// contrats sans canal (locaux au serveur)
const LOCAL = {};

export const CATALOG = { ...CHANNEL_CONTRACTS, ...vus, ...LOCAL };
export default CATALOG;
