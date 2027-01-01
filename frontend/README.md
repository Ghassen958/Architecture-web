# Mosaic Workspace

## Données de démonstration Vagrant

Le script `node scripts/seed-demo.mjs` crée un compte fictif, trois projets et neuf tâches via la Gateway. Les identifiants du compte et les identifiants des projets sont conservés dans `.demo-seed.local.json`, exclu de Git. Ce fichier contient un mot de passe de démonstration et doit rester local.

Pour utiliser les données, connectez-vous avec le compte indiqué dans ce fichier. Dans **Projets**, utilisez **Ouvrir par ID** pour ajouter les projets au navigateur. Le fichier contient leurs identifiants.

Le script cible `http://192.168.33.10:9090` par défaut. La variable `MOSAIC_GATEWAY` permet de choisir une autre Gateway. Une relance réutilise les identifiants déjà enregistrés. Après une interruption pendant une création, vérifiez les données avant de relancer pour éviter les doublons.

Les tags ne sont pas créés par ce script, car la Gateway ne fournit pas de route HTTP correspondante.

Frontend Angular de Microservice Demo, en français. Le code backend et les fichiers Docker restent inchangés.

## Démarrage

Prérequis : Node.js compatible avec la version Angular indiquée dans package.json et npm.

```sh
npm install
npm start
```

Ouvrir l’adresse affichée par Angular. Pour la VM dédiée à Mosaic, lancer `vagrant up` dans le dossier `mosaic-vagrant-2404` situé à la racine de la copie de travail. Le serveur de développement relaie `/gateway` vers `http://127.0.0.1:19091` via proxy.conf.json. Le premier provisionnement peut prendre longtemps. Si les services sont déjà construits, démarrer la VM puis exécuter `vagrant ssh -c "cd /opt/mosaic && sudo docker compose up -d --no-build"` depuis ce même dossier. Le proxy fonctionne uniquement avec le serveur de développement.

Créer un compte depuis la page d’inscription pour utiliser la base de cette VM. Les comptes de l’ancienne VM ne sont pas présents dans la nouvelle base.

```sh
npm run build
npm test -- --watch=false
```

La sortie de production se trouve dans `dist/frontend/browser`. En production, configurer `src/environments/environment.ts` avant compilation et faire servir le chemin choisi par le reverse proxy vers la Gateway. Une URL absolue est également possible si le serveur autorise les requêtes depuis l’origine du frontend. Configurer le serveur statique pour renvoyer index.html sur les routes Angular.

## Contrats observés

| Méthode | Route | Utilisation |
|---|---|---|
| POST | /v1/user/register | name, email, password |
| POST | /v1/user/login | email, password |
| POST | /v1/project/create | name |
| POST | /v1/project/{projectId}/update | Modifier le nom du projet |
| POST | /v1/project/{projectId}/delete | Supprimer un projet sans tâches |
| GET | /v1/project/get/{projectId} | Détails et tags |
| POST | /v1/project/{projectId}/tag/create | Création d’un tag avec `name` |
| POST | /v1/project/{projectId}/tag/{tagId}/update | Modifier le nom du tag |
| POST | /v1/project/{projectId}/tag/{tagId}/delete | Supprimer un tag inutilisé |
| POST | /v1/task/create | name, projectId, assignedUserId, tagId |
| GET | /v1/project/{projectId}/task/list | Tâches du projet |
| POST | /v1/task/update | Mise à jour du statut avec `taskId` et `status` |
| POST | /v1/task/{taskId}/delete | Supprimer une tâche |

Les réponses de connexion contiennent id, name, email et token. Les requêtes vers la Gateway utilisent Authorization Bearer. Les identifiants de projets sont mémorisés localement par compte après création ou ouverture. La session est conservée dans sessionStorage.

## Limites du backend fourni

- Pas de liste globale des projets ou des utilisateurs. Ouvrir un projet existant par son identifiant. Les membres sont déduits des identifiants d’affectation chargés et du compte connecté.
- Un projet doit être sans tâches avant sa suppression. Un tag utilisé par une tâche ne peut pas être supprimé.
- La mise à jour des tâches prend en charge le statut. Le déplacement des cartes du Kanban est enregistré dans PostgreSQL.
- Le nom d’un tag est unique dans la base du Project Service.
- Aucun endpoint HTTP de modification du profil.
- Les statuts disponibles sont `todo`, `in_progress` et `done`. Les tâches existantes sont initialisées à `todo` par migration. Les graphiques utilisent les nombres de tâches chargées par projet.
- Les compteurs portent sur les projets connus de ce navigateur. Les projets récents correspondent à l’ordre d’ouverture local, sans date serveur.

## Organisation

`src/app/core` contient les modèles, appels HTTP, session, garde et état des projets connus. `layout` contient la navigation, `shared` la boîte de dialogue réutilisable, et `features` les pages chargées à la demande. Les erreurs HTTP et les états vides sont affichés dans l’interface.

## Vérification

Le déploiement Kanban depuis `mosaic-vagrant-2404` utilise `deploy-kanban.sh`. Il sauvegarde PostgreSQL dans `/home/vagrant` avant de reconstruire Task Service et la Gateway.

Pour déployer les opérations de gestion, exécuter `deploy-management.sh` dans la VM Mosaic depuis le dossier Vagrant dédié. Le script sauvegarde MySQL et PostgreSQL avant le redéploiement.

Après un provisionnement Vagrant qui reconstruit les images d’origine, redéployer la Gateway avec la prise en charge des tags depuis `mosaic-vagrant-2404` avec `vagrant ssh -c "tr -d '\\r' < /vagrant/deploy-tags.sh > /tmp/mosaic-deploy-tags.sh && sudo bash /tmp/mosaic-deploy-tags.sh"`.

La compilation Angular et les tests unitaires peuvent être exécutés sans backend. La vérification des opérations réelles de connexion et de création nécessite une Gateway et ses services démarrés.


