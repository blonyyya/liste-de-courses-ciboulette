// Généré par Atelier — ne pas modifier.
import { SHARED as CANAL_0 } from "./websocket.catalog.js";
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

// contrats sans canal (locaux au client)
const LOCAL = {};

export const CATALOG = { ...vus, ...LOCAL };
export default CATALOG;
