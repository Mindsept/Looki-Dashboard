"""Entrypoint: python app.py (migrations run before readiness)."""
import os
import uvicorn
from looki.api import app

if __name__ == '__main__':
    uvicorn.run(app, host=os.getenv('LOOKI_API_HOST','127.0.0.1'), port=int(os.getenv('LOOKI_API_PORT','8001')))
