"""FastAPI 应用入口。"""

import logging
import sys
from pathlib import Path

# 将项目根目录（backend 的父目录）加入 sys.path，
# 使 engine/、shared/、style_system/ 等模块可被正确导入
_project_root = Path(__file__).resolve().parent.parent.parent
if str(_project_root) not in sys.path:
    sys.path.insert(0, str(_project_root))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes.archive import router as archive_router
from api.routes.config import router as config_router
from api.routes.generation import router as generation_router
from api.routes.inspirations import router as inspirations_router
from api.routes.style import router as style_router


logging.basicConfig(level=logging.INFO)

app = FastAPI(
    title="Universal Novel AI",
    description="通用分层模块化 AI 长文本/小说生成平台 API",
    version="0.1.0",
)

# 跨域配置（允许前端从不同端口/域名访问）
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(archive_router)
app.include_router(config_router)
app.include_router(generation_router)
app.include_router(inspirations_router)
app.include_router(style_router)
 
