FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
# Vite writes this into the JavaScript bundle, so changing it needs a rebuild.
# It is public: never pass a secret this way.
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build


FROM nginx:stable-alpine
# Security fixes often reach Alpine before a new nginx image is published.
RUN apk upgrade --no-cache

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1/"]
