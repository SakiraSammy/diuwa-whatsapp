import puppeteer from 'puppeteer';
import QRCode from 'qrcode';
import { v4 as uuidv4 } from 'uuid';
import { generateSessionFingerprint } from '../utils/userAgents.js';
import { SessionUtils } from '../utils/sessionUtils.js';

export class WhatsAppSession {
  constructor(sessionId, skipInit = false) {
    // For restoration, use sessionId as-is if it's already properly formatted
    this.sessionId = skipInit && sessionId.startsWith('wa-') ?
                      sessionId : SessionUtils.sanitizeSessionId(sessionId);
    this.browser = null;
    this.page = null;
    this.isConnected = false;
    this.qrCode = skipInit ? null : 'QR_CODE_PENDING';
    this.userAgent = generateSessionFingerprint(this.sessionId);
    this.userDataDir = `./chrome-data/${this.sessionId}`;
    this.keepAliveInterval = null;
    this.lastActivity = Date.now();
    this.sessionSecret = null;
    this.visibleMode = false; // Can be set to true for debugging
    this.isRestored = skipInit; // Flag to indicate if this is a restored session
    this.lastSuccessfulSendSelector = null; // Track last working send button selector
  }

  async initialize() {
    try {
      // Create secure session directory
      await SessionUtils.createSessionDirectory(this.sessionId);
      
      this.browser = await puppeteer.launch({
        headless: this.visibleMode ? false : true,
        userDataDir: this.userDataDir,
        executablePath: process.env.CHROMIUM_PATH || '/snap/bin/chromium',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu',
          '--disable-extensions',
          '--disable-plugins',
          '--disable-background-timer-throttling',
          '--disable-backgrounding-occluded-windows',
          '--disable-renderer-backgrounding',
          '--disable-features=VizDisplayCompositor',
          '--disable-web-security',
          '--disable-features=TranslateUI',
          '--disable-ipc-flooding-protection'
        ]
      });

      this.page = await this.browser.newPage();
      
      // Set unique user agent for this session
      await this.page.setUserAgent(this.userAgent);
      
      // Set viewport to mimic real browser
      await this.page.setViewport({
        width: 1366 + Math.floor(Math.random() * 100),
        height: 768 + Math.floor(Math.random() * 100)
      });
      
      // Update session metadata
      await SessionUtils.updateSessionMetadata(this.sessionId, {
        userAgent: this.userAgent,
        browserInitialized: true
      });

      await this.page.goto('https://web.whatsapp.com', {
        waitUntil: 'networkidle0',
        timeout: 60000
      });

      // Don't await authentication to avoid blocking, but add timeout
      Promise.race([
        this.handleAuthentication(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Authentication timeout')), 60000))
      ]).catch(error => {
        console.error(`Session ${this.sessionId} authentication error:`, error.message);
        // Set QR code to not available if authentication completely fails or times out
        if (!this.qrCode || this.qrCode === 'QR_CODE_PENDING') {
          this.qrCode = error.message.includes('timeout') ? 'QR_CODE_NOT_AVAILABLE' : 'ERROR_GENERATING_QR';
        }
      });
      
      // Start keep-alive mechanism
      this.startKeepAlive();
      
      return true;
    } catch (error) {
      console.error(`Session ${this.sessionId} initialization failed:`, error);
      return false;
    }
  }

  async handleAuthentication() {
    try {
      await this.page.waitForTimeout(10000);

      // Check if already logged in
      const isLoggedIn = await this.page.evaluate(() => {
        const chatList = document.querySelector('[data-testid="chat-list"]');
        const sidebar = document.querySelector('#side');
        const main = document.querySelector('#main');
        return !!(chatList || sidebar || main);
      });

      if (isLoggedIn) {
        console.log(`Session ${this.sessionId}: Already logged in`);
        this.isConnected = true;
        return;
      }

      console.log(`Session ${this.sessionId}: Waiting for QR code`);
      
      // Wait for the page to load completely
      await this.page.waitForTimeout(5000);
      
      // Try to get QR code using multiple methods
      let qrData = null;
      let attempts = 0;
      const maxAttempts = 8; // Reduced for faster response

      while (!qrData && attempts < maxAttempts) {
        attempts++;

        try {
          // Check if page is ready and not loading
          const pageReady = await this.page.evaluate(() => {
            return document.readyState === 'complete' &&
                   !document.querySelector('[data-testid="startup-screen"]') &&
                   !document.querySelector('.landing-wrapper');
          });

          if (!pageReady) {
            console.log(`Session ${this.sessionId}: Page not ready, waiting...`);
            await this.page.waitForTimeout(2000);
            continue;
          }

          // Method 1: Look for data-ref attribute (most reliable)
          const dataRefQR = await this.page.evaluate(() => {
            const element = document.querySelector('[data-ref]');
            return element ? element.getAttribute('data-ref') : null;
          });

          if (dataRefQR) {
            qrData = dataRefQR;
            console.log(`Session ${this.sessionId}: QR data found via data-ref`);
            break;
          }

          // Method 2: Look for QR code canvas
          const canvasQR = await this.page.evaluate(() => {
            const canvas = document.querySelector('canvas');
            if (canvas && canvas.width > 50 && canvas.height > 50) {
              try {
                const context = canvas.getContext('2d');
                const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
                // Check if canvas has actual content (not just blank)
                const hasContent = imageData.data.some((value, index) => index % 4 < 3 && value !== 255);
                return hasContent ? canvas.toDataURL() : null;
              } catch (e) {
                return null;
              }
            }
            return null;
          });

          if (canvasQR && canvasQR.startsWith('data:image')) {
            qrData = canvasQR;
            console.log(`Session ${this.sessionId}: QR data found via canvas`);
            break;
          }

          // Method 3: Take screenshot of QR area if element exists
          const qrCodeElement = await this.page.$('div[data-ref]');
          if (qrCodeElement) {
            try {
              const boundingBox = await qrCodeElement.boundingBox();
              if (boundingBox && boundingBox.width > 100 && boundingBox.height > 100) {
                const screenshot = await qrCodeElement.screenshot({
                  encoding: 'base64',
                  type: 'png'
                });
                qrData = `data:image/png;base64,${screenshot}`;
                console.log(`Session ${this.sessionId}: QR data found via element screenshot`);
                break;
              }
            } catch (e) {
              console.log(`Screenshot attempt failed: ${e.message}`);
            }
          }

          // Method 4: General QR area screenshot (fallback)
          if (attempts >= 4) {
            try {
              // Try to find the QR area by looking for common WhatsApp Web selectors
              const qrArea = await this.page.evaluate(() => {
                const selectors = [
                  '[data-ref]',
                  'canvas',
                  '.qr-code',
                  '[class*="qr"]',
                  '[class*="QR"]'
                ];

                for (const selector of selectors) {
                  const element = document.querySelector(selector);
                  if (element) {
                    const rect = element.getBoundingClientRect();
                    if (rect.width > 50 && rect.height > 50) {
                      return {
                        x: Math.max(0, rect.left - 20),
                        y: Math.max(0, rect.top - 20),
                        width: Math.min(400, rect.width + 40),
                        height: Math.min(400, rect.height + 40)
                      };
                    }
                  }
                }

                // Fallback to center area
                return { x: 100, y: 100, width: 300, height: 300 };
              });

              const screenshot = await this.page.screenshot({
                encoding: 'base64',
                type: 'png',
                clip: qrArea
              });
              qrData = `data:image/png;base64,${screenshot}`;
              console.log(`Session ${this.sessionId}: QR data found via area screenshot`);
              break;
            } catch (e) {
              console.log(`Area screenshot failed: ${e.message}`);
            }
          }

        } catch (error) {
          console.log(`QR code detection attempt ${attempts} failed: ${error.message}`);
        }

        // Wait before next attempt (shorter intervals)
        await this.page.waitForTimeout(1500);
      }

      if (qrData) {
        if (qrData.startsWith('data:image')) {
          this.qrCode = qrData;
        } else {
          try {
            // Generate QR code from data-ref value
            this.qrCode = await QRCode.toDataURL(qrData);
          } catch (qrGenError) {
            console.error(`Failed to generate QR code: ${qrGenError.message}`);
            this.qrCode = 'ERROR_GENERATING_QR';
          }
        }

        console.log(`Session ${this.sessionId}: QR code generated successfully`);
        await this.waitForConnection();
      } else {
        console.log(`Session ${this.sessionId}: Could not extract QR code after ${attempts} attempts`);

        // Try a final screenshot attempt before giving up
        try {
          const finalScreenshot = await this.page.screenshot({
            encoding: 'base64',
            type: 'png',
            clip: { x: 50, y: 50, width: 400, height: 400 }
          });
          this.qrCode = `data:image/png;base64,${finalScreenshot}`;
          console.log(`Session ${this.sessionId}: Using final screenshot as QR code`);
        } catch (finalError) {
          console.log(`Final screenshot failed: ${finalError.message}`);
          this.qrCode = 'QR_CODE_NOT_AVAILABLE';
        }

        // Still try to wait for connection in case user scans from another source
        await this.waitForConnection();
      }
    } catch (error) {
      console.error(`Authentication failed for session ${this.sessionId}:`, error);
      this.qrCode = 'ERROR_GENERATING_QR';
      throw error;
    }
  }

  async waitForConnection() {
    console.log(`Session ${this.sessionId}: Waiting for connection`);
    
    try {
      let connected = false;
      const startTime = Date.now();
      const timeout = 60000; // 60 seconds

      while (!connected && (Date.now() - startTime) < timeout) {
        try {
          // More specific check - look for elements that only exist when truly connected
          const isReallyConnected = await this.page.evaluate(() => {
            // Check for multiple indicators of successful connection
            const chatList = document.querySelector('[data-testid="chat-list"]');
            const searchInput = document.querySelector('[data-testid="chat-list-search"]');
            const userProfile = document.querySelector('[data-testid="user-avatar"]');
            const mainArea = document.querySelector('#main');
            const sidePanel = document.querySelector('#side');
            
            // Also check for QR code presence - if still there, not connected
            const qrCode = document.querySelector('[data-ref]') || document.querySelector('canvas[style*="cursor: pointer"]');
            
            // Check for loading states that indicate connection is in progress
            const loadingStates = document.querySelector('[data-testid="startup-screen"]') ||
                                 document.querySelector('[data-testid="intro-md-beta-logo-dark"]') ||
                                 document.querySelector('[data-testid="intro-md-beta-logo-light"]') ||
                                 document.querySelector('.landing-wrapper');
            
            // Must have chat interface elements AND no QR code AND not in loading state
            const hasMainInterface = chatList || (searchInput && (mainArea || sidePanel));
            const noQrCode = !qrCode || (qrCode && qrCode.style.display === 'none');
            const notLoading = !loadingStates;
            
            // Additional check - look for specific WhatsApp Web loaded state
            const isLoaded = document.readyState === 'complete' && 
                            (document.querySelector('[data-testid="conversation-panel-wrapper"]') || 
                             document.querySelector('._2nmDZ') ||
                             document.querySelector('div[data-animate-dropdown]') ||
                             document.querySelector('[data-testid="default-user"]') ||
                             sidePanel);
            
            // More lenient check - if we have side panel or main area and no QR, likely connected
            const basicConnection = (sidePanel || mainArea) && noQrCode && notLoading;
            
            return (hasMainInterface && noQrCode && isLoaded) || basicConnection;
          });

          if (isReallyConnected) {
            connected = true;
            break;
          }
          
          // Check if we're stuck on QR code screen and try to extract it
          const qrCodeStillPresent = await this.page.evaluate(() => {
            const qrElement = document.querySelector('[data-ref]');
            const canvas = document.querySelector('canvas');

            if (qrElement) {
              return { hasQr: true, dataRef: qrElement.getAttribute('data-ref') };
            }

            if (canvas && canvas.width > 50 && canvas.height > 50) {
              try {
                const context = canvas.getContext('2d');
                const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
                const hasContent = imageData.data.some((value, index) => index % 4 < 3 && value !== 255);
                return { hasQr: true, canvasData: hasContent ? canvas.toDataURL() : null };
              } catch (e) {
                return { hasQr: true, canvasData: null };
              }
            }

            return { hasQr: false };
          });

          if (qrCodeStillPresent.hasQr) {
            console.log(`Session ${this.sessionId}: Still showing QR code, waiting for scan...`);

            // If we don't have a valid QR code yet, try to extract it now
            if (this.qrCode === 'QR_CODE_PENDING') {
              try {
                if (qrCodeStillPresent.dataRef) {
                  this.qrCode = await QRCode.toDataURL(qrCodeStillPresent.dataRef);
                  console.log(`Session ${this.sessionId}: QR code extracted via data-ref during connection wait`);
                } else if (qrCodeStillPresent.canvasData) {
                  this.qrCode = qrCodeStillPresent.canvasData;
                  console.log(`Session ${this.sessionId}: QR code extracted via canvas during connection wait`);
                } else {
                  // Take a screenshot as fallback
                  const screenshot = await this.page.screenshot({
                    encoding: 'base64',
                    type: 'png',
                    clip: { x: 50, y: 50, width: 350, height: 350 }
                  });
                  this.qrCode = `data:image/png;base64,${screenshot}`;
                  console.log(`Session ${this.sessionId}: QR code extracted via screenshot during connection wait`);
                }
              } catch (extractError) {
                console.log(`Session ${this.sessionId}: Failed to extract QR during connection wait: ${extractError.message}`);
              }
            }
          }
          
        } catch (e) {
          console.log(`Session ${this.sessionId}: Connection check error: ${e.message}`);
        }
        
        if (!connected) {
          await this.page.waitForTimeout(3000); // Wait 3 seconds before retrying
        }
      }

      if (connected) {
        this.isConnected = true;
        console.log(`Session ${this.sessionId}: Connected successfully - WhatsApp Web is ready`);

        // Update session metadata
        await SessionUtils.updateSessionMetadata(this.sessionId, {
          connectedAt: new Date().toISOString(),
          connectionVerified: true,
          isConnected: true
        });
      } else {
        console.log(`Session ${this.sessionId}: Connection timeout after ${timeout}ms - QR code may need to be scanned`);
        this.isConnected = false;
      }
    } catch (error) {
      console.error(`Connection error for session ${this.sessionId}:`, error);
      this.isConnected = false;
    }
  }

  validatePhoneNumber(phoneNumber) {
    const cleanNumber = phoneNumber.replace(/[^\d]/g, '');
    
    // Basic validation - must be 7-15 digits for international numbers
    if (cleanNumber.length < 7 || cleanNumber.length > 15) {
      return { isValid: false, error: 'Phone number must be 7-15 digits long' };
    }
    
    // Check for obviously invalid patterns
    if (cleanNumber.match(/^0+$/) || cleanNumber.match(/^1+$/)) {
      return { isValid: false, error: 'Invalid phone number pattern' };
    }
    
    return { isValid: true, cleanNumber };
  }

  async sendMessage(phoneNumber, message) {
    if (!this.isConnected) {
      throw new Error('Session not connected');
    }
    
    // Validate phone number first
    const validation = this.validatePhoneNumber(phoneNumber);
    if (!validation.isValid) {
      throw new Error(`Invalid phone number: ${validation.error}`);
    }
    
    const cleanNumber = validation.cleanNumber;
    
    // Update last activity
    this.lastActivity = Date.now();

    try {
      const url = `https://web.whatsapp.com/send?phone=${cleanNumber}&text=${encodeURIComponent(message)}`;
      
      await this.page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
      
      // Wait for page to load and check for errors
      await this.page.waitForTimeout(3000);
      
      // Check if there's an error message (invalid number)
      const hasError = await this.page.evaluate(() => {
        const errorMessages = [
          'Phone number shared via url is invalid',
          'The phone number is not valid',
          'Invalid phone number',
          'This phone number is not valid'
        ];
        
        const pageText = document.body.innerText.toLowerCase();
        return errorMessages.some(error => pageText.includes(error.toLowerCase()));
      });
      
      if (hasError) {
        throw new Error('Invalid phone number - WhatsApp rejected the number');
      }
      
      // Define all available selectors
      const allSelectors = [
        '[data-testid="send"]',
        '[data-testid="compose-btn-send"]',
        'button[aria-label*="Send"]',
        'span[data-icon="send"]',
        '[title*="Send"]',
        'button[type="submit"]'
      ];

      // Prioritize last successful selector if available
      let sendButtonSelectors;
      if (this.lastSuccessfulSendSelector) {
        // Put the last successful selector first, then the rest
        sendButtonSelectors = [
          this.lastSuccessfulSendSelector,
          ...allSelectors.filter(s => s !== this.lastSuccessfulSendSelector)
        ];
      } else {
        sendButtonSelectors = [...allSelectors];
      }

      let buttonFound = false;
      let sendAttempted = false;
      let successfulSelector = null;

      for (const selector of sendButtonSelectors) {
        try {
          await this.page.waitForSelector(selector, { timeout: 5000 });
          await this.randomDelay(1000, 2000);
          await this.page.click(selector);
          buttonFound = true;
          sendAttempted = true;
          successfulSelector = selector;
          console.log(`Send button clicked using selector: ${selector}`);
          break;
        } catch (e) {
          console.log(`Selector ${selector} not found, trying next...`);
          continue;
        }
      }

      // Update last successful selector for future use
      if (successfulSelector) {
        this.lastSuccessfulSendSelector = successfulSelector;
      }
      
      if (!buttonFound) {
        // Try keyboard shortcut as final fallback
        try {
          await this.page.keyboard.press('Enter');
          console.log(`Used Enter key as fallback for sending message`);
          sendAttempted = true;
        } catch (e) {
          throw new Error('Could not find send button or send message');
        }
      }
      
      if (!sendAttempted) {
        throw new Error('Failed to send message - no send method worked');
      }
      
      // Wait a bit longer and check for send confirmation
      await this.randomDelay(3000, 5000);
      
      // Check if message was actually sent by looking for message in chat
      const messageSent = await this.page.evaluate((messageText) => {
        // Look for the sent message in chat
        const messageElements = document.querySelectorAll('[data-testid="msg-container"]');
        const lastMessages = Array.from(messageElements).slice(-3); // Check last 3 messages
        
        return lastMessages.some(element => {
          const text = element.innerText || element.textContent;
          return text && text.includes(messageText);
        });
      }, message.substring(0, 50)); // Check first 50 chars of message
      
      const finalStatus = messageSent ? 'delivered' : 'sent';
      
      console.log(`Message ${finalStatus} to ${phoneNumber} via session ${this.sessionId}`);
      
      // Update session metadata and history
      const metadata = await SessionUtils.getSessionMetadata(this.sessionId);
      const messageHistory = metadata?.messageHistory || [];
      
      // Add new message to history
      messageHistory.push({
        phoneNumber,
        message,
        timestamp: new Date().toISOString(),
        status: finalStatus
      });
      
      // Keep only last 100 messages
      const recentHistory = messageHistory.slice(-100);
      
      await SessionUtils.updateSessionMetadata(this.sessionId, {
        lastMessageSent: new Date().toISOString(),
        totalMessagesSent: (metadata?.totalMessagesSent || 0) + 1,
        messageHistory: recentHistory
      });
      
      return { success: true, sessionId: this.sessionId, status: finalStatus };
    } catch (error) {
      console.error(`Failed to send message to ${phoneNumber} via session ${this.sessionId}:`, error.message);
      
      // Update history with failed status
      try {
        const metadata = await SessionUtils.getSessionMetadata(this.sessionId);
        const messageHistory = metadata?.messageHistory || [];
        
        messageHistory.push({
          phoneNumber,
          message,
          timestamp: new Date().toISOString(),
          status: 'failed',
          error: error.message
        });
        
        const recentHistory = messageHistory.slice(-100);
        
        await SessionUtils.updateSessionMetadata(this.sessionId, {
          messageHistory: recentHistory,
          totalMessagesFailed: (metadata?.totalMessagesFailed || 0) + 1
        });
      } catch (metadataError) {
        console.error('Failed to update metadata for failed message:', metadataError);
      }
      
      return { success: false, error: error.message, sessionId: this.sessionId };
    }
  }

  async randomDelay(min, max) {
    const delay = Math.floor(Math.random() * (max - min + 1)) + min;
    await this.page.waitForTimeout(delay);
  }

  async close() {
    try {
      // Stop keep-alive
      if (this.keepAliveInterval) {
        clearInterval(this.keepAliveInterval);
      }
      
      // Close browser
      if (this.browser) {
        await this.browser.close();
        console.log(`Session ${this.sessionId} closed`);
      }
      
      // Update metadata
      await SessionUtils.updateSessionMetadata(this.sessionId, {
        browserClosed: true,
        closedAt: new Date().toISOString()
      });
    } catch (error) {
      console.error(`Error closing session ${this.sessionId}:`, error);
    }
  }

  async getStatus() {
    // Check real-time connection status
    if (this.page && !this.page.isClosed()) {
      try {
        const actuallyConnected = await this.page.evaluate(() => {
          const chatList = document.querySelector('[data-testid="chat-list"]');
          const qrCode = document.querySelector('[data-ref]') || document.querySelector('canvas[style*="cursor: pointer"]');
          const mainInterface = document.querySelector('#main');
          const sidePanel = document.querySelector('#side');
          
          // Check for loading states
          const loadingStates = document.querySelector('[data-testid="startup-screen"]') ||
                               document.querySelector('[data-testid="intro-md-beta-logo-dark"]') ||
                               document.querySelector('[data-testid="intro-md-beta-logo-light"]') ||
                               document.querySelector('.landing-wrapper');
          
          const hasMainInterface = chatList || mainInterface || sidePanel;
          const noQrCode = !qrCode || (qrCode && qrCode.style.display === 'none');
          const notLoading = !loadingStates;
          
          return hasMainInterface && noQrCode && notLoading;
        });
        
        // Update connection status if it changed
        if (actuallyConnected !== this.isConnected) {
          this.isConnected = actuallyConnected;
          console.log(`Session ${this.sessionId}: Connection status updated to ${actuallyConnected}`);
        }
      } catch (e) {
        // Page might be closed or error occurred
        this.isConnected = false;
      }
    }
    
    return {
      sessionId: this.sessionId,
      isConnected: this.isConnected,
      qrCode: this.qrCode,
      hasQrCode: !!this.qrCode && this.qrCode !== 'QR_CODE_PENDING',
      userAgent: this.userAgent,
      lastActivity: new Date(this.lastActivity).toISOString(),
      uptime: Date.now() - this.lastActivity,
      needsQrScan: this.qrCode === 'QR_CODE_PENDING' || (!this.isConnected && !!this.qrCode)
    };
  }
  
  startKeepAlive() {
    // Keep session alive and monitor connection state
    this.keepAliveInterval = setInterval(async () => {
      try {
        if (this.page && !this.page.isClosed()) {
          // Check current connection status
          const connectionStatus = await this.checkConnectionStatus();

          if (connectionStatus.isConnected !== this.isConnected) {
            console.log(`Session ${this.sessionId}: Connection status changed from ${this.isConnected} to ${connectionStatus.isConnected}`);
            this.isConnected = connectionStatus.isConnected;

            if (!this.isConnected) {
              // Session disconnected - need to regenerate QR code
              console.log(`Session ${this.sessionId}: Session disconnected, regenerating QR code...`);
              await this.regenerateQRCode();
            } else {
              // Session reconnected - clear QR code
              console.log(`Session ${this.sessionId}: Session reconnected, clearing QR code`);
              this.qrCode = null;
            }
          }

          if (this.isConnected) {
            // Perform minimal activity to keep session alive
            await this.page.evaluate(() => {
              // Send heartbeat to WhatsApp Web
              if (window.Store && window.Store.Conn) {
                window.Store.Conn.sendPresenceAvailable();
              }
            }).catch(() => {});
          }

          this.lastActivity = Date.now();

          // Update session metadata
          await SessionUtils.updateSessionMetadata(this.sessionId, {
            lastHeartbeat: new Date().toISOString(),
            isConnected: this.isConnected,
            qrCodeStatus: this.qrCode ? 'available' : 'not_needed'
          });
        }
      } catch (error) {
        console.error(`Keep-alive error for session ${this.sessionId}:`, error.message);
      }
    }, 30000); // Every 30 seconds for better monitoring
  }
  
  async checkConnectionStatus() {
    try {
      if (!this.page || this.page.isClosed()) {
        return { isConnected: false, reason: 'page_closed' };
      }

      const connectionCheck = await this.page.evaluate(() => {
        // Check for multiple indicators of successful connection
        const chatList = document.querySelector('[data-testid="chat-list"]');
        const searchInput = document.querySelector('[data-testid="chat-list-search"]');
        const userProfile = document.querySelector('[data-testid="user-avatar"]');
        const mainArea = document.querySelector('#main');
        const sidePanel = document.querySelector('#side');

        // Check for QR code presence - if still there, not connected
        const qrCode = document.querySelector('[data-ref]') || document.querySelector('canvas[style*="cursor: pointer"]');

        // Check for loading states
        const loadingStates = document.querySelector('[data-testid="startup-screen"]') ||
                             document.querySelector('[data-testid="intro-md-beta-logo-dark"]') ||
                             document.querySelector('[data-testid="intro-md-beta-logo-light"]') ||
                             document.querySelector('.landing-wrapper');

        // Check for disconnect/error messages
        const disconnectMessages = document.querySelector('[data-testid="alert-phone-battery-low"]') ||
                                  document.querySelector('[data-testid="alert-phone"]') ||
                                  document.querySelector('div[data-animate-modal-popup="true"]');

        const hasMainInterface = chatList || (searchInput && (mainArea || sidePanel));
        const noQrCode = !qrCode || (qrCode && qrCode.style.display === 'none');
        const notLoading = !loadingStates;
        const noDisconnectAlert = !disconnectMessages;

        const basicConnection = (sidePanel || mainArea) && noQrCode && notLoading && noDisconnectAlert;

        return {
          isConnected: basicConnection,
          hasQrCode: !!qrCode,
          hasMainInterface,
          hasDisconnectAlert: !!disconnectMessages,
          isLoading: !!loadingStates
        };
      });

      return connectionCheck;
    } catch (error) {
      console.error(`Connection check failed for session ${this.sessionId}:`, error.message);
      return { isConnected: false, reason: 'check_failed' };
    }
  }

  async regenerateQRCode() {
    try {
      console.log(`Session ${this.sessionId}: Attempting to regenerate QR code...`);
      this.qrCode = 'QR_CODE_PENDING';

      // Navigate back to WhatsApp Web to trigger QR generation
      await this.page.goto('https://web.whatsapp.com', {
        waitUntil: 'networkidle0',
        timeout: 30000
      });

      // Wait a bit for page to load
      await this.page.waitForTimeout(5000);

      // Try to extract QR code using the same logic as handleAuthentication
      let qrData = null;
      let attempts = 0;
      const maxAttempts = 5;

      while (!qrData && attempts < maxAttempts) {
        attempts++;

        try {
          // Method 1: Look for data-ref attribute
          const dataRefQR = await this.page.evaluate(() => {
            const element = document.querySelector('[data-ref]');
            return element ? element.getAttribute('data-ref') : null;
          });

          if (dataRefQR) {
            this.qrCode = await QRCode.toDataURL(dataRefQR);
            console.log(`Session ${this.sessionId}: QR code regenerated via data-ref`);
            return true;
          }

          // Method 2: Look for QR code canvas
          const canvasQR = await this.page.evaluate(() => {
            const canvas = document.querySelector('canvas');
            if (canvas && canvas.width > 50 && canvas.height > 50) {
              try {
                const context = canvas.getContext('2d');
                const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
                const hasContent = imageData.data.some((value, index) => index % 4 < 3 && value !== 255);
                return hasContent ? canvas.toDataURL() : null;
              } catch (e) {
                return null;
              }
            }
            return null;
          });

          if (canvasQR) {
            this.qrCode = canvasQR;
            console.log(`Session ${this.sessionId}: QR code regenerated via canvas`);
            return true;
          }

        } catch (error) {
          console.log(`QR regeneration attempt ${attempts} failed: ${error.message}`);
        }

        await this.page.waitForTimeout(2000);
      }

      // If we couldn't get QR code, take a screenshot as fallback
      try {
        const screenshot = await this.page.screenshot({
          encoding: 'base64',
          type: 'png',
          clip: { x: 50, y: 50, width: 350, height: 350 }
        });
        this.qrCode = `data:image/png;base64,${screenshot}`;
        console.log(`Session ${this.sessionId}: QR code regenerated via screenshot`);
        return true;
      } catch (screenshotError) {
        console.error(`Failed to regenerate QR code for session ${this.sessionId}:`, screenshotError.message);
        this.qrCode = 'QR_CODE_NOT_AVAILABLE';
        return false;
      }

    } catch (error) {
      console.error(`QR regeneration failed for session ${this.sessionId}:`, error.message);
      this.qrCode = 'ERROR_GENERATING_QR';
      return false;
    }
  }

  getSessionInfo() {
    return {
      sessionId: this.sessionId,
      isConnected: this.isConnected,
      lastActivity: this.lastActivity,
      qrCode: this.qrCode,
      needsQrScan: !this.isConnected && (this.qrCode && this.qrCode !== 'QR_CODE_NOT_AVAILABLE' && this.qrCode !== 'ERROR_GENERATING_QR')
    };
  }

  async cleanup() {
    await this.close();
    await SessionUtils.cleanupSessionDirectory(this.sessionId);
  }
}