import os
import secrets
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


def main() -> None:
    backend = Path(__file__).resolve().parent
    env_file = backend / ".env"
    if env_file.exists():
        return

    template = (backend / ".env.example").read_text()
    password = secrets.token_hex(24)
    port = os.environ.get("POSTGRES_PORT") or "5432"
    contents = template.replace("localhost:5432", f"localhost:{port}")
    contents = contents.replace("replace_me", password)

    with TemporaryDirectory(dir=backend) as directory:
        pending = Path(directory) / ".env"
        fd = os.open(pending, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as file:
            file.write(contents)
        try:
            os.link(pending, env_file)
        except FileExistsError:
            pass


if __name__ == "__main__":
    try:
        main()
    except OSError as error:
        sys.exit(
            "Could not create backend/.env. Check that backend/.env.example "
            f"exists and backend/ is writable, then retry. {error}"
        )
