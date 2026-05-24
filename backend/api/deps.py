"""FastAPI 依赖注入 — 通行证（Passkey）数据隔离。

提供 get_workspace 依赖函数，从请求头 X-Test-Passkey 提取工作区标识。
所有需要数据隔离的路由都应注入此依赖。
"""

from fastapi import Header, HTTPException


async def get_workspace(
    x_test_passkey: str = Header(..., description="内测通行证，用于数据隔离"),
) -> str:
    """从请求头提取 X-Test-Passkey 作为工作区标识。

    - 请求头为空或缺失 → 401 Unauthorized
    - 返回通过校验的 passkey 字符串（即 workspace 标识）

    使用方式：
        @router.get("/example")
        async def example(workspace: str = Depends(get_workspace)):
            data = draft_manager.load(workspace=workspace)
    """
    if not x_test_passkey or not x_test_passkey.strip():
        raise HTTPException(
            status_code=401,
            detail="缺少 X-Test-Passkey 请求头，请提供内测通行证",
        )
    return x_test_passkey.strip()
