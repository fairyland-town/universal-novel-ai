# 全栈部署指南 — 将项目部署为可访问的网站

> **目标**：把 Universal Novel AI 完整部署到服务器，通过浏览器访问即可使用
> **包含**：前端 (React) + 后端 (FastAPI) + Nginx 反向代理
> **预计耗时**：15 分钟

---

## 准备工作

| 项目 | 说明 |
|------|------|
| 服务器 | Ubuntu 20.04+ / Debian 11+ |
| 服务器 IP | 例如 `123.123.123.123` |
| SSH 登录密码或密钥 | — |
| DeepSeek API Key | 在 [deepseek.com](https://platform.deepseek.com) 获取 |

---

## 第一步：上传项目到服务器

在你本地电脑的 CMD 或 PowerShell 中执行：

```bash
# 把整个项目上传到服务器（IP 换成你的）
scp -r D:\desktop\version root@123.123.123.123:/root/version
```

也可以用宝塔面板、WinSCP、FinalShell 等工具可视化上传。

---

## 第二步：SSH 登录服务器

```bash
ssh root@123.123.123.123
```

---

## 第三步：配置 API Key

```bash
# 编辑 .env 文件
nano /root/version/.env
```

确保以下配置正确：

```env
LLM_API_KEY=sk-你的DeepSeek密钥
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL_NAME=deepseek-chat
LLM_MOCK=false
```

`LLM_MOCK=false` 才能真正调用 AI 生成，设为 `true` 则返回占位文本（测试用）。

保存：`Ctrl+X` → `Y` → `回车`

---

## 第四步：一键部署

```bash
cd /root/version
chmod +x deploy/deploy_fullstack.sh
sudo bash deploy/deploy_fullstack.sh
```

脚本会自动完成：

| 步骤 | 内容 |
|------|------|
| 1 | 安装 Python3、Nginx、Node.js |
| 2 | 复制项目到 `/opt/novel-ai` |
| 3 | 配置 `.env` 环境变量 |
| 4 | 安装 Python 依赖 |
| 5 | 构建前端 (npm build) |
| 6 | 注册 systemd 服务（开机自启） |
| 7 | 配置 Nginx 反向代理 |

---

## 第五步：开放端口

在云服务器控制台的 **安全组** 中放行：

| 端口 | 协议 | 用途 |
|------|------|------|
| 22 | TCP | SSH 登录 |
| 80 | TCP | HTTP 网站访问 |

> 不要开放 8000 端口，Nginx 已在内部转发。

---

## 第六步：访问网站

在浏览器打开：

```
http://你的服务器IP
```

看到界面即可使用。

---

## 可选：绑定域名 + HTTPS

### 1. 修改 Nginx 域名

```bash
nano /etc/nginx/conf.d/novel_ai.conf
```

将 `server_name _;` 改为你的域名：

```
server_name novel.example.com;
```

```bash
systemctl reload nginx
```

### 2. 申请 HTTPS 证书

```bash
apt install certbot python3-certbot-nginx -y
certbot --nginx -d novel.example.com
```

按提示操作即可自动配置 HTTPS。

---

## 常用运维命令

```bash
# 查看后端日志
journalctl -u novel_api.service -f

# 重启后端
systemctl restart novel_api.service

# 重启 Nginx
systemctl reload nginx

# 查看服务状态
systemctl status novel_api.service

# 编辑配置（修改后需重启后端）
nano /opt/novel-ai/.env
systemctl restart novel_api.service
```

---

## 更新部署

当你本地修改了代码，需要重新部署：

```bash
# 上传新代码
scp -r D:\desktop\version root@123.123.123.123:/root/version

# SSH 登录后执行
ssh root@123.123.123.123
cd /root/version
sudo bash deploy/deploy_fullstack.sh
```

---

## 故障排查

**访问网站显示 502 Bad Gateway**
```bash
# 检查后端是否运行
systemctl status novel_api.service
journalctl -u novel_api.service -n 30
```

**AI 生成功能不工作**
```bash
# 检查 LLM 配置
cat /opt/novel-ai/.env | grep LLM
# 确认 LLM_MOCK=false 且 LLM_API_KEY 正确
```

**前端页面空白**
```bash
# 检查前端是否构建成功
ls /opt/novel-ai/frontend/dist/index.html
# 如不存在，重新构建
cd /opt/novel-ai/frontend && npm run build
```
