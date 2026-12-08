FROM node:24.23.0-bookworm-slim AS dependencies
WORKDIR /lab/backstage
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ git ca-certificates libsqlite3-dev && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare yarn@4.13.0 --activate
COPY package.json .yarnrc.yml yarn.lock* ./
COPY packages/app/package.json packages/app/package.json
COPY packages/backend/package.json packages/backend/package.json
RUN yarn install --immutable
FROM dependencies AS portal
COPY . .
ENV NODE_OPTIONS="--max-old-space-size=4096"
RUN yarn workspace app build
USER node
CMD ["node","--import","tsx","packages/backend/src/index.ts","--config","app-config.yaml","--config","rules.yaml"]

