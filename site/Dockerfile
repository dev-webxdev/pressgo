# Image de mise en ligne (Coolify) : PHP 8.4 + nginx, prête pour Laravel.
# Le site écoute sur le port 8080. Les données à garder sont dans /var/www/html/storage (volume Coolify).
FROM serversideup/php:8.4-fpm-nginx

WORKDIR /var/www/html

# 1) Dépendances PHP d'abord : cette étape reste en cache tant que composer.lock ne change pas
COPY --chown=www-data:www-data composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-scripts --no-autoloader

# 2) Le reste du site
COPY --chown=www-data:www-data . .
RUN composer dump-autoload --optimize --no-dev \
 && php artisan package:discover --ansi

# 3) nginx : en-têtes de sécurité et cache de l'ancien site statique (voir docker/nginx/)
COPY docker/nginx/security.conf docker/nginx/performance.conf /etc/nginx/server-opts.d/
COPY docker/nginx/pressgo-headers.conf /etc/nginx/pressgo-headers.conf
COPY docker/nginx/00-pressgo-cache.conf /etc/nginx/conf.d/00-pressgo-cache.conf

EXPOSE 8080
