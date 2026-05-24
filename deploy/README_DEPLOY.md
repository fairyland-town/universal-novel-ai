# 🚀 云端同步服务部署指南

> **适用场景**：将 AI 小说平台的云端同步服务部署到腾讯云 Ubuntu 服务器  
> **预计耗时**：10 分钟  
> **难度**：⭐（非常简单）

---

## 📦 你需要准备的东西

| 项目 | 说明 |
|------|------|
| 一台腾讯云服务器 | Ubuntu 20.04 / 22.04 / 24.04 |
| 服务器的 IP 地址 | 例如 `123.123.123.123` |
| 服务器的登录密码 | 或 SSH 密钥 |
| 本项目的 `deploy/` 文件夹 | 里面有 3 个配置文件和本指南 |

---

## 📤 第一步：把文件传到服务器

打开你电脑的 **命令提示符（CMD）** 或 **PowerShell**，执行：

```bash
# 把整个项目打包成 zip（在项目根目录下执行）
# Windows 可以直接右键 -> 压缩成 zip

# 然后上传到服务器（把 IP 换成你的）
scp -r D:\desktop\universal_novel_ai root@123.123.123.123:/root/

# 输入密码后等待上传完成
```

> 💡 **小提示**：如果你没有 `scp` 命令，也可以用宝塔面板、FinalShell、WinSCP 等工具可视化的上传。

---

## 🔧 第二步：SSH 登录服务器

```bash
ssh root@123.123.123.123
# 输入密码登录
```

---

## ⚙️ 第三步：一键部署

```bash
# 进入项目目录
cd /root/universal_novel_ai

# 给脚本加执行权限
chmod +x deploy/deploy.sh

# 开始部署（最好用 sudo）
sudo bash deploy/deploy.sh
```

然后 **脚本会自动干完这些事**：

| 步骤 | 脚本做了什么 |
|------|-------------|
| 1️⃣ | 检查并安装 Python3 + pip |
| 2️⃣ | 安装 fastapi、uvicorn 等依赖 |
| 3️⃣ | 创建 `server_data/` 数据存储目录 |
| 4️⃣ | 自动生成 `.env` 配置文件（含随机密钥） |
| 5️⃣ | 安装 systemd 服务，设为开机自启 |
| 6️⃣ | 安装并配置 Nginx 反向代理 |
| ✅ | 启动服务并做健康检查 |

**部署完成后你会看到这样的输出：**

```
╔══════════════════════════════════════════════════╗
║              部署完成!                            ║
╚══════════════════════════════════════════════════╝

  ┌─ 本地端口:   http://127.0.0.1:8001
  ├─ 外部地址:   http://123.123.123.123
  ├─ 健康检查:   curl http://127.0.0.1:8001/health
  ├─ 查看日志:   journalctl -u sync_server.service -f
  └─ 重启服务:   systemctl restart sync_server.service
```

---

## 🔑 第四步（重要）：修改同步密钥

脚本自动生成了一个随机密钥，你**必须**把它改成自己想要的，然后记下来！

```bash
# 编辑 .env 文件
nano /root/universal_novel_ai/.env
```

找到 `SYNC_SECRET_KEY` 这一行，改成你自己的密钥：

```
SYNC_SECRET_KEY=换成你自己的密钥，随便写一串英文数字
```

改完后按 `Ctrl+X` → `Y` → `回车` 保存。

**重启服务让新密钥生效：**

```bash
sudo systemctl restart sync_server.service
```

---

## ✅ 第五步：验证服务是否正常运行

### 方法 1：健康检查

```bash
curl http://127.0.0.1:8001/health
```

如果返回类似下面的 JSON，就说明服务跑起来了：

```json
{"status":"healthy","timestamp":"...","data_dir":"...","latest_json_exists":"false","versions_db_exists":"false"}
```

### 方法 2：外部访问测试

在你电脑的浏览器里访问：

```
http://123.123.123.123/health
```

> ⚠️ **注意**：腾讯云需要先在 **控制台 -> 安全组** 中放行 **80 端口**，否则外部访问不到！

---

## 🔌 配置客户端连接

在你的本地电脑（Windows）上，找到项目的 `.env` 文件，添加或修改以下配置：

```env
# 云端同步配置
SYNC_CLOUD_ENABLED=true
SYNC_CLOUD_URL=http://123.123.123.123
SYNC_CLOUD_TOKEN=你刚才在服务器上设置的密钥
```

---

## 📋 常用运维命令

```bash
# 查看服务状态
systemctl status sync_server.service

# 查看实时日志（类似 tail -f）
journalctl -u sync_server.service -f

# 查看最近 50 条日志
journalctl -u sync_server.service -n 50 --no-pager

# 重启服务
systemctl restart sync_server.service

# 停止服务
systemctl stop sync_server.service

# 启动服务
systemctl start sync_server.service
```

---

## 🔒 安全加固（可选但推荐）

### 配置 HTTPS（用 Let's Encrypt 免费证书）

```bash
# 安装 certbot
sudo apt install certbot python3-certbot-nginx -y

# 申请证书（把域名换成你的）
sudo certbot --nginx -d your-domain.com

# 跟着提示走，certbot 会自动修改 Nginx 配置
```

### 配置腾讯云安全组

| 端口 | 用途 | 是否开放 |
|------|------|---------|
| 22 | SSH 登录 | ✅ 必须 |
| 80 | HTTP 访问 | ✅ 必须 |
| 443 | HTTPS 访问 | ⬜ 可选（配了证书才开） |
| 8001 | 后端服务（内部） | ❌ **不要开** |

> **8001 端口千万不要对外开放！** Nginx 已经在 80 端口帮你转发了，8001 只需要让本机访问即可。

---

## ❓ 常见问题

**Q: 部署脚本报错 "permission denied"？**  
A: 请确保用 `sudo bash deploy.sh` 执行。

**Q: 外部访问不到服务？**  
A: 检查腾讯云安全组是否放行了 80 端口。

**Q: 客户端提示 "401 Unauthorized"？**  
A: 检查服务器和客户端的 `SYNC_SECRET_KEY` 是否一致。

**Q: 如何卸载服务？**  
```bash
sudo systemctl stop sync_server.service
sudo systemctl disable sync_server.service
sudo rm /etc/systemd/system/sync_server.service
sudo rm /etc/nginx/conf.d/sync_server.conf
sudo systemctl daemon-reload
sudo systemctl reload nginx
```

---

> **部署完成！** 🎉 如果遇到问题，检查上面的步骤有没有遗漏，或者查看服务日志 `journalctl -u sync_server.service -n 50 --no-pager`。
