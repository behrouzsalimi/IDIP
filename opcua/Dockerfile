FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN pip install --no-cache-dir \
    https://github.com/oriolrius/opc-ua-demo-server/archive/b9880bd4e99432d524dc2f48b16f0a32be00db65.zip

RUN useradd --create-home --uid 10001 appuser

USER appuser

EXPOSE 4840

CMD ["python", "-m", "opcua_server"]
