// Temporary presentation switches. Existing systems and saves remain intact.
export const features=Object.freeze({cryptoMarket:false});
export const panelAvailable=id=>id!=='Auction'&&(id!=='Exchange'||features.cryptoMarket);
