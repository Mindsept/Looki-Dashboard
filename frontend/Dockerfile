FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=secret,id=build_ca,target=/run/build-ca.pem \
    if [ -f /run/build-ca.pem ]; then export NODE_EXTRA_CA_CERTS=/run/build-ca.pem; fi; npm ci

COPY . .
RUN npm run build

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY --chmod=755 docker-entrypoint.d/40-looki-config.sh /docker-entrypoint.d/40-looki-config.sh

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
