import os
import secrets
from pathlib import Path

folder=Path('/secrets')
folder.mkdir(exist_ok=True)
os.chmod(folder,0o755)
file=folder/'postgres_password'
if not file.exists():
    file.write_text(secrets.token_urlsafe(48))
os.chmod(file,0o644)
# Volume mounted only in db and backend; never copied into an image or frontend.
