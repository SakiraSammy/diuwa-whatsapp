# WhatsApp Bulk API - Professional Business Solution v1.1

## 🔒 Enterprise Binary Distribution

This is a **source code protected** binary distribution designed for professional business deployment.

## ✨ Key Features

- 🔐 **Complete Source Code Protection** - Zero source code exposure
- 🚀 **Single Binary Deployment** - No dependencies or source files
- 📱 **Multiple WhatsApp Sessions** - Manage unlimited business accounts
- 💬 **Bulk Message Sending** - Send to thousands of recipients
- 📊 **Real-time Dashboard** - Modern web interface with analytics
- 💾 **SQLite Database** - Persistent message history and statistics
- 🔒 **Enterprise Security** - Rate limiting, session encryption, anti-detection
- ⚡ **High Performance** - Optimized for business-scale operations

## 🚀 Quick Installation

### Option 1: Automated Installation (Recommended)
```bash
sudo ./install.sh
```

### Option 2: Manual Setup
```bash
sudo ./start.sh
```

## 🌐 Access Your Dashboard

After installation, access your professional dashboard:

- **URL**: `http://your-server-ip:4000`
- **Username**: `admin`
- **Password**: `Wh@ts4pp!Bulk#2024$`

## 📋 System Requirements

- **OS**: Ubuntu 18.04+ or Debian 9+
- **RAM**: 4GB minimum (8GB recommended for heavy usage)
- **Storage**: 10GB free space
- **Network**: Internet connection required
- **Browser**: Chromium (automatically installed)

## 🔧 Configuration

Edit the `.env` file to customize:

```bash
nano .env
```

Key settings:
- `PORT`: Server port (default: 4000)
- `MAX_SESSIONS`: Maximum concurrent WhatsApp sessions
- `MESSAGE_DELAY_MIN/MAX`: Delay between messages (anti-spam)
- `SESSION_SECRET`: Change this for production security

## 📊 Service Management

```bash
# Start service
sudo systemctl start whatsapp-bulk-api

# Stop service
sudo systemctl stop whatsapp-bulk-api

# Restart service
sudo systemctl restart whatsapp-bulk-api

# Check status
sudo systemctl status whatsapp-bulk-api

# View logs
sudo journalctl -u whatsapp-bulk-api -f
```

## 🔒 Security Features

- **Session Isolation**: Each WhatsApp session runs in isolated environment
- **Rate Limiting**: Built-in protection against API abuse
- **Anti-Detection**: Advanced techniques to avoid WhatsApp detection
- **Firewall Integration**: Automatic UFW configuration
- **Encrypted Sessions**: Session data encryption at rest

## 📱 API Usage

### Create Session
```bash
curl -X POST http://localhost:4000/api/sessions \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "business-1"}'
```

### Send Message
```bash
curl -X POST http://localhost:4000/api/messages/send \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "wa-business-1",
    "phoneNumber": "1234567890",
    "message": "Hello from our business!"
  }'
```

### Send Bulk Messages
```bash
curl -X POST http://localhost:4000/api/messages/bulk \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "wa-business-1",
    "messages": [
      {"phoneNumber": "1234567890", "message": "Message 1"},
      {"phoneNumber": "0987654321", "message": "Message 2"}
    ]
  }'
```

## 🆘 Troubleshooting

### Service Won't Start
```bash
sudo journalctl -u whatsapp-bulk-api -n 50
sudo systemctl restart whatsapp-bulk-api
```

### Dashboard Not Accessible
- Check firewall: `sudo ufw status`
- Verify service: `sudo systemctl status whatsapp-bulk-api`
- Check port binding: `sudo netstat -tlnp | grep 4000`

### High Memory Usage
```bash
# Check system resources
free -h
top -p $(pgrep whatsapp-bulk-api)

# Restart if needed
sudo systemctl restart whatsapp-bulk-api
```

## 📞 Business Support

For enterprise support and customizations:
- 📧 Email: support@your-business.com
- 🐛 Issues: Report technical issues
- 📖 Documentation: Complete API reference available

## ⚠️ Important Notes

- This software is for **legitimate business use only**
- Users must comply with WhatsApp's Terms of Service
- Recommended for customer service, notifications, and marketing (with consent)
- **Change default passwords** before production use
- Regular backups of the `data/` directory are recommended

## 🔐 Binary Information

- **Size**: ~105MB standalone binary
- **Platform**: Linux x64
- **Runtime**: Node.js v18 embedded
- **Dependencies**: All included, no external requirements
- **Source Protection**: Complete - no source code accessible

---

**Professional WhatsApp Business Solution - Secure, Scalable, Reliable**
