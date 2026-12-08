FROM python:3.12-slim
WORKDIR /lab
COPY services/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY services services
COPY chaos chaos
COPY reliability reliability
COPY load-testing load-testing
COPY tests tests
USER 65534
CMD ["uvicorn","services.app:app","--host","0.0.0.0","--port","8000","--no-access-log"]
