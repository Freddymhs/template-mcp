# pnpm sale de "packageManager" en package.json (corepack): versión fija, no @latest.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# Solo dependencias de producción en la imagen final. --ignore-scripts: el
# "prepare" corre husky (devDependency, no existe acá) y el runtime no necesita
# scripts de instalación.
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:22-alpine AS production
ENV NODE_ENV=production
ENV MCP_TRANSPORT=http
# Dentro del contenedor hay que escuchar en todas las interfaces para que el
# puerto publicado funcione; Host/Origin siguen validados por MCP_ALLOWED_HOSTS.
ENV MCP_HOST=0.0.0.0
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./

# La imagen node trae el usuario sin privilegios "node".
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
