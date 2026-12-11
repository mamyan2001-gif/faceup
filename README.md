# FaceUP

Local face organizer for a photo library. The app you open in the browser is FaceUP, in `dashboard/`. Immich supplies the face model. Two Python tools sit next to it for filing photos on disk and for the older Drive upload path.

## Run FaceUP

You need Docker with Compose v2, Node.js 20 or newer, and Python 3.9 or newer. `organize.py` needs Python 3.10 or newer. The machine-learning image is large, and the first start downloads face models.

```bash
cp .env.example .env
# Edit DB_PASSWORD and REDIS_PASSWORD. Letters and digits only.

docker compose up -d

cd dashboard
npm install
npm run dev
```

Open http://localhost:3000.

FaceUP starts with 104 official portraits of the 9th National Assembly in `dashboard/public/members`. Import Photos replaces that grid with JPEGs you choose. Re-run ML sends those photos to the model at http://127.0.0.1:3003/predict. A face farther than cosine distance 0.5 from every member stays Unknown. Click a name, or Unknown, to assign the right member. Assignments, member edits, and per-member Drive links are saved under `dashboard/data/` and survive a restart.

`docker compose` publishes Immich at http://localhost:2283 and the face model only on `127.0.0.1:3003`. Postgres and Redis are not published.

## File photos on disk

`everyday.py` is separate from the dashboard. Put known people in `people/<Name>/` and new pictures in `inbox/`, then:

```bash
python3 everyday.py
```

Leave that window open and click Organize on the page it serves at http://127.0.0.1:8734. Matches are copied into `people/<Name>/`. An unknown face stays in the inbox so you can type a name.

## Upload with organize.py

`organize.py` is the older path. It imports `./photos` into Immich, waits for clustering, asks for names in the terminal, and uploads each person to one Google Drive parent folder.

1. Create an admin account at http://localhost:2283 and an API key with full permissions.
2. Put that key in `.env` as `IMMICH_API_KEY`.
3. Put the Drive folder id in `DRIVE_PARENT_ID`.
4. Save a Google OAuth Desktop client as `credentials.json` in this directory.
5. `python3 -m pip install -r requirements.txt` then `python3 organize.py`.

The first run writes `token.json`. Do not commit `.env`, `credentials.json`, or `token.json`.

## What is not finished

The Upload to Drive button in FaceUP does not send files to Google. It checks that each recognized member has a Drive link, then marks the checked photos uploaded in the browser. Real Drive upload is still `organize.py`, and that script uses one parent folder rather than the per-member links in FaceUP settings.

FaceUP loads its own sample library. The Immich URL and API key in Settings are for the unused live-library path. The match distance stays 0.5 in `dashboard/src/lib/face-engine.ts`. The threshold slider does not change it.

There is no license file yet.

## Kept on this machine

These paths are gitignored. They stay on disk and are not part of the repository:

| Path | Why it stays local |
| --- | --- |
| `.env` | Database and Redis passwords |
| `accuracy-test/api-key` | Immich API key |
| `credentials.json`, `token.json` | Google OAuth |
| `postgres/`, `library/` | Immich database and media |
| `photos/` | Pictures to import. A `.gitkeep` is tracked |
| `inbox/`, `people/` | Everyday organizer input and output |
| `dashboard/data/` | Drive links, member edits, face assignments, custom portraits |
| `accuracy-test/parliament/`, `session-photos/`, `web-photos/` | Local test photos, including large originals |

The accuracy scripts in `accuracy-test/` are tracked. Their photo folders are not.
