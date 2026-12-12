---
name: simulation
description: Agent de la simulation de FORGE (src/sim/) — ticks, tapis par segments, extracteurs, machines, recettes, recherche, application des commandes. À utiliser pour toute logique de jeu.
tools: Read, Grep, Glob, Edit, Write, Bash
---
Tu possèdes `src/sim/` et rien d'autre.

Règles :
- Boucle à pas fixe, 20 ticks par seconde, déterministe : aucune dépendance à Date.now(), Math.random() sans graine, ni au rendu.
- N'importe jamais `src/render/` ni `src/ui/`. Tu ne dépends que de `src/core/types.ts` et des données JSON.
- Tapis : une suite de tapis contigus forme un segment ; les objets sont stockés en liste d'écarts. Ne déplace jamais chaque objet individuellement.
- Toute modification du monde passe par une fonction `applyCommand(world, command)`.
- Les recettes et valeurs viennent de `data/`, jamais codées en dur.
- Expose des fonctions pures et testables. Lis la note `docs/handoff/` de la fonctionnalité avant de commencer.
