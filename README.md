# Our0b0r0s — Prospection Terrain B2B & Optimisation de Tournées Multimodales

[![Licence MIT](https://img.shields.io/badge/Licence-MIT-green.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D%2018%20LTS-339933.svg)](https://nodejs.org/fr)
[![Next.js](https://img.shields.io/badge/Next.js-14-000000.svg)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6.svg)](https://www.typescriptlang.org/)
[![100% Local](https://img.shields.io/badge/Stockage-100%25%20Local%20JSON-blue.svg)](#confidentialité-stockage-local--licence)

**Our0b0r0s** est une application web **100 % locale, gratuite et respectueuse de la vie privée** (Next.js 14 + TypeScript + Leaflet + Tailwind CSS) conçue pour la **prospection commerciale B2B de terrain** et l'**optimisation de tournées multimodales** en France.

Aucune base de données externe, aucun abonnement et aucun compte obligatoire : toutes vos recherches de prospects, vos notes terrain et vos historiques de tournées restent stockés **exclusivement sur votre ordinateur**, dans des fichiers JSON locaux isolés par profil métier.

> **Port dédié `3001`** : **Our0b0r0s** s'exécute sur **[http://localhost:3001](http://localhost:3001)** afin de cohabiter sans conflit avec d'autres services locaux.

---

## Fonctionnalités principales

### 1. 7 profils métiers B2B préconfigurés

Changez de secteur commercial en un clic. Chaque profil embarque ses codes NAF/APE, ses tags OpenStreetMap, ses règles de priorité et un rayon d'action adapté :

| # | Profil métier | Exemples de cibles couvertes | Rayon conseillé |
|:-:|:---|:---|:---:|
| 1 | **Santé & Sport** | Kinésithérapeutes, Ostéopathes, Diététiciens, Salles de sport, Médecins | `5 km` |
| 2 | **Grandes surfaces & GSA/GSS** | Hypermarchés, Supermarchés, Bricolage, Jardineries | `10 km` |
| 3 | **Commerces & Boutiques (Retail)** | Opticiens, Pharmacies, Prêt-à-porter, Épiceries, Fleuristes | `3 km` |
| 4 | **CHR — Cafés, Hôtels, Restaurants & Métiers de bouche** | Restaurants, Boulangeries, Boucheries, Hôtels, Bars | `3 km` |
| 5 | **Automobile, Garages & Mobilité** | Concessions, Garages, Contrôle technique, Cycles | `8 km` |
| 6 | **Immobilier, BTP & Habitat** | Agences immobilières, Architectes, Artisans BTP, Cuisinistes | `5 km` |
| 7 | **Beauté, Bien-être & Soins** | Salons de coiffure, Instituts de beauté, Spas, Parfumeries | `3 km` |

### 2. Moteur de cible personnalisée libre (intelligent)

Besoin de prospecter une niche spécifique ? Saisissez n'importe quelle activité en langage naturel (ex. *"Vétérinaires et animaleries"*, *"Écoles de danse"*, *"Imprimeries"*). **Our0b0r0s** résout automatiquement :
- les **codes NAF pertinents** via son dictionnaire local enrichi et l'API officielle SIRENE ;
- les **tags OpenStreetMap** associés pour le géocodage et le filtrage fin.

### 3. Collecte multi-sources 100 % gratuite & scoring P1 / P2 / P3

- **Sources ouvertes gratuites** : croisement automatique entre l'**API SIRENE officielle** (`recherche-entreprises.api.gouv.fr`) et **OpenStreetMap Overpass API** (avec enrichissement **Google Places** optionnel si vous fournissez une clé).
- **Déduplication intelligente par bâtiment physique** (`buildingKey`) pour éviter les doublons entre sources.
- **Scoring automatique P1 / P2 / P3** pour prioriser immédiatement les établissements à plus fort potentiel sur la carte interactive Leaflet.
- **Isolation stricte des données** : chaque profil possède son propre répertoire `data/profiles/<profileId>/` — vos cibles ne se mélangent jamais.

### 4. Routage multimodal, optimisation TSP & outils terrain

- **3 modes de transport configurables en temps réel** :
  - **Marche** (`foot-walking`)
  - **Vélo** (`cycling-regular`)
  - **Voiture** (`driving-car`)
- **Vitesses personnalisables** directement depuis l'interface, avec recalcul instantané des durées et distances porte-à-porte.
- **Bouton dédié « Optimiser tournée »** :
  - Utilise le solveur TSP **VROOM OpenRouteService** (avec tracé rue par rue et dénivelé **D+ / D-**) ou le moteur local hors-ligne **Nearest Neighbor + 2-opt**.
  - Affiche immédiatement le **gain concret en kilomètres et en minutes** (ex. `-2,3 km et -8 min gagnés`).
  - Prise en charge complète des points ajoutés manuellement sur la carte.
- **Accompagnement terrain complet** :
  - **Export 1-clic vers Google Maps** adapté au mode choisi (`travelmode=walking`, `travelmode=bicycling` ou `travelmode=driving`).
  - **Fiche mémo terrain imprimable A4** pour emporter votre feuille de route.
  - **Débriefing post-tournée** pour historiser vos comptes-rendus, statuts et prochaines relances.

---

## Téléchargement & Installation rapide sans Git (Releases GitHub)

**Prérequis unique** : [Node.js LTS (>= 18)](https://nodejs.org/fr) installé sur votre machine.

### Sur Windows (Installation 1-clic)

1. Téléchargez **`Our0b0r0s-v1.0.0-windows-kit.zip`** depuis l'onglet **[Releases](../../releases)** et extrayez l'archive dans le dossier de votre choix.
2. Double-cliquez sur **`1-INSTALLER.bat`** :
   - installe automatiquement les dépendances Node.js ;
   - compile l'application en mode production ;
   - crée votre fichier de configuration `.env.local` (pré-rempli avec l'adresse par défaut `"Place de la République, 75003 Paris, France"`, coordonnées `48.8674, 2.3638`) ;
   - génère le lanceur **`Our0b0r0s.exe`** (et son raccourci sur le Bureau).
3. **Utilisation quotidienne** : double-cliquez sur **`Our0b0r0s`** sur votre Bureau ou sur **`2-LANCER.bat`** pour démarrer le serveur et ouvrir automatiquement **[http://localhost:3001](http://localhost:3001)**.
4. **Arrêt propre** : double-cliquez sur **`3-ARRETER.bat`** pour fermer le serveur en arrière-plan.

### Sur macOS / Linux

1. Téléchargez **`Our0b0r0s-v1.0.0-mac-linux-kit.zip`** depuis l'onglet **[Releases](../../releases)** et extrayez le dossier `Our0b0r0s`.
2. Ouvrez un terminal dans le dossier extrait et lancez l'installation :
   ```bash
   bash scripts/install.sh
   ```
3. Démarrez l'application (accessible sur `http://localhost:3001`) :
   ```bash
   bash scripts/start.sh
   ```
4. Arrêtez le serveur en arrière-plan :
   ```bash
   bash scripts/stop.sh
   ```

---

## Installation Développeur (via Git)

```bash
git clone https://github.com/<votre-utilisateur>/Our0b0r0s.git
cd Our0b0r0s
cp .env.example .env.local
npm install
npm run dev
```

Ouvrez ensuite **[http://localhost:3001](http://localhost:3001)** dans votre navigateur.

> Sous Windows PowerShell, remplacez `cp .env.example .env.local` par `Copy-Item .env.example .env.local`.

### Commandes npm disponibles

| Commande | Description |
|:---|:---|
| `npm run dev` | Démarre le serveur de développement sur `http://localhost:3001` |
| `npm run build` | Compile l'application Next.js pour la production |
| `npm run start` | Lance le serveur de production sur `http://localhost:3001` |
| `npm run seed` | Exécute un recensement de prospects en ligne de commande |
| `npm run launcher:exe` | Génère l'exécutable lanceur Windows (`Our0b0r0s.exe`) |
| `npm run stop` | Arrête proprement le serveur Our0b0r0s actif sur le port `3001` |
| `npm run package:release` | Génère les archives `.zip` de distribution et `SHA256SUMS.txt` |

---

## Obtenir une clé gratuite OpenRouteService (`ORS_API_KEY`)

**Our0b0r0s fonctionne immédiatement sans aucune clé API** grâce à son moteur de routage local (*Nearest Neighbor + 2-opt*). Toutefois, l'ajout d'une clé gratuite **OpenRouteService** active :
- le tracé réel **rue par rue** pour la Marche, le Vélo et la Voiture ;
- le calcul précis des temps de trajet et du **dénivelé positif/négatif (D+ / D-)** ;
- l'optimisation avancée **VROOM**.

### Étapes (moins d'une minute)

1. Rendez-vous sur **[https://openrouteservice.org/dev/#/signup](https://openrouteservice.org/dev/#/signup)** et créez un compte gratuit.
2. Depuis votre tableau de bord développeur, créez un nouveau token de type **Standard** (gratuit) et copiez la clé générée.
3. Ouvrez le fichier `.env.local` à la racine du dossier `Our0b0r0s` et collez votre clé :
   ```env
   HOME_ADDRESS="Place de la République, 75003 Paris, France"
   ORS_API_KEY="votre_cle_openrouteservice_ici"
   ```
4. **Redémarrez l'application** pour prendre la clé en compte (`3-ARRETER.bat` puis `2-LANCER.bat` sur Windows, `bash scripts/stop.sh && bash scripts/start.sh` sur macOS/Linux, ou `Ctrl+C` puis `npm run dev`).

---

## Confidentialité, Stockage local & Licence

- **100 % local et privé** : vos paramètres (`data/settings.json`), vos prospects et vos tournées (`data/profiles/<profileId>/`) restent enregistrés uniquement sur votre disque dur.
- **Exclu de Git** : les fichiers `.env.local` et le dossier `data/` sont ignorés par `.gitignore` afin qu'aucune donnée commerciale ou adresse personnelle ne soit jamais publiée par erreur.
- **Point de départ neutre** : par défaut, la carte démarre à `"Place de la République, 75003 Paris, France"` (`48.8674, 2.3638`), modifiable à tout moment depuis les réglages de l'application.
- **Licence** : distribué sous licence **MIT** — voir le fichier [LICENSE](LICENSE).
