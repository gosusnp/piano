# Stage 1: prepare the assets. Runs on the build host (no emulation needed for the target arch).
# - COPY keeps the source modes, so a restrictive local umask would otherwise leave files unreadable by nginx.
# - the service worker gets this release's version and the list of files to precache (see scripts/stamp-sw.sh).
FROM --platform=$BUILDPLATFORM alpine:3 AS assets
ARG APP_VERSION=dev
COPY assets /assets
COPY scripts/stamp-sw.sh /stamp-sw.sh
RUN chmod -R a+rX /assets && sh /stamp-sw.sh /assets "$APP_VERSION"

# Stage 2: runtime image
FROM nginx:alpine

# Static app (no build step): HTML, JS, CSS, icons, bundled libraries and piano samples
COPY --from=assets /assets /usr/share/nginx/html

# nginx config (security headers, caching)
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
