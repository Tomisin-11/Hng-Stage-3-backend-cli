// src/auth/credentials.js
//
// Manages tokens stored at ~/.insighta/credentials.json
//
// TRD REQUIREMENTS:
//   - Store credentials at ~/.insighta/credentials.json
//   - Handle token expiry: auto-refresh if possible, prompt re-login if not
//
// FILE STRUCTURE:
// {
//   "access_token": "eyJ...",
//   "refresh_token": "eyJ...",
//   "expires_at": "2024-01-01T00:03:00.000Z",   ← access token expiry
//   "user": { "id": "...", "username": "...", "role": "..." }
// }
//
// SECURITY: File is created with mode 0o600 (owner read/write only)

import fs from 'fs';
import path from 'path';
import os from 'os';
import axios from 'axios';

export const INSIGHTA_DIR = path.join(os.homedir(), '.insighta');
export const CREDS_FILE = path.join(INSIGHTA_DIR, 'credentials.json');

export const API_BASE = process.env.INSIGHTA_API || 'http://localhost:4000';

/**
 * Save credentials to disk (creates ~/.insighta/ if needed).
 */
export function saveCredentials(creds) {
  if (!fs.existsSync(INSIGHTA_DIR)) {
    fs.mkdirSync(INSIGHTA_DIR, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(CREDS_FILE, JSON.stringify(creds, null, 2));
  fs.chmodSync(CREDS_FILE, 0o600); // owner read/write only
}

/**
 * Load credentials, auto-refreshing access token if within 30 seconds of expiry.
 * Returns null if not logged in or if refresh fails.
 */
export async function loadCredentials() {
  if (!fs.existsSync(CREDS_FILE)) return null;

  let creds;
  try {
    creds = JSON.parse(fs.readFileSync(CREDS_FILE, 'utf-8'));
  } catch {
    return null;
  }

  if (!creds?.access_token || !creds?.refresh_token) return null;

  // TRD: Access token expires in 3 min. Auto-refresh within 30s of expiry.
  const expiresAt = new Date(creds.expires_at).getTime();
  const BUFFER_MS = 30 * 1000; // 30 second buffer

  if (Date.now() + BUFFER_MS >= expiresAt) {
    // Attempt silent refresh
    try {
      const res = await axios.post(`${API_BASE}/auth/refresh`, {
        refresh_token: creds.refresh_token,
      });
      const { access_token, refresh_token, expires_in } = res.data;

      creds.access_token = access_token;
      if (refresh_token) creds.refresh_token = refresh_token; // token rotation
      creds.expires_at = new Date(Date.now() + expires_in * 1000).toISOString();
      saveCredentials(creds);
    } catch {
      // Refresh token also expired — user must re-login
      clearCredentials();
      return null;
    }
  }

  return creds;
}

/**
 * Delete stored credentials (logout).
 */
export function clearCredentials() {
  if (fs.existsSync(CREDS_FILE)) fs.unlinkSync(CREDS_FILE);
}
