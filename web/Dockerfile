FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html *.css *.js /usr/share/nginx/html/
COPY assets/ /usr/share/nginx/html/assets/
COPY cards/ /usr/share/nginx/html/cards/
COPY personas/ /usr/share/nginx/html/personas/
COPY demo/ /usr/share/nginx/html/demo/
