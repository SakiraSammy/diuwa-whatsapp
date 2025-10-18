class WhatsAppDashboard {
    constructor() {
        this.sessions = [];
        this.messageHistory = [];

        // Wait for auth manager to be initialized
        document.addEventListener('DOMContentLoaded', () => {
            if (window.authManager && window.authManager.isAuthenticated()) {
                this.loadSessions();
            }
        });

        // Auto refresh sessions every 10 seconds
        setInterval(() => {
            if (window.authManager && window.authManager.isAuthenticated()) {
                this.loadSessions();
            }
        }, 10000);
    }

    async login() {
        const username = document.getElementById('username').value;
        const password = document.getElementById('password').value;
        const errorDiv = document.getElementById('loginError');

        if (!username || !password) {
            this.showError('Please enter both username and password', 'loginError');
            return;
        }

        // Simple authentication (in production, this should be server-side)
        if (username === 'admin' && password === 'Wh@ts4pp!Bulk#2024$') {
            this.isLoggedIn = true;
            this.currentUser = username;
            localStorage.setItem('whatsapp_logged_in', 'true');
            localStorage.setItem('whatsapp_user', username);
            
            errorDiv.style.display = 'none';
            this.showDashboard();
            this.loadSessions();
            this.showAlert('Login successful!', 'success');
        } else {
            this.showError('Invalid username or password', 'loginError');
        }
    }

    logout() {
        this.isLoggedIn = false;
        this.currentUser = null;
        localStorage.removeItem('whatsapp_logged_in');
        localStorage.removeItem('whatsapp_user');
        
        document.getElementById('loginSection').style.display = 'block';
        document.getElementById('dashboard').style.display = 'none';
        
        // Clear form data
        document.getElementById('username').value = '';
        document.getElementById('password').value = '';
    }

    showDashboard() {
        document.getElementById('loginSection').style.display = 'none';
        document.getElementById('dashboard').style.display = 'grid';
    }

    showTab(tabName) {
        // Hide all tabs
        document.querySelectorAll('.tab-content').forEach(tab => {
            tab.classList.remove('active');
        });

        // Remove active class from all buttons
        document.querySelectorAll('.tab-button').forEach(btn => {
            btn.classList.remove('active');
        });

        // Show selected tab
        document.getElementById(tabName + 'Tab').classList.add('active');
        event.target.classList.add('active');

        // Auto-load data for specific tabs
        if (tabName === 'campaigns') {
            this.loadBulkCampaigns();
        } else if (tabName === 'reports') {
            this.loadBulkStats();
        } else if (tabName === 'settings') {
            this.loadSystemInfo();
        }
    }

    async createSession() {
        const sessionName = document.getElementById('sessionName').value || 'session';
        
        try {
            const response = await window.authManager.apiRequest('/api/sessions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ sessionId: sessionName })
            });
            
            const data = await response.json();
            
            if (data.success) {
                this.showAlert(`Session created: ${data.session.sessionId}`, 'success');
                document.getElementById('sessionName').value = '';
                this.loadSessions();
            } else {
                this.showAlert(`Error: ${data.error}`, 'error');
            }
        } catch (error) {
            this.showAlert(`Error: ${error.message}`, 'error');
        }
    }

    async loadSessions() {
        try {
            if (!window.authManager) {
                console.error('AuthManager not initialized yet');
                return;
            }
            const response = await window.authManager.apiRequest('/api/sessions');
            const data = await response.json();
            
            if (data.success) {
                this.sessions = data.sessions;
                this.updateSessionsList();
                this.updateSessionSelectors();
            }
        } catch (error) {
            console.error('Error loading sessions:', error);
            // Don't show alert for rate limiting errors to avoid spam
            if (!error.message.includes('Too many requests')) {
                this.showAlert('Failed to load sessions: ' + error.message, 'error');
            }
        }
    }

    updateSessionsList() {
        const sessionsList = document.getElementById('sessionsList');
        const header = '<h3 style="margin: 30px 0 15px 0;">Active Sessions</h3>';
        
        if (this.sessions.length === 0) {
            sessionsList.innerHTML = header + '<p style="color: #666; text-align: center;">No active sessions</p>';
            return;
        }

        // Sort sessions: connected first, then disconnected
        const sortedSessions = [...this.sessions].sort((a, b) => {
            if (a.isConnected && !b.isConnected) return -1;
            if (!a.isConnected && b.isConnected) return 1;
            return 0;
        });

        const sessionsHTML = sortedSessions.map((session, index) => {
            const statusClass = session.isConnected ? 'connected' : 'disconnected';
            const statusIndicator = session.isConnected ?
                '<span class="status-indicator status-online"></span><span style="color: var(--text-primary); font-weight: 500;">Online</span>' :
                '<span class="status-indicator status-offline"></span><span style="color: var(--text-secondary);">Offline</span>';
            
            // Enhanced QR scan status message
            let qrInfo = '';
            if (!session.isConnected) {
                if (session.needsQrScan) {
                    qrInfo = '<p style="color: #f5576c; font-size: 12px; margin-top: 8px; font-weight: 500;">⚠️ QR scan required</p>';
                } else if (session.qrCode === 'QR_CODE_PENDING') {
                    qrInfo = '<p style="color: #fdcb6e; font-size: 12px; margin-top: 8px; font-weight: 500;">⏳ Generating QR code...</p>';
                } else if (session.qrCode === 'ERROR_GENERATING_QR' || session.qrCode === 'QR_CODE_NOT_AVAILABLE') {
                    qrInfo = '<p style="color: #e17055; font-size: 12px; margin-top: 8px; font-weight: 500;">❌ QR generation failed</p>';
                } else {
                    qrInfo = '<p style="color: #00b894; font-size: 12px; margin-top: 8px; font-weight: 500;">🔄 Attempting to reconnect...</p>';
                }
            }

            return `
                <div class="session-card ${statusClass} floating-element" style="animation-delay: ${index * 0.1}s;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <strong style="color: var(--text-primary); font-size: 1em;">${session.sessionId}</strong>
                        <div style="display: flex; align-items: center; gap: 6px;">
                            ${statusIndicator}
                        </div>
                    </div>
                    <p style="font-size: 10px; color: var(--text-secondary); margin-bottom: 6px; opacity: 0.8;">
                        📅 ${new Date(session.lastActivity).toLocaleString()}
                    </p>
                    ${qrInfo}
                    <div style="margin-top: 15px; display: flex; flex-direction: column; gap: 8px;">
                        ${!session.isConnected ? (() => {
                            // Priority: Check if QR scan is specifically needed
                            if (session.needsQrScan) {
                                return `<button class="btn btn-success" onclick="dashboard.showQRCode('${session.sessionId}')"
                                        style="font-size: 11px; padding: 8px 12px; width: 100%;">
                                    🔗 Get QR Code
                                </button>`;
                            } else if (session.qrCode && session.qrCode !== 'QR_CODE_PENDING' && session.qrCode !== 'ERROR_GENERATING_QR' && session.qrCode !== 'QR_CODE_NOT_AVAILABLE') {
                                // QR code is ready - show "Show QR" button
                                return `<button class="btn btn-success" onclick="dashboard.showQRCode('${session.sessionId}')"
                                        style="font-size: 11px; padding: 8px 12px; width: 100%;">
                                    📱 Show QR Code
                                </button>`;
                            } else if (session.qrCode === 'QR_CODE_PENDING') {
                                // QR code is being generated - show loading button
                                return `<button class="btn btn-secondary" disabled
                                        style="font-size: 11px; padding: 8px 12px; width: 100%; opacity: 0.7;">
                                    ⏳ Generating QR Code...
                                </button>`;
                            } else if (session.qrCode === 'ERROR_GENERATING_QR' || session.qrCode === 'QR_CODE_NOT_AVAILABLE') {
                                // QR generation failed - show retry button
                                return `<button class="btn btn-warning" onclick="dashboard.regenerateQR('${session.sessionId}')"
                                        style="font-size: 11px; padding: 8px 12px; width: 100%;">
                                    🔄 Retry QR Code
                                </button>`;
                            } else {
                                // No QR code yet - show "Get QR" button for new sessions
                                return `<button class="btn btn-success" onclick="dashboard.showQRCode('${session.sessionId}')"
                                        style="font-size: 11px; padding: 8px 12px; width: 100%;">
                                    🔗 Get QR Code
                                </button>`;
                            }
                        })() : ''}
                        <button class="btn btn-warning" onclick="dashboard.deleteSession('${session.sessionId}')"
                                style="font-size: 10px; padding: 6px 12px; width: 100%;">
                            🗑️ Remove Session
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        sessionsList.innerHTML = header + sessionsHTML;
    }

    updateSessionSelectors() {
        const selectors = ['selectedSession', 'historySession', 'bulkSession', 'campaignSession', 'reportSession'];

        selectors.forEach(selectorId => {
            const selector = document.getElementById(selectorId);
            if (!selector) return; // Skip if selector doesn't exist

            const currentValue = selector.value; // Remember current selection

            // Set appropriate placeholder text
            const placeholderText = selectorId === 'campaignSession' || selectorId === 'reportSession'
                ? (selectorId === 'reportSession' ? 'All sessions' : 'All sessions')
                : 'Select a session';

            selector.innerHTML = `<option value="">${placeholderText}</option>`;

            // Sort sessions: connected first, then disconnected
            const sortedSessions = [...this.sessions].sort((a, b) => {
                if (a.isConnected && !b.isConnected) return -1;
                if (!a.isConnected && b.isConnected) return 1;
                return 0;
            });

            sortedSessions.forEach(session => {
                const option = document.createElement('option');
                option.value = session.sessionId;
                option.textContent = `${session.sessionId} ${session.isConnected ? '✅' : '❌'}`;
                selector.appendChild(option);
            });

            // Restore previous selection if it still exists
            if (currentValue && this.sessions.find(s => s.sessionId === currentValue)) {
                selector.value = currentValue;

                // Update terminal history for selectedSession
                if (selectorId === 'selectedSession') {
                    this.updateTerminalHistory(currentValue);
                }
            }
        });

        // Add event listener to selectedSession dropdown for terminal history
        const selectedSessionDropdown = document.getElementById('selectedSession');
        if (selectedSessionDropdown && !selectedSessionDropdown.hasAttribute('data-listener-added')) {
            selectedSessionDropdown.addEventListener('change', (e) => {
                this.updateTerminalHistory(e.target.value);
            });
            selectedSessionDropdown.setAttribute('data-listener-added', 'true');
        }
    }

    async deleteSession(sessionId) {
        if (!confirm(`Delete session ${sessionId}?`)) return;
        
        try {
            const response = await window.authManager.apiRequest(`/api/sessions/${sessionId}`, {
                method: 'DELETE'
            });
            
            const data = await response.json();
            
            if (data.success) {
                this.showAlert(`Session ${sessionId} deleted`, 'success');
                this.loadSessions();
            } else {
                this.showAlert(`Error: ${data.error}`, 'error');
            }
        } catch (error) {
            this.showAlert(`Error: ${error.message}`, 'error');
        }
    }

    async sendMessage() {
        const sessionId = document.getElementById('selectedSession').value;
        const phoneNumber = document.getElementById('phoneNumber').value;
        const message = document.getElementById('messageText').value;
        
        if (!sessionId || !phoneNumber || !message) {
            this.showAlert('Please fill all fields', 'error');
            return;
        }
        
        // Show progress indicators
        this.showSendProgress();
        
        try {
            const response = await window.authManager.apiRequest('/api/messages/test', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    sessionId,
                    phoneNumber,
                    message
                })
            });
            
            const data = await response.json();
            
            if (data.success) {
                // Show actual status from server response
                const actualStatus = data.result?.status || 'sent';
                if (actualStatus === 'delivered') {
                    this.showDeliveryStatus('✅ Message delivered successfully!', 'delivered');
                } else {
                    this.showDeliveryStatus('📤 Message sent (delivery pending)', 'sent');
                }
                
                // Clear form but keep session selected
                document.getElementById('phoneNumber').value = '';
                document.getElementById('messageText').value = '';
                
                // Add to local history with actual status
                this.addToLocalHistory(sessionId, phoneNumber, message, actualStatus);
                
                // Update terminal history if this is the selected session
                const selectedSession = document.getElementById('selectedSession').value; 
                if (selectedSession === sessionId) {
                    this.updateTerminalHistory(sessionId);
                }
            } else {
                // Check if it's a validation error vs sending error
                if (data.error.includes('Invalid phone number')) {
                    this.showDeliveryStatus(`❌ Invalid phone number: ${data.error}`, 'failed');
                } else {
                    this.showDeliveryStatus(`❌ Send failed: ${data.error}`, 'failed');
                }
            }
        } catch (error) {
            this.showDeliveryStatus(`Error: ${error.message}`, 'failed');
        } finally {
            // Hide progress and re-enable form after 3 seconds
            setTimeout(() => {
                this.hideSendProgress();
            }, 3000);
        }
    }

    async sendBulkMessage() {
        const sessionId = document.getElementById('bulkSession').value;
        const numbers = document.getElementById('bulkNumbers').value.split('\n').filter(n => n.trim());
        const message = document.getElementById('bulkMessage').value;

        if (!sessionId || numbers.length === 0 || !message) {
            this.showAlert('Please fill all fields', 'error');
            return;
        }

        // Generate campaign ID
        const campaignId = `campaign-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

        // Show bulk progress
        this.showBulkProgress(numbers.length);
        this.addBulkStatus(`🚀 Starting bulk campaign: ${campaignId}`, 'info');
        this.addBulkStatus(`📋 Total recipients: ${numbers.length}`, 'info');

        let successCount = 0;
        let failCount = 0;

        for (let i = 0; i < numbers.length; i++) {
            const number = numbers[i];

            // Update progress
            const progress = ((i + 1) / numbers.length) * 100;
            this.updateBulkProgress(progress, `Sending message ${i + 1} of ${numbers.length}...`);

            try {
                const response = await window.authManager.apiRequest('/api/messages/bulk/send', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        sessionId,
                        phoneNumber: number.trim(),
                        message,
                        campaignId
                    })
                });

                const data = await response.json();

                if (data.success) {
                    successCount++;
                    const actualStatus = data.result?.status || 'sent';

                    if (actualStatus === 'delivered') {
                        this.addBulkStatus(`✅ ${number.trim()}: Delivered`, 'delivered');
                    } else {
                        this.addBulkStatus(`📤 ${number.trim()}: Sent (pending)`, 'sending');
                    }
                } else {
                    failCount++;
                    if (data.error.includes('Invalid phone number')) {
                        this.addBulkStatus(`❌ ${number.trim()}: Invalid number`, 'failed');
                    } else {
                        this.addBulkStatus(`❌ ${number.trim()}: Failed - ${data.error}`, 'failed');
                    }
                }

                // Small delay between messages
                await new Promise(resolve => setTimeout(resolve, 2000));
            } catch (error) {
                failCount++;
                this.addBulkStatus(`❌ ${number.trim()}: Error - ${error.message}`, 'failed');
            }
        }

        // Complete bulk campaign tracking
        try {
            await window.authManager.apiRequest('/api/messages/bulk/complete', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    campaignId,
                    successCount,
                    failedCount: failCount
                })
            });
        } catch (error) {
            console.error('Error completing bulk campaign:', error);
        }

        // Complete bulk send
        this.completeBulkSend(successCount, failCount, numbers.length);
        this.addBulkStatus(`📊 Campaign ${campaignId} completed`, 'info');

        // Clear form after completion but keep session selected
        setTimeout(() => {
            document.getElementById('bulkNumbers').value = '';
            document.getElementById('bulkMessage').value = '';
            this.hideBulkProgress();
        }, 5000);
    }

    async addToLocalHistory(sessionId, phoneNumber, message, status = 'sent') {
        // The message is now saved to database by the server,
        // so we just need to refresh the views

        // Refresh history if viewing current session
        const currentHistorySession = document.getElementById('historySession').value;
        if (currentHistorySession === sessionId) {
            this.loadMessageHistory();
        }

        // Update terminal history if this is the selected session
        const selectedSession = document.getElementById('selectedSession').value;
        if (selectedSession === sessionId) {
            this.updateTerminalHistory(selectedSession);
        }
    }

    async loadMessageHistory() {
        const sessionId = document.getElementById('historySession').value;
        const historyContainer = document.getElementById('messageHistory');

        if (!sessionId) {
            historyContainer.innerHTML = '<p style="text-align: center; color: #666;">Select a session to view message history</p>';
            return;
        }

        try {
            historyContainer.innerHTML = '<p style="text-align: center; color: #666;">Loading message history...</p>';

            const response = await window.authManager.apiRequest(`/api/messages/history/${sessionId}?limit=50`);
            const data = await response.json();

            if (data.success) {
                const sessionMessages = data.history || [];

                if (sessionMessages.length === 0) {
                    historyContainer.innerHTML = '<p style="text-align: center; color: #666;">No messages found for this session</p>';
                    return;
                }

                const messagesHTML = sessionMessages.map(msg => {
                    const statusIcon = {
                        'delivered': '✅',
                        'sent': '📤',
                        'failed': '❌'
                    }[msg.status] || '❓';

                    return `
                        <div class="message-item">
                            <div class="meta">
                                <strong>To:</strong> ${msg.phoneNumber} |
                                <strong>Time:</strong> ${new Date(msg.timestamp).toLocaleString()} |
                                <strong>Status:</strong> ${statusIcon} ${msg.status}
                                ${msg.errorMessage ? `| <span style="color: #e17055;">Error: ${msg.errorMessage}</span>` : ''}
                            </div>
                            <div class="content">${msg.message}</div>
                        </div>
                    `;
                }).join('');

                historyContainer.innerHTML = messagesHTML;
            } else {
                historyContainer.innerHTML = `<p style="color: #e17055; text-align: center;">Error loading history: ${data.error}</p>`;
            }
        } catch (error) {
            console.error('Error loading message history:', error);
            historyContainer.innerHTML = `<p style="color: #e17055; text-align: center;">Error loading history: ${error.message}</p>`;
        }
    }

    showAlert(message, type) {
        const alertsContainer = document.getElementById('alerts');
        const alertDiv = document.createElement('div');
        alertDiv.className = `alert alert-${type}`;
        alertDiv.textContent = message;
        
        alertsContainer.appendChild(alertDiv);
        
        // Auto remove after 5 seconds
        setTimeout(() => {
            if (alertDiv.parentNode) {
                alertDiv.parentNode.removeChild(alertDiv);
            }
        }, 5000);
    }

    showError(message, elementId) {
        const errorDiv = document.getElementById(elementId);
        errorDiv.textContent = message;
        errorDiv.style.display = 'block';
        
        setTimeout(() => {
            errorDiv.style.display = 'none';
        }, 5000);
    }

    // Progress indicator methods
    showSendProgress() {
        const sendButton = document.getElementById('sendButton');
        const progressDiv = document.getElementById('sendProgress');
        const progressFill = progressDiv.querySelector('.progress-fill');
        const progressText = progressDiv.querySelector('.progress-text');
        
        // Disable button
        sendButton.disabled = true;
        sendButton.textContent = 'Sending...';
        
        // Show progress
        progressDiv.style.display = 'block';
        progressText.textContent = 'Sending message...';
        
        // Animate progress bar
        progressFill.style.width = '0%';
        setTimeout(() => {
            progressFill.style.width = '100%';
        }, 100);
    }
    
    showDeliveryStatus(message, status) {
        const deliveryStatus = document.getElementById('deliveryStatus');
        let statusClass, icon;
        
        switch(status) {
            case 'delivered':
                statusClass = 'status-delivered';
                icon = '✅';
                break;
            case 'failed':
                statusClass = 'status-failed';
                icon = '❌';
                break;
            case 'sent':
                statusClass = 'status-sending';
                icon = '📤';
                break;
            default:
                statusClass = 'status-failed';
                icon = '❌';
        }
        
        deliveryStatus.innerHTML = `
            <div class="delivery-status ${statusClass}">
                ${icon} ${message}
            </div>
        `;
        deliveryStatus.style.display = 'block';
    }
    
    hideSendProgress() {
        const sendButton = document.getElementById('sendButton');
        const progressDiv = document.getElementById('sendProgress');
        const deliveryStatus = document.getElementById('deliveryStatus');
        
        // Re-enable button
        sendButton.disabled = false;
        sendButton.textContent = 'Send Message';
        
        // Hide progress
        progressDiv.style.display = 'none';
        deliveryStatus.style.display = 'none';
    }
    
    showBulkProgress(totalMessages) {
        const bulkButton = document.getElementById('bulkSendButton');
        const progressDiv = document.getElementById('bulkProgress');
        const statusDiv = document.getElementById('bulkStatus');
        
        // Disable button
        bulkButton.disabled = true;
        bulkButton.textContent = 'Sending...';
        
        // Show progress
        progressDiv.style.display = 'block';
        statusDiv.style.display = 'block';
        statusDiv.innerHTML = '<h4>Sending Progress:</h4>';
        
        this.updateBulkProgress(0, `Preparing to send ${totalMessages} messages...`);
    }
    
    updateBulkProgress(percentage, text) {
        const progressFill = document.getElementById('bulkProgressFill');
        const progressText = document.getElementById('bulkProgressText');
        
        progressFill.style.width = `${percentage}%`;
        progressText.textContent = text;
    }
    
    addBulkStatus(message, status) {
        const statusDiv = document.getElementById('bulkStatus');
        const statusClass = `status-${status}`;
        
        const statusItem = document.createElement('div');
        statusItem.className = `delivery-status ${statusClass}`;
        statusItem.innerHTML = `<small>${message}</small>`;
        
        statusDiv.appendChild(statusItem);
        
        // Auto-scroll to bottom
        statusDiv.scrollTop = statusDiv.scrollHeight;
    }
    
    completeBulkSend(successCount, failCount, total) {
        this.updateBulkProgress(100, `Completed: ${successCount} delivered, ${failCount} failed`);
        
        const statusDiv = document.getElementById('bulkStatus');
        const summaryDiv = document.createElement('div');
        summaryDiv.className = `delivery-status ${failCount > 0 ? 'status-failed' : 'status-delivered'}`;
        summaryDiv.innerHTML = `
            <strong>📊 Bulk Send Complete:</strong><br>
            ✅ Delivered: ${successCount}<br>
            ❌ Failed: ${failCount}<br>
            📈 Success Rate: ${((successCount / total) * 100).toFixed(1)}%
        `;
        
        statusDiv.appendChild(summaryDiv);
    }
    
    hideBulkProgress() {
        const bulkButton = document.getElementById('bulkSendButton');
        const progressDiv = document.getElementById('bulkProgress');
        const statusDiv = document.getElementById('bulkStatus');
        
        // Re-enable button
        bulkButton.disabled = false;
        bulkButton.textContent = 'Send Bulk Messages';
        
        // Hide progress
        progressDiv.style.display = 'none';
        statusDiv.style.display = 'none';
    }
    
    // Terminal-style message history
    async updateTerminalHistory(sessionId) {
        const terminalDiv = document.getElementById('terminalHistory');
        const sessionNameSpan = document.getElementById('currentSessionName');

        if (!sessionId) {
            sessionNameSpan.textContent = 'No session selected';
            terminalDiv.innerHTML = '<div class="terminal-prompt">Select a session to view message history...</div>';
            return;
        }

        sessionNameSpan.textContent = sessionId;

        try {
            terminalDiv.innerHTML = '<div class="terminal-prompt">Loading...</div>';

            const response = await window.authManager.apiRequest(`/api/messages/history/${sessionId}?limit=20`);
            const data = await response.json();

            if (data.success) {
                const sessionMessages = data.history || [];

                if (sessionMessages.length === 0) {
                    terminalDiv.innerHTML = `
                        <div class="terminal-prompt">[${sessionId}]$ No messages found</div>
                        <div class="terminal-line">Send your first message to see history here...</div>
                    `;
                    return;
                }

                let terminalContent = `<div class="terminal-prompt">[${sessionId}]$ Recent messages:</div>`;

                sessionMessages.forEach((msg, index) => {
                    const timestamp = new Date(msg.timestamp).toLocaleString();
                    const statusClass = msg.status || 'sent';
                    const statusIcon = {
                        'delivered': '\u2713\u2713',
                        'sent': '\u2713',
                        'failed': '\u2717'
                    }[statusClass] || '?';

                    terminalContent += `
                        <div class="terminal-line">
                            <span class="terminal-timestamp">[${timestamp}]</span>
                            <span class="terminal-number">${msg.phoneNumber}</span>
                            <span class="terminal-status ${statusClass}">[${statusIcon} ${statusClass.toUpperCase()}]</span>
                        </div>
                        <div class="terminal-message">"${msg.message.substring(0, 100)}${msg.message.length > 100 ? '...' : ''}"</div>
                        ${msg.errorMessage ? `<div class="terminal-error">ERROR: ${msg.errorMessage}</div>` : ''}
                    `;
                });

                terminalDiv.innerHTML = terminalContent;

                // Auto-scroll to bottom (newest messages)
                terminalDiv.scrollTop = terminalDiv.scrollHeight;
            } else {
                terminalDiv.innerHTML = `<div class="terminal-error">Error loading history: ${data.error}</div>`;
            }
        } catch (error) {
            console.error('Error loading terminal history:', error);
            terminalDiv.innerHTML = `<div class="terminal-error">Error loading history: ${error.message}</div>`;
        }
    }

    async showQRCode(sessionId, retryCount = 0) {
        const maxRetries = 15; // Maximum 30 seconds of retries (15 * 2 seconds)

        try {
            const response = await window.authManager.apiRequest(`/api/sessions/${sessionId}`);
            const data = await response.json();

            if (data.success && data.session) {
                const session = data.session;
                const qrContainer = document.getElementById('qrContainer');
                const qrSection = document.getElementById('qrCodeSection');

                if (session.qrCode && session.qrCode !== 'ERROR_GENERATING_QR' && session.qrCode !== 'QR_CODE_NOT_AVAILABLE') {
                    if (session.qrCode === 'QR_CODE_PENDING') {
                        qrContainer.innerHTML = `
                            <div class="spinner" style="margin: 0 auto 15px;"></div>
                            <p style="color: #fdcb6e; margin-bottom: 15px;">⏳ QR Code generation in progress...</p>
                            <p style="font-size: 12px; color: var(--text-secondary);">Session: ${sessionId}</p>
                            <p style="font-size: 12px; color: var(--text-secondary);">This usually takes 10-30 seconds.</p>
                        `;
                        // Auto-refresh QR code status every 2 seconds with retry limit
                        if (retryCount < maxRetries) {
                            setTimeout(() => {
                                this.showQRCode(sessionId, retryCount + 1);
                            }, 2000);
                        } else {
                            // Timeout reached, show error
                            qrContainer.innerHTML = `
                                <p style="color: #e17055; margin-bottom: 15px;">⏰ QR Code generation timeout</p>
                                <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 15px;">
                                    The session is taking longer than expected to generate a QR code.
                                </p>
                                <button class="btn btn-secondary" onclick="dashboard.showQRCode('${sessionId}', 0)"
                                        style="font-size: 12px; padding: 8px 16px;">
                                    🔄 Try Again
                                </button>
                            `;
                        }
                    } else if (session.qrCode.startsWith('data:image')) {
                        qrContainer.innerHTML = `
                            <img id="qrCodeImg" src="${session.qrCode}" alt="WhatsApp QR Code"
                                 style="max-width: 250px; max-height: 250px; border-radius: 10px; border: 2px solid var(--border-color);" />
                            <p style="margin-top: 15px; color: var(--text-primary); font-size: 14px;">
                                📱 Scan this QR code with WhatsApp on your phone
                            </p>
                            <p style="font-size: 12px; color: var(--text-secondary); margin-top: 8px;">
                                Open WhatsApp → Settings → Linked Devices → Link a Device
                            </p>
                        `;
                    } else {
                        qrContainer.innerHTML = `
                            <p style="color: #e17055; margin-bottom: 15px;">⚠️ QR Code detected but not displayable</p>
                            <p style="font-size: 12px; color: var(--text-secondary);">Try refreshing the session.</p>
                        `;
                    }
                } else {
                    qrContainer.innerHTML = `
                        <p style="color: #e17055; margin-bottom: 15px;">❌ QR Code Not Available</p>
                        <p style="font-size: 12px; color: var(--text-secondary);">
                            Session may be connected or having issues generating QR code.
                        </p>
                    `;
                }

                qrSection.style.display = 'block';
            } else {
                this.showAlert('Failed to load QR Code: ' + (data.error || 'Unknown error'), 'error');
            }
        } catch (error) {
            this.showAlert('Error loading QR Code: ' + error.message, 'error');
        }
    }

    hideQRCode() {
        document.getElementById('qrCodeSection').style.display = 'none';
    }

    async regenerateQR(sessionId) {
        try {
            this.showAlert('Regenerating QR code...', 'info');

            const response = await window.authManager.apiRequest(`/api/sessions/${sessionId}/regenerate-qr`, {
                method: 'POST'
            });

            const data = await response.json();

            if (data.success) {
                this.showAlert('QR code regenerated successfully', 'success');
                // Refresh sessions to show updated QR status
                this.loadSessions();

                // If QR modal is open for this session, refresh it
                const qrSection = document.getElementById('qrCodeSection');
                if (qrSection.style.display === 'block') {
                    setTimeout(() => {
                        this.showQRCode(sessionId);
                    }, 2000);
                }
            } else {
                this.showAlert(`Error regenerating QR code: ${data.error}`, 'error');
            }
        } catch (error) {
            this.showAlert(`Error regenerating QR code: ${error.message}`, 'error');
        }
    }

    // Bulk Campaigns Functions
    async loadBulkCampaigns() {
        try {
            const sessionId = document.getElementById('campaignSession').value;
            const queryParams = sessionId ? `?sessionId=${sessionId}` : '';

            const response = await window.authManager.apiRequest(`/api/bulk/campaigns${queryParams}`);
            const data = await response.json();

            const campaignsList = document.getElementById('campaignsList');

            if (data.success && data.campaigns.length > 0) {
                const campaignsHTML = data.campaigns.map((campaign, index) => {
                    const statusClass = campaign.status === 'completed' ? 'success' : 'warning';
                    const statusIcon = campaign.status === 'completed' ? '✅' : '⏳';

                    return `
                        <div class="campaign-card" style="background: rgba(255, 255, 255, 0.05); border-radius: 12px; padding: 20px; margin-bottom: 15px; cursor: pointer; transition: all 0.2s ease; animation-delay: ${index * 0.1}s;" onclick="dashboard.showCampaignDetails('${campaign.campaignId}')">
                            <div style="display: flex; justify-content: between; align-items: start; margin-bottom: 12px;">
                                <div style="flex: 1;">
                                    <h4 style="color: var(--text-primary); margin: 0 0 8px 0; font-size: 1.1em;">
                                        ${statusIcon} ${campaign.campaignId}
                                    </h4>
                                    <p style="color: var(--text-secondary); font-size: 0.9em; margin: 0;">
                                        Session: ${campaign.sessionId}
                                    </p>
                                </div>
                                <div style="text-align: right;">
                                    <div class="status-indicator status-${statusClass}" style="font-size: 0.8em; padding: 4px 8px; margin-bottom: 8px;">
                                        ${campaign.status.toUpperCase()}
                                    </div>
                                    <p style="color: var(--text-secondary); font-size: 0.8em; margin: 0;">
                                        Success Rate: ${campaign.successRate}%
                                    </p>
                                </div>
                            </div>
                            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 15px; margin-top: 15px;">
                                <div style="text-align: center;">
                                    <div style="color: var(--text-primary); font-weight: 600; font-size: 1.2em;">${campaign.totalRecipients}</div>
                                    <div style="color: var(--text-secondary); font-size: 0.8em;">Total</div>
                                </div>
                                <div style="text-align: center;">
                                    <div style="color: #00b894; font-weight: 600; font-size: 1.2em;">${campaign.successCount}</div>
                                    <div style="color: var(--text-secondary); font-size: 0.8em;">Delivered</div>
                                </div>
                                <div style="text-align: center;">
                                    <div style="color: #e17055; font-weight: 600; font-size: 1.2em;">${campaign.failedCount}</div>
                                    <div style="color: var(--text-secondary); font-size: 0.8em;">Failed</div>
                                </div>
                                <div style="text-align: center;">
                                    <div style="color: var(--text-secondary); font-weight: 600; font-size: 0.9em;">${new Date(campaign.startedAt).toLocaleDateString()}</div>
                                    <div style="color: var(--text-secondary); font-size: 0.8em;">Started</div>
                                </div>
                            </div>
                            <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(255, 255, 255, 0.1);">
                                <p style="color: var(--text-secondary); font-size: 0.9em; margin: 0; line-height: 1.4;">
                                    "${campaign.message.length > 80 ? campaign.message.substring(0, 80) + '...' : campaign.message}"
                                </p>
                            </div>
                        </div>
                    `;
                }).join('');

                campaignsList.innerHTML = campaignsHTML;
            } else {
                campaignsList.innerHTML = '<p style="text-align: center; color: #666;">No campaigns found</p>';
            }
        } catch (error) {
            console.error('Error loading campaigns:', error);
            document.getElementById('campaignsList').innerHTML = '<p style="text-align: center; color: #e17055;">Error loading campaigns</p>';
        }
    }

    async showCampaignDetails(campaignId) {
        try {
            const response = await window.authManager.apiRequest(`/api/bulk/campaigns/${campaignId}`);
            const data = await response.json();

            if (data.success) {
                const { campaign, messages } = data;
                const detailsSection = document.getElementById('campaignDetailsSection');
                const detailsContent = document.getElementById('campaignDetailsContent');

                const messagesHTML = messages.map((msg, index) => {
                    const statusIcon = {
                        'delivered': '✅',
                        'sent': '📤',
                        'failed': '❌'
                    }[msg.status] || '❓';

                    return `
                        <div class="message-detail" style="background: rgba(255, 255, 255, 0.03); padding: 12px; margin-bottom: 8px; border-radius: 8px; animation-delay: ${index * 0.05}s;">
                            <div style="display: flex; justify-content: between; align-items: center; margin-bottom: 8px;">
                                <strong style="color: var(--text-primary);">${msg.phoneNumber}</strong>
                                <div style="display: flex; align-items: center; gap: 10px;">
                                    <span class="status-indicator status-${msg.status}" style="font-size: 0.8em; padding: 2px 6px;">
                                        ${statusIcon} ${msg.status}
                                    </span>
                                    <span style="color: var(--text-secondary); font-size: 0.8em;">
                                        ${new Date(msg.timestamp).toLocaleString()}
                                    </span>
                                </div>
                            </div>
                            ${msg.errorMessage ? `<p style="color: #e17055; font-size: 0.9em; margin: 0;">Error: ${msg.errorMessage}</p>` : ''}
                        </div>
                    `;
                }).join('');

                detailsContent.innerHTML = `
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 20px; margin-bottom: 20px;">
                        <div class="stat-card">
                            <h5 style="color: var(--text-primary); margin: 0 0 8px 0;">Campaign ID</h5>
                            <p style="color: var(--text-secondary); margin: 0; word-break: break-all;">${campaign.campaignId}</p>
                        </div>
                        <div class="stat-card">
                            <h5 style="color: var(--text-primary); margin: 0 0 8px 0;">Session</h5>
                            <p style="color: var(--text-secondary); margin: 0;">${campaign.sessionId}</p>
                        </div>
                        <div class="stat-card">
                            <h5 style="color: var(--text-primary); margin: 0 0 8px 0;">Status</h5>
                            <p style="color: var(--text-secondary); margin: 0; text-transform: capitalize;">${campaign.status}</p>
                        </div>
                        <div class="stat-card">
                            <h5 style="color: var(--text-primary); margin: 0 0 8px 0;">Success Rate</h5>
                            <p style="color: var(--text-secondary); margin: 0;">${campaign.successRate}%</p>
                        </div>
                    </div>
                    <div style="margin-bottom: 20px;">
                        <h5 style="color: var(--text-primary); margin: 0 0 10px 0;">Message</h5>
                        <div style="background: rgba(255, 255, 255, 0.05); padding: 15px; border-radius: 8px; border-left: 4px solid var(--accent-color);">
                            <p style="color: var(--text-primary); margin: 0; line-height: 1.5;">"${campaign.message}"</p>
                        </div>
                    </div>
                    <div>
                        <h5 style="color: var(--text-primary); margin: 0 0 15px 0;">Message Details (${messages.length} recipients)</h5>
                        <div style="max-height: 400px; overflow-y: auto;">
                            ${messagesHTML}
                        </div>
                    </div>
                    <div style="margin-top: 20px; text-align: center;">
                        <button class="btn btn-secondary" onclick="dashboard.hideCampaignDetails()" style="padding: 10px 20px;">Close Details</button>
                    </div>
                `;

                detailsSection.style.display = 'block';
                detailsSection.scrollIntoView({ behavior: 'smooth' });
            }
        } catch (error) {
            console.error('Error loading campaign details:', error);
            this.showAlert('Error loading campaign details', 'error');
        }
    }

    hideCampaignDetails() {
        document.getElementById('campaignDetailsSection').style.display = 'none';
    }

    // Bulk Stats and Reports Functions
    async loadBulkStats() {
        try {
            const sessionId = document.getElementById('reportSession').value;
            const days = document.getElementById('reportDays').value;

            const queryParams = [];
            if (sessionId) queryParams.push(`sessionId=${sessionId}`);
            if (days) queryParams.push(`days=${days}`);

            const queryString = queryParams.length > 0 ? `?${queryParams.join('&')}` : '';

            const response = await window.authManager.apiRequest(`/api/bulk/stats${queryString}`);
            const data = await response.json();

            if (data.success) {
                const stats = data.stats;
                const statsContainer = document.getElementById('bulkStatsContainer');

                const reportHTML = `
                    <div class="stats-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 30px;">
                        <div class="stat-card" style="background: rgba(0, 184, 148, 0.1); border: 1px solid rgba(0, 184, 148, 0.2); border-radius: 12px; padding: 20px; text-align: center;">
                            <div style="font-size: 2em; font-weight: bold; color: #00b894; margin-bottom: 8px;">${stats.totalCampaigns}</div>
                            <div style="color: var(--text-secondary); font-size: 0.9em;">Total Campaigns</div>
                        </div>
                        <div class="stat-card" style="background: rgba(116, 185, 255, 0.1); border: 1px solid rgba(116, 185, 255, 0.2); border-radius: 12px; padding: 20px; text-align: center;">
                            <div style="font-size: 2em; font-weight: bold; color: #74b9ff; margin-bottom: 8px;">${stats.totalMessagesSent}</div>
                            <div style="color: var(--text-secondary); font-size: 0.9em;">Messages Sent</div>
                        </div>
                        <div class="stat-card" style="background: rgba(0, 184, 148, 0.1); border: 1px solid rgba(0, 184, 148, 0.2); border-radius: 12px; padding: 20px; text-align: center;">
                            <div style="font-size: 2em; font-weight: bold; color: #00b894; margin-bottom: 8px;">${stats.totalDelivered}</div>
                            <div style="color: var(--text-secondary); font-size: 0.9em;">Delivered</div>
                        </div>
                        <div class="stat-card" style="background: rgba(225, 112, 85, 0.1); border: 1px solid rgba(225, 112, 85, 0.2); border-radius: 12px; padding: 20px; text-align: center;">
                            <div style="font-size: 2em; font-weight: bold; color: #e17055; margin-bottom: 8px;">${stats.totalFailed}</div>
                            <div style="color: var(--text-secondary); font-size: 0.9em;">Failed</div>
                        </div>
                        <div class="stat-card" style="background: rgba(253, 203, 110, 0.1); border: 1px solid rgba(253, 203, 110, 0.2); border-radius: 12px; padding: 20px; text-align: center;">
                            <div style="font-size: 2em; font-weight: bold; color: #fdcb6e; margin-bottom: 8px;">${stats.avgSuccessRate}%</div>
                            <div style="color: var(--text-secondary); font-size: 0.9em;">Avg Success Rate</div>
                        </div>
                        <div class="stat-card" style="background: rgba(116, 185, 255, 0.1); border: 1px solid rgba(116, 185, 255, 0.2); border-radius: 12px; padding: 20px; text-align: center;">
                            <div style="font-size: 2em; font-weight: bold; color: #74b9ff; margin-bottom: 8px;">${stats.completedCampaigns}</div>
                            <div style="color: var(--text-secondary); font-size: 0.9em;">Completed</div>
                        </div>
                    </div>
                    <div style="background: rgba(255, 255, 255, 0.05); border-radius: 12px; padding: 20px;">
                        <h4 style="color: var(--text-primary); margin: 0 0 15px 0;">📊 Report Summary</h4>
                        <div style="color: var(--text-secondary); line-height: 1.6;">
                            <p><strong>Period:</strong> ${stats.period} ${sessionId ? `(Session: ${sessionId})` : '(All sessions)'}</p>
                            <p><strong>Active Campaigns:</strong> ${stats.activeCampaigns}</p>
                            <p><strong>Success Rate:</strong> ${stats.avgSuccessRate}% average across all campaigns</p>
                            ${stats.totalMessagesSent > 0 ? `<p><strong>Overall Delivery Rate:</strong> ${((stats.totalDelivered / stats.totalMessagesSent) * 100).toFixed(1)}%</p>` : ''}
                        </div>
                    </div>
                `;

                statsContainer.innerHTML = reportHTML;
            } else {
                document.getElementById('bulkStatsContainer').innerHTML = '<p style="text-align: center; color: #e17055;">Error loading statistics</p>';
            }
        } catch (error) {
            console.error('Error loading bulk stats:', error);
            document.getElementById('bulkStatsContainer').innerHTML = '<p style="text-align: center; color: #e17055;">Error loading statistics</p>';
        }
    }

    // Load system information for settings tab
    async loadSystemInfo() {
        try {
            // Get user profile
            const profileResponse = await window.authManager.apiRequest('/api/auth/profile');
            const profileData = await profileResponse.json();

            let userInfo = '';
            if (profileData.success) {
                const user = profileData.user;
                userInfo = `
                    <p><strong>👤 Username:</strong> ${user.username}</p>
                    <p><strong>📧 Email:</strong> ${user.email || 'Not set'}</p>
                    <p><strong>🎭 Role:</strong> ${user.role}</p>
                    <p><strong>📅 Created:</strong> ${new Date(user.created_at).toLocaleDateString()}</p>
                    <p><strong>🕐 Last Login:</strong> ${user.last_login ? new Date(user.last_login).toLocaleString() : 'Never'}</p>
                `;
            }

            // Get system stats
            const statsResponse = await window.authManager.apiRequest('/api/messages/stats');
            const statsData = await statsResponse.json();

            let systemStats = '';
            if (statsData.success) {
                const stats = statsData.stats;
                systemStats = `
                    <p><strong>💬 Total Messages:</strong> ${stats.totalMessages || 0}</p>
                    <p><strong>✅ Delivered:</strong> ${stats.deliveredMessages || 0}</p>
                    <p><strong>❌ Failed:</strong> ${stats.failedMessages || 0}</p>
                    <p><strong>📊 Success Rate:</strong> ${stats.totalMessages > 0 ? ((stats.deliveredMessages / stats.totalMessages) * 100).toFixed(1) : 0}%</p>
                `;
            }

            const systemInfoHtml = `
                <div style="margin-bottom: 20px;">
                    <h5 style="color: var(--text-primary); margin-bottom: 10px;">👤 User Information</h5>
                    ${userInfo}
                </div>
                <div>
                    <h5 style="color: var(--text-primary); margin-bottom: 10px;">📊 System Statistics</h5>
                    ${systemStats}
                </div>
            `;

            document.getElementById('systemInfo').innerHTML = systemInfoHtml;
        } catch (error) {
            console.error('Error loading system info:', error);
            document.getElementById('systemInfo').innerHTML = '<p style="color: #e17055;">Error loading system information</p>';
        }
    }
}

// Initialize dashboard
const dashboard = new WhatsAppDashboard();

// Make dashboard available globally for auth manager
window.dashboard = dashboard;

// Global functions for onclick events
async function login() {
    // Get credentials from HTML form and use AuthManager
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const errorDiv = document.getElementById('loginError');

    if (!username || !password) {
        errorDiv.textContent = 'Please enter both username and password';
        errorDiv.style.display = 'block';
        return;
    }

    if (window.authManager) {
        try {
            const result = await window.authManager.login(username, password);
            if (result.success) {
                errorDiv.style.display = 'none';
                // The AuthManager will handle showing the dashboard
            } else {
                errorDiv.textContent = result.message;
                errorDiv.style.display = 'block';
            }
        } catch (error) {
            errorDiv.textContent = error.message;
            errorDiv.style.display = 'block';
        }
    }
}

function logout() {
    // Use AuthManager for logout
    if (window.authManager) {
        window.authManager.logout();
    } else {
        dashboard.logout();
    }
}

function showTab(tabName) {
    dashboard.showTab(tabName);
}

function createSession() {
    dashboard.createSession();
}

function sendMessage() {
    dashboard.sendMessage();
}

function sendBulkMessage() {
    dashboard.sendBulkMessage();
}

function loadMessageHistory() {
    dashboard.loadMessageHistory();
}

function loadBulkCampaigns() {
    dashboard.loadBulkCampaigns();
}

function loadBulkStats() {
    dashboard.loadBulkStats();
}

// Change password function
async function changePassword() {
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    const statusDiv = document.getElementById('passwordChangeStatus');
    const button = document.getElementById('changePasswordBtn');

    // Clear previous status
    statusDiv.style.display = 'none';
    statusDiv.innerHTML = '';

    // Validation
    if (!currentPassword || !newPassword || !confirmPassword) {
        statusDiv.innerHTML = '<div class="alert alert-error">All fields are required</div>';
        statusDiv.style.display = 'block';
        return;
    }

    if (newPassword !== confirmPassword) {
        statusDiv.innerHTML = '<div class="alert alert-error">New passwords do not match</div>';
        statusDiv.style.display = 'block';
        return;
    }

    if (newPassword.length < 6) {
        statusDiv.innerHTML = '<div class="alert alert-error">New password must be at least 6 characters long</div>';
        statusDiv.style.display = 'block';
        return;
    }

    // Disable button during request
    button.disabled = true;
    button.textContent = 'Changing Password...';

    try {
        const response = await window.authManager.apiRequest('/api/auth/change-password', {
            method: 'POST',
            body: JSON.stringify({
                currentPassword: currentPassword,
                newPassword: newPassword
            })
        });

        const data = await response.json();

        if (data.success) {
            statusDiv.innerHTML = '<div class="alert alert-success">Password changed successfully!</div>';
            statusDiv.style.display = 'block';

            // Clear form
            document.getElementById('currentPassword').value = '';
            document.getElementById('newPassword').value = '';
            document.getElementById('confirmPassword').value = '';

            // Show success message
            dashboard.showAlert('Password changed successfully!', 'success');
        } else {
            statusDiv.innerHTML = `<div class="alert alert-error">${data.message || 'Failed to change password'}</div>`;
            statusDiv.style.display = 'block';
        }
    } catch (error) {
        console.error('Password change error:', error);
        statusDiv.innerHTML = '<div class="alert alert-error">Failed to change password. Please try again.</div>';
        statusDiv.style.display = 'block';
    } finally {
        // Re-enable button
        button.disabled = false;
        button.textContent = 'Change Password';
    }
}