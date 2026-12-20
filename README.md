<p align="center"><img src="frontend/public/logo.svg" width="96" alt="KineHue logo"></p>

# KineHue

KineHue is a local, browser-based tool for **2D motion analysis with colored skin markers**. It:

- **detects colored markers** (HSV color segmentation) in one or more regions of each video frame;
- **redraws them as solid markers** of the color and size you choose, so they are easy to track in 2D kinematics software such as Kinovea or Tracker;
- **measures 2D angles** frame by frame: a joint angle from three markers (proximal, vertex, distal), the angle between two lines (A–B and C–D), or the tilt of a segment relative to the image horizontal or vertical, with a chart, summary statistics, CSV export and an optional video with the angle drawn; several angles of the same video can be shown together (one chart, one CSV, one video);
- exports a **per-frame CSV** with the sub-pixel centroid of every marker and a **JSON** file with all parameters, for reproducibility.

It works for any body segment filmed from the side with colored markers. **Videos never leave the researcher's computer**: KineHue runs on `localhost` and sends no data anywhere.

The interface is available in Portuguese, English and Spanish. Versão em português: [README.pt-BR.md](README.pt-BR.md).

## Installation

KineHue needs **Python 3.10 or newer** (3.12+ recommended; the pinned `requirements.txt` needs 3.12+). Node.js is **not** needed: the web interface is already built and included in the repository. **ffmpeg** is installed automatically with the package (through `imageio-ffmpeg`); if ffmpeg is already on your system, that one is used.

### Option 1: pip, straight from GitHub (recommended)

```bash
python3 -m venv kinehue-env
source kinehue-env/bin/activate          # Windows: kinehue-env\Scripts\activate
pip install "git+https://github.com/<user>/kinehue.git"
kinehue
```

### Option 2: clone the repository (exact tested versions)

```bash
git clone https://github.com/<user>/kinehue.git
cd kinehue
python3 -m venv .venv
source .venv/bin/activate                # Windows: .venv\Scripts\activate
pip install -r requirements.txt          # pinned versions used in the tests, plus KineHue itself
kinehue
```

With conda: `conda env create -f environment.yml`, then `conda activate kinehue` and `kinehue`.

### Option 3: Docker

```bash
git clone https://github.com/<user>/kinehue.git
cd kinehue
docker compose up --build
```

Then open **http://127.0.0.1:8765**. Data are kept in `~/KineHue-data` (another folder: `KINEHUE_DATA=/path docker compose up`).

### Running

`kinehue` starts the local server and opens **http://127.0.0.1:8765** in your browser. Stop it with `Ctrl+C`.

| Command | What it does |
|---|---|
| `kinehue --port 9000` | uses another port (if 8765 is busy, the next free port is used automatically) |
| `kinehue --data-dir D:\kinehue` | where videos, results and the database are stored (default `~/KineHue-data`, shared with the Docker version) |
| `kinehue --no-browser` | does not open the browser |
| `kinehue process video.mp4 --params areas.json` | processes a video from the command line, without the interface |
| `kinehue --version` | shows the version |

Optional system ffmpeg: macOS `brew install ffmpeg`, Windows `winget install Gyan.FFmpeg`, Ubuntu/Debian `sudo apt install ffmpeg`. Set `KINEHUE_FFMPEG=/path/to/ffmpeg` to force a specific binary.

## Workflow

1. **New project**: name the project and drop the video (MP4, MOV, M4V, AVI, MKV).
2. **Areas**: draw one rectangle around each region that contains markers (for example, forearm and wrist/hand). Only colors inside an area are considered.
3. **Marker color**: click a marker to calibrate the HSV range automatically, or adjust H, S, V and the minimum blob area with a live preview (result | mask) and a marker count. "One marker per area" keeps a single, stable marker when stray blobs appear.
4. **Output marker**: color, radius and style (filled dot or ring).
5. **Process**: the processed video (H.264, original resolution, frame rate and audio) opens in a result window with a player and zoom; save it with the file name you choose, together with the detection CSV and the parameters JSON.
6. **Angles**: pick a processed video and a measurement type. *3 points*: click the proximal, vertex and distal markers (or a fixed point) and choose the angle between segments (0 to 180°) or the signed deviation from alignment. *Between 2 lines*: four points, the angle between line A–B and line C–D (0 to 180°, or signed). *Segment*: two points, the signed tilt of A–B relative to the image horizontal or vertical. Signed angles are positive counterclockwise as seen on screen. Each angle gives min, max, range, mean ± SD, coverage, the angle × time chart, the CSV and, optionally, the video with the angle drawn. With two or more angles saved, *All angles together* shows them on one chart and exports one CSV (a column per angle) and one video.
7. **Examples**: open-license videos (a foot with four blue markers, from Zenodo, and a synthetic wrist) that open as projects with the areas already configured.

**2D measurement.** Angles are measured in the image plane. They are valid when the camera is still and perpendicular to the plane of motion; motion out of that plane looks smaller than it is.

## Method

For each frame and each area, KineHue:

1. crops the region of interest;
2. converts BGR to HSV;
3. applies `inRange` (when H min > H max the hue range wraps around, as for red);
4. applies a 5×5 median filter;
5. finds external contours and discards those with area ≤ the minimum area;
6. computes the centroid from image moments.

Detection always runs on the original frame, before anything is drawn, so overlapping areas do not interfere. For angles, each chosen marker is followed frame by frame by the nearest detected centroid; markers in the same area are assigned jointly, nearest pairs first, so they never swap.

## Outputs

| File | Content |
|---|---|
| `<name>.mp4` | processed video with the redrawn markers |
| `<name>_deteccao.csv` | `frame, tempo_s, area, n_marcadores, centroides_xy` (sub-pixel, `x,y;x,y`) |
| `<name>_params.json` | all areas and parameters; can be imported again in the editor |
| `<name>_angulo_<angle>.csv` | `frame, tempo_s, angulo_graus` and the coordinates of the points |
| `<name>_angulo_<angle>.mp4` | video with the angle drawn (optional) |
| `<name>_angulos_todos.csv` | `frame, tempo_s` and one column per saved angle |
| `<name>_angulos_todos.mp4` | video with all saved angles drawn and a legend with their values (optional) |

## Notes

- **4K videos and memory.** Processing runs in a separate process. If the system kills it for lack of memory, it is retried automatically in a low-memory mode. With Docker Desktop, give Docker 4 GB or more (Settings > Resources > Memory).
- **Forgot password.** The reset link (valid for 1 hour) is printed in the terminal where `kinehue` runs (Docker: `docker compose logs kinehue`). To send it by e-mail, set `KINEHUE_EMAIL_HOST`, `KINEHUE_EMAIL_USER` and `KINEHUE_EMAIL_PASSWORD` (and optionally `_PORT`, `_TLS`, `_FROM`).

## Repository layout

```
core/kinehue/   detection, video processing, angles, command line (Python package "kinehue")
backend/        Django + Django REST Framework: projects, jobs, angles, examples
backend/webui/  built web interface (generated by "npm run build" in frontend/, kept in the repository)
frontend/       React + TypeScript (Vite) source of the interface
pyproject.toml  pip package (core + backend + built interface); requirements.txt has the pinned versions
Dockerfile, docker-compose.yml, environment.yml
```

## Development and tests

```bash
pip install -e "core[test]" -r backend/requirements.txt
cd core && pytest                            # core: detection, video, calibration, angles
cd backend && python manage.py test videos   # API
cd frontend && npm ci && npm run dev         # interface with hot reload (proxy to Django on :8000)
cd frontend && npm run build                 # updates backend/webui (commit it)
```

The same tests run on every push (GitHub Actions, `.github/workflows/tests.yml`).

## Privacy

Everything runs locally. Videos, results and the database stay in the data folder (`~/KineHue-data` by default). Each user account sees only its own projects.

## Example data credits

`backend/examples/pe_marcadores_azuis.mp4`: Subject 3 from Rodriguez-Quiñonez JC, Trujillo-Hernández G, Flores-Fuentes W. *MLA and MJA Anthropometric angular measurements on the foot*. Zenodo, 2023. https://doi.org/10.5281/zenodo.10278796 (CC BY 4.0, unmodified). `demo_desenho.mp4` is a simple computer-generated animation, with no participants. `demo_sintetico.mp4` is a computer-generated scene (AI image), with no participants; the wrist angle follows a real trajectory (coordinates only).

## License

Released under the MIT License. See [LICENSE](LICENSE).
