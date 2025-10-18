class WhatsAppManager {
    constructor() {
        this.sessions = new Map();
        this.apiBase = '/api';
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadSessions();
        this.startPeriodicUpdates();
    }

    bindEvents() {
        document.getElementById('createSessionBtn').addEventListener('click', () => this.createSession());
        document.getElementById('sessionName').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.createSession();
        });
        
        // Modal events
        const modal = document.getElementById('qrModal');
        const closeBtn = modal.querySelector('.close');
        
        closeBtn.addEventListener('click', () => this.closeModal());
        modal.addEventListener('click', (e) => {
            if (e.target === modal) this.closeModal();
        });
    }

    async createSession() {
        const sessionName = document.getElementById('sessionName').value.trim();
        const createBtn = document.getElementById('createSessionBtn');
        const statusDiv = document.getElementById('createStatus');

        // Generate unique session ID
        const sessionId = sessionName || `session-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        
        createBtn.disabled = true;
        createBtn.textContent = 'Creating...';
        statusDiv.className = 'status-message';
        statusDiv.textContent = 'Creating session...';

        try {
            const response = await fetch(`${this.apiBase}/sessions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId })
            });

            const result = await response.json();

            if (result.success) {
                const actualSessionId = result.session.sessionId;
                statusDiv.className = 'status-message status-success';
                statusDiv.textContent = `Session "${actualSessionId}" created successfully!`;
                document.getElementById('sessionName').value = '';
                
                // Store the session locally with the actual ID
                this.sessions.set(actualSessionId, result.session);
                
                // Immediately load all sessions to refresh the list
                this.loadSessions();
                
                // Show QR modal if needed with the actual session ID
                setTimeout(() => this.showQRCode(actualSessionId), 1000);
            } else {
                statusDiv.className = 'status-message status-error';
                statusDiv.textContent = `Failed: ${result.error}`;
            }
        } catch (error) {
            statusDiv.className = 'status-message status-error';
            statusDiv.textContent = `Error: ${error.message}`;
        } finally {
            createBtn.disabled = false;
            createBtn.textContent = 'Create Session';
            
            // Clear status after 5 seconds
            setTimeout(() => {
                statusDiv.textContent = '';
                statusDiv.className = 'status-message';
            }, 5000);
        }
    }

    async loadSessions() {
        try {
            const response = await fetch(`${this.apiBase}/sessions`);
            
            if (response.status === 429) {
                console.warn('Rate limited, retrying in 5 seconds...');
                setTimeout(() => this.loadSessions(), 5000);
                return;
            }
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const result = await response.json();

            if (result.success) {
                this.renderSessions(result.sessions);
                
                // Store sessions locally
                result.sessions.forEach(session => {
                    this.sessions.set(session.sessionId, session);
                });
            }
        } catch (error) {
            console.error('Failed to load sessions:', error);
            
            // Show error in UI if sessions container is empty
            const container = document.getElementById('sessionsList');
            if (container && container.innerHTML.includes('no-sessions')) {
                container.innerHTML = '<p class="no-sessions" style="color: #e53e3e;">Failed to load sessions. Please refresh the page.</p>';
            }
        }
    }

    async loadSessionDetails(sessionId) {
        try {
            const response = await fetch(`${this.apiBase}/sessions/${sessionId}`);
            
            if (response.status === 404) {
                console.warn(`Session ${sessionId} not found (404)`);
                // Remove from local cache if it exists
                this.sessions.delete(sessionId);
                return null;
            }
            
            if (response.status === 429) {
                console.warn('Rate limited, retrying in 3 seconds...');
                setTimeout(() => this.loadSessionDetails(sessionId), 3000);
                return null;
            }
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const result = await response.json();

            if (result.success) {
                this.sessions.set(sessionId, result.session);
                return result.session;
            }
        } catch (error) {
            console.error('Failed to load session details:', error);
        }
        return null;
    }

    renderSessions(sessions) {
        const container = document.getElementById('sessionsList');
        
        if (sessions.length === 0) {
            container.innerHTML = '<p class="no-sessions">No sessions created yet</p>';
            return;
        }

        container.innerHTML = sessions.map(session => `
            <div class="session-card ${session.isConnected ? 'connected' : 'disconnected'}">
                <div class="session-header">
                    <div class="session-id">${session.sessionId}</div>
                    <div class="session-status ${this.getStatusClass(session)}">
                        ${this.getStatusText(session)}
                    </div>
                </div>
                
                <div class="session-info">
                    <p><strong>Status:</strong> ${session.isConnected ? '✅ Connected' : '❌ Disconnected'}</p>
                    <p><strong>QR Available:</strong> ${session.hasQrCode ? '📱 Yes' : '❌ No'}</p>
                </div>
                
                <div class="session-actions">
                    ${!session.isConnected ? `
                        <button class="btn-small btn-qr" onclick="app.showQRCode('${session.sessionId}')">
                            Show QR
                        </button>
                        <button class="btn-small btn-reconnect" onclick="app.reconnectSession('${session.sessionId}')">
                            Reconnect
                        </button>
                        <button class="btn-small" style="background: #805ad5; color: white;" onclick="app.enableVisibleMode('${session.sessionId}')">
                            Visible Mode
                        </button>
                    ` : ''}
                    <button class="btn-small btn-delete" onclick="app.deleteSession('${session.sessionId}')">
                        Delete
                    </button>
                </div>
            </div>
        `).join('');
    }

    getStatusClass(session) {
        if (session.isConnected) return 'status-connected';
        if (session.hasQrCode) return 'status-qr-ready';
        return 'status-disconnected';
    }

    getStatusText(session) {
        if (session.isConnected) return 'Connected';
        if (session.hasQrCode) return 'QR Ready';
        return 'Disconnected';
    }

    async showQRCode(sessionId) {
        const modal = document.getElementById('qrModal');
        const qrContainer = document.getElementById('qrCodeContainer');
        const connectionStatus = document.getElementById('connectionStatus');
        
        modal.style.display = 'block';
        qrContainer.innerHTML = `
            <div class="qr-placeholder">
                <div class="spinner"></div>
                <p>Loading QR Code...</p>
            </div>
        `;
        connectionStatus.textContent = 'Loading session...';
        connectionStatus.className = 'connection-status';

        try {
            const session = await this.loadSessionDetails(sessionId);
            
            if (session) {
                if (session.isConnected) {
                    qrContainer.innerHTML = `
                        <div class="qr-placeholder">
                            <h3 style="color: #22543d; margin-bottom: 20px;">✅ Already Connected!</h3>
                            <p>This session is already authenticated and ready to send messages.</p>
                        </div>
                    `;
                    connectionStatus.textContent = 'Session is connected and ready!';
                    connectionStatus.className = 'connection-status connected';
                } else if (session.qrCode && session.qrCode !== 'ERROR_GENERATING_QR' && session.qrCode !== 'QR_CODE_NOT_AVAILABLE') {
                    if (session.qrCode === 'QR_CODE_READY') {
                        qrContainer.innerHTML = `
                            <div class="qr-placeholder">
                                <p style="margin-bottom: 15px;">⚠️ QR Code detected but not capturable</p>
                                <p>Running in headless mode. To scan:</p>
                                <ol style="text-align: left; margin: 15px 0;">
                                    <li>Check server logs for connection status</li>
                                    <li>Or restart with headless: false for visible browser</li>
                                </ol>
                            </div>
                        `;
                    } else {
                        qrContainer.innerHTML = `<img id="qrCodeImg" src="${session.qrCode}" alt="WhatsApp QR Code" style="max-width: 100%; border-radius: 10px;" />`;
                    }
                    connectionStatus.textContent = 'Scan the QR code with your WhatsApp mobile app';
                    this.startConnectionPolling(sessionId);
                } else if (session.qrCode === 'QR_CODE_NOT_AVAILABLE') {
                    qrContainer.innerHTML = `
                        <div class="qr-placeholder">
                            <p style="color: #e53e3e; margin-bottom: 15px;">❌ QR Code Not Available</p>
                            <p>Unable to extract QR code in headless mode.</p>
                            <div style="background: #f8fafc; padding: 15px; border-radius: 8px; margin-top: 15px; text-align: left;">
                                <strong>Options:</strong>
                                <ol>
                                    <li>Check server logs for session status</li>
                                    <li>Try creating a new session</li>
                                    <li>Enable visible browser mode</li>
                                </ol>
                            </div>
                        </div>
                    `;
                    connectionStatus.textContent = 'QR code extraction failed';
                } else {
                    qrContainer.innerHTML = `
                        <div class="qr-placeholder">
                            <div class="spinner"></div>
                            <p>QR Code generation in progress...</p>
                            <p style="font-size: 12px; opacity: 0.7;">This may take up to 30 seconds</p>
                        </div>
                    `;
                    connectionStatus.textContent = 'Waiting for QR code...';
                    
                    // Retry loading after 5 seconds
                    setTimeout(() => {
                        if (document.getElementById('qrModal').style.display !== 'none') {
                            this.showQRCode(sessionId);
                        }
                    }, 5000);
                }
            }
        } catch (error) {
            qrContainer.innerHTML = `
                <div class="qr-placeholder">
                    <p style="color: #e53e3e;">Failed to load QR Code</p>
                    <p>Error: ${error.message}</p>
                </div>
            `;
            connectionStatus.textContent = 'Error loading QR code';
            connectionStatus.className = 'connection-status error';
        }
    }

    startConnectionPolling(sessionId) {
        const pollInterval = setInterval(async () => {
            const session = await this.loadSessionDetails(sessionId);
            const connectionStatus = document.getElementById('connectionStatus');
            
            if (session && session.isConnected) {
                connectionStatus.textContent = '✅ Connected! You can now close this window.';
                connectionStatus.className = 'connection-status connected';
                clearInterval(pollInterval);
                
                // Refresh the sessions list
                this.loadSessions();
                
                // Auto-close modal after 3 seconds
                setTimeout(() => this.closeModal(), 3000);
            }
        }, 3000); // Check every 3 seconds

        // Stop polling after 5 minutes
        setTimeout(() => clearInterval(pollInterval), 300000);
    }

    async reconnectSession(sessionId) {
        // For now, just show QR code again
        this.showQRCode(sessionId);
    }

    async deleteSession(sessionId) {
        if (!confirm(`Are you sure you want to delete session "${sessionId}"?`)) {
            return;
        }

        try {
            const response = await fetch(`${this.apiBase}/sessions/${sessionId}`, {
                method: 'DELETE'
            });

            const result = await response.json();

            if (result.success) {
                this.sessions.delete(sessionId);
                this.loadSessions();
            } else {
                alert(`Failed to delete session: ${result.error}`);
            }
        } catch (error) {
            alert(`Error deleting session: ${error.message}`);
        }
    }

    closeModal() {
        document.getElementById('qrModal').style.display = 'none';
    }

    startPeriodicUpdates() {
        // Update session statuses every 60 seconds to avoid rate limiting
        setInterval(() => {
            this.loadSessions();
        }, 60000);
    }

    // async enableVisibleMode(sessionId) {
    //     if (!confirm(`Restart session "${sessionId}" in visible mode? This will open a browser window you can see.`)) {
    //         return;
    //     }

    //     try {
    //         const response = await fetch(`${this.apiBase}/sessions/${sessionId}/visible`, {
    //             method: 'POST'
    //         });

    //         if (response.ok) {
    //             const result = await response.json();
    //             alert('Session restarted in visible mode! Check for a new browser window where you can see and scan the QR code.');
    //             this.loadSessions();
    //         } else {
    //             const error = await response.json();
    //             alert(`Failed to enable visible mode: ${error.error}`);
    //         }
    //     } catch (error) {
    //         alert(`Error: ${error.message}`);
    //     }
    // }

async enableVisibleMode(sessionId) {
    if (!confirm(`Restart session "${sessionId}" in visible mode? This will open a browser window you can see.`)) {
        return;
    }

    try {
        const response = await fetch(`${this.apiBase}/sessions/${sessionId}/visible`, {
            method: 'POST'
        });

        
        const result = await response.json();

        if (response.ok) {
            alert('Session restarted in visible mode! Check for a new browser window where you can see and scan the QR code.');
            this.loadSessions();
        } else {
            alert(`Failed to enable visible mode: ${result.error}`);
        }
    } catch (error) {
        alert(`Error: ${error.message}`);
    }
}




}

// Initialize the app
const app = new WhatsAppManager();