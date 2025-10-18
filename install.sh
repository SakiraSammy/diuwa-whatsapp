#!/bin/bash

# WhatsApp Bulk API - Professional Installation Script
# Automated production deployment

set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

clear
echo -e "${BLUE}═══════════════════════════════════════════════════════════════${NC}"
echo -e "${BLUE}           WhatsApp Bulk API - Professional Installer           ${NC}"
echo -e "${BLUE}═══════════════════════════════════════════════════════════════${NC}"
echo

# Check if running as root
if [[ $EUID -ne 0 ]]; then
   echo -e "${RED}❌ Installation must be run as root${NC}"
   echo -e "${YELLOW}💡 Please run: sudo ./install.sh${NC}"
   exit 1
fi

echo -e "${BLUE}📦 Installing system dependencies...${NC}"

# Update system
apt-get update -qq

# Install required packages
apt-get install -y \
    chromium-browser \
    curl \
    wget \
    unzip \
    sqlite3 \
    ufw \
    systemd

echo -e "${GREEN}✅ System dependencies installed${NC}"

# Install to /opt directory
INSTALL_DIR="/opt/whatsapp-bulk-api"
echo -e "${BLUE}📁 Installing to ${INSTALL_DIR}...${NC}"

mkdir -p $INSTALL_DIR
cp -r . $INSTALL_DIR/
chmod +x $INSTALL_DIR/whatsapp-bulk-api
chmod +x $INSTALL_DIR/start.sh

# Create systemd service
echo -e "${BLUE}⚙️  Creating system service...${NC}"

cat > /etc/systemd/system/whatsapp-bulk-api.service << 'SYSTEMD_EOF'
[Unit]
Description=WhatsApp Bulk API Professional
After=network.target
Documentation=https://github.com/your-repo

[Service]
Type=simple
User=root
Group=root
WorkingDirectory=/opt/whatsapp-bulk-api
ExecStart=/opt/whatsapp-bulk-api/whatsapp-bulk-api
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
SyslogIdentifier=whatsapp-bulk-api

# Security settings
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/opt/whatsapp-bulk-api

# Resource limits
LimitNOFILE=65536
LimitNPROC=4096

# Environment
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
SYSTEMD_EOF

# Reload systemd and enable service
systemctl daemon-reload
systemctl enable whatsapp-bulk-api

# Configure firewall
echo -e "${BLUE}🔒 Configuring firewall...${NC}"
ufw --force enable
ufw allow ssh
ufw allow 4000/tcp

# Get server IP
SERVER_IP=$(curl -s ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')

echo
echo -e "${GREEN}✅ Installation completed successfully!${NC}"
echo -e "${BLUE}═══════════════════════════════════════════════════════════════${NC}"
echo -e "${YELLOW}🎉 WhatsApp Bulk API is ready for production use!${NC}"
echo
echo -e "${BLUE}📊 Access Information:${NC}"
echo -e "   🌐 Dashboard URL: ${GREEN}http://${SERVER_IP}:4000${NC}"
echo -e "   🔗 API Endpoint:  ${GREEN}http://${SERVER_IP}:4000/api${NC}"
echo
echo -e "${BLUE}🔧 Management Commands:${NC}"
echo -e "   ▶️  Start:   ${YELLOW}systemctl start whatsapp-bulk-api${NC}"
echo -e "   ⏹️  Stop:    ${YELLOW}systemctl stop whatsapp-bulk-api${NC}"
echo -e "   🔄 Restart: ${YELLOW}systemctl restart whatsapp-bulk-api${NC}"
echo -e "   📊 Status:  ${YELLOW}systemctl status whatsapp-bulk-api${NC}"
echo -e "   📄 Logs:    ${YELLOW}journalctl -u whatsapp-bulk-api -f${NC}"
echo
echo -e "${BLUE}🚀 Starting service...${NC}"
systemctl start whatsapp-bulk-api

echo -e "${GREEN}✅ Service started successfully!${NC}"
echo -e "${YELLOW}🔒 Please remember to change default passwords and secrets in production!${NC}"
