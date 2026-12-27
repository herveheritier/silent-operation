# Chantier 7 — Opération évacuation

Jeu en vue du dessus, dessiné comme un plan de chantier, fait en **WebGL pur** avec JavaScript vanilla.
Aucune bibliothèque, aucun moteur, aucune image ni aucun son externe.

## Lancer le jeu

- Ouvrir directement `index.html` dans un navigateur récent (Chrome, Firefox, Edge, Safari), ou
- Servir le dossier localement :

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

## Build et publication (GitHub Pages)

- **Jeu en ligne :** <https://herveheritier.github.io/silent-operation/>
- **Construire localement :** `python3 build.py` crée le dossier `dist/` avec `index.html`, `style.css` et `js/`.
  Pour tester ce dossier : `python3 -m http.server 8000 --directory dist`.
- **Publier :** un `git push` sur `main` lance le workflow `.github/workflows/pages.yml`.
  Il construit le site avec `build.py` puis le déploie sur GitHub Pages.
  On peut aussi lancer le workflow à la main depuis l'onglet *Actions* du dépôt.

## Générateur de niveau

Le panneau **GÉNÉRATEUR DE NIVEAU** de l'écran d'accueil construit un nouveau plan à partir de quatre réglages :

| Paramètre | Effet |
| --- | --- |
| **Graine** | Texte ou nombre. Une même graine avec les mêmes réglages redonne exactement le même plan. Vide, une graine est proposée au hasard. |
| **Pièces** | Nombre de pièces, de 6 à 12. Chaque pièce a une porte sur le couloir central. |
| **Ouvriers** | Nombre d'ouvriers, de 2 à 16, répartis dans les pièces. |
| **Mobilier** | Densité de meubles, de 0 à 100 %. |

- **GÉNÉRER LE PLAN** crée le niveau et l'affiche derrière l'accueil.
- **PLAN CLASSIQUE** revient au plan d'origine du jeu.
- **COPIER LE LIEN** copie l'adresse du plan : elle contient la graine et les réglages.
  Exemple : `index.html?seed=TEST-42&pieces=10&ouvriers=12&mobilier=90`.
  Ouvrir ce lien, ou le partager, rouvre le même plan.
- Chaque niveau garde son propre meilleur temps dans le navigateur.
- Le générateur est déterministe : il n'utilise pas `Math.random` pour le plan.
  Il vérifie aussi que chaque ouvrier peut rejoindre sa place dans la zone sûre.
- En cas de blocage, un meuble gênant est retiré du plan généré (jamais sur le plan classique).

## Modes de jeu

Le panneau **MODE DE JEU** de l'écran d'accueil propose sept modes.
Le mode choisi s'écrit aussi dans l'adresse : `index.html?mode=stock`, `?mode=nuit`, etc.
Il se combine avec le générateur de niveau (`?seed=TEST-42&mode=nuit`).
Chaque niveau garde un meilleur temps par mode.

| Mode | Nom | Règle |
| --- | --- | --- |
| `normal` | **Normal** | Le jeu d'origine : techniques à recharges, tous les ouvriers à évacuer. |
| `stock` | **Stock limité** | Plus de recharges : mégaphone 4, balise 3, café 2, sifflet 3. Le score est le nombre d'actions, puis le temps. |
| `sansbruit` | **Sans bruit** | Le mégaphone et le sifflet sont interdits. Seuls la balise et le café sont autorisés. |
| `curseur` | **Au curseur** | Chaque technique vise le point indiqué par le curseur, à portée du joueur. |
| `vagues` | **Vagues** | Les ouvriers entrent par vagues (3, 3, 2 sur le plan classique). La vague suivante arrive quand la précédente est évacuée. |
| `nuit` | **Nuit** | Coupure de courant : on ne voit qu'autour du joueur, des balises, des cafés et de la zone sûre. Le mégaphone porte moins loin (3,7 m). |
| `escorte` | **Escorte** | Un seul ouvrier, blessé et lent, ne réagit pas aux techniques : il suit le joueur quand il est proche. Il faut le mener au point de rassemblement. |

## But

Huit ouvriers travaillent dans le bâtiment et n'ont pas entendu l'alerte.
Utilisez les techniques pour les faire sortir, puis amenez-les au **point de rassemblement** (zone verte à droite).
Un ouvrier qui sort du bâtiment rejoint automatiquement le point de rassemblement.
Le chrono tourne ; le meilleur temps est enregistré dans le navigateur.

## Commandes

Chaque technique s'utilise là où se trouve le joueur : la touche lance l'action autour de vous (ou à vos pieds).
En mode **Au curseur**, ou pour une technique avec `target: 'point'` dans `js/world.js`, la technique vise le lieu pointé par la souris, à portée du joueur.

| Action | Touche |
| --- | --- |
| Se déplacer | `ZQSD` / `WASD` / flèches |
| Lancer une technique autour de vous | `1` à `4` |
| Lancer la technique sélectionnée | Clic gauche ou `Espace` |
| Changer d'outil (aperçu) | Molette ou clic sur une carte |
| Pause | `P` ou `Échap` |
| Recommencer | `R` |
| Couper le son | `M` |

## Techniques

| Touche | Technique | Effet |
| --- | --- | --- |
| `1` | **Mégaphone** | Appelle les ouvriers autour de vous. Les murs bloquent le son. Recharge : 3,2 s. |
| `2` | **Balise** | Pose une balise à vos pieds : attire les ouvriers dans un rayon de 5,7 m pendant 9 s. Deux balises maximum. Recharge : 4,5 s. |
| `3` | **Café** | Installe un café à vos pieds : attire les ouvriers proches, et ceux qui l'atteignent filent directement au point de rassemblement. Recharge : 19 s. |
| `4` | **Sifflet** | Fait fuir les ouvriers autour de vous. Recharge : 5 s. |

## Astuces

- La balise et le café attirent à travers les cloisons : les ouvriers trouvent seuls le chemin par les portes. Ils se posent à l'endroit où vous êtes.
- Le mégaphone et le sifflet sont bloqués par les murs : placez-vous près des portes ou à l'intérieur des pièces.
- Une balise posée juste devant la sortie Est attire les ouvriers des pièces voisines, qui sortent et rejoignent aussitôt la zone sûre.
- Le sifflet pousse les ouvriers dans la direction opposée à la vôtre : placez-vous dos à la sortie.
- Le café continue d'attirer les ouvriers qui passent à portée pendant 12 s.

## Structure

```
index.html        page, HUD, écrans d'accueil, de pause et de victoire
style.css         interface et adaptation aux tailles d'écran
js/world.js       plan, murs, portes, mobilier, ouvriers, techniques
js/nav.js         grille de navigation, A*, lissage des chemins, collisions
js/renderer.js    moteur WebGL : shader de fond quadrillé + shader de formes
js/audio.js       sons synthétisés avec l'API Web Audio
js/generator.js   générateur de niveau reproductible (graine, pièces, portes, mobilier, ouvriers)
js/game.js        règles, rendu de la scène, entrées, boucle de jeu
build.py          construit le site à publier dans dist/
.github/workflows/pages.yml  workflow GitHub Actions : build + déploiement GitHub Pages
```

Le rendu utilise un seul contexte WebGL 1.0 : un shader plein écran dessine le papier bleu quadrillé,
et un shader de formes vectorielles dessine en un seul appel les rectangles arrondis, disques, anneaux,
traits et halos (personnages, mobilier, effets, particules). Les étiquettes du plan sont des éléments
HTML positionnés sur la caméra pour rester nettes.

Un point d'entrée de débogage est disponible dans la console : `Chantier.debug` (état, aperçu de l'outil,
téléportation du joueur pour les tests) et `Chantier.LevelGen.generate({ seed, rooms, workers, furniture })`
pour obtenir un niveau en données.
