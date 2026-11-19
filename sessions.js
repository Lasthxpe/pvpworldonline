// Recovery aliases are stored only on the server, never in public snapshots.
export function playerForSession(state, token) {
 if (!token) return undefined;
 const recovered = state.sessionAliases?.[token];
 if (recovered && state.players[recovered]) return state.players[recovered];
 return Object.values(state.players).find(player => player.session === token);
}
