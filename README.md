# Magic Geometry

A 3D geometric roguelite built with React, TypeScript, Tailwind CSS, and Three.js. Pilot a hollow 4D hypercube against Euclidean polyhedra across procedural manifolds and forge your Constellation of Merits.

## Play Online

- GitHub Pages: `https://ItsSoren.github.io/MG/`

## Local Development

```bash
npm install --legacy-peer-deps
npm run dev
```

## Build & Typecheck

```bash
npm run lint
npm run build
```

## GitHub Pages Deployment

The repository includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) using Vite relative asset paths (`base: './'`).

1. Push the `main` branch to `https://github.com/ItsSoren/MG`.
2. In GitHub **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
