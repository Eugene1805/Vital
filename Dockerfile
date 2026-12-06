FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV VITE_VITAL_INTEGRATED=true
RUN npm run build

FROM caddy:2.10.2-alpine
# Vital listens on 8080 and runs with all Linux capabilities dropped.
RUN setcap -r /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist /srv
USER 10001:10001
EXPOSE 8080
