FROM python:3.11-slim-trixie
ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision=$SOURCE_REVISION
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends espeak-ng libatomic1 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/ai
COPY requirements.txt .
RUN pip install --no-cache-dir --require-hashes -r requirements.txt && pip uninstall -y setuptools wheel pip
COPY service.py .
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER 65534:65534
RUN python -c "from vosk import KaldiRecognizer, Model"
EXPOSE 8000
HEALTHCHECK --interval=20s --timeout=4s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health',timeout=2)"
CMD ["uvicorn", "service:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
