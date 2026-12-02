
# ---------------- Dependencies ----------------
FROM node:20-alpine AS deps

WORKDIR /app

RUN apk add --no-cache libc6-compat python3 make g++

COPY package.json package-lock.json ./

RUN npm ci


# ---------------- Builder ----------------
FROM deps AS builder

WORKDIR /app

COPY . .

# Prisma Client generation during build
ENV DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy"

RUN npx prisma generate

RUN npm run build


# ---------------- Production ----------------
FROM node:20-alpine AS production

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

RUN apk add --no-cache libc6-compat netcat-openbsd bash

# Keep Prisma CLI available for migrations.
# This copies builder dependencies, including devDependencies.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 5000

ENTRYPOINT ["docker-entrypoint.sh"]

CMD ["node", "dist/server.js"]
