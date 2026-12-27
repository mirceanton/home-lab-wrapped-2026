FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html styles.css app.js art.js cards.js motion.js personas.js summary.js /usr/share/nginx/html/
COPY assets/ /usr/share/nginx/html/assets/
COPY personas/ /usr/share/nginx/html/personas/
COPY demo/ /usr/share/nginx/html/demo/
