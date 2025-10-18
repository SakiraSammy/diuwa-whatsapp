#!/bin/bash

# WhatsApp Bulk API - Professional Startup Script
# Copyright (c) 2025 - All Rights Reserved

# Colors for professional output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

clear
echo -e "${BLUE}═══════════════════════════════════════════════════════════════${NC}"
echo -e "${BLUE}                    WhatsApp Bulk API v1.1                      ${NC}"
echo -e "${BLUE}                Professional Business Solution                   ${NC}"
echo -e "${BLUE}═══════════════════════════════════════════════════════════════${NC}"
echo

# Check if running as root
if [[ $EUID -ne 0 ]]; then
   echo -e "${RED}❌ This application must be run as root for Chrome sandbox security${NC}"
   echo -e "${YELLOW}💡 Please run: sudo ./start.sh${NC}"
   exit 1
fi

# Check system requirements
echo -e "${BLUE}🔍 Checking system requirements...${NC}"

# Check memory
TOTAL_RAM=$(free -m | awk 'NR==2{printf "%.0f", $2}')
if [ $TOTAL_RAM -lt 4000 ]; then
    echo -e "${YELLOW}⚠️  Warning: System has ${TOTAL_RAM}MB RAM. Recommended: 4GB+${NC}"
fi

# Create required directories
echo -e "${BLUE}📁 Creating required directories...${NC}"
mkdir -p data chrome-data logs

# Check if Chromium is installed
echo -e "${BLUE}🌐 Checking browser installation...${NC}"
if ! command -v chromium-browser &> /dev/null && ! command -v chromium &> /dev/null; then
    echo -e "${YELLOW}📦 Installing Chromium browser...${NC}"
    apt-get update -qq
    apt-get install -y chromium-browser
    echo -e "${GREEN}✅ Chromium installed successfully${NC}"
else
    echo -e "${GREEN}✅ Chromium browser found${NC}"
fi

# Check configuration
if [ ! -f .env ]; then
    echo -e "${YELLOW}⚠️  Configuration file not found, creating default...${NC}"
    echo -e "${RED}🔒 IMPORTANT: Please edit .env file before production use!${NC}"
fi

# Set permissions
chmod +x whatsapp-bulk-api

# Display server info
HOSTNAME=$(hostname -I | awk '{print $1}')
echo
echo -e "${GREEN}🚀 Starting WhatsApp Bulk API Server...${NC}"
echo -e "${BLUE}📊 Server Information:${NC}"
echo -e "   🌐 Local URL:    http://localhost:4000"
echo -e "   🌐 Network URL:  http://${HOSTNAME}:4000"
echo -e "   📱 Dashboard:    Available after startup"
echo -e "   🔧 API Base:     /api"
echo
echo -e "${YELLOW}⏳ Server starting... Please wait${NC}"
echo

# Launch the protected binary
./whatsapp-bulk-api
