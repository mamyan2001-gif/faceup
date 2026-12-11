# FaceUP

FaceUP is a local app for sorting photos by person. It recognizes faces on your computer, lets you correct any match, and uploads each photo to that person’s Google Drive folder.

Photos, names, and Google sign-in stay on this machine. Nothing is sent to a FaceUP server.

![FaceUP dashboard](docs/dashboard.png)

## Features

- Import JPEG photos and browse them in a paged grid
- Recognize faces with the Immich model running on this computer
- Start from 104 official portraits of Armenia’s 9th National Assembly
- Filter by faces, unknown faces, photos with no faces, or group photos
- Assign an unknown face, or change a match that is wrong
- Add, edit, and remove people. A member’s portrait is the face used for the next recognition run
- Upload the photos you check into each member’s own Drive folder
- Keep people, face assignments, and folder links after a restart

## Requirements

- Docker with Compose v2
- Node.js 20 or newer
- Python 3.9 or newer. The older `organize.py` script needs Python 3.10 or newer

The first start downloads the Immich machine-learning image. That download is large.

## Quick start

macOS or Linux:

```bash
./scripts/install-deps.sh
./scripts/run.sh
```

Windows, from PowerShell:

```powershell
.\scripts\install-deps.ps1
.\scripts\run.ps1
```

`install-deps` checks Docker, Node.js, and Python, creates `.env` when it is missing, installs the dashboard, and creates a Python environment for `organize.py`. `run` starts Immich and FaceUP. Leave the terminal open while the dashboard is running.

If FaceUP is already open, `run` reports that and does not start a second copy.

## Open the apps

| App | Address |
| --- | --- |
| FaceUP | http://localhost:3000 |
| Immich | http://localhost:2283 |

Immich is the local photo server and face model. FaceUP is the app you use. Postgres and Redis stay inside Docker and are not published on your network. The face model answers only at http://127.0.0.1:3003.

## Work with photos

1. Open FaceUP. The sample portraits are already loaded.
2. Click **Import Photos** and choose JPEG files when you want to replace that grid. People you have already saved stay in the list.
3. Click **Re-run ML**. A face that is not close enough to a member is marked Unknown.
4. Open a photo and click a name, or Unknown, to choose the right member. The choice is saved.
5. On People, add a member with a JPEG portrait when someone new should be recognized. Run recognition again so that portrait is used.

Check the photos you want to include. **Check all** and **Uncheck all** follow the current filter and search. Settings includes the same steps under **Instructions**.

## Send photos to Google Drive

Upload stays unavailable until three things are true: Google Drive is connected, at least one photo is checked, and recognition has finished. After a successful upload, run recognition again before the next one.

1. In [Google Cloud](https://console.cloud.google.com/), enable the Google Drive API.
2. Set up the OAuth consent screen. While the app is in testing, add the Google account you will sign in with.
3. Create an OAuth client of type **Web application**.
4. Add this redirect URI:

   `http://localhost:3000/api/drive/callback`

5. In FaceUP, open **Settings → Drive**, paste the client ID and secret, and click **Save client**.
6. Click **Connect Google Drive** and sign in with the account that owns the folders.
7. Under **Member folders**, paste each member’s Drive folder link. A folder URL or a folder id both work.
8. On Photos, check the files to send and click **Upload to Drive**.

Each photo goes to the folder of the first recognized member in it. A photo with no recognized face is skipped. A file that is already in the folder is left there. In **Settings → General**, Fast sends the next file immediately, Steady waits 0.1 seconds, and Safe waits 0.5 seconds.

The Google client and sign-in are stored in `dashboard/data/google-drive.json`. That file is not part of the git repository.

## Immich account

Create the admin account at http://localhost:2283 the first time you open Immich. Reload FaceUP afterward. FaceUP creates an API key for that account, fills **Settings → General**, and saves it in `.env` as `IMMICH_API_KEY`.

## Sort a folder on disk

`everyday.py` is separate from the dashboard. Put known people in `people/<Name>/` and new pictures in `inbox/`, then run:

```bash
python3 everyday.py
```

Leave that window open and click **Organize** at http://127.0.0.1:8734. Matches are copied into `people/<Name>/`. An unknown face stays in the inbox so you can type a name.

## Older upload script

`organize.py` imports `./photos` into Immich, asks for names in the terminal, and uploads each person to one Google Drive parent folder.

1. Create an Immich admin account, then open FaceUP so `.env` receives `IMMICH_API_KEY`.
2. Set `DRIVE_PARENT_ID` in `.env` to that parent folder’s id.
3. Save a Google OAuth desktop client as `credentials.json` in this directory.
4. Run `python3 organize.py`.

The first run writes `token.json`. Do not commit `.env`, `credentials.json`, or `token.json`.

## What stays on this computer

These paths are gitignored. They remain on disk and are not part of the repository.

| Path | Contents |
| --- | --- |
| `.env` | Database passwords and the Immich API key |
| `dashboard/data/` | Drive links, Google sign-in, member edits, face assignments, custom portraits |
| `credentials.json`, `token.json` | Google sign-in for `organize.py` |
| `postgres/`, `library/` | Immich database and media |
| `photos/` | Pictures for `organize.py` |
| `inbox/`, `people/` | Input and output for `everyday.py` |
| `accuracy-test/parliament/`, `session-photos/`, `web-photos/` | Local test photos |

The accuracy scripts in `accuracy-test/` are tracked. Their photo folders are not.

## Limits

- The photo grid is FaceUP’s own library. The Immich address and API key in Settings do not switch that grid to the photos stored in Immich.
- A face is Unknown when it is not close enough to a saved member. The threshold slider does not change that rule yet.
- This repository does not include a license yet.

## Layout

| Path | What it is |
| --- | --- |
| `dashboard/` | The FaceUP web app |
| `scripts/` | Install and run scripts for macOS, Linux, and Windows |
| `docker-compose.yml` | Immich, the face model, Postgres, and Redis |
| `everyday.py` | Sorts an inbox into named folders |
| `organize.py` | Older import and single-folder Drive upload |
