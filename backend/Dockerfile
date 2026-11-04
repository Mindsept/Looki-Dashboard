FROM python:3.13-slim AS runtime
WORKDIR /app
COPY requirements.txt ./
RUN --mount=type=secret,id=build_ca,target=/run/build-ca.pem \
    if [ -f /run/build-ca.pem ]; then export PIP_CERT=/run/build-ca.pem; fi; \
    pip install --no-cache-dir -r requirements.txt \
    && groupadd --gid 10001 looki && useradd --uid 10001 --gid looki --no-create-home looki
COPY app.py legacy_sqlite.py seed.json ./
COPY looki ./looki
COPY migrations ./migrations
COPY contracts ./contracts
USER looki
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 LOOKI_API_HOST=0.0.0.0 LOOKI_API_PORT=8001
EXPOSE 8001
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s --retries=10 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/api/health', timeout=2)"
CMD ["python", "app.py"]

FROM runtime AS tests
USER root
COPY requirements-test.txt ./
RUN --mount=type=secret,id=build_ca,target=/run/build-ca.pem \
    if [ -f /run/build-ca.pem ]; then export PIP_CERT=/run/build-ca.pem; fi; \
    pip install --no-cache-dir -r requirements-test.txt
COPY tests ./tests
COPY schema.sql ./
USER looki
CMD ["python", "-m", "pytest", "tests", "-q", "-p", "no:cacheprovider"]

FROM runtime AS production
