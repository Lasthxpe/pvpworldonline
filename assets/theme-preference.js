// Time and OS appearance do not select the game's theme. Older "auto" settings
// migrate to night; an explicit day choice remains available.
export const resolveTheme=preference=>preference==='light'?'light':'dark';
