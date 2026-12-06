// Light first for everyone. Dark only when the visitor picks it.
let t = null; try { t = localStorage.getItem('theme'); } catch {}
document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light';
