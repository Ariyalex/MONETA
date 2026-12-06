import os

from huggingface_hub import HfApi

api = HfApi(token=os.environ["HF_TOKEN"])
api.upload_folder(
    folder_path=".",
    repo_id=os.environ["HF_SPACE"],
    repo_type="space",
    ignore_patterns=[
        ".git/*", "tests/*", "scripts/*", "__pycache__/*", "*.pyc",
        "requirements-dev.txt", ".venv/*", ".pytest_cache/*",
    ],
    commit_message=f"deploy {os.environ.get('GITHUB_SHA', 'manual')[:7]}",
)
print("Uploaded to", os.environ["HF_SPACE"])