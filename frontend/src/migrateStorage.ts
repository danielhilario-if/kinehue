// O app se chamava MarkerTool: copia as preferências salvas no navegador (tema, idioma, áreas…)
// das chaves antigas "markertool:*" para "kinehue:*", uma única vez.
try {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith("markertool:")) {
      const nk = "kinehue:" + k.slice("markertool:".length);
      if (localStorage.getItem(nk) === null) localStorage.setItem(nk, localStorage.getItem(k)!);
    }
  }
} catch {
  /* navegador sem localStorage */
}
export {};
