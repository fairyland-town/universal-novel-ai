"""统一存储驱动接口抽象层。

定义 StorageDriver 抽象基类，所有持久化存储驱动必须实现此接口。
当前默认实现为 LocalJsonDriver（本地文件 JSON 读写）。

所有接口方法均需传入 workspace 参数，用于通行证数据隔离。
"""

from abc import ABC, abstractmethod
from typing import Any


class StorageDriver(ABC):
    """存储驱动抽象接口。

    职责：
    - save_draft(data, workspace): 持久化整本书的快照
    - load_draft(workspace): 从持久化介质中恢复草稿
    - save_ideas(data, workspace): 持久化脑洞灵感库
    - load_ideas(workspace): 从持久化介质中恢复脑洞列表
    """

    @abstractmethod
    def save_draft(self, data: dict[str, Any], workspace: str) -> None:
        """持久化整本书的快照。

        Args:
            data: 完整的草稿数据 dict。
            workspace: 工作区标识（通行证），用于数据隔离。
        """
        ...

    @abstractmethod
    def load_draft(self, workspace: str) -> dict[str, Any] | None:
        """从持久化介质中恢复草稿。

        Args:
            workspace: 工作区标识（通行证），用于数据隔离。

        Returns:
            草稿数据 dict，若不存在则返回 None。
        """
        ...

    @abstractmethod
    def save_ideas(self, data: list[dict[str, Any]], workspace: str) -> None:
        """持久化脑洞灵感库。

        Args:
            data: 脑洞列表。
            workspace: 工作区标识（通行证），用于数据隔离。
        """
        ...

    @abstractmethod
    def load_ideas(self, workspace: str) -> list[dict[str, Any]] | None:
        """从持久化介质中恢复脑洞列表。

        Args:
            workspace: 工作区标识（通行证），用于数据隔离。

        Returns:
            脑洞列表，若文件不存在则返回 None。
        """
        ...
