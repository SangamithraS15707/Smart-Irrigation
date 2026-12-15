FROM python:3.12-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

COPY requirements-runtime.txt requirements-runtime.txt
RUN pip install --no-cache-dir -r requirements-runtime.txt
COPY . .
RUN if [ ! -f models/irrigation_need_model.joblib ]; then python train_irrigation_model.py; fi

EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
