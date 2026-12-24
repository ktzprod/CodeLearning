# The whole site in one image: the built website, the lessons and the server.
FROM node:26.15-slim AS web
WORKDIR /site
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY scripts/copy-pyodide.mjs scripts/
COPY runtime runtime
COPY web web
RUN npm run build

FROM python:3.14-slim
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /usr/local/bin/uv
WORKDIR /site/server
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never PATH="/site/server/.venv/bin:$PATH"
COPY server/pyproject.toml server/uv.lock ./
RUN uv sync --frozen --no-dev
COPY server/app app
COPY content /site/content
COPY --from=web /site/web/dist /site/web/dist

# The site needs no rights on the machine, only its data folder.
RUN useradd --system --uid 10001 site && mkdir /data && chown site /data
USER site
VOLUME /data
ENV CODELEARNING_DB=/data/codelearning.db CODELEARNING_BACKUPS=/data/backups
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["python", "-c", "import urllib.request as r; r.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"]
# Only the web server in front (Caddy) can reach this port, so its word about addresses is trusted.
# Visits are not logged, as the privacy page promises.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--forwarded-allow-ips", "*"]
