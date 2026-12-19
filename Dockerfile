FROM node:22-slim AS base
WORKDIR /app
RUN npm install -g pnpm@11.17.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/core/package.json packages/core/

FROM base AS compilado
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 DETRAS_DE_PROXY=true
# OCR en español para especificaciones técnicas escaneadas (sin capa de texto).
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-spa && rm -rf /var/lib/apt/lists/*
RUN pnpm install --prod --frozen-lockfile --filter "@aswo/api..." && pnpm store prune
COPY apps/api/migraciones apps/api/migraciones
COPY apps/api/certificados apps/api/certificados
COPY --from=compilado /app/packages/contracts/dist packages/contracts/dist
COPY --from=compilado /app/packages/core/dist packages/core/dist
COPY --from=compilado /app/apps/api/dist apps/api/dist
COPY --from=compilado /app/apps/web/dist apps/web/dist
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/salud').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "apps/api/dist/main.js"]
