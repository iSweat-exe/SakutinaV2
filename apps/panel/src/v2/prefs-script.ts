/**
 * Appearance preferences: where they are stored and the script that applies them before the first paint. Kept free of
 * React so that the root layout (a server component) can import it.
 */
export const THEME_KEY = "sakutina-theme";
export const PREFS_KEY = "sakutina-prefs";

/**
 * Sets the theme class and the `data-tint`, `data-size` and `data-motion` attributes of <html>. Light until the visitor
 * chooses otherwise. Must agree with `applyPrefs` (prefs.ts).
 */
export const PREFS_SCRIPT = `(function(){var d=document.documentElement;var t=null,p={};try{t=localStorage.getItem("${THEME_KEY}");p=JSON.parse(localStorage.getItem("${PREFS_KEY}"))||{}}catch(e){}d.classList.toggle("dark",t==="system"?matchMedia("(prefers-color-scheme: dark)").matches:t==="dark");d.dataset.tint=/^(teal|blue|plum|amber)$/.test(p.tint)?p.tint:"green";d.dataset.size=/^(s|l)$/.test(p.size)?p.size:"m";d.dataset.motion=p.calm===true?"off":"on"})()`;
