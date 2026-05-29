"""FastAPI 依赖注入 — 通行证（Passkey）+ 小说标题数据隔离。

提供 get_workspace 和 get_novel_context 依赖函数。
- get_workspace: 从 X-Test-Passkey 提取工作区标识（项目名）
- get_novel_context: 同时提取 workspace 和 novel_title

目录结构：{storage_root}/{workspace}/{novel_title}/
"""

from fastapi import Header, HTTPException


async def get_workspace(
    x_test_passkey: str = Header(..., description="内测通行证，用于数据隔离"),
) -> str:
    """从请求头提取 X-Test-Passkey 作为工作区标识。"""
    if not x_test_passkey or not x_test_passkey.strip():
        raise HTTPException(
            status_code=401,
            detail="缺少 X-Test-Passkey 请求头，请提供内测通行证",
        )
    return x_test_passkey.strip()


async def get_novel_context(
    x_test_passkey: str = Header(..., description="内测通行证，用于数据隔离"),
    x_novel_title: str = Header(default="", description="当前小说标题，用于子文件夹隔离"),
) -> tuple[str, str]:
    """从请求头提取 workspace 和 novel_title。

    Returns:
        (workspace, novel_title) 元组

    使用方式：
        @router.get("/example")
        async def example(ctx: tuple = Depends(get_novel_context)):
            workspace, novel_title = ctx
            data = draft_manager.load(workspace=workspace, novel_title=novel_title)
    """
    if not x_test_passkey or not x_test_passkey.strip():
        raise HTTPException(
            status_code=401,
            detail="缺少 X-Test-Passkey 请求头，请提供内测通行证",
        )
    workspace = x_test_passkey.strip()
    novel_title = x_novel_title.strip() if x_novel_title else ""
    return (workspace, novel_title)
