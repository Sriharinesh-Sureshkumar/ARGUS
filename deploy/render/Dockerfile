# ARGUS backend for Render's free web service (512 MB RAM, 0.1 CPU).
#
# Build context is the repo root:
#   docker build -f deploy/render/Dockerfile .
FROM python:3.11-slim

RUN useradd --create-home --uid 1000 argus
WORKDIR /app

RUN pip install --no-cache-dir uv

COPY deploy/render/requirements.txt ./requirements.txt
RUN uv venv .venv \
    && uv pip install --python .venv/bin/python --no-cache --compile-bytecode -r requirements.txt

# Only what the API imports and loads: no data, notebooks or tests.
COPY backend/main.py ./backend/main.py
COPY backend/api ./backend/api
COPY backend/core ./backend/core
COPY backend/db ./backend/db
COPY backend/trained_models ./backend/trained_models
COPY backend/trained_models_v2/runtime_export ./backend/trained_models_v2/runtime_export

# One thread per numeric library: extra threads cost memory and the
# instance has a fraction of one CPU anyway.
ENV PATH="/app/.venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1 \
    LOG_LEVEL=INFO \
    ARGUS_DB_PATH=/data/argus.db \
    NUMBA_CACHE_DIR=/data/numba \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    NUMBA_NUM_THREADS=1 \
    MALLOC_ARENA_MAX=2 \
    PORT=10000

RUN mkdir -p /data && chown -R argus:argus /data
USER argus

EXPOSE 10000

CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT} --app-dir backend"]
