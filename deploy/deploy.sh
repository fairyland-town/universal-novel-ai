#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────
# Universal Novel AI — 云端同步服务端 一键部署脚本
# 适用系统：Ubuntu 20.04+ / Debian 11+
# 使用方法：bash deploy.sh
# ──────────────────────────────────────────────────────────────
set -euo pipefail

# ── 颜色输出 ────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; NC='\033[0m' # No Color
info()  { echo -e "${CYAN}[INFO]${NC}  $1"; }
ok()    { echo -e "${GREEN}[OK]${NC}    $1"; }
warn()  { echo -e "${YELLOW}[WARN]${NC}  $1"; }
err()   { echo -e "${RED}[ERROR]${NC} $1"; }

# ── 项目路径 ────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"  # 项目根目录（deploy/ 的上级）
SYNC_SERVER_PY="$PROJECT_DIR/backend/sync_server.py"

echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║    Universal Novel AI — Sync Server Deploy       ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════════╝${NC}"
echo ""

# ── 检查是否为 root / sudo ──────────────────────────────────
if [[ $EUID -ne 0 ]]; then
    warn "建议以 root 或 sudo 运行本脚本，否则后续 systemctl 操作可能失败。"
    echo "   请执行: sudo bash $0"
    echo ""
fi

# ── 1. 更新系统 + 安装 Python3 + pip ───────────────────────
info ">>> 步骤 1/6：检查系统依赖（Python3 + pip）..."

if ! command -v python3 &>/dev/null; then
    info "未检测到 python3，正在安装..."
    apt-get update -qq && apt-get install -y -qq python3 python3-pip python3-venv
    ok "python3 安装完成。"
else
    ok "python3 已就绪 ($(python3 --version))"
fi

if ! command -v pip3 &>/dev/null; then
    apt-get install -y -qq python3-pip
fi
ok "pip3 已就绪 ($(pip3 --version))"

# ── 2. 安装 Python 依赖 ────────────────────────────────────
info ">>> 步骤 2/6：安装 Python 依赖（fastapi, uvicorn 等）..."

pip3 install --upgrade pip -q
pip3 install fastapi uvicorn[standard] -q

ok "Python 依赖安装完成。"

# ── 3. 创建 server_data 目录 ────────────────────────────────
info ">>> 步骤 3/6：创建数据存储目录 server_data ..."

DATA_DIR="$PROJECT_DIR/server_data"
mkdir -p "$DATA_DIR"
ok "数据目录已就绪: $DATA_DIR"

# ── 4. 配置环境变量 ─────────────────────────────────────────
info ">>> 步骤 4/6：配置环境变量 ..."

ENV_FILE="$PROJECT_DIR/.env"

if [[ -f "$ENV_FILE" ]]; then
    ok ".env 文件已存在，跳过创建。如需修改密钥，请编辑: $ENV_FILE"
else
    warn "未检测到 .env 文件，正在生成默认配置..."
    # 生成随机密钥（32 位十六进制）
    RANDOM_KEY=$(python3 -c "import secrets; print(secrets.token_hex(16))")
    cat > "$ENV_FILE" <<EOF
# Universal Novel AI — Sync Server 环境变量
# 请务必修改 SYNC_SECRET_KEY 为自定义值！
SYNC_SECRET_KEY=$RANDOM_KEY
SYNC_SERVER_HOST=0.0.0.0
SYNC_SERVER_PORT=8001
SYNC_DATA_DIR=$DATA_DIR
EOF
    ok ".env 文件已生成: $ENV_FILE"
    warn "请务必修改 .env 中的 SYNC_SECRET_KEY 为自定义密钥！"
    warn "客户端连接时需使用相同的密钥。"
fi

# 导出环境变量供后续使用
set -a
source "$ENV_FILE" 2>/dev/null || true
set +a

# ── 5. 安装 Systemd 服务 ───────────────────────────────────
info ">>> 步骤 5/6：安装 sync_server systemd 服务 ..."

SERVICE_SRC="$SCRIPT_DIR/sync_server.service"
SERVICE_DST="/etc/systemd/system/sync_server.service"

if [[ ! -f "$SERVICE_SRC" ]]; then
    err "未找到 sync_server.service 文件，请确认 deploy/ 目录完整。"
    exit 1
fi

cp "$SERVICE_SRC" "$SERVICE_DST"
# 替换工作目录为实际路径
sed -i "s|/opt/universal_novel_ai|$PROJECT_DIR|g" "$SERVICE_DST"
ok "服务文件已复制到: $SERVICE_DST"

systemctl daemon-reload
systemctl enable sync_server.service
ok "sync_server 已设置为开机自启。"

# ── 6. 安装 Nginx 反向代理 ─────────────────────────────────
info ">>> 步骤 6/6：配置 Nginx 反向代理 ..."

if command -v nginx &>/dev/null; then
    ok "Nginx 已安装。"

    NGINX_CONF_SRC="$SCRIPT_DIR/nginx_sync_server.conf"
    NGINX_CONF_DST="/etc/nginx/conf.d/sync_server.conf"
    if [[ ! -f "$NGINX_CONF_SRC" ]]; then
        err "未找到 nginx_sync_server.conf，跳过。"
    else
        cp "$NGINX_CONF_SRC" "$NGINX_CONF_DST"
        ok "Nginx 配置已复制到: $NGINX_CONF_DST"

        # 测试配置并重载
        nginx -t && systemctl reload nginx || nginx -t && systemctl restart nginx
        ok "Nginx 配置测试通过，已重载。"
    fi
else
    warn "未检测到 Nginx，是否安装？(y/n)"
    read -r INSTALL_NGINX
    if [[ "$INSTALL_NGINX" =~ ^[Yy]$ ]]; then
        apt-get install -y -qq nginx
        ok "Nginx 安装完成。"

        cp "$SCRIPT_DIR/nginx_sync_server.conf" "/etc/nginx/conf.d/sync_server.conf"
        nginx -t && systemctl restart nginx
        ok "Nginx 配置已应用。"
    else
        warn "跳过 Nginx 安装。如有需要，请手动安装并复制配置。"
    fi
fi

# ── 启动服务 ────────────────────────────────────────────────
info ">>> 正在启动 sync_server 服务 ..."
systemctl restart sync_server.service || {
    err "服务启动失败，请查看日志: journalctl -u sync_server.service -n 50 --no-pager"
    exit 1
}

# 等待服务就绪
sleep 2
if systemctl is-active --quiet sync_server.service; then
    ok "sync_server 服务已成功运行！"
else
    err "服务未能正常启动，请检查日志。"
    journalctl -u sync_server.service -n 20 --no-pager
    exit 1
fi

# ── 健康检查 ────────────────────────────────────────────────
info ">>> 执行健康检查 ..."
HEALTH_URL="http://127.0.0.1:8001/health"
if command -v curl &>/dev/null; then
    HEALTH_RESULT=$(curl -s "$HEALTH_URL" 2>/dev/null || true)
    if echo "$HEALTH_RESULT" | grep -q '"status":.*healthy'; then
        ok "健康检查通过！服务运行正常。"
    else
        warn "健康检查未返回预期结果: $HEALTH_RESULT"
    fi
fi

# ── 完成 ────────────────────────────────────────────────────
echo ""
echo -e "${GREEN}╔══════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║              部署完成!                            ║${NC}"
echo -e "${GREEN}╚══════════════════════════════════════════════════╝${NC}"
echo ""
echo "  服务状态:"
systemctl status sync_server.service --no-pager 2>&1 | head -5
echo ""
echo "  ┌─ 本地端口:   http://127.0.0.1:8001"
echo "  ├─ 外部地址:   http://<你的服务器IP>"
echo "  ├─ 健康检查:   curl http://127.0.0.1:8001/health"
echo "  ├─ 查看日志:   journalctl -u sync_server.service -f"
echo "  └─ 重启服务:   systemctl restart sync_server.service"
echo ""
warn "请确保已在 .env 中配置好 SYNC_SECRET_KEY，并与客户端保持一致！"
echo ""
