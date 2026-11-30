# Image finale ~ 20 Mo, ~ 3 à 10 Mo de RAM au repos. Rien à compiler.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Toutes les pages, scripts, styles et icônes du site (rien d'autre : pas de README ni de Dockerfile).
COPY *.html *.js *.css *.svg *.ico manifest.webmanifest /usr/share/nginx/html/
# Bibliothèques PDF (pdf-lib, pdf.js) et leurs licences : chargées seulement pour « Mon PDF est trop lourd ».
COPY vendor/ /usr/share/nginx/html/vendor/
EXPOSE 80
