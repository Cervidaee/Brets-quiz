# BRET'S QUIZ

Base de départ de l'application mobile de dégustation.

## Identité visuelle
- Titres : Bungee
- Texte : Inter
- Palette : blanc, noir, jaune, dégradé jaune-orange
- Aucun visuel de produit ni indice sur les saveurs.

## Lancer en local
Ouvrir `index.html` dans un navigateur. Pour le développement, il est préférable d'utiliser un petit serveur local.

## Supabase
1. Créer un dépôt GitHub nommé `brets-quiz`.
2. Dans le projet Supabase existant, exécuter `supabase.sql` dans le SQL Editor.
3. Copier `config.example.js` vers `config.js`.
4. Renseigner l'URL du projet et la clé `anon`/publishable publique.
5. Ne jamais utiliser la clé `service_role` dans le navigateur.

## État
Cette première livraison pose le socle graphique et la structure initiale des données.
La création/reprise de partie, les abonnements temps réel, les étapes de dégustation,
la correction automatique et le podium restent à développer.
