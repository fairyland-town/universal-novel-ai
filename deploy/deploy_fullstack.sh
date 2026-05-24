#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────
# Universal Novel AI — 全栈一键部署脚本
# 部署内容：前端(React) + 后端(FastAPI) + Nginx 反向代理
# 适用系统：Ubuntu 20.04+ / Debian 11+
# 使用方法：sudo bash deploy_fullstack.sh
# ──────────────────────────────────────────────────────────────
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; NC='\033[0m'
info()  { echo -e "${CYAN}[INFO]${NC}  $1"; }
ok()    { echo -e "${GREEN}[OK]${NC}    $1"; }
warn()  { echo -e "${YELLOW}[WARN]${NC}  $1"; }
err()   { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
DEPLOY_DIR="$SCRIPT_DIR"
INSTALL_DIR="/opt/novel-ai"

echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║   Universal Novel AI — Full-Stack Deploy          ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════════╝${NC}"
echo ""

# ── 检查 root ─────────────────────────────────────────────────
if [[ $EUID -ne 0 ]]; then
    err "请以 root 或 sudo 运行: sudo bash $0"
fi

# ── 1. 系统依赖 ───────────────────────────────────────────────
info "步骤 1/7：安装系统依赖..."

apt-get update -qq
apt-get install -y -qq python3 python3-pip python3-venv nginx curl

ok "系统依赖就绪"

# ── 2. 复制项目到安装目录 ─────────────────────────────────────
info "步骤 2/7：复制项目文件..."

mkdir -p "$INSTALL_DIR"

# 排除不需要的文件
rsync -a --delete \
    --exclude='node_modules' \
    --exclude='frontend/dist' \
    --exclude='__pycache__' \
    --exclude='.env' \
    --exclude='server_data' \
    --exclude='*.log' \
    --exclude='*.zip' \
    --exclude='-p' \
    "$PROJECT_DIR/" "$INSTALL_DIR/"

ok "项目文件已复制到 $INSTALL_DIR"

# ── 3. 配置 .env ──────────────────────────────────────────────
info "步骤 3/7：配置环境变量..."

ENV_FILE="$INSTALL_DIR/.env"

if [[ -f "$PROJECT_DIR/.env" ]]; then
    # 如果源项目有 .env，复制过去（保留已有的）
    if [[ ! -f "$ENV_FILE" ]]; then
        cp "$PROJECT_DIR/.env" "$ENV_FILE"
        ok "已复制 .env 配置"
    else
        ok ".env 已存在，跳过"
    fi
else
    if [[ ! -f "$ENV_FILE" ]]; then
        warn "未找到 .env，正在生成默认配置..."
        cat > "$ENV_FILE" <<'EOF'
# ── LLM 配置 ─────────────────────────────────
LLM_API_KEY=你的API密钥
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL_NAME=deepseek-chat
LLM_MOCK=true
LLM_TIMEOUT=60

# ── 存储 ─────────────────────────────────────
STORAGE_MODE=local
DEVICE_ID=server
EOF
        warn "请编辑 $ENV_FILE 填入你的 LLM_API_KEY"
    fi
fi

# 导出环境变量
set -a
source "$ENV_FILE" 2>/dev/null || true
set +a

# ── 4. 安装 Python 依赖 ──────────────────────────────────────
info "步骤 4/7：安装 Python 依赖..."

pip3 install --upgrade pip -q
pip3 install -r "$INSTALL_DIR/requirements.txt" -q

ok "Python 依赖安装完成"

# ── 5. 构建前端 ───────────────────────────────────────────────
info "步骤 5/7：构建前端..."

if ! command -v node &>/dev/null; then
    warn "未检测到 Node.js，正在安装..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y -qq nodejs
fi

ok "Node.js $(node --version) 就绪"

cd "$INSTALL_DIR/frontend"
npm install --silent
npm run build

if [[ ! -d "$INSTALL_DIR/frontend/dist" ]]; then
    err "前端构建失败，未生成 dist/ 目录"
fi

ok "前端构建完成"

# ── 6. 配置 Systemd 服务 ─────────────────────────────────────
info "步骤 6/7：配置系统服务..."

# 后端 API 服务
sed "s|/opt/novel-ai|$INSTALL_DIR|g" "$DEPLOY_DIR/novel_api.service" \
    > /etc/systemd/system/novel_api.service

systemctl daemon-reload
systemctl enable novel_api.service
ok "后端服务已注册"

# ── 7. 配置 Nginx ────────────────────────────────────────────
info "步骤 7/7：配置 Nginx..."

# 更新 Nginx 配置中的前端路径和项目路径
sed "s|/opt/novel-ai|$INSTALL_DIR|g" "$DEPLOY_DIR/nginx_fullstack.conf" \
    > /etc/nginx/conf.d/novel_ai.conf

# 移除默认站点（避免冲突）
rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true

nginx -t || err "Nginx 配置测试失败"
systemctl reload nginx 2>/dev/null || systemctl restart nginx
ok "Nginx 配置完成"

# ── 启动服务 ──────────────────────────────────────────────────
info "启动后端服务..."
systemctl restart novel_api.service

sleep 2
if systemctl is-active --quiet novel_api.service; then
    ok "后端服务运行正常"
else
    err "后端启动失败，请查看: journalctl -u novel_api.service -n 30"
fi

# ── 完成 ──────────────────────────────────────────────────────
SERVER_IP=$(hostname -I | awk '{print $1}')

echo ""
echo -e "${GREEN}╔══════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║            全栈部署完成!                          ║${NC}"
echo -e "${GREEN}╚══════════════════════════════════════════════════╝${NC}"
echo ""
echo "  访问地址:   http://$SERVER_IP"
echo "  后端 API:   http://$SERVER_IP/api/"
echo "  本地端口:   http://127.0.0.1:8000"
echo ""
echo "  常用命令:"
echo "    查看后端日志:  journalctl -u novel_api.service -f"
echo "    重启后端:      systemctl restart novel_api.service"
echo "    重启 Nginx:    systemctl reload nginx"
echo "    编辑配置:      nano $INSTALL_DIR/.env"
echo ""

if grep -q "LLM_MOCK=true" "$ENV_FILE" 2>/dev/null; then
    warn "当前 LLM_MOCK=true（占位模式），AI 生成功能不可用"
    warn "请编辑 $ENV_FILE，设置 LLM_API_KEY 并将 LLM_MOCK 改为 false"
fi

warn "如使用域名，请修改 /etc/nginx/conf.d/novel_ai.conf 中的 server_name"
echo ""
