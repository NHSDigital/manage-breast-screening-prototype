# Dockerfile
#
# Production image for the prototype, for example to run on Azure Container
# Apps. Build with: docker build -t rubie-prototype .

FROM node:24-slim AS dependencies

WORKDIR /app

# Skip the prepare script: there is no git repository in the image
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-slim

ENV NODE_ENV=production
ENV PORT=3000

# The app only stops on SIGINT, but container platforms send SIGTERM, which a
# process running as PID 1 ignores unless it handles it. tini passes it on
RUN apt-get update \
  && apt-get install --no-install-recommends -y tini \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node . .

# The seed data is gitignored, so generate it for the first boot. It is dated
# to the day of the build, so a container started on a later day regenerates
# it. The kit builds public/ when it starts, so the app user must write there
RUN mkdir -p public app/data/generated \
  && chown node:node public app/data/generated
USER node
RUN npm run generate

EXPOSE 3000

ENTRYPOINT ["tini", "--", "node", "."]
