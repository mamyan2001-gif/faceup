# FaceUP dashboard

This folder is the FaceUP web app. Install, Docker, and the Python tools are documented in the [project README](../README.md).

From the repository root:

```bash
./scripts/install-deps.sh
./scripts/run.sh
```

To start only this app, with Immich already running:

```bash
npm install
npm run dev
```

Open http://localhost:3000. Recognition uses the face model at http://127.0.0.1:3003.
