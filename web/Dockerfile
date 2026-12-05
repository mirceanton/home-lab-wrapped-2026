FROM nginxinc/nginx-unprivileged:1.30.6-alpine-slim

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html styles.css app.js art.js cards.js motion.js summary.js /usr/share/nginx/html/
COPY assets/ /usr/share/nginx/html/assets/
COPY demo/ /usr/share/nginx/html/demo/
