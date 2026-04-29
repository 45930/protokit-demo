# Multi-stage build for the zk-gated-demo Next app.
# - deps: install npm packages
# - builder: gen-vk (compiles circuit once, writes public/vk.json ~3KB) + next build
# - runner: minimal image — node + the standalone output + public/vk.json
#
# We deliberately do NOT ship precompiled prover keys (~500MB) — only verifying
# needs the vk, and the operator compiles in-browser on demand. See CLAUDE.md.
#
# node:20-slim rather than alpine because some o1js native bindings have
# historically had musl issues. slim is glibc-based and a known-good target.

FROM node:20-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:20-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* must be set at build time — Next inlines them into the client
# bundle. Railway sets this via service variables; passed in via --build-arg
# from railway's nixpacks/Dockerfile builder.
ARG NEXT_PUBLIC_ADMIN_PUBKEY
ENV NEXT_PUBLIC_ADMIN_PUBKEY=${NEXT_PUBLIC_ADMIN_PUBKEY}
# Compile circuit + build app. precompile runs first via the npm build script.
RUN npm run build

FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
# Next standalone output bundles a server.js + minimal node_modules subset.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
CMD ["node", "server.js"]
