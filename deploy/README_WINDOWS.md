# Windows 服务器部署指南（宝塔面板）

> **目标**：在 Windows 服务器 + 宝塔面板上部署完整网站
> **预计耗时**：10 分钟

---

## 第一步：上传项目到服务器

把整个项目上传到服务器的 `C:\wwwroot\ai-backend\`

方式：
- 宝塔面板 → 文件管理 → 上传
- 远程桌面直接复制
- FTP

---

## 第二步：运行部署脚本

远程桌面登录服务器，进入项目目录，双击运行：

```
C:\wwwroot\ai-backend\deploy\deploy_windows.bat
```

脚本会自动：
- 创建 Python 虚拟环境
- 安装所有依赖
- 生成启动脚本

---

## 第三步：配置 .env

编辑 `C:\wwwroot\ai-backend\.env`：

```env
LLM_API_KEY=sk-你的DeepSeek密钥
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL_NAME=deepseek-chat
LLM_MOCK=false
LLM_TIMEOUT=60
STORAGE_MODE=local
DEVICE_ID=server
```

---

## 第四步：启动后端

双击 `C:\wwwroot\ai-backend\start_backend.bat`

看到 `Uvicorn running on http://0.0.0.0:8000` 表示成功。

> ⚠️ 启动后不要关闭这个窗口，最小化即可。

---

## 第五步：宝塔面板配置 Nginx

### 方式 A：添加 Python 项目（推荐）

1. 宝塔面板 → **Python 项目** → **添加项目**
2. 项目路径：`C:\wwwroot\ai-backend`
3. 启动文件：`backend/api/main.py`
4. 端口：8000
5. Python 路径：`C:\wwwroot\ai-backend\.venv\Scripts\python.exe`
6. 勾选 **开机自启**

### 方式 B：手动配置 Nginx 反向代理

1. 宝塔面板 → **网站** → **添加站点**
2. 域名填你的域名或服务器 IP
3. 根目录：`C:\wwwroot\ai-backend\frontend\dist`
4. 点击网站 → **设置** → **配置文件**
5. 用 `deploy\nginx_bt.conf` 的内容替换整个 server 块

---

## 第六步：访问网站

- 浏览器打开 `http://你的服务器IP` 或 `http://你的域名`
- 看到 AI 小说生成界面即部署成功

---

## 开机自启设置

后端服务需要开机自动启动：

1. 按 `Win+R` 输入 `shell:startup` 打开启动文件夹
2. 把 `start_backend.bat` 的快捷方式放进去
3. 或者在宝塔面板的 Python 项目管理中勾选开机自启

---

## 常用操作

| 操作 | 方法 |
|------|------|
| 重启后端 | 关闭 start_backend.bat 窗口，重新双击 |
| 查看后端日志 | 后端窗口中直接显示 |
| 修改配置 | 编辑 .env 后重启后端 |
| 更新代码 | 上传新文件，重启后端 |

---

## 常见问题

**Q: 端口 8000 被占用？**
```cmd
netstat -ano | findstr :8000
taskkill /PID <进程ID> /F
```

**Q: Python 依赖安装失败？**
```cmd
C:\wwwroot\ai-backend\.venv\Scripts\pip.exe install -r C:\wwwroot\ai-backend\requirements.txt
```

**Q: 前端页面空白？**
检查 `C:\wwwroot\ai-backend\frontend\dist\index.html` 是否存在。如不存在，在本地重新 `npm run build` 并上传 dist 文件夹。

**Q: AI 生成不工作？**
检查 `.env` 中 `LLM_MOCK=false` 且 `LLM_API_KEY` 正确。
