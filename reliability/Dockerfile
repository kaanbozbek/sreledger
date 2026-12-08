# Read-only evidence collector. Build context: repository root.
FROM python:3.12-slim
WORKDIR /app
COPY reliability/requirements.txt reliability/requirements.txt
RUN pip install --no-cache-dir -r reliability/requirements.txt
COPY reliability reliability
COPY tests/test_platform.py tests/test_platform.py
ENV PYTHONUNBUFFERED=1
USER 65534
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD ["python","-c","import urllib.request; urllib.request.urlopen('http://localhost:8000/health', timeout=2)"]
CMD ["uvicorn","reliability.service:app","--host","0.0.0.0","--port","8000","--no-access-log"]
