# Conquête du monde — version en ligne

Jeu de conquête de territoire en temps réel, solo ou multijoueur avec un code de partie.
Ce dossier contient le jeu (`public/`) et un petit serveur Node.js (`server.js`) qui :

- envoie les pages du jeu aux navigateurs ;
- relie les joueurs d'une même partie (une salle par code, en WebSocket sur `/ws`).

## Mettre le jeu en ligne gratuitement (GitHub + Render)

1. **GitHub** : crée un compte sur https://github.com, puis un nouveau dépôt (par exemple `conquete-du-monde`).
   Dans le dépôt : « Add file » → « Upload files », glisse **tout le contenu de ce dossier**
   (`public/`, `server.js`, `package.json`, `render.yaml`, `README.md`, `.gitignore`), puis « Commit changes ».
2. **Render** : crée un compte sur https://render.com (connexion avec GitHub).
   « New » → « Web Service » → choisis ton dépôt. Réglages :
   - Runtime : **Node**
   - Build Command : `npm install`
   - Start Command : `npm start`
   - Instance Type : **Free**
   Clique sur « Deploy ». Au bout de quelques minutes, Render te donne une adresse du type
   `https://conquete-du-monde.onrender.com` : c'est le lien à donner à tout le monde.
3. **Jouer à plusieurs** : un joueur va dans Multijoueur → « Créer une partie » et obtient un code de 6 caractères ;
   les autres vont dans « Rejoindre une partie », tapent le code, choisissent leur ville, et l'hôte lance.
   Les autres villes sont jouées par des bots. Jusqu'à 16 joueurs par partie.

À savoir sur l'offre gratuite de Render : le serveur s'endort après 15 minutes sans visiteur.
La première personne qui ouvre le lien attend alors environ une minute qu'il se réveille.
Une partie en cours le garde éveillé.

## Tester sur ton ordinateur

Il faut Node.js 18 ou plus récent.

```
npm install
npm start
```

Puis ouvre http://localhost:3000 dans deux onglets pour tester une partie à deux.

## Sur ton propre serveur Linux

```
npm install --omit=dev
PORT=3000 node server.js
```

Derrière Apache, active `proxy`, `proxy_http` et `proxy_wstunnel`, puis :

```
ProxyPass        /ws  ws://127.0.0.1:3000/ws
ProxyPassReverse /ws  ws://127.0.0.1:3000/ws
ProxyPass        /    http://127.0.0.1:3000/
ProxyPassReverse /    http://127.0.0.1:3000/
```

## Fonctionnement du multijoueur

Le joueur qui crée la partie (l'hôte) fait tourner la simulation dans son navigateur et envoie
l'état de la carte aux autres plusieurs fois par seconde ; les autres envoient leurs actions
(attaques, constructions, améliorations). Si l'hôte ferme la page, la partie s'arrête ;
si un autre joueur part, un bot reprend son pays.

## Sécurité

Le serveur (`server.js`) est protégé contre les attaques courantes :

- **Fichiers** : il ne sert que le dossier `public/`, avec une liste blanche d'extensions. Les chemins du type `../` sont bloqués, ainsi que les fichiers cachés, `server.js` et `package.json`. Seules les méthodes GET et HEAD sont acceptées.
- **En-têtes HTTP** :
  - CSP stricte : aucun script externe ni script inline, pas d'iframe ;
  - `X-Frame-Options: DENY`, `nosniff` et `Referrer-Policy: no-referrer` ;
  - `Permissions-Policy` (caméra, micro et position désactivés) ;
  - HSTS en HTTPS.
- **WebSocket** :
  - origine vérifiée : seul le site du jeu peut se connecter (ajoute d'autres domaines avec la variable `ALLOWED_ORIGINS`) ;
  - messages de 16 Ko maximum et débit limité ;
  - 8 connexions maximum par adresse IP ;
  - 12 essais de code par minute, ce qui empêche de deviner les codes de partie ;
  - connexions mortes coupées automatiquement.
- **Parties** :
  - seul le créateur d'une partie (l'hôte) peut diffuser l'état du jeu, donc un joueur ne peut pas envoyer un faux état aux autres ;
  - un code déjà utilisé ne peut pas être recréé ;
  - un code inexistant est refusé ;
  - 16 joueurs maximum par partie, et la partie se ferme quand l'hôte part.
- **Données des joueurs** : clés filtrées (pas de `__proto__`), taille limitée. Les pseudos sont nettoyés.
- **Jeu** :
  - toutes les actions des invités sont revérifiées par l'hôte (argent, portée, propriétaire du bâtiment…), donc pas de triche en modifiant la page ;
  - les messages reçus sont validés avant d'être utilisés ;
  - les codes de partie sont générés avec `crypto.getRandomValues`.
- **Dépendances** : une seule (`ws`), version verrouillée dans `package-lock.json`, avec 0 vulnérabilité connue (`npm audit`).

Pense à relancer `npm audit` de temps en temps et à mettre `ws` à jour si une faille est annoncée.
