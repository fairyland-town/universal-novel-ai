"""配置管理 API — 前端设置页面调用，更新 .env 配置。"""

import os
import json
from pathlib import Path
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/api/config", tags=["config"])

# .env 文件路径
ENV_FILE = None
for candidate in [Path(__file__).parent.parent.parent / ".env", Path(".env")]:
    if candidate.exists():
        ENV_FILE = candidate
        break
if ENV_FILE is None:
    ENV_FILE = Path(__file__).parent.parent.parent / ".env"

# 工作区目录
WORKSPACES_DIR = Path(__file__).parent.parent.parent / "data" / "workspaces"


class ConfigUpdate(BaseModel):
    llm_api_key: str | None = None
    llm_base_url: str | None = None
    llm_model_name: str | None = None


def _read_env() -> dict[str, str]:
    result = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                result[k.strip()] = v.strip()
    return result


def _write_env(data: dict[str, str]):
    lines = []
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if stripped and not stripped.startswith("#") and "=" in stripped:
                k = stripped.split("=", 1)[0].strip()
                if k in data:
                    lines.append(f"{k}={data[k]}")
                    del data[k]
                else:
                    lines.append(line)
            else:
                lines.append(line)
    for k, v in data.items():
        lines.append(f"{k}={v}")
    ENV_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")


@router.get("")
def get_config():
    env = _read_env()
    api_key = env.get("LLM_API_KEY", "")
    if len(api_key) > 8:
        masked = api_key[:4] + "*" * (len(api_key) - 8) + api_key[-4:]
    elif api_key:
        masked = api_key[:2] + "*" * (len(api_key) - 2)
    else:
        masked = ""
    return {
        "llm_api_key_masked": masked,
        "llm_base_url": env.get("LLM_BASE_URL", ""),
        "llm_model_name": env.get("LLM_MODEL_NAME", ""),
        "llm_mock": env.get("LLM_MOCK", "True"),
    }


@router.post("")
def update_config(body: ConfigUpdate):
    env = _read_env()
    changed = False
    if body.llm_api_key is not None and body.llm_api_key.strip():
        env["LLM_API_KEY"] = body.llm_api_key.strip()
        env["LLM_MOCK"] = "False"
        changed = True
    if body.llm_base_url is not None and body.llm_base_url.strip():
        env["LLM_BASE_URL"] = body.llm_base_url.strip()
        changed = True
    if body.llm_model_name is not None and body.llm_model_name.strip():
        env["LLM_MODEL_NAME"] = body.llm_model_name.strip()
        changed = True
    if changed:
        _write_env(env)
        try:
            from config.settings import settings
            if body.llm_api_key and body.llm_api_key.strip():
                settings.LLM_API_KEY = body.llm_api_key.strip()
                settings.LLM_MOCK = False
            if body.llm_base_url and body.llm_base_url.strip():
                settings.LLM_BASE_URL = body.llm_base_url.strip()
            if body.llm_model_name and body.llm_model_name.strip():
                settings.LLM_MODEL_NAME = body.llm_model_name.strip()
        except Exception:
            pass
    return {"ok": True, "changed": changed}


@router.get("/workspaces")
def list_workspaces():
    """列出后端所有工作区（用于前端迁移旧数据）。"""
    result = []
    if not WORKSPACES_DIR.exists():
        return {"workspaces": result}
    for d in WORKSPACES_DIR.iterdir():
        if not d.is_dir():
            continue
        draft_file = d / "current_draft.json"
        if not draft_file.exists():
            continue
        try:
            with open(draft_file, "r", encoding="utf-8") as f:
                raw = json.load(f)
            data = raw.get("data", raw)
            title = data.get("novel_title", "")
            style = data.get("style")
            genre = style.get("genre", "") if style else ""
            step = data.get("step", 0)
            chars = len(data.get("characters", []))
            chapters = len(data.get("chapters", []))
            if title or genre or chars > 0 or chapters > 0:
                result.append({
                    "passkey": d.name,
                    "novel_title": title,
                    "genre": genre,
                    "step": step,
                    "characters": chars,
                    "chapters": chapters,
                })
        except Exception:
            continue
    return {"workspaces": result}
