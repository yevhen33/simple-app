# syntax=docker/dockerfile:1

# ---- build: compile the client into dist/ ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts: the "prepare" script installs git hooks, which a build needs no more than prod does
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# ---- runtime: only production dependencies, the server and the built client ----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=5000
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY server ./server
COPY --from=build /app/dist ./dist
# Uploads are written at runtime; mount a volume here to keep them across containers.
# Run a single container: some state is kept in memory (see Deploy in README.md)
RUN mkdir -p uploads && chown node:node uploads
USER node
EXPOSE 5000
VOLUME ["/app/uploads"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Node runs the TypeScript sources directly (type stripping); node, not npm, so SIGTERM reaches the app
CMD ["node", "server/index.ts"]
