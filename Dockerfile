# 1) Compila o frontend React
FROM node:22-alpine AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# 2) Backend Django + núcleo kinehue + ffmpeg
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    KINEHUE_DATA_DIR=/data
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY core/ core/
RUN pip install --no-cache-dir ./core
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
COPY --from=frontend /src/backend/webui backend/webui
WORKDIR /app/backend
EXPOSE 8000
# Um processo (a fila roda dentro dele); várias threads para atender a interface
CMD ["sh", "-c", "python manage.py migrate --noinput && python manage.py recover_jobs && gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 1 --threads 8 --timeout 900"]
