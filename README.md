# NHS Run breast screening in England (Rubie) service (prototype)

A prototype for managing breast screening, built using the [NHS.UK prototype kit](https://prototype-kit.service-manual.nhs.uk).

Designed and built by NHS England as part of the Digital transformation of screening programme.

## About this prototype

This prototype explores potential designs for a service to manage breast screening. It focuses on two key areas of the screening journey:

1. Inital screening (mammography)
2. Image reading (reviewewing mammograms)

The prototype generates realistic fake data to simulate different scenarios.

You can [read our design histories](https://design-history.prevention-services.nhs.uk/manage-breast-screening/) to understand more about how we designed this service.

## Installation

1. Follow the [NHS.UK prototype kit installation guide](https://prototype-kit.service-manual.nhs.uk/install/simple)
2. Clone this repository
3. Run `npm install`
4. Run `npm run watch`

The prototype will generate example data on first run, and from then on once per day.

If a copy of the prototype is left running after you quit, `npm run kill` stops it (macOS and Linux).

## Features

- View all clinics or today's clinics
- View clinic details and participant lists
- Track participant status through their screening journey
- View participant details within clinic context

## Development notes

- Example data is auto-generated in `app/data/generated`
- You can regenerate data by visiting `/settings`
- You can also run the generator directly with `node app/lib/generate-seed-data.js`
- Uses NHS design system components and patterns
- Use `tree app` to generate a tree diagram of the project
- Documentation for the codebase, including how pages, forms, routes and data work, is in [docs/](docs/README.md). Instructions for coding assistants are in [.github/copilot-instructions.md](.github/copilot-instructions.md)

## Running as a container

The `Dockerfile` builds a production image that serves the prototype on port 3000 (set `PORT` to change it). To try it locally:

```
docker build -t rubie-prototype .
docker run --rm -p 3000:3000 -e PROTOTYPE_PASSWORD=choose-a-password rubie-prototype
```

### Publishing to GitHub Container Registry

The `Publish Docker image` workflow builds the image and pushes it to `ghcr.io/nhsdigital/manage-breast-screening-prototype` on every push to `main`, and when run manually from the Actions tab. Each image is tagged with the full commit SHA. Images built from `main` are also tagged `latest`. The run summary lists the exact image reference and its digest, and every tag is listed on the repository's Packages page.

### Deploying to Azure Container Apps

When creating the container app:

- **Image**: `ghcr.io/nhsdigital/manage-breast-screening-prototype:<full commit SHA>`. Reference the SHA tag (or the `@sha256:` digest) rather than `latest`, so each deployment is a known commit.
- **Registry**: the GHCR package must be public. If it stays private, add `ghcr.io` as a registry in the container app, with a GitHub username and a personal access token that has `read:packages`.
- **Ingress**: enabled, target port `3000`, HTTP.
- **Environment variables**: `PROTOTYPE_PASSWORD` is required: in production, with no password set, every page returns 401. Store it as a secret. Optional: `SHARED_DATA_MODE` (`off`, `on` or `room`) and `REAL_IMAGES_ACCESS_CODE`. `NODE_ENV=production` and `PORT=3000` are already set in the image. Never put real mammogram images in the image.
- **Replicas**: set the minimum and maximum to 1. Sessions and shared data are held in memory, so each replica has its own, and a restart, redeploy or scale to zero loses them.
- **Health probes**: the password covers every page, so an HTTP probe on `/` gets a 401. Use a TCP probe, or none. The first start is slow because the app builds its Sass and JavaScript.

## Security

As with all prototypes made with the NHS.UK prototype kit, this is for research and testing only. Do not use with real participant data.
